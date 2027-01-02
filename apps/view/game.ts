import {DRY_CARGO} from '../../packages/contracts'
import {
  C,P,DAY,HZ,refunds,at,clamp,mmss,calendar,isKey,keys,slots,policies,type Position,
  type Frame,type Packet,type Input,type Request,type Region,type Size,type Item,type Slot,type Verb,type Policy,type Target,type Gear,type Recipe
} from '../../packages/contracts'
import {building,controls,clearForTorch} from '../../packages/contracts/interaction'
import {Tile} from '../../packages/core/terrain'
import {HeldPointer,processedInput,pick,spot,stillBusy,tileAt,type Modifiers,type Choice} from './controls'
import {identity,soloCast} from '../../packages/contracts/roster'
import {journey,drawCrew} from './journey'
import {castCard,drawPortrait,monitor,Specimen} from './solo'
import {Papers} from './papers'
import {Coast} from './scene'
import {Soundscape} from './sounds'
import {
  UI,preferences,defaults,el,safe,btn,head,back,hr,boxPanel,patch,home,soloSetup,logbook,options,paused,death,duty,
  type Preferences,type Screen
} from './layout'
import {hud,emergency,talk,examples,exampleFor,manual,quickBait} from './messages'
import {Chart,mapPanel,survey} from './chart'
import {categories,icon,quickSlots,pocket,packPanel,otherPanel,actionFor,pickBox,pickCell,lampPanel,quote,makes,gift,stationPanel,dress,chosenRecipes,materialSite} from './inventory'

const fName=(text:string,f:Frame)=>f.visible.find(n=>text.includes(n))||keys(C.people).map(id=>C.people[id].name).find(n=>text.includes(n))
type Special={k:'fullscreen'|'exit'}
type Output=Packet|{event:'suspend'}
type Channel={send:(p:Request|Special)=>void;listen:(cb:(p:Output)=>void)=>void}
declare global{interface Window{fogtide?:Channel;foamPreview?:Channel}}
function webChannel():Channel{
  const worker=new Worker('world.js'+(new URL(location.href).searchParams.has('solo-debug')?'?solo-debug':''))
  return {
    send:p=>worker.postMessage(p),
    listen:fn=>{
      worker.onmessage=e=>fn(e.data)
      worker.onerror=()=>fn({event:'alert',fatal:true,message:'预览世界没有启动。请检查本机服务与浏览器的 Worker 支持。'})
    }
  }
}
const busy=el('wait'),loading=el('loading'),splash=el('title'),startPanel=el('harbour'),board=el('board'),heads=el('hud'),chat=el('chat'),danger=el('emergency'),notice=el('notice'),host=el('coast')
const hint=el('gestureHint'),cursorItem=el('cursorItem')
const now=()=>performance.now()/1000
const timer=(cb:()=>void,n:number)=>window.setTimeout(cb,n)
const show=(e:HTMLElement,on:boolean)=>e.hidden=!on
const native=!!window.fogtide
let onError=(text:string)=>{
  show(busy,true)
  loading.textContent='没有完成启动 · '+text
}
window.addEventListener('error',e=>{
  if(e.message)onError(e.message.slice(0,230))
})
window.addEventListener('unhandledrejection',e=>onError(String(e.reason).slice(0,230)))
const helpTabs=['bag','make','map','box','lamp','stand','duty','guest']
const moveKeys=['KeyW','KeyA','KeyS','KeyD','ArrowRight','ArrowLeft','ArrowUp','ArrowDown']
const controlKeys=['ShiftLeft','ShiftRight',...moveKeys]

class Game{
  private wire=window.fogtide||window.foamPreview||webChannel()
  private ui=new UI()
  private pref=preferences()
  private music=new Soundscape(this.pref)
  private active=new Set<string>()
  private current?:Frame
  private region?:Region
  private seq=0
  private coast:Coast
  private chart=new Chart()
  private specimen=new Specimen()
  private configureSolo=false
  private tick=0
  private composing=false
  private compositionEnd=-1000
  private noticeTimer=0
  private shownTime=0
  private lastRender=0
  private lastUI=-1000
  private target=''
  private locked=false
  private hi=false
  private queuedFrame=0
  private holds=new Set<string>()
  private pointer?:HeldPointer
  private mouse=at(-1000,-1000)
  private over?:Element
  private mods:Modifiers={altKey:false,shiftKey:false,ctrlKey:false}
  private retry=new Map<string,number>()
  private lastPoll=0
  private lastSteer=''
  private lastZoom=-1
  private rotation=0
  private cave=false
  private escapeScreen?:Screen
  private mapScreen?:Screen
  private mapDrag?:{id:number;x:number;y:number;dragging:boolean}
  private suppressPin=false
  private craftOpen?:number
  private craftConfirm=''
  private batch?:{id:Recipe;at:number;held:boolean;pendingSeq:number}
  private menuPress=false
  private lastLayout=''
  private dirty=true
  private pendingCraftSeq=0
  private readonly stamp='coast.preferences.1'
  private get ready(){return !!this.current&&!this.ui.busy&&!this.ui.held&&!this.ui.talk&&!this.ui.screen}
  constructor(private art:Papers){
    this.coast=new Coast(host,art,this.pref)
    document.documentElement.style.setProperty('--keeper','url("'+art.get('keeper-bust').toDataURL()+'")')
    this.applyPreferences()
    const specks=el('cinders')
    for(let i=0;i<14;i++){
      const a=document.createElement('i')
      a.style.cssText=`left:${(i*37)%94}%;animation-delay:-${(i*.77)%3}s;animation-duration:${2.2+i%5*.38}s`
      specks.append(a)
    }
    this.events()
    this.wire.listen(data=>this.receive(data))
    this.resize()
    this.send({k:'boot'})
    onError=text=>this.fail(text)
    requestAnimationFrame(this.loop)
    timer(()=>{
      if(this.ui.busy||this.current||!busy.hidden&&startPanel.childElementCount)return
      if(!busy.hidden)this.fail('本机世界未在预期时间内就绪。请关闭后重试。')
    },18000)
  }
  send(r:Request|Special){this.wire.send(r)}
  input(data:Input){
    const f=this.current
    if(!f||this.ui.locked||f.diedAt!==null)return 0
    const seq=++this.seq
    this.send({k:'input',session:f.session,seq,data})
    return seq
  }
  toast(message:string,alert=false,seconds=3.2){
    notice.textContent=message;notice.className=alert?'bad':''
    show(notice,true)
    clearTimeout(this.noticeTimer)
    this.noticeTimer=timer(()=>show(notice,false),seconds*1000)
  }
  load(message?:string){
    this.ui.busy=!!message
    if(message)loading.textContent=message
    show(busy,!!message)
  }
  fail(message:string){
    if(this.locked)return
    this.locked=true;this.stop()
    this.load();this.mode(true)
    show(notice,false);show(board,true)
    board.className=''
    patch(board,boxPanel(head('旅程已暂停')+`<p class="coral">${safe(message)}</p>${hr}<p>请重启游戏，从最后一份完整档案继续。</p>`+
      btn(native?'exit':'reload',native?'保存并退出':'重新载入试玩','gold'),'regular'),true)
  }
  mode(suspended=false){
    if(this.current)this.send({k:'mode',paused:this.ui.held||this.locked,chatting:this.ui.talk,blurred:suspended,browsing:['bag','map'].includes(this.ui.screen)})
  }
  resize(){
    const v=el('window'),w=innerWidth,h=innerHeight
    // Extremely wide windows are letterboxed, never extending hearing beyond the world projection.
    const areaW=Math.round(Math.min(w,h*2.45)),areaH=Math.round(Math.min(h,w/.65))
    v.style.width=areaW+'px';v.style.height=areaH+'px'
    this.coast.resize()
    this.viewport()
    this.redraw()
    this.dirty=true
  }
  receive(p:Output){
    if(p.event==='language'){
      const info=p.info
      el('dialect').textContent=info.status==='ready'?'本机 '+info.name+' 语意辅助':info.status==='starting'?'规范聊天 · 本机模型准备中':'规范聊天 · 模型不可用'
      return
    }
    if(p.event==='welcome'){
      this.load();this.coast.close();this.current=undefined;this.region=undefined
      this.ui=new UI();this.ui.classic=this.pref.classic;this.ui.user=p.save;this.ui.archive=p.earlier||[]
      this.ui.solo=!!p.solo
      this.ui.soloActor=identity(p.save.soloActor)?.id??'keeper'
      this.ui.playerActor=identity(p.save.playerActor)?.id??'keeper'
      el('dialect').textContent=this.ui.solo?'单人 Debug · 本地模型关闭':'规范聊天'
      if(this.configureSolo&&this.ui.solo&&!p.save.ready&&!p.save.dawn)this.ui.screen='new'
      this.configureSolo=false
      this.music.reset()
      this.specimen=new Specimen()
      this.stop(false);this.lastLayout='';this.locked=false
      this.redraw(true)
      return
    }
    if(p.event==='start'){
      this.ui=new UI();this.ui.classic=this.pref.classic;this.region=p.region
      this.ui.solo=!!p.frame.solo
      if(this.ui.solo)this.ui.soloActor=p.frame.me.id
      else this.ui.playerActor=p.frame.me.base
      this.music.reset()
      this.current=p.frame;this.seq=p.frame.seq;this.target=''
      this.lastLayout='';this.locked=false
      this.batch=undefined;this.pendingCraftSeq=0
      this.stop(false)
      this.chart.reset();this.cave=false;this.rotation=0
      this.coast.open(p.region,p.frame)
      this.coast.chat=false
      if(p.frame.diedAt!==null)this.ui.screen='death'
      this.ui.policy=p.frame.policy
      this.load();this.redraw(true);this.mode();this.dirty=true
      const tip=p.frame.chat.at(-1)
      if(tip&&tip.no>1&&tip.kind==='alert'&&p.frame.t-tip.tick<HZ)this.toast(tip.text,true)
      return
    }
    if(p.event==='saved'){this.toast(p.text);return}
    if(p.event==='suspend'){this.blur();return}
    if(p.event==='alert'){
      const waiting=this.ui.busy
      this.load()
      if(this.current&&p.fatal&&!waiting){this.fail(p.message);return}
      if(this.current)this.panel('pause')
      else if(!startPanel.firstChild){
        this.fail(p.message);return
      }
      this.toast(p.message,true,6)
      return
    }
    const f=p.frame,last=this.current
    if(!last||last.session!==f.session||this.locked)return
    this.current=f
    this.coast.accept(f);this.dirty=true
    this.music.transition(f,last,this.coast.v.angle)
    if(this.ui.talk&&f.me.hit>last.me.hit){
      const draft=el<HTMLInputElement>('say')?.value||''
      this.closeTalk();this.ui.draft=draft
    }
    if(f.diedAt!==null&&this.ui.screen!=='death'){
      this.closeTalk(false)
      this.panel('death')
      return
    }
    if(f.me.down!==null&&last.me.down===null){
      this.closeTalk(false);this.stop(false)
      this.panel('')
    }
    if(f.me.down===null&&last.me.down!==null){this.closeTalk(false);this.mode();this.toast(f.me.name+'重新站起来了。')}
    if(this.target&&!f.targets.some(q=>q.key===this.target))this.target=''
    if(f.opened)this.openTarget(f.opened)
    if(this.ui.screen==='box'&&this.ui.site.startsWith('kettle-')&&f.stations.some(q=>'kettle-'+q.key===this.ui.site&&q.batch)){
      this.ui.site=this.ui.site.slice(7);this.panel('stand')
    }
    // A frame already in transit may advance the clock without our craft input.
    // Keep its materials reserved until a new tick acknowledges the command.
    const craftAdvanced=processedInput(last,f,this.pendingCraftSeq)
    if(f.openBox&&!this.ui.screen&&!f.me.action&&!f.opened&&(!this.pendingCraftSeq||craftAdvanced))
      this.input({k:'access',key:''})
    if(f.challenge&&this.ready){
      const q=f.actors.find(a=>a.id===f.challenge&&!a.down&&!a.surrendered&&a.side!==f.me.side)
      if(q){this.ui.pointing={x:q.x-f.me.x,z:q.z-f.me.z,id:q.id,name:q.name};this.panel('attack')}
    }
    if(this.batch&&processedInput(last,f,this.batch.pendingSeq)){
      const b=this.batch
      if(f.me.action?.kind==='craft')b.pendingSeq=0
      else if(b.pendingSeq){this.batch=undefined;this.mode()}
      else if(b.held&&this.ui.screen==='make'&&f.craft.some(q=>q.id===b.id&&!q.reason&&q.delivery!=='ground')){
        b.pendingSeq=this.input({k:'craft',id:b.id})
      }else this.panel('')
    }
    if(this.pendingCraftSeq&&craftAdvanced){
      this.pendingCraftSeq=0
      if(f.me.action?.kind==='craft')this.panel('',false,true)
    }
    // The bag pauses world time. Let an accepted timed action run immediately.
    if(this.ui.screen==='bag'&&!last.me.action&&(f.me.action?.kind==='eat'||f.me.action?.kind==='heal'))this.panel('')
    if(this.ui.screen&&helpTabs.includes(this.ui.screen)&&f.me.hit>last.me.hit)this.panel('')
    if(f.chat.at(-1)?.no!==last.chat.at(-1)?.no){
      const q=f.chat.at(-1)
      if(q&&!this.ui.talk&&this.ui.screen&&(q.kind==='alert'||q.kind==='good'))this.toast(q.text,q.kind==='alert')
    }
    if(this.ui.screen==='guest'&&!pickCell(f,this.ui))this.panel('bag')
    this.redraw()
  }
  private loop=(time:number)=>{
    if(!this.locked&&this.current){
      this.poll(time/1000)
      if(this.ui.screen==='specimen')this.specimen.draw(time)
      const wait=this.pref.soft?31:6
      const calm=this.ui.held||this.current.paused||!!this.ui.screen&&!['lamp','stand','box','make'].includes(this.ui.screen)
      if((!calm||this.dirty)&&time-this.lastRender>=wait){
        this.coast.draw(time);this.lastRender=time;this.dirty=false
      }
      this.overlay()
      const hasPoint=!!this.coast.hover
      if(hasPoint!==this.hi){host.classList.toggle('pointed',hasPoint);this.hi=hasPoint}
    }
    if(time-this.shownTime>122){this.music.tick(time,this.current);this.shownTime=time}
    requestAnimationFrame(this.loop)
  }
  private redraw(force=false){
    if(this.locked)return
    const ui=this.ui,f=this.current,r=this.region,name=ui.screen
    show(splash,!f);show(host,!!f);show(heads,!!f&&(!name||name==='make'));show(board,!!name)
    show(chat,ui.talk&&!!f&&!name)
    const fresh=this.lastLayout!==name||force
    this.lastLayout=name
    if(!f){
      patch(startPanel,home(ui,native),fresh)
      show(startPanel,!name)
    }
    if(f){
      const emergencyText=emergency(f,ui)
      show(danger,!!emergencyText)
      if(emergencyText)patch(danger,emergencyText)
      if(!name||name==='make'){
        this.coast.focused=this.target
        patch(heads,hud(ui,f,this.pref,this.choose())+(!ui.talk&&f.me.down===null?quickSlots(f,this.art,name==='make'):'')+
          (f.solo?monitor(f,this.music.lastEffect,ui.monitor,this.pref.reduced,this.pref.mute||!this.pref.fx,this.coast.debugActor(f)):''))
        if(ui.talk){
          const before=el('messages')
          const bottom=!before||before.scrollTop+before.clientHeight>before.scrollHeight-16
          patch(chat,talk(f,ui))
          const after=el('messages')
          if(after&&bottom)after.scrollTop=after.scrollHeight
        }
      }
    }else show(danger,false)
    if(!name){
      if(board.firstChild)patch(board,'')
      return
    }
    board.className='show-'+name
    if(!fresh&&ui.held)return
    let html=''
    if(name==='new')html=ui.solo?soloSetup(ui,castCard(ui)):journey(ui)
    if(name==='log')html=logbook(ui)
    if(name==='settings')html=options(this.pref,native,this.coast.v.gl)
    if(name==='help')html=manual(ui,f)
    if(f&&r){
      if(name==='specimen'&&f.solo)html=this.specimen.panel(f)
      if(name==='pause')html=paused(f,r,native)
      if(name==='death')html=death(f,r,ui)
      if(name==='duty')html=duty(f)
      if(name==='bag')html=packPanel(ui,this.art,f)
      if(name==='make')html=makes(ui,this.art,f,this.batch?.id)
      if(name==='box')html=otherPanel(ui,this.art,f)
      if(name==='guest')html=gift(ui,this.art,f)
      if(name==='lamp')html=lampPanel(ui,this.art,f)
      if(name==='stand')html=stationPanel(ui,this.art,f)
      if(name==='map')html=mapPanel(ui,this.coast,f)
      if(name==='attack')html=boxPanel(head('确定对'+safe(ui.pointing?.name||'非敌对者')+'动手？')+
        '<p>一旦命中，伤者和目击者会记住这件事，可能引发冲突。</p>'+hr+
        btn('attack','确认出手','warn')+btn('back','放下武器','gold'),'regular')
      if(name==='salvage'){
        const site=f.stations.find(q=>q.key===ui.site&&q.built==='camp')
        const name=f.targets.find(q=>q.key===ui.site)?.title||'设施'
        const receipt=site?refunds(site).map(v=>C.items[v.id].name+' ×'+v.n).join('、'):''
        html=boxPanel(head('拆除'+name+'？')+
          '<p>收回：'+(receipt||'没有可回收的材料')+'。</p><p>需要 2 秒。箱内物品将原样落地。若返料放不下或有人在用，就不会拆除。</p>'+hr+
          btn('removeSite','确认拆除','warn',!receipt)+btn('back','保留设施','gold'),'regular')
      }
      if(name==='reset')html=boxPanel(head('拔去最后的树根？')+
        '<p>多得一捆柴。失去自然再生能力，须消耗一根枝条补栽，等两晨恢复。</p>'+hr+
        btn('uproot','连根砍下','warn')+btn('back','保留树根','gold'),'regular')
    }
    patch(board,html,fresh)
    if(name==='new'){
      if(ui.solo)drawPortrait(ui)
      else drawCrew(board)
    }
    if(f?.solo&&name==='specimen')this.specimen.draw(performance.now(),true)
    if(f&&name==='map')this.chart.draw(ui,this.coast,f)
    if(f&&name==='bag')dress(this.coast.rig,f,ui)
  }
  panel(name:Screen,remember=false,keepBox=false){
    if(this.locked)return
    if(this.ui.talk)this.closeTalk(false)
    if(this.batch&&name!=='make')this.batch=undefined
    if(name||this.ui.screen)this.stop(!!name)
    const ui=this.ui,prev=ui.screen
    if((name==='bag'||name==='box')&&name!==prev&&!notice.classList.contains('bad'))show(notice,false)
    if(this.current){
      if(name==='box')this.input({k:'access',key:ui.site})
      else if((prev==='box'||prev==='make')&&name!=='make'&&!keepBox)this.input({k:'access',key:''})
    }
    if(remember)ui.prior=prev
    else if(!name)ui.prior=''
    ui.screen=name
    if(name==='bag'&&prev!=='guest'||name==='box'){
      ui.sel={...ui.sel,area:'bag',index:0,slot:'mainHand'};ui.move=undefined;ui.qty=1
    }
    if(name==='box'){
      const f=this.current!
      const b=pickBox(f,ui)
      if(f.me.pack.dry)ui.sel={area:'self',index:DRY_CARGO,slot:'back'}
      else if(b?.bag.some(Boolean))ui.sel={area:'box',index:b.bag.findIndex(Boolean),slot:'back'}
    }
    if(name==='lamp'){
      const f=this.current!
      ui.pickedSource=false
      ui.feed=!f.hopper?.free&&f.me.pack.dry>0?'self':'box'
      const c=calendar(f.t)
      ui.amount=Math.max(1,Math.ceil((Math.min(c.season.night*HZ,DAY-c.local)-f.fuel)/HZ/P.fuelSec))
    }
    if(name==='help')ui.tab=0
    this.dirty=true
    this.redraw(true);this.mode()
    if(!name)(document.activeElement as HTMLElement)?.blur()
  }
  back(){
    const ui=this.ui
    if(this.locked||ui.busy)return
    if(ui.talk){this.closeTalk();return}
    if(ui.screen==='death')return
    if(ui.screen==='guest'){this.panel('bag');return}
    if(ui.screen==='salvage'){this.panel('stand');return}
    if(['help','settings'].includes(ui.screen)){
      const dest=ui.prior;ui.prior='';this.panel(dest);return
    }
    if(ui.screen)this.panel('')
    else if(this.current)this.panel('pause')
  }
  choose(){return this.current?.targets.find(q=>q.key===this.target)||this.current?.targets[0]}
  switchTarget(direction=1){
    const list=this.current?.targets
    if(!list?.length)return
    const i=list.indexOf(this.choose()!)
    this.target=list[(i+direction+list.length)%list.length].key
    this.redraw()
  }
  interact(key?:string,uproot=false,continuous=false,stem?:number){
    const f=this.current
    if(!f||!this.ready||f.me.down!==null)return
    const q=key?f.targets.find(a=>a.key===key):this.choose()
    if(!q){this.toast((f.solo?'靠近地物':'靠近地物或同伴')+'后再按 '+this.ui.actionKey+'。');return}
    if(!q.allowed){this.toast(q.sub,true);return}
    if(q.type==='npc'){this.openTalk(q.title+'，',q.title);return}
    if(uproot&&f.resources.some(n=>n.key===q.key&&n.item==='brush'&&n.count===1)){
      this.ui.site=q.key;this.panel('reset');return
    }
    this.stop()
    if(continuous&&q.verb==='pluck'||q.verb==='rescue')this.hold(continuous?'KeyE':'ui',true)
    this.input({k:'use',verb:q.verb,key:q.key,idx:stem})
  }
  openTarget(key:string){
    if(this.ui.held||this.ui.talk)return
    const actor=this.current?.actors.find(q=>q.id===key)
    if(actor){this.openTalk(actor.name+'，',actor.name);return}
    this.ui.site=key
    if(key==='lamp')this.panel('lamp')
    else if(key==='camp')this.panel('box')
    else this.panel('stand')
  }
  openTalk(text?:string,who?:string){
    if(this.current?.solo)return
    if(!this.current||this.current.diedAt!==null||this.locked)return
    this.stop()
    const ui=this.ui
    ui.screen='';ui.more=false
    ui.talk=true;this.coast.chat=true
    if(who)ui.recipient=who
    if(text!==undefined)ui.draft=text
    this.mode()
    patch(chat,'',true)
    this.redraw(true)
    const input=el<HTMLInputElement>('say')
    input.value=ui.draft;input.focus();input.setSelectionRange(input.value.length,input.value.length)
    const log=el('messages')
    if(log)log.scrollTop=log.scrollHeight
  }
  closeTalk(redraw=true){
    if(!this.ui.talk)return
    this.composing=false;this.ui.talk=false;this.coast.chat=false
    this.ui.draft='';patch(chat,'');show(chat,false)
    if(redraw){this.redraw(true);this.mode()}
  }
  write(s:string){
    const input=el<HTMLInputElement>('say')
    if(!input)return
    input.value=this.ui.draft=s
    input.focus();input.setSelectionRange(s.length,s.length)
  }
  speak(){
    const input=el<HTMLInputElement>('say')
    if(!input||this.composing)return
    const raw=input.value.trim()
    if(!raw){input.focus();return}
    const named=fName(raw,this.current!)
    const who=named||this.ui.recipient
    if(who&&!this.current!.visible.includes(who)&&!named&&!/^(全体|大家|求救|确认)/.test(raw)){this.toast('对方听不到，草稿已保留。',true);return}
    const text=!named&&who&&!/^(全体|大家|求救|确认|所有人|大伙|救命)/.test(raw)?who+'，'+raw:raw
    if(text.length>120){this.toast('加上称呼后超过 120 字。',true);return}
    if(named)this.ui.recipient=named
    this.input({k:'chat',text});if(!named||this.current!.visible.includes(named))this.write('')
    el('messages').scrollTop=el('messages').scrollHeight
    this.music.tap()
  }
  attack(x:number,z:number,confirmed=''){this.input({k:'attack',x,z,confirm:confirmed})}
  applyPreferences(){
    const p=this.pref
    this.ui.classic=p.classic
    document.body.classList.toggle('large',p.large)
    document.body.classList.toggle('reduce',p.reduced)
    if(!__PAGE_SESSION__&&!window.foamPreview)try{localStorage.setItem(this.stamp,JSON.stringify(p))}catch{}
    this.music.refresh()
  }


  private hold(key:string,down:boolean){
    const had=this.holds.size>0
    if(down)this.holds.add(key)
    else this.holds.delete(key)
    if(had!==!!this.holds.size)this.input({k:'hold',value:!had})
  }
  private stop(send=true){
    if(send&&this.current){
      if(this.holds.size)this.input({k:'hold',value:false})
      this.input({k:'stop'})
      if(this.current.preview)this.input({k:'unplan'})
    }
    this.holds.clear();this.active.clear();this.retry.clear()
    this.pointer=this.mapDrag=undefined
    this.lastSteer=this.craftConfirm=''
    this.mapScreen=this.escapeScreen=undefined;this.craftOpen=undefined
    this.coast.ghost=undefined
    this.mods={altKey:false,ctrlKey:false,shiftKey:false}
    this.menuPress=false
    show(hint,false);show(cursorItem,false)
  }
  private axes(){
    const on=(a:string,b:string)=>Number(this.active.has(a)||this.active.has(b))
    return at(on('KeyD','ArrowRight')-on('KeyA','ArrowLeft'),on('KeyS','ArrowDown')-on('KeyW','ArrowUp'))
  }
  private direct(){
    const {x,z}=this.axes()
    return !!(x||z)
  }
  private steer(x:number,z:number,sprint:boolean,force=false){
    const v=this.lastSteer,angle=Math.atan2(z,x)
    const stamp=(x||z?Math.round(angle*380)+'/'+sprint:'stop')
    if(force||stamp!==v){
      this.input({k:'move',x,z,sprint})
      this.lastSteer=stamp
    }
  }
  private move(){
    if(!this.ready||this.pointer?.drag)return
    const p=this.axes(),d=this.coast.v.angle.move(p.x,p.z)
    this.steer(d.x,d.z,this.active.has('ShiftLeft')||this.active.has('ShiftRight'),true)
  }
  private viewport(){
    const {ratio,heading,distance}=this.coast.v
    this.send({k:'viewport',ratio,heading,distance})
    this.dirty=true
  }
  private turn(step:number){
    const v=this.coast.v
    v.configure(v.heading+step,v.distance)
    this.viewport()
    if(this.ready&&this.direct())this.move()
    if(this.ui.screen==='map'&&this.current)this.chart.draw(this.ui,this.coast,this.current)
    if(this.ready&&this.current?.solo)this.redraw()
  }
  private magnify(delta:number){
    const v=this.coast.v
    v.configure(v.heading,clamp(v.distance+delta,15,this.cave?35:50))
    this.viewport()
  }
  private endPointer(){
    const p=this.pointer
    this.pointer=undefined
    if(!p)return
    this.hold('mouse',false)
    if(p.drag){
      if(this.direct())this.move()
      else{this.input({k:'stop'});this.lastSteer=''}
    }
  }
  private pointAt(){
    const v=this.coast.v,q=this.coast.pointer,p=v.world(q.x,q.z)
    const hit=this.coast.targetAt(q.x,q.z),f=this.current!
    const site=spot(f,p),ground=this.coast.ground(p)
    return {p,hit,site,ground,...pick(f,p,hit,this.mods,ground,!!site?.valid)}
  }
  private execute(choice:Choice){
    const f=this.current!
    const a=choice.action
    switch(a.k){
      case 'info':this.input({k:'stop'});this.toast(a.key||'',false,2.5);return
      case 'warning':this.toast(a.key||choice.label,true,1.75);return
      case 'salvage':
        if(!f.targets.some(q=>q.key===a.key&&q.allowed)){this.toast('请走近设施再拆除。');return}
        this.ui.site=a.key!;this.panel('salvage');return
      case 'recall':this.recall();return
      case 'commit':this.place();return
      case 'cancelPlan':this.input({k:'unplan'});return
      case 'walkTo':
        this.coast.clicked={x:a.x,z:a.z,first:f.t}
        this.input(a);return
      case 'attack':case 'point':
        if(choice.mode==='work'||choice.mode==='rescue')this.hold('mouse',true)
        this.input(a);return
    }
  }
  private place(){
    const site=this.pointAt().site
    if(!site?.valid){this.toast('请选择可建造的绿色位置。',true,1.5);return}
    const {id,x,z}=site
    this.input({k:'place',id,x,z,rotation:this.rotation,tx:this.current?.preview?.tx})
  }
  private recall(){
    const p=this.current?.me.pack
    if(p?.cursor)this.input({k:'tile',area:'bag',op:'return',idx:0,selfRev:p.rev,cursor:p.cursor.uid})
  }
  private tile(code:string,button:number,digit=false){
    const f=this.current,ui=this.ui
    if(!f||ui.talk||ui.busy||ui.held||digit&&f.preview||f.me.down!==null||ui.screen&&ui.screen!=='bag'&&ui.screen!=='box')return false
    const t=tileAt(f,ui,code,this.mods,button,digit)
    if(!t)return false
    const {data,inspect,title,n,detail}=t
    if(ui.move!==undefined&&button===0&&data.area==='bag'){this.dispatch('bag:'+data.idx);return true}
    if(ui.screen){
      ui.sel={area:data.area,index:data.idx,slot:data.slot||'mainHand'}
      ui.qty=1;ui.move=undefined
      this.redraw()
    }
    if(inspect){this.toast(title+(n?' ×'+n:'')+(detail?' · '+detail:''),false,2.5);return true}
    if(data.op==='trade'&&!data.key){this.toast('先打开身边的容器，再按 Shift 转移。');return true}
    if(data.op==='use'&&!n&&!data.cursor)return true
    if(stillBusy(f)){this.toast('手头动作尚未完成。',true,1.25);return true}
    this.input(data);return true
  }
  private recipeStep(key:string){
    if(this.ui.screen!=='make'||this.batch)return
    const ui=this.ui,cur=chosenRecipes(ui,this.current!)
    if(['KeyW','KeyS','ArrowUp','ArrowDown'].includes(key)){
      const n=categories.length,step=key==='KeyW'||key==='ArrowUp'?-1:1
      this.dispatch('filter:'+((ui.category+step+n)%n))
    }else if(cur.length){
      const step=key==='KeyA'||key==='ArrowLeft'?-1:1
      const j=Math.max(0,cur.findIndex(q=>q.id===ui.recipe))
      this.dispatch('recipe:'+cur[(j+step+cur.length)%cur.length].id)
    }
    el('recipes')?.querySelector('.on')?.scrollIntoView({block:'nearest'})
  }
  private make(id?:Recipe,mouse=false){
    if(this.ui.screen!=='make'||this.batch)return
    const cur=chosenRecipes(this.ui,this.current!),r=cur.find(q=>q.id===(id??this.ui.recipe))??cur[0]
    if(!r)return
    if(r.reason){this.toast(r.reason,true);return}
    if(mouse&&!building(r.id)){
      this.mode()
      const pendingSeq=this.input({k:'craft',id:r.id})
      if(pendingSeq)this.batch={id:r.id,at:now(),held:false,pendingSeq}
      return
    }
    this.dispatch('makeBatch:'+r.id)
  }
  private seek(mode:'action'|'attack',repeat=false){
    const f=this.current!
    if(f.preview){
      if(mode==='action'&&!repeat)this.place()
      return
    }
    if(repeat&&(stillBusy(f)||f.pursuit||mode==='attack'&&(this.direct()||f.me.recovery>f.t)))return
    this.input({k:'seek',mode,force:mode==='attack'&&this.mods.ctrlKey,repeat})
  }
  private poll(t:number){
    const dt=clamp(t-this.lastPoll,0,.1)
    this.lastPoll=t
    const f=this.current!,screen=this.ui.screen
    if(screen==='map'&&this.direct()){
      const v=this.axes(),k=controls.mapSpeed*dt/Math.hypot(v.x,v.z)
      this.chart.pan(v.x*k,v.z*k);this.chart.draw(this.ui,this.coast,f)
    }
    if(screen==='make'){
      // The panel closes before work ends. Keep the open drawer authorized through the last contact.
      if(this.batch&&!this.batch.held&&t-this.batch.at>=controls.craftLatch)this.panel('',false,true)
      for(const [code,next] of this.retry)if(t>=next&&moveKeys.includes(code)){
        this.recipeStep(code);this.retry.set(code,t+controls.craftRepeat)
      }
    }
    if(!this.ready||f.me.down!==null)return
    const inside=this.coast.island?.land.get(f.me.x,f.me.z)===Tile.Gallery
    if(inside!==this.cave){this.cave=inside;this.magnify((inside?25:30)-this.coast.v.distance)}
    const p=this.pointer
    if(p){
      const info=this.pointAt()
      const action=p.poll(t,f,info.p,p.button===0?info.left:info.right)
      if(action==='end')this.endPointer()
      else if(action?.k==='move')this.steer(action.x,action.z,this.mods.shiftKey)
      else if(action)this.input(action)
    }
    for(const [code,next] of this.retry)if(t>next){
      if(['KeyZ','KeyC','KeyQ','KeyE'].includes(code)){
        this.turn(code==='KeyZ'||code==='KeyQ'?-1:1);this.retry.set(code,t+controls.turn)
      }else{
        if(!p?.drag&&!(code==='KeyF'&&this.retry.has('Space')))this.seek(code==='Space'?'action':'attack',true)
        this.retry.set(code,t+controls.repeat)
      }
    }
  }

  private overlay(){
    const f=this.current!,ui=this.ui,p=f.me.pack,q=this.mouse
    const drawer=!ui.talk&&['','bag','box','make'].includes(ui.screen)&&f.me.down===null&&!ui.busy
    const cursor=p.cursor,visible=!!(drawer&&cursor&&q.x>=0)
    show(cursorItem,visible)
    if(cursor&&visible){
      patch(cursorItem,icon(this.art,cursor.id)+'<b>'+cursor.n+'</b>')
      cursorItem.style.left=clamp(q.x+13,0,innerWidth-54)+'px'
      cursorItem.style.top=clamp(q.z+14,0,innerHeight-54)+'px'
    }
    let message=''
    const old=this.coast.ghost
    this.coast.ghost=undefined
    if(q.x>=0&&!this.over?.isConnected){
      this.over=document.elementFromPoint(q.x,q.z)??undefined
      if(this.over&&host.contains(this.over)){
        const r=host.getBoundingClientRect()
        this.coast.pointer=at(q.x-r.x,q.z-r.y)
      }
    }
    const button=this.over?.closest<HTMLButtonElement>('button[data-act]')
    const code=button?.dataset.act||''
    const tile=drawer&&code?tileAt(f,ui,code,this.mods,0):undefined
    if(tile&&(tile.n||cursor)){
      const {title,n,inspect,data}=tile
      const label=inspect?'查看':data.op==='trade'?this.mods.ctrlKey?'转移半叠':'转移':
        cursor?this.mods.ctrlKey?'放 1 件':'放入或交换':this.mods.ctrlKey&&n>1?'拿半叠':'拿起'
      const right=this.mods.shiftKey?this.mods.ctrlKey?'放下 1 件':'放下整叠':cursor?'组合使用':data.area==='gear'?'卸下':'使用'
      message=safe(title)+(n?' ×'+n:'')+'　<kbd>左</kbd> '+label+'　<kbd>右</kbd> '+right
    }else if(drawer&&this.ready&&this.over&&host.contains(this.over)){
      const {p,hit,site,ground,left,right}=this.pointAt()
      if(site)this.coast.ghost={...site,rotation:this.rotation}
      else if(cursor?.id==='tinder'&&!hit)this.coast.ghost={...p,id:'tinder',valid:ground&&clearForTorch(p,f.stations,f.drops),rotation:0}
      if(!site&&!this.pointer?.drag&&(hit||cursor||this.mods.ctrlKey)){
        message=[left?'<kbd>左</kbd> '+safe(left.label):'',right?'<kbd>右</kbd> '+safe(right.label):''].filter(Boolean).join('　')
      }
    }
    const g=this.coast.ghost
    if(g?.id!==old?.id||g?.x!==old?.x||g?.z!==old?.z||g?.valid!==old?.valid||g?.rotation!==old?.rotation)this.dirty=true
    if(f.preview){
      const status=el('siteStatus')
      if(status){
        const label=(g?.valid?'放置 ':g?'此处不可放置 ':'选择位置 · ')+C.items[f.preview.id].name+'　'+(45*this.rotation)+'°'
        if(status.textContent!==label)status.textContent=label
        status.classList.toggle('coral',!!g&&!g.valid)
      }
    }
    show(hint,!!message)
    if(message){
      patch(hint,message)
      const x=q.x+(visible?68:18),y=q.z+18
      hint.style.left=Math.max(5,x+hint.offsetWidth>innerWidth-6?q.x-hint.offsetWidth-18:x)+'px'
      hint.style.top=Math.max(5,y+hint.offsetHeight>innerHeight-5?q.z-hint.offsetHeight-15:y)+'px'
    }
  }
  private remember(e:PointerEvent){
    this.over=e.target as Element
    this.mouse=at(e.clientX,e.clientY)
    this.modifiers(e)
    const rect=host.getBoundingClientRect()
    this.coast.pointer=host.contains(this.over)?at(e.clientX-rect.x,e.clientY-rect.y):at(-1e4,-1e4)
  }
  private modifiers(e:Modifiers){
    this.mods={altKey:e.altKey,ctrlKey:e.ctrlKey,shiftKey:e.shiftKey}
  }
  private press=(e:PointerEvent)=>{
    if(!this.ready||!this.current||this.current.me.down!==null||e.button!==0&&e.button!==2)return
    e.preventDefault()
    this.endPointer()
    const info=this.pointAt(),choice=e.button===0?info.left:info.right
    if(!choice)return
    if(choice.mode)this.pointer=new HeldPointer(e.pointerId,e.button,choice,now(),this.current.t)
    this.execute(choice)
  }
  private wheel=(e:WheelEvent)=>{
    const t=e.target as Element,screen=this.ui.screen
    if(!e.deltaY)return
    if(screen==='map'&&t.id==='chart'){
      e.preventDefault()
      if(now()-this.lastZoom<=controls.mapStep)return
      const box=t.getBoundingClientRect()
      this.chart.zoom(e.deltaY,e.clientX-box.left-box.width/2,e.clientY-box.top-box.height/2)
      this.chart.draw(this.ui,this.coast,this.current!);this.lastZoom=now();return
    }
    if(screen==='make'&&t.closest('.recipes')){
      e.preventDefault();this.recipeStep(e.deltaY>0?'KeyD':'KeyA');return
    }
    if(screen==='make'&&t.closest('.categories')){
      e.preventDefault();this.recipeStep(e.deltaY>0?'KeyS':'KeyW');return
    }
    if(!this.ready||!host.contains(t))return
    e.preventDefault()
    if(now()-this.lastZoom<=controls.zoom)return
    this.magnify(e.deltaY>0?4:-4);this.lastZoom=now()
  }
  private pointerDown=(e:PointerEvent)=>{
    this.music.unlock()
    if(e.button!==0&&e.button!==2)return
    this.remember(e)
    const target=e.target as Element
    if(this.ui.screen==='make'&&!target.closest('.forge')){
      this.panel('',false,true)
      if(host.contains(target))return
    }
    if(host.contains(target))return
    this.endPointer()
    const button=target.closest<HTMLButtonElement>('button[data-act]')
    const code=button?.dataset.act
    if(this.ui.screen==='map'&&target instanceof HTMLCanvasElement&&target.id==='chart'&&e.button===0){
      this.suppressPin=false
      this.mapDrag={id:e.pointerId,x:e.clientX,y:e.clientY,dragging:false}
      target.setPointerCapture(e.pointerId)
      return
    }
    if(this.current?.preview&&this.ready){
      if(e.button===0)this.input({k:'unplan'})
      else return
    }
    if(code&&/^(makeBatch|recipe):/.test(code)&&e.button===0&&this.ui.screen==='make'){
      this.menuPress=true
      if(this.batch&&code.split(':')[1]===this.batch.id&&now()-this.batch.at<controls.craftLatch){
        this.menuPress=false;this.batch.held=true;this.toast('按住连续制作，松开后完成当前批次。',false,1.5)
      }
      return
    }
    if(!button||button.disabled||!code)return
    if(this.tile(code,e.button)){
      e.preventDefault()
      if(this.mods.altKey)this.music.tap(true)
      return
    }
    if(e.button===0&&code.startsWith('use:')&&this.choose()?.verb==='rescue'){
      button.setPointerCapture(e.pointerId)
      this.interact(this.choose()?.key)
    }
  }
  private pointerMove=(e:PointerEvent)=>{
    this.remember(e)
    const drag=this.mapDrag
    if(drag&&e.pointerId===drag.id&&this.ui.screen==='map'){
      const x=drag.x-e.clientX,y=drag.y-e.clientY
      if(!drag.dragging&&Math.hypot(x,y)<4)return
      drag.dragging=this.suppressPin=true
      this.chart.pan(x*.25,y*.25);drag.x=e.clientX;drag.y=e.clientY
      this.chart.draw(this.ui,this.coast,this.current!);return
    }
    if(this.pointer&&(!host.contains(this.over!)||!(e.buttons&(this.pointer.button===0?1:2))))this.endPointer()
    const code=this.over?.closest<HTMLButtonElement>('button[data-act]')?.dataset.act
    if(!this.batch&&!e.buttons&&this.ui.screen==='make'&&this.craftOpen===undefined&&host.contains(this.over!)&&e.clientX>Math.max(innerWidth*.38,(board.querySelector('.forge')?.getBoundingClientRect().right??0)+20)){
      this.panel('');return
    }
    if(!this.batch&&!e.buttons&&code?.startsWith('recipe:')&&this.ui.screen==='make'&&code!=='recipe:'+this.ui.recipe)this.dispatch(code)
  }
  private pointerUp=(e:PointerEvent)=>{
    if(e.pointerId===this.pointer?.id&&(e.type==='pointercancel'||e.button===this.pointer.button))this.endPointer()
    if(this.mapDrag?.id===e.pointerId)this.mapDrag=undefined
    if(e.type==='pointercancel'||e.button===0){
      this.hold('ui',false)
      if(this.batch)this.batch.held=false
      if(e.type==='pointercancel')this.menuPress=false
    }
  }

  private blur(){
    this.music.focus(false)
    this.stop()
    if(!this.current||this.ui.busy||this.locked)return
    if(!this.ui.held)this.panel('pause')
    this.mode(true)
  }
  private fullscreen(){
    if(native)this.send({k:'fullscreen'})
    else if(document.fullscreenElement)document.exitFullscreen().catch(()=>{})
    else document.documentElement.requestFullscreen().catch(()=>this.toast('预览窗口不允许全屏。'))
  }
  private dispatch(value:string){
    const i=value.indexOf(':')
    const cmd=i<0?value:value.slice(0,i),arg=i<0?'':value.slice(i+1)
    const f=this.current,ui=this.ui
    if(cmd==='exit'){
      if(native){this.music.focus(false);this.send({k:'exit'})}
      return
    }
    if(cmd==='reload'){location.reload();return}
    if(this.locked||ui.busy)return
    switch(cmd){
      case 'workspace':
        if(!f&&!ui.screen){
          this.configureSolo=arg==='solo'
          this.load(this.configureSolo?'打开单人测试档…':'返回正常旅程…')
          this.send({k:'workspace',solo:this.configureSolo})
        }
        return
      case 'survivor':{
        const selected=identity(arg)
        if(!f&&!ui.solo&&ui.screen==='new'&&selected){
          ui.playerActor=selected.id
          this.redraw()
        }
        return
      }
      case 'cast':
        if(!f&&ui.solo&&ui.screen==='new'){
          const index=soloCast.findIndex(x=>x.id===ui.soloActor)
          ui.soloActor=soloCast[(index+(arg==='next'?1:-1)+soloCast.length)%soloCast.length].id
          this.redraw(true)
        }
        return
      case 'monitor':
        if(f?.solo&&!ui.screen){ui.monitor=!ui.monitor;this.redraw()}
        return
      case 'specimen':
        if(f?.solo&&!ui.screen){
          this.specimen.enter(f,this.pref.reduced,this.coast.debugActor(f))
          this.panel('specimen')
        }else if(ui.screen==='specimen')this.back()
        return
      case 'view':
        if(f?.solo&&ui.screen==='specimen'){this.specimen.control(arg);this.redraw(true)}
        return
      case 'audition':
        if(f?.solo&&ui.screen==='specimen'&&!this.music.cue(this.specimen.effect))
          this.toast('音效已关闭或设备未就绪。请检查声音设置。')
        return
      case 'back':this.back();return
      case 'new':case 'log':case 'duty':case 'pause':case 'guest':case 'map':
        this.panel(cmd);return
      case 'settings':case 'help':
        this.panel(cmd,true);return
      case 'page':
        ui.tab=Number(arg);this.redraw(true);return
      case 'sample':
        if(f&&isKey(C.intents,arg))this.openTalk(exampleFor(f.me.base,arg))
        return
      case 'size':case 'tutorial':
        if(cmd==='size'&&isKey(C.sizes,arg))ui.size=arg
        if(cmd==='tutorial')ui.teaching=arg==='yes'
        this.redraw();return
      case 'embark':{
        const seed=(el<HTMLInputElement>('seed')?.value||ui.seed).trim()||(ui.teaching?'FOG-01':'')
        if(seed&&!/^[a-zA-Z0-9 _\-\u3400-\u9fff]{1,40}$/.test(seed)){
          this.toast('种子请用中英文、数字、空格或短横线。',true)
          return
        }
        this.load('展开海图，清点行囊…')
        this.send({k:'enter',init:{size:ui.size,seed,tutorial:ui.teaching,...(ui.solo?{soloActor:ui.soloActor}:{playerActor:ui.playerActor})}})
        return
      }
      case 'resume':this.load('沿着旧脚印回到营地…');this.send({k:'resume',branch:arg||undefined});return
      case 'retry':this.load('带着同一张海图重新出发…');this.send({k:'retry',branch:arg||undefined});return
      case 'menu':this.load('收好手札…');this.send({k:'menu'});return
      case 'save':this.send({k:'save'});return
      case 'fullscreen':this.fullscreen();return
      case 'opt':
        if(isKey(defaults,arg)&&arg!=='music'&&arg!=='fx'){
          this.pref[arg]=!this.pref[arg]
          this.applyPreferences()
          if(arg==='soft'){
            this.coast.switchRenderer()
            this.dirty=true
          }
          this.music.unlock()
          this.redraw(true)
        }
        return
    }
    if(!f)return
    switch(cmd){
      case 'control':this.input({k:'control'});return
      case 'autopilot':
        if(isKey(policies,arg)){
          this.panel('')
          this.input({k:'control',policy:arg,enabled:true})
        }
        return
      case 'manual':this.panel('');this.input({k:'control',enabled:false});return
      case 'pocket':{
        if(!this.ready||!f||f.me.down!==null)return
        const idx=Number(arg),stack=f.me.pack.bag[idx],p=pocket(f,idx)
        if(!stack||p.label==='变质'){this.toast(p.title);return}
        if(!p.verb){this.panel('bag');ui.sel={...ui.sel,area:'bag',index:idx};this.redraw();return}
        this.input({k:'use',key:f.me.id,verb:p.verb,idx,uid:stack.uid,selfRev:f.me.pack.rev})
        return
      }
      case 'chat':this.openTalk();return
      case 'mayday':this.openTalk('全体，快救我！');return
      case 'who':{
        const prior=el<HTMLInputElement>('say').value.replace(/^(大家|全体|大伙|所有人)[，,]?/,'')
        const from=fName(prior,f)
        ui.recipient=arg;this.redraw();this.write(arg+'，'+(from?prior.replace(from,'').replace(/^[，,]/,''):prior));return
      }
      case 'write':this.write(arg);return
      case 'speak':this.speak();return
      case 'more':ui.more=!ui.more;this.redraw();el('say')?.focus();return
      case 'switch':this.switchTarget();return
      case 'use':this.interact(arg);return
      case 'stop':this.stop();this.input({k:'cancel'});return
      case 'lamp':this.panel('lamp');return
      case 'feed':ui.pickedSource=true;ui.feed=arg==='box'?'box':'self';break
      case 'less':case 'morewood':
        ui.amount=clamp(quote(f,ui).n+(cmd==='less'?-1:1),1,8);break
      case 'ignite':{
        const {n}=quote(f,ui)
        if(!ui.pickedSource){this.toast('请选择营箱或背架，再确认添柴。',true);return}
        if(!n||!f.hopper)return
        this.input({k:'use',key:'lamp',verb:'fuel',source:ui.feed,n,rev:f.hopper.rev,selfRev:f.me.pack.rev})
        return
      }
      case 'attack':{
        const p=ui.pointing
        this.panel('');if(p)this.input({k:'point',verb:'attack',key:p.id,confirm:p.id});return
      }
      case 'uproot':
        this.panel('');this.input({k:'use',verb:'pluck',key:ui.site,n:2});return
      case 'salvage':this.panel('salvage');return
      case 'removeSite':
        if(ui.screen==='salvage'){
          this.panel('');this.input({k:'use',key:ui.site,verb:'salvage',selfRev:f.me.pack.rev})
        }
        return
      case 'serve':case 'cook':
        this.input({k:'use',key:cmd==='serve'?'kettle-'+ui.site:ui.site,verb:cmd,selfRev:f.me.pack.rev});return
      case 'water':
        this.input({k:'use',key:ui.site,verb:'water',selfRev:f.me.pack.rev});return
      case 'hang':case 'collect':case 'repair':{
        this.input({k:'use',key:ui.site,verb:cmd,idx:Number(arg)})
        if(cmd==='repair')this.panel('')
        return
      }
      case 'box':
        if(!/^\d+$/.test(arg)){
          ui.site=arg;this.panel('box');return
        }
        break
      case 'bag':
        if(!arg){this.panel('bag');return}
        if(ui.move!==undefined){
          const src=ui.move
          this.input({k:'use',key:f.me.id,verb:'swap',idx:src,to:Number(arg),selfRev:f.me.pack.rev,uid:f.me.pack.bag[src]?.uid})
          ui.move=undefined
        }
        break
      case 'self':case 'gear':break
      case 'move':ui.move=ui.sel.index;break
      case 'cancelMove':ui.move=undefined;break
      case 'plus':case 'minus':case 'all':{
        const n=pickCell(f,ui)?.n||1
        ui.qty=cmd==='all'?n:clamp(Math.min(n,ui.qty)+(cmd==='minus'?-1:1),1,n)
        break
      }
      case 'give':case 'treat':
        this.input(actionFor(f,ui,cmd==='give'?'give':'aid',arg));return
      case 'item':
        this.input(actionFor(f,ui,arg as Verb));return
      case 'drawer':
        if(!f)return
        ui.category=Number(arg);ui.recipe=chosenRecipes(ui,f)[0]?.id??ui.recipe
        this.panel('make');return
      case 'material':
        if(!isKey(C.recipes,arg)){
          if(!isKey(C.items,arg))return
          const pin=materialSite(f,arg)
          if(!pin){this.toast('附近暂时找不到这种材料。');return}
          this.coast.pin=pin;this.panel('')
          this.toast('已标记 '+pin.name+' · '+Math.ceil(Math.hypot(f.me.x-pin.x,f.me.z-pin.z))+' 米')
          return
        }
        ui.category=0;ui.recipe=arg;this.redraw()
        el('recipes')?.querySelector('.on')?.scrollIntoView({block:'nearest'});return
      case 'make':this.panel('make');return
      case 'bench':
        if(isKey(C.recipes,arg)){ui.recipe=arg;ui.category=0;this.panel('make')}
        el('recipes')?.querySelector('.on')?.scrollIntoView({block:'nearest'});return
      case 'filter':ui.category=Number(arg);ui.recipe=chosenRecipes(ui,f)[0]?.id||ui.recipe;break
      case 'recipe':
        if(isKey(C.recipes,arg))ui.recipe=arg
        break
      case 'makeBatch':
        if(isKey(C.recipes,arg)&&!this.pendingCraftSeq){
          this.panel('',false,true)
          if(building(arg)){
            this.rotation=0
            this.input({k:'prepare',id:arg})
            this.input({k:'access',key:''})
          }else{
            this.pendingCraftSeq=this.input({k:'craft',id:arg})
          }
        }
        return
      case 'turn':this.turn(arg==='left'?-1:1);return
      case 'recenter':this.chart.reset();this.turn(-this.coast.v.heading);return
      case 'near':case 'overview':case 'survey':this.chart.reset();ui.zoom=cmd==='survey'?2:Number(cmd==='overview');break
      case 'clue':{
        if(ui.zoom!==2||!this.region||f.me.mist>=P.mapFade)break
        const p=survey(this.region,f).find(a=>a.id===arg&&a.rough)
        if(p){
          this.coast.pin={...p}
          this.toast('循旧图寻找 · '+p.name+'，在周围 10 米内找找。')
        }
        break
      }
      case 'pin':{
        const a=this.region?.marks.find(q=>q.id===arg)
        if(a&&f.known.includes(a.id)){
          this.coast.pin={x:a.x,z:a.z,name:a.name}
          this.toast('已标记 · '+a.name)
        }
        break
      }
      case 'unpin':this.coast.pin=undefined;break
    }
    if(cmd==='gear'||cmd==='bag'||cmd==='self'||cmd==='box'){
      ui.qty=1;ui.move=undefined
      ui.sel={area:cmd,index:cmd==='gear'?-1:Number(arg),slot:cmd==='gear'?arg as Slot:'mainHand'}
    }
    this.redraw()
    if(cmd==='filter'||cmd==='recipe'){
      const r=el('recipes')
      if(cmd==='filter'&&r)r.scrollTop=0
      const pane=board.querySelector('.formula')
      if(pane)pane.scrollTop=0
    }
  }
  private navigate(code:string){
    if(!code.startsWith('Arrow'))return false
    const root=this.ui.screen?board:startPanel
    const choices=[...root.querySelectorAll<HTMLButtonElement>('button[data-act]:enabled')].filter(b=>b.getClientRects().length)
    if(!choices.length)return false
    const current=choices.indexOf(document.activeElement as HTMLButtonElement)
    const next=code==='ArrowLeft'||code==='ArrowUp'?-1:1
    choices[current<0?(next>0?0:choices.length-1):(current+next+choices.length)%choices.length].focus()
    return true
  }
  private mapKey(k:string){return k==='KeyM'||this.pref.classic&&k==='Tab'}
  private craftKey(k:string){return k==='KeyB'||k==='CapsLock'}
  private key=(e:KeyboardEvent)=>{
    this.modifiers(e)
    if(this.composing||e.isComposing||e.keyCode===229||e.metaKey)return
    this.music.unlock()
    const k=e.code,ui=this.ui,text=e.target instanceof HTMLInputElement
    const enter=k==='Enter'||k==='NumpadEnter'||e.key==='Enter'
    const esc=k==='Escape'||e.key==='Escape'
    const consume=()=>{e.preventDefault();e.stopPropagation()}
    if(ui.busy||this.locked)return
    if((enter||esc)&&performance.now()-this.compositionEnd<40){consume();return}
    if(esc){
      consume()
      if(!e.repeat){
        if(this.ready&&this.current?.preview)this.input({k:'unplan'})
        else this.escapeScreen=ui.screen
      }
      return
    }
    if(k==='F11'){consume();if(!e.repeat)this.fullscreen();return}
    if(this.current?.solo&&(k==='F2'||k==='F3')){
      consume();if(!e.repeat)this.dispatch(k==='F2'?'monitor':'specimen')
      return
    }
    if(ui.talk){
      if(enter){consume();if(!e.repeat)this.speak()}
      return
    }
    if(text){
      if(enter&&ui.screen==='new'){consume();if(!e.repeat)this.dispatch('embark')}
      return
    }
    if(e.target instanceof HTMLSelectElement||e.altKey)return
    if(!this.current&&ui.screen==='new'&&!ui.solo&&!e.ctrlKey){
      const digit=/^(?:Digit|Numpad)([1-9])$/.exec(k)
      const arrow=k==='ArrowLeft'?-1:k==='ArrowRight'?1:0
      const onCard=e.target instanceof HTMLElement?e.target.closest('.survivor'):null
      if(enter&&onCard?.getAttribute('aria-pressed')==='true'){
        consume();if(!e.repeat)this.dispatch('embark')
        return
      }
      const index=soloCast.findIndex(who=>who.id===ui.playerActor)
      const choice=digit?soloCast[Number(digit[1])-1]:arrow&&(onCard||!(e.target instanceof HTMLButtonElement))?
        soloCast[(index+arrow+soloCast.length)%soloCast.length]:undefined
      if(choice){
        consume()
        if(!e.repeat){
          this.dispatch('survivor:'+choice.id)
          board.querySelector<HTMLButtonElement>('.survivor[aria-pressed="true"]')?.focus()
        }
        return
      }
    }
    if(ui.screen==='specimen'&&(k==='ArrowLeft'||k==='ArrowRight'||k==='Space')){
      consume()
      if(k!=='Space'||!e.repeat)this.dispatch(k==='Space'?'view:play':k==='ArrowLeft'?'view:prev':'view:next')
      return
    }
    const button=e.target instanceof HTMLButtonElement&&e.target.matches(':focus-visible')
    if(button&&ui.screen!=='make'&&(enter||ui.screen&&k==='Space'))return
    if(!this.current){
      if(enter&&!e.repeat&&(!ui.screen||ui.screen==='new')){
        consume();this.dispatch(ui.screen==='new'?'embark':ui.user.ready?'resume':ui.user.dawn?'retry':'new')
      }else if(k==='F1'){consume();if(!e.repeat&&!ui.screen)this.dispatch('help')}
      else if(this.navigate(k))consume()
      return
    }
    const f=this.current
    if(k==='F1'){
      consume();if(e.repeat)return
      if(ui.screen==='help')this.back()
      else if(!ui.screen||ui.screen==='pause')this.dispatch('help')
      return
    }
    if(ui.screen==='death'||ui.held){
      if(this.navigate(k))consume()
      return
    }
    if(f.me.down!==null){
      if(enter&&!e.repeat){consume();this.openTalk('全体，快救我！')}
      return
    }
    if(!e.ctrlKey&&this.mapKey(k)){
      consume();if(!e.repeat)this.mapScreen=ui.screen
      return
    }
    if(!e.ctrlKey&&(k==='Tab'||k==='KeyI')){
      consume()
      if(!e.repeat){if(ui.screen==='bag')this.back();else this.panel('bag')}
      return
    }
    if(!e.ctrlKey&&this.craftKey(k)){
      consume()
      if(!e.repeat){
        if(ui.screen==='make')this.back()
        else{this.panel('make');this.craftOpen=now()}
      }
      return
    }
    if(ui.screen==='map'){
      if(moveKeys.includes(k)){consume();if(!e.repeat)this.active.add(k)}
      if(k==='KeyQ'||k==='KeyE'){consume();if(!e.repeat)this.turn(k==='KeyQ'?-1:1)}
      return
    }
    if(ui.screen==='make'){
      if(moveKeys.includes(k)){
        consume()
        if(!e.repeat){this.recipeStep(k);this.retry.set(k,now()+controls.craftRepeat)}
      }else if(enter||k==='Space'){
        consume()
        if(!e.repeat&&!this.craftConfirm)this.craftConfirm=k
      }
      return
    }
    if(ui.screen){
      if(ui.screen==='lamp'&&enter&&!e.repeat){consume();this.dispatch('ignite')}
      else if(this.navigate(k))consume()
      return
    }
    if(controlKeys.includes(k)){
      consume()
      if(!e.repeat){
        this.active.add(k)
        if(moveKeys.includes(k)||this.direct())this.move()
      }
      return
    }
    if(k==='KeyF'||k==='Space'){
      consume()
      if(e.repeat)return
      if(k==='Space'&&f.preview){this.place();return}
      if(k==='Space')this.hold(k,true)
      this.seek(k==='KeyF'?'attack':'action')
      this.retry.set(k,now()+controls.repeat)
      return
    }
    if(k==='KeyZ'||k==='KeyC'||this.pref.classic&&(k==='KeyQ'||k==='KeyE')){
      consume()
      if(!e.repeat){
        this.turn(k==='KeyZ'||k==='KeyQ'?-1:1)
        this.retry.set(k,now()+controls.turn)
      }
      return
    }
    if(e.repeat)return
    if(enter){consume();this.openTalk();return}
    if(/^(Digit|Numpad)[0-9]$/.test(k)){
      consume();this.tile('pocket:'+((Number(k.slice(-1))+9)%10),2,true);return
    }
    if(k==='KeyR'){
      consume()
      if(f.preview){this.rotation=(this.rotation+(e.shiftKey?7:1))%8;this.dirty=true;return}
      const p=f.me.pack,idx=quickBait(f)
      if(idx<0){this.toast('行囊中没有坏食物或响壳饵。');return}
      this.input({k:'use',verb:'bait',idx,key:f.me.id,selfRev:p.rev,uid:p.bag[idx]!.uid})
      return
    }
    if(k==='KeyE'||k==='KeyJ'){consume();this.interact(undefined,e.shiftKey,true);return}
    if(k==='KeyQ'||k==='KeyG'){consume();this.switchTarget();return}
    if(k==='KeyX'){consume();this.dispatch('stop');return}
    if(k==='KeyT'){consume();this.input({k:'control'});return}
  }
  private release=(e:KeyboardEvent)=>{
    this.modifiers(e)
    const key=e.code,screen=this.ui.screen
    this.retry.delete(key)
    if(this.active.delete(key)&&this.ready&&(moveKeys.includes(key)||this.direct()))this.move()
    if(key==='KeyE'||key==='KeyJ')this.hold('KeyE',false)
    if(key==='Space')this.hold(key,false)
    if(this.composing||e.isComposing||this.ui.busy||this.locked)return
    if(key==='Escape'||e.key==='Escape'){
      const matched=this.escapeScreen===screen
      this.escapeScreen=undefined
      if(matched){e.preventDefault();this.back()}
    }else if(this.mapKey(key)){
      const matched=this.mapScreen===screen
      this.mapScreen=undefined
      if(matched){e.preventDefault();if(screen==='map')this.back();else this.panel('map')}
    }else if(this.craftKey(key)){
      const since=this.craftOpen
      this.craftOpen=undefined
      if(screen==='make'&&since!==undefined&&now()-since>controls.craftLatch)this.back()
    }else if(key&&this.craftConfirm===key){
      this.craftConfirm=''
      if(screen==='make'){e.preventDefault();this.make()}
    }
  }


  private events(){
    window.addEventListener('resize',()=>this.resize())
    window.addEventListener('blur',()=>this.blur())
    window.addEventListener('focus',()=>this.music.focus(true))
    document.addEventListener('visibilitychange',()=>{if(document.hidden)this.blur()})
    window.addEventListener('keydown',this.key)
    window.addEventListener('keyup',this.release)
    window.addEventListener('contextmenu',e=>e.preventDefault())
    window.addEventListener('pointerdown',this.pointerDown,true)
    window.addEventListener('pointermove',this.pointerMove)
    window.addEventListener('pointerup',this.pointerUp,true)
    window.addEventListener('pointercancel',this.pointerUp,true)
    host.addEventListener('pointerleave',()=>{this.endPointer();this.coast.pointer=at(-1e4,-1e4)})
    host.addEventListener('pointerdown',this.press)
    window.addEventListener('wheel',this.wheel,{passive:false})
    document.addEventListener('click',e=>{
      const t=e.target as HTMLElement
      if(t.id==='chart'){
        if(this.suppressPin){this.suppressPin=false;return}
        const r=t.getBoundingClientRect()
        const q=this.chart.pick((e.clientX-r.left)*t.clientWidth/r.width,(e.clientY-r.top)*t.clientHeight/r.height)
        if(q)this.dispatch((this.ui.zoom===2&&!this.current?.known.includes(q.id)?'clue:':'pin:')+q.id)
        return
      }
      const b=t.closest<HTMLButtonElement>('button[data-act]')
      if(!b||b.disabled||!b.dataset.act)return
      if(b.dataset.act.startsWith('use:')&&this.choose()?.verb==='rescue')return
      if(e.detail>0&&/^(pocket|gear|bag|box|self|overflow):(\d+|mainHand|offHand|head|body|feet|back|waist)$/.test(b.dataset.act))return
      if(e.detail>0&&/^(makeBatch|recipe):/.test(b.dataset.act)){
        const id=b.dataset.act.split(':')[1]
        if(this.menuPress&&isKey(C.recipes,id)){this.music.tap();this.make(id,true)}
        this.menuPress=false;return
      }
      if(b.dataset.act!=='audition')this.music.tap()
      this.dispatch(b.dataset.act)
    })
    document.addEventListener('change',e=>{
      const t=e.target
      if(!(t instanceof HTMLSelectElement)||!this.ui.solo)return
      if(t.id==='soloCast'&&this.ui.screen==='new'&&identity(t.value)){
        this.ui.soloActor=t.value;this.redraw()
      }else if(this.ui.screen==='specimen'){
        this.specimen.change(t.id,t.value)
        if(t.id==='soloMotion'||t.id==='soloOutfit'){
          this.redraw(true)
          el<HTMLSelectElement>(t.id).focus({preventScroll:true})
        }else this.specimen.draw(performance.now(),true)
      }
    })
    document.addEventListener('input',e=>{
      const t=e.target
      if(!(t instanceof HTMLInputElement))return
      if(t.id==='say')this.ui.draft=t.value
      if(t.id==='seed')this.ui.seed=t.value
      const k=t.dataset.level
      if(k==='music'||k==='fx'){
        this.pref[k]=clamp(t.valueAsNumber)
        t.nextElementSibling!.textContent=String(this.pref[k])
        this.applyPreferences();this.music.unlock()
      }
    })
    document.addEventListener('compositionstart',()=>{this.composing=true})
    document.addEventListener('compositionend',()=>{this.composing=false;this.compositionEnd=performance.now()})
    host.addEventListener('webglcontextlost',e=>{
      e.preventDefault()
      if(this.pref.soft)return
      this.pref.soft=true;this.applyPreferences()
      this.coast.switchRenderer();this.panel('pause')
      this.toast('图形设备已切换，现使用兼容纸景。',true)
    },true)
  }
}

async function boot(){
  const kit=new Papers()
  await kit.load()
  new Game(kit)
}
void boot().catch(e=>onError(String(e)))
