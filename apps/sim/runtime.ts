import {C,DAY,HZ,VIEW_HEIGHT,at,calendar,clamp,isKey,mmss,type Create,type Packet,type Request,type SaveMeta} from '../../packages/contracts'
import {basis} from '../../packages/contracts/interaction'
import {identity} from '../../packages/contracts/roster'
import {Saves,branchOK,recover,type SaveIO} from '../../packages/core/saves'
import {Session,newWorld,still} from '../../packages/core/world'
import {Interpreter,type Engine} from '../../packages/orders/interpret'
import {tick,latchInput,legal,manual} from '../../packages/core/simulation'
import {project} from '../../packages/core/project'
import {hash32} from '../../packages/core/terrain'

const msg=(e:unknown)=>e instanceof Error?e.message:String(e)
export const goodSeed=(s:string)=>typeof s==='string'&&s.length>0&&s.length<=40&&/^[a-zA-Z0-9 _\-\u3400-\u9fff]+$/.test(s)
/** This adapter owns real time. All rules and leases live exclusively on the world clock. */
export class Runtime {
  readonly saves:Saves
  s:Session|null=null
  private clockAt=0
  private accumulator=0
  private browsing=false
  private textMode=false
  private viewport=16/9
  private lastSave=0
  private serial=0
  private helper?:Interpreter
  private saveFailed=false
  private active=false
  private faulted=false
  constructor(io:SaveIO,public post:(p:Packet)=>void,private now=()=>performance.now(),readonly solo=false){
    this.saves=new Saves(io,solo);this.clockAt=now()
  }
  id(){
    return Date.now().toString(36)+'-'+Math.floor(Math.random()*0xffffff).toString(36)+'-'+(++this.serial)
  }
  newSeed(size:Create['size']){
    const recent=this.saves.history(40)
    recent.push(this.saves.meta())
    const taken=new Set(recent.filter(q=>q.size===size).map(q=>q.seed))
    let seed:string
    do seed='FT-'+hash32(this.id()).toString(36).toUpperCase().padStart(7,'0')
    while(taken.has(seed))
    return seed
  }
  connect(engine:Engine){
    if(this.solo)return
    this.helper?.clear()
    this.helper=new Interpreter(engine,this.now)
    if(this.s){const s=this.s;s.onPhrase=d=>this.helper?.submit(s,d)??false}
    this.post({event:'language',info:{name:engine.language,status:engine.state}})
  }
  private view(s:Session){
    const frame=project(s)
    if(this.helper)frame.assistant=this.helper.view(s)
    return frame
  }
  private welcome(){
    this.helper?.clear()
    const meta=this.saves.meta()
    this.post({event:'welcome',solo:this.solo,save:meta,earlier:this.saves.history()})
    if(this.helper){
      const engine=this.helper.engine
      this.post({event:'language',info:{name:engine.language,status:engine.state}})
    }
  }
  private frame(){
    if(!this.s)return
    this.post({event:'frame',frame:this.view(this.s)})
  }
  start(s:Session,fresh:boolean){
    if(!!s.w.solo!==this.solo)throw Error('旅程模式不匹配。')
    this.helper?.clear()
    if(this.helper)s.onPhrase=d=>this.helper?.submit(s,d)??false
    s.ticket=this.id()
    s.paused=true;s.ratio=this.viewport
    this.browsing=false;this.textMode=false;this.saveFailed=false
    if(fresh){
      this.saves.save(s,true)
      this.saves.save(s,true)
      this.saves.save(s)
      this.saves.save(s)
    }
    this.saves.io.point(s.w.branch)
    this.s=s;this.lastSave=s.t
    this.accumulator=0;this.clockAt=this.now()
    this.post({event:'start',region:s.w.region,frame:this.view(s)})
  }
  private persist(explicit=false,throwError=false){
    const s=this.s
    if(!s)return true
    if(this.faulted)return false
    try{
      this.saves.save(s)
      if(s.dawn&&s.w.diedAt===null)this.saves.save(s,true)
      s.dawn=s.critical=false
      this.lastSave=s.t;this.saveFailed=false
      if(explicit)this.post({event:'saved',text:'已保存 · 第 '+s.clock.day+' 日 '+mmss(s.clock.local/HZ)})
      return true
    }catch(e){
      this.saveFailed=true;this.helper?.clear();s.paused=true;s.clearInputs()
      if(throwError)throw e
      this.post({event:'alert',message:'存档失败，旅程已暂停。请检查磁盘后重试。'+msg(e)})
      return false
    }
  }
  handle(req:Request){
    try{
      if(!req||typeof req!=='object'||this.faulted)return
      switch(req.k){
        case 'boot':
          if(this.s)this.post({event:'start',region:this.s.w.region,frame:this.view(this.s)})
          else this.welcome()
          break
        case 'viewport':
          if(Number.isFinite(req.ratio)){
            this.viewport=clamp(req.ratio,.65,2.45)
            if(this.s){
              this.s.ratio=this.viewport
              if(req.heading!==undefined&&Number.isInteger(req.heading))this.s.angle=basis(req.heading%8)
              if(req.distance!==undefined&&Number.isFinite(req.distance))this.s.distance=clamp(req.distance,15,this.s.inCave(this.s.player)?35:50)
              this.frame()
            }
          }
          break
        case 'enter':{
          if(this.s||!req.init||!isKey(C.sizes,req.init.size)||typeof req.init.tutorial!=='boolean')return
          const seed=req.init.seed||this.newSeed(req.init.size)
          if(!goodSeed(seed))throw Error('种子请用中文、英文字母、数字、空格或短横线，最多 40 字。')
          const {soloActor,playerActor}=req.init
          if(this.solo?(!identity(soloActor)||playerActor!==undefined):soloActor!==undefined)
            throw Error('请在单人 Debug 中选择测试角色。')
          const s=newWorld({size:req.init.size,tutorial:req.init.tutorial,seed,soloActor,playerActor},this.id())
          this.start(s,true)
          break
        }
        case 'resume':case 'retry':{
          const retry=req.k==='retry'
          if(this.s&&(!retry||this.s.w.diedAt===null))return
          const id=this.s?.w.branch||req.branch||this.saves.io.latest()
          if(!branchOK(id))throw Error('没有可读的旅程。')
          if(retry&&!this.s){
            const meta=this.saves.meta(id)
            if(!meta.dawn||meta.ready&&!meta.dead)throw Error('这个旅程不能从晨档重试。')
          }
          const rec=this.saves.read(id,retry)
          if(!rec)throw Error('没有找到有效的'+(retry?'晨档。':'存档。'))
          if(retry)rec.world.branch=this.id()
          const s=recover(rec.world)
          if(rec.recovered)s.note('上一份档案不完整，已自动恢复较早的一代。','alert')
          if(retry)s.note('已从晨档另开旅程，原分支仍在。','good')
          this.start(s,retry)
          break
        }
        case 'save':this.persist(true);break
        case 'menu':
          if(this.s&&!this.persist(false))return
          this.s=null;this.welcome();break
        case 'mode':{
          const s=this.s
          if(!s)break
          const paused=!!(req.paused||req.blurred||s.w.diedAt!==null||this.saveFailed)
          if(paused!==s.paused){
            this.clockAt=this.now();this.accumulator=0
            if(paused){s.clearInputs();this.helper?.clear()}
            s.paused=paused
          }
          if(req.chatting&&!this.textMode)s.clearInputs()
          if(!!req.browsing!==this.browsing){
            this.browsing=!!req.browsing;this.clockAt=this.now();this.accumulator=0
            if(this.browsing)s.clearInputs()
          }
          this.textMode=!!req.chatting
          this.frame()
          break
        }
        case 'input':
          if(this.browsing){
            const s=this.s,m=req.data
            if(s&&!s.paused&&s.ticket===req.session&&Number.isSafeInteger(req.seq)&&req.seq>s.acknowledged&&legal(m)&&(m.k==='access'||m.k==='tile'||m.k==='use'&&['study','equip','unequip','eat','drop','heal','swap','toggle','pour','refuel','stow','put','bait'].includes(m.verb))){
              s.acknowledged=req.seq;manual(s,m);this.frame()
            }
            break
          }
          if(this.s&&req.session===this.s.ticket&&latchInput(this.s,req.seq,req.data))this.frame()
          break
      }
    }catch(e){this.post({event:'alert',message:msg(e),fatal:!this.s})}
  }
  pump(){
    const now=this.now(),s=this.s,elapsed=Math.max(0,now-this.clockAt)
    this.clockAt=now
    if(!s||this.browsing||s.paused||s.w.diedAt!==null||this.active)return
    if(elapsed>2000){
      // Sleeping computers never catch up a long unattended interval.
      this.helper?.clear();s.paused=true;s.clearInputs();this.accumulator=0
      this.post({event:'alert',message:'检测到系统长时间挂起，旅程已暂停。'})
      this.frame();return
    }
    this.accumulator+=elapsed*(this.textMode?.25:1)
    if(this.accumulator<1000/HZ)return
    this.active=true
    try{
      let steps=0
      while(this.accumulator>=1000/HZ&&steps<5){
        this.accumulator-=1000/HZ;steps++
        tick(s)
        this.helper?.poll(s)
        if(s.critical||s.dawn||s.t-this.lastSave>=30*HZ){
          if(!this.persist())break
        }
        if(s.w.diedAt!==null||s.opened)break
      }
      this.frame()
    }catch(e){
      this.faulted=true;s.paused=true;s.clearInputs()
      this.post({event:'alert',message:'模拟已暂停，保留上一份有效档案。'+msg(e),fatal:true})
    }finally{this.active=false}
  }
  close(){
    this.helper?.clear()
    return this.faulted||this.persist()
  }
}
