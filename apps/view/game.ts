import {
  C,P,DAY,HZ,SCALE_Z,refunds,at,clamp,dist,mmss,calendar,isKey,keys,slots,policies,
  type Frame,type Packet,type Input,type Request,type Region,type Size,type Item,type Slot,type Verb,type Policy,type Target,type Gear,type Recipe
} from '../../packages/contracts'
import {Papers} from './papers'
import {Coast} from './scene'
import {Soundscape} from './sounds'
import {
  UI,preferences,defaults,el,safe,btn,head,back,hr,boxPanel,patch,home,setup,logbook,options,paused,death,duty,
  type Preferences,type Screen
} from './layout'
import {hud,emergency,talk,examples,manual,quickBait} from './messages'
import {Chart,mapPanel,survey} from './chart'
import {quickSlots,pocket,packPanel,otherPanel,actionFor,pickBox,pickCell,lampPanel,quote,makes,gift,stationPanel,dress,chosenRecipes} from './inventory'

const fName=(text:string,f:Frame)=>f.visible.find(n=>text.includes(n))||keys(C.people).map(id=>C.people[id].name).find(n=>text.includes(n))
type Special={k:'fullscreen'|'exit'}
type Output=Packet|{event:'suspend'}
type Channel={send:(p:Request|Special)=>void;listen:(cb:(p:Output)=>void)=>void}
declare global{interface Window{fogtide?:Channel;foamPreview?:Channel}}
function webChannel():Channel{
  const worker=new Worker('world.js')
  return {
    send:p=>worker.postMessage(p),
    listen:fn=>{
      worker.onmessage=e=>fn(e.data)
      worker.onerror=()=>fn({event:'alert',fatal:true,message:'预览世界没有启动。请检查本机服务与浏览器的 Worker 支持。'})
    }
  }
}
const busy=el('wait'),loading=el('loading'),splash=el('title'),startPanel=el('harbour'),board=el('board'),heads=el('hud'),chat=el('chat'),danger=el('emergency'),notice=el('notice'),host=el('coast')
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
  private autoIntent?:string
  private lastLayout=''
  private dirty=true
  private pendingCraft=false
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
    if(!f||this.ui.locked||f.diedAt!==null)return
    this.send({k:'input',session:f.session,seq:++this.seq,data})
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
    if(this.current)this.send({k:'mode',paused:this.ui.held||this.locked,chatting:this.ui.talk,blurred:suspended,browsing:['bag','map','make'].includes(this.ui.screen)})
  }
  resize(){
    const v=el('window'),w=innerWidth,h=innerHeight
    // Extremely wide windows are letterboxed, never extending hearing beyond the world projection.
    const areaW=Math.round(Math.min(w,h*2.45)),areaH=Math.round(Math.min(h,w/.65))
    v.style.width=areaW+'px';v.style.height=areaH+'px'
    this.coast.resize()
    this.send({k:'viewport',ratio:this.coast.v.ratio})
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
      this.ui=new UI();this.ui.user=p.save;this.ui.archive=p.earlier||[]
      this.stop(false);this.lastLayout='';this.locked=false
      this.redraw(true)
      return
    }
    if(p.event==='start'){
      this.ui=new UI();this.region=p.region
      this.current=p.frame;this.seq=p.frame.seq;this.target=''
      this.lastLayout='';this.locked=false
      this.stop(false)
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
    this.music.transition(f,last)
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
    if(f.me.down===null&&last.me.down!==null){this.closeTalk(false);this.mode();this.toast('老汀重新站起来了。')}
    if(this.target&&!f.targets.some(q=>q.key===this.target))this.target=''
    if(f.opened)this.openTarget(f.opened)
    if(this.pendingCraft&&f.t>last.t){
      this.pendingCraft=false
      if(f.me.action?.kind==='craft')this.panel('')
    }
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
      const wait=this.pref.soft?31:6
      const calm=this.ui.held||this.current.paused||!!this.ui.screen&&!['lamp','stand','box'].includes(this.ui.screen)
      if((!calm||this.dirty)&&time-this.lastRender>=wait){
        this.coast.draw(time);this.lastRender=time;this.dirty=false
      }
      const hasPoint=!!this.coast.hover
      if(hasPoint!==this.hi){host.classList.toggle('pointed',hasPoint);this.hi=hasPoint}
    }
    if(time-this.shownTime>122){this.music.tick(time,this.current);this.shownTime=time}
    requestAnimationFrame(this.loop)
  }
  private redraw(force=false){
    if(this.locked)return
    const ui=this.ui,f=this.current,r=this.region,name=ui.screen
    show(splash,!f);show(host,!!f);show(heads,!!f&&!name);show(board,!!name)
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
      if(!name){
        this.coast.focused=this.target
        patch(heads,hud(ui,f,this.pref,this.choose())+(!ui.talk&&f.me.down===null?quickSlots(f,this.art):''))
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
    if(name==='new')html=setup(ui)
    if(name==='log')html=logbook(ui)
    if(name==='settings')html=options(this.pref,native,this.coast.v.gl)
    if(name==='help')html=manual(ui,f)
    if(f&&r){
      if(name==='pause')html=paused(f,r,native)
      if(name==='death')html=death(f,r,ui)
      if(name==='duty')html=duty(f)
      if(name==='bag')html=packPanel(ui,this.art,f)
      if(name==='make')html=makes(ui,this.art,f)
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
          '<p>收回：'+(receipt||'没有可回收的材料')+'。</p><p>需要 2 秒。若行囊放不下或有人在用，就不会拆除。</p>'+hr+
          btn('removeSite','确认拆除','warn',!receipt)+btn('back','保留设施','gold'),'regular')
      }
      if(name==='reset')html=boxPanel(head('拔去最后的树根？')+
        '<p>多得一捆柴。失去自然再生能力，须消耗一根枝条补栽，等两晨恢复。</p>'+hr+
        btn('uproot','连根砍下','warn')+btn('back','保留树根','gold'),'regular')
    }
    patch(board,html,fresh)
    if(f&&name==='map')this.chart.draw(ui,this.coast,f)
    if(f&&name==='bag')dress(this.coast.rig,f,ui)
  }
  panel(name:Screen,remember=false){
    if(this.locked)return
    if(this.ui.talk)this.closeTalk(false)
    if(name)this.stop()
    const ui=this.ui,prev=ui.screen
    if(remember)ui.prior=prev
    else if(!name)ui.prior=''
    ui.screen=name
    if(name==='bag'&&prev!=='guest'||name==='box'){
      ui.sel={...ui.sel,area:'bag',index:0,slot:'mainHand'};ui.move=undefined;ui.qty=1
    }
    if(name==='box'){
      const f=this.current!
      const b=pickBox(f,ui)
      if(f.me.pack.dry)ui.sel={area:'self',index:10,slot:'back'}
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
  interact(key?:string,uproot=false,continuous=false){
    const f=this.current
    if(!f||!this.ready||f.me.down!==null)return
    const q=key?f.targets.find(a=>a.key===key):this.choose()
    if(!q){this.toast('靠近地物或同伴后再按 E。');return}
    if(!q.allowed){this.toast(q.sub,true);return}
    if(q.type==='npc'){this.openTalk(q.title+'，',q.title);return}
    if(uproot&&f.resources.some(n=>n.key===q.key&&n.item==='brush'&&n.count===1)){
      this.ui.site=q.key;this.panel('reset');return
    }
    this.stop()
    if(continuous&&q.verb==='pluck')this.input({k:'hold',value:true})
    this.input({k:'use',verb:q.verb,key:q.key})
    this.autoIntent=q.verb==='rescue'||continuous&&q.verb==='pluck'?q.key:undefined
  }
  openTarget(key:string){
    if(this.ui.held||this.ui.talk)return
    this.ui.site=key
    if(key==='lamp')this.panel('lamp')
    else if(key==='camp')this.panel('box')
    else this.panel('stand')
  }
  openTalk(text?:string,who?:string){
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
    document.body.classList.toggle('large',p.large)
    document.body.classList.toggle('reduce',p.reduced)
    if(!__PAGE_SESSION__&&!window.foamPreview)try{localStorage.setItem(this.stamp,JSON.stringify(p))}catch{}
    this.music.refresh()
  }


  private stop(send=true){
    if(send&&this.current){
      if(this.autoIntent)this.input({k:'hold',value:false})
      this.input({k:'stop'})
    }
    this.autoIntent=undefined
    this.active.clear()
  }
  private move(){
    if(!this.ready)return
    const held=(a:string,b:string)=>Number(this.active.has(a)||this.active.has(b))
    this.input({k:'move',x:held('KeyD','ArrowRight')-held('KeyA','ArrowLeft'),
      z:held('KeyS','ArrowDown')-held('KeyW','ArrowUp'),sprint:this.active.has('ShiftLeft')||this.active.has('ShiftRight')})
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
      case 'back':this.back();return
      case 'new':case 'log':case 'duty':case 'pause':case 'guest':case 'map':
        this.panel(cmd);return
      case 'settings':case 'help':
        this.panel(cmd,true);return
      case 'page':
        ui.tab=Number(arg);this.redraw(true);return
      case 'sample':
        if(f&&isKey(C.intents,arg))this.openTalk(C.intents[arg].sample)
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
        this.send({k:'enter',init:{size:ui.size,seed,tutorial:ui.teaching}})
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
        this.input({k:'use',key:'keeper',verb:p.verb,idx,uid:stack.uid,selfRev:f.me.pack.rev})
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
        this.panel('');if(p)this.attack(p.x,p.z,p.id);return
      }
      case 'uproot':
        this.panel('');this.input({k:'use',verb:'pluck',key:ui.site,n:2});return
      case 'salvage':this.panel('salvage');return
      case 'removeSite':
        if(ui.screen==='salvage'){
          this.panel('');this.input({k:'use',key:ui.site,verb:'salvage',selfRev:f.me.pack.rev})
        }
        return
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
          this.input({k:'use',key:'keeper',verb:'swap',idx:src,to:Number(arg),selfRev:f.me.pack.rev,uid:f.me.pack.bag[src]?.uid})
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
      case 'make':this.panel('make');return
      case 'bench':
        if(isKey(C.recipes,arg)){ui.recipe=arg;ui.category=0;this.panel('make')}
        el('recipes')?.querySelector('.on')?.scrollIntoView({block:'nearest'});return
      case 'filter':ui.category=Number(arg);ui.recipe=chosenRecipes(ui,f)[0]?.id||ui.recipe;break
      case 'recipe':
        if(isKey(C.recipes,arg))ui.recipe=arg
        break
      case 'makeBatch':
        if(isKey(C.recipes,arg)&&!this.pendingCraft){
          this.panel('');this.pendingCraft=true
          this.input({k:'craft',id:arg})
        }
        return
      case 'near':case 'overview':case 'survey':ui.zoom=cmd==='survey'?2:Number(cmd==='overview');break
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
  private key=(e:KeyboardEvent)=>{
    if(this.composing||e.isComposing||e.keyCode===229||e.altKey)return
    this.music.unlock()
    const k=e.code,text=e.target instanceof HTMLInputElement
    const enter=k==='Enter'||k==='NumpadEnter'||e.key==='Enter'
    const esc=k==='Escape'||e.key==='Escape'
    const consume=()=>{e.preventDefault();e.stopPropagation()}
    if(this.ui.busy||this.locked)return
    if((enter||esc)&&performance.now()-this.compositionEnd<40){consume();return}
    if(esc){consume();if(!e.repeat)this.back();return}
    if(k==='F11'){consume();if(!e.repeat)this.fullscreen();return}
    if(this.ui.talk){
      if(enter){consume();if(!e.repeat)this.speak()}
      return
    }
    if(text){
      if(enter&&this.ui.screen==='new'){consume();if(!e.repeat)this.dispatch('embark')}
      return
    }
    if(enter&&e.target instanceof HTMLButtonElement&&e.target.matches(':focus-visible'))return
    const ui=this.ui
    if(!this.current){
      if(enter&&!e.repeat){
        if(!ui.screen||ui.screen==='new'){
          consume();this.dispatch(ui.screen==='new'?'embark':ui.user.ready?'resume':ui.user.dawn?'retry':'new')
        }
      }
      if(!ui.screen&&k==='F1'){consume();this.dispatch('help')}
      return
    }
    const f=this.current
    if(ui.screen==='death')return
    if(k==='F1'){
      consume();if(e.repeat)return
      if(ui.screen==='help')this.back()
      else if(!ui.screen||ui.screen==='pause')this.dispatch('help')
      return
    }
    if(ui.held)return
    if(f.me.down!==null){
      if(enter&&!e.repeat){consume();this.openTalk('全体，快救我！')}
      return
    }
    const shortcut:Partial<Record<string,Screen>>={Tab:'bag',KeyB:'make',KeyM:'map'}
    const dest=shortcut[k]
    if(dest&&!e.ctrlKey&&!e.metaKey){
      consume();if(!e.repeat){
        if(ui.screen===dest)this.back();else this.panel(dest)
      }
      return
    }
    if(ui.screen){
      if(ui.screen==='lamp'&&enter&&!e.repeat){consume();this.dispatch('ignite')}
      return
    }
    if(controlKeys.includes(k)){
      consume()
      if(!e.repeat){this.active.add(k);this.move()}
      return
    }
    if(e.repeat)return
    if(enter){consume();this.openTalk();return}
    if(/^(Digit|Numpad)[0-9]$/.test(k)){consume();this.dispatch('pocket:'+((Number(k.slice(-1))+9)%10));return}
    if(k==='KeyR'){
      consume()
      const p=f.me.pack,idx=quickBait(f)
      if(idx<0){this.toast('行囊中没有坏食物或响壳饵。');return}
      this.input({k:'use',verb:'bait',idx,key:'keeper',selfRev:p.rev,uid:p.bag[idx]!.uid})
      return
    }
    if(k==='KeyE'){consume();this.interact(undefined,e.shiftKey,true);return}
    if(k==='KeyQ'){consume();this.switchTarget();return}
    if(k==='KeyX'){consume();this.dispatch('stop');return}
    if(k==='Space'){consume();this.input({k:'dash'});return}
    if(k==='KeyT'){consume();this.input({k:'control'});return}
  }
  private release=(e:KeyboardEvent)=>{
    const key=e.code
    if(this.active.delete(key)&&this.ready)this.move()
    if(key==='KeyE'&&this.autoIntent){this.input({k:'hold',value:false});this.autoIntent=undefined}
  }
  private fieldPointer=(e:PointerEvent)=>{
    const {v}=this.coast
    const rect=host.getBoundingClientRect()
    const x=e.clientX-rect.x,y=e.clientY-rect.y
    this.coast.pointer=at(x,y)
    return {p:v.world(x,y),hit:this.coast.targetAt(x,y)}
  }
  private press=(e:PointerEvent)=>{
    if(!this.ready||!this.current||this.current.me.down!==null||e.button!==0&&e.button!==2)return
    e.preventDefault()
    const {p,hit}=this.fieldPointer(e),f=this.current,h=f.me
    const point=hit||p
    if(e.button===2){
      const actor=hit?.kind==='actor'&&f.actors.find(q=>q.id===hit.id)
      if(actor&&!actor.down){this.openTalk(actor.name+'，',actor.name);return}
      const near=f.targets.find(q=>q.key===hit?.id)
      if(near){this.interact(near.key);return}
      this.stop();this.input({k:'walkTo',x:point.x,z:point.z,resource:hit?.kind==='resource'?hit.id:undefined})
      this.coast.clicked={x:point.x,z:point.z,first:f.t}
      return
    }
    const d=at(point.x-h.x,point.z-h.z)
    if(hit?.kind==='actor'){
      const q=f.actors.find(q=>q.id===hit.id)
      if(q&&!q.hostile){
        if(q.side==='camp'||q.surrendered){this.toast('右键同伴可以交谈。');return}
        this.ui.pointing={...d,id:q.id,name:q.name};this.panel('attack');return
      }
    }
    this.attack(d.x,d.z)
  }
  private events(){
    window.addEventListener('resize',()=>this.resize())
    window.addEventListener('blur',()=>this.blur())
    window.addEventListener('focus',()=>this.music.focus(true))
    document.addEventListener('visibilitychange',()=>{if(document.hidden)this.blur()})
    window.addEventListener('keydown',this.key)
    window.addEventListener('keyup',this.release)
    window.addEventListener('contextmenu',e=>e.preventDefault())
    window.addEventListener('pointerdown',e=>{
      this.music.unlock()
      const button=(e.target as Element)?.closest<HTMLButtonElement>('button[data-act]')
      if(!button||button.disabled||e.button!==0)return
      if(button.dataset.act?.startsWith('use:')&&this.choose()?.verb==='rescue'){
        button.setPointerCapture(e.pointerId)
        this.interact(this.choose()?.key)
      }
    },true)
    const up=()=>{
      if(this.autoIntent){this.input({k:'hold',value:false});this.autoIntent=undefined}
    }
    window.addEventListener('pointerup',up)
    window.addEventListener('pointercancel',up)
    host.addEventListener('pointermove',e=>this.fieldPointer(e))
    host.addEventListener('pointerleave',()=>{this.coast.pointer=at(-1e4,-1e4)})
    host.addEventListener('pointerdown',this.press)
    host.addEventListener('wheel',e=>{if(this.ready)this.switchTarget(e.deltaY>0?1:-1)},{passive:true})
    document.addEventListener('click',e=>{
      const t=e.target as HTMLElement
      if(t.id==='chart'){
        const r=t.getBoundingClientRect()
        const q=this.chart.pick((e.clientX-r.left)*t.clientWidth/r.width,(e.clientY-r.top)*t.clientHeight/r.height)
        if(q)this.dispatch((this.ui.zoom===2&&!this.current?.known.includes(q.id)?'clue:':'pin:')+q.id)
        return
      }
      const b=t.closest<HTMLButtonElement>('button[data-act]')
      if(!b||b.disabled||!b.dataset.act)return
      if(b.dataset.act.startsWith('use:')&&this.choose()?.verb==='rescue')return
      this.music.tap()
      this.dispatch(b.dataset.act)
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
