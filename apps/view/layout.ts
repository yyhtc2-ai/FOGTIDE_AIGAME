import {C,P,DAY,HZ,mmss,calendar,clamp,keys,policies,type Size,type Person,type Frame,type SaveMeta,type Target,type Slot,type Recipe,type Region,type Time,type Policy} from '../../packages/contracts'
import {identity} from '../../packages/contracts/roster'
import type {Look} from './scene'
import type {Level} from './sounds'
import type {Papers} from './papers'
import {bagName} from '../../packages/contracts'
export type Screen=''|'new'|'log'|'settings'|'pause'|'help'|'bag'|'make'|'box'|'lamp'|'stand'|'map'|'duty'|'death'|'guest'|'attack'|'reset'|'salvage'|'specimen'
export type Preferences=Look&Level&{large:boolean;guide:boolean;classic:boolean}
export const defaults:Preferences={large:false,music:51,fx:57,mute:false,reduced:false,names:false,soft:false,guide:true,classic:false}
export function preferences(){
  const current={...defaults}
  if(__PAGE_SESSION__||window.foamPreview)return current
  try{
    const saved=JSON.parse(localStorage.getItem('coast.preferences.1')||'{}')
    for(const k of keys(current)){
      if(k==='fx'||k==='music'){
        if(typeof saved[k]==='number')current[k]=clamp(saved[k])
      }else if(typeof saved[k]==='boolean')current[k]=saved[k]
    }
  }catch{}
  return current
}
export const el=<T extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id)! as T
export const safe=(s:unknown)=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
  .replaceAll('"','&quot;').replaceAll("'",'&#39;')
export const kbd=(s:string)=>`<kbd>${safe(s)}</kbd>`
export const btn=(action:string,content:string,cls='',disabled=false,title='')=>
  `<button type="button" class="${cls}" data-act="${safe(action)}"${disabled?' disabled':''}${title?' title="'+safe(title)+'"':''}>${content}</button>`
export const back=(s='返回')=>btn('back',s+' '+kbd('Esc'),'text back')
export const hr='<div class="line"></div>'
export const tag=(s:string)=>`<span class="tag">${s}</span>`
export const row=(s:string,attrs='')=>`<div class="row ${attrs}">${s}</div>`
export const head=(title:string,desc='',aside='')=>`<header><div><h2>${title}</h2>${desc?'<p class="hint">'+desc+'</p>':''}</div>${aside}${back()}</header>`
export const boxPanel=(s:string,cls='')=>`<div class="panel ${cls}">${s}</div>`
export const brief=(f:Frame)=>mmss(f.t%DAY/HZ)
export const dayName=(t:number)=>'第 '+calendar(t).day+' 日'
export const stamp=(n:number)=>dayName(n)+' · '+mmss(n%DAY/HZ)
export const crest=(dark=false)=>`<svg aria-hidden="true" viewBox="0 0 80 80" class="crest" stroke-width="2.7" stroke="currentColor" fill="none" stroke-linecap="round">
<circle cx="40" cy="40" r="37" stroke-opacity=".68"/>
<path d="M3 40A37 37 0 0 1 77 40" stroke-width="3.3"/>
${dark?'<path d="M50 32A13 13 0 1 1 34 14Q30 35 50 32ZM56 17V27M51 22H61"/>':
'<path d="M22 41A18 18 0 0 1 58 41M40 13V18M20 19L24 24M60 19L56 24M13 30L19 33M67 30L61 33"/>'}
<path d="M13 42H67M20 52Q25 46 30 52T40 52T50 52T60 52M27 60Q31 56 35 60T43 60T51 60" stroke="#abd6c4"/></svg>`

/** Patch only changed leaves. A 20 Hz status refresh must not drop focus, mouse down, scroll,
 * a Chinese IME session, or a selected range. Inputs always own their in-progress value. */
function patchNode(a:Node,b:Node){
  if(a.nodeType!==b.nodeType||a.nodeName!==b.nodeName){
    a.parentNode?.replaceChild(b.cloneNode(true),a);return
  }
  if(a.nodeType===Node.TEXT_NODE){
    if(a.nodeValue!==b.nodeValue)a.nodeValue=b.nodeValue
    return
  }
  if(a instanceof Element&&b instanceof Element){
    if(a.id!==b.id||a.getAttribute('data-act')!==b.getAttribute('data-act')){
      a.replaceWith(b.cloneNode(true));return
    }
    for(let i=a.attributes.length-1;i>=0;i--){
      const k=a.attributes[i].name
      // A countdown changing elsewhere in a panel must not reset a live
      // canvas to 300 × 150 or throw away its raster cache.
      if(a instanceof HTMLCanvasElement&&(k==='width'||k==='height'||k==='data-cache')&&!b.hasAttribute(k))continue
      if(!b.hasAttribute(k))a.removeAttribute(k)
    }
    for(let i=0;i<b.attributes.length;i++){
      const {name,value}=b.attributes[i]
      if(a.getAttribute(name)!==value)a.setAttribute(name,value)
    }
    if(a instanceof HTMLInputElement||a instanceof HTMLCanvasElement||a.hasAttribute('data-static'))return
  }
  const n=b.childNodes.length
  while(a.childNodes.length>n)a.lastChild!.remove()
  for(let i=0;i<n;i++){
    if(a.childNodes[i])patchNode(a.childNodes[i],b.childNodes[i])
    else a.appendChild(b.childNodes[i].cloneNode(true))
  }
}
const last=new WeakMap<Element,string>()
export function patch(node:HTMLElement,html:string,replace=false){
  if(last.get(node)===html&&!replace)return
  last.set(node,html)
  if(!node.firstChild||replace||!html){node.innerHTML=html;return}
  const n=node.cloneNode(false) as HTMLElement
  n.innerHTML=html
  patchNode(node,n)
}

export type Selection={area:'bag'|'gear'|'self'|'box'|'overflow';index:number;slot:Slot}
export class UI{
  screen:Screen=''
  prior:Screen=''
  classic=false
  get actionKey(){return this.classic?'J':'E'}
  get cycleKey(){return this.classic?'G':'Q'}
  get bagKey(){return this.classic?'I':'Tab'}
  solo=false
  soloActor='keeper'
  playerActor:Person='keeper'
  monitor=true
  busy=false
  talk=false
  draft=''
  msg=''
  user:SaveMeta={ready:false,dawn:false}
  archive:SaveMeta[]=[]
  size:Size='medium'
  teaching=true
  seed=''
  step=0
  reduce:boolean=false
  category=0
  sel:Selection={area:'bag',index:0,slot:'mainHand'}
  qty=1
  move?:number
  recipient=''
  recipe:Recipe='tinder'
  site=''
  tab=0
  zoom=0
  policy:Policy='guard'
  along=''
  pickedSource=false
  feed:'box'|'self'='box'
  amount=5
  lastCode=''
  marked=''
  more=false
  pointing?:{x:number;z:number;id:string;name:string}
  get held(){
    return ['pause','settings','help','attack','reset','salvage','death','specimen'].includes(this.screen)
  }
  get locked(){return this.held||this.busy}
  get selBag(){return this.sel.area==='bag'||this.sel.area==='self'}
}

const slogan=`<h1>雾潮守灯人</h1><div class="slogan"><i></i> KEEPERS OF THE LIGHT <i></i></div>`
export function home(ui:UI,native:boolean){
  const u=ui.user
  const existing=u.ready
  const actions=[
    existing?btn('resume',u.dead?'查看终章':'继续旅程','voyage focus'):u.dawn?btn('retry','从晨档另开旅程','voyage focus'):'',
    btn('new',ui.solo?'选择测试角色':'新的旅程','voyage'+(!existing&&!u.dawn?' focus':'')),
    ui.archive.length>0?btn('log','旅程记录','voyage'):'',
    btn('help','守灯手册','voyage'),btn('settings','声音与画面','voyage'),native?btn('exit','退出游戏','voyage'):''
  ].join('')
  const current=identity(u.soloActor??u.playerActor)
  const hint=u.ready?`${current?safe(current.name)+' · ':''}${u.size?C.sizes[u.size].name+'海岸 · ':''}${stamp(u.tick||0)}${u.dead?' · 已结束':''}`:''
  return `<div class="brand"><div class="nameplate"><span>${ui.solo?'单人 DEBUG':'盐脊'}</span><b>FOGTIDE</b><em></em></div>${slogan}</div>
  ${btn('workspace:'+(ui.solo?'normal':'solo'),ui.solo?'返回正常模式':'单人 Debug','workspaceSwitch')}
  <nav id="choices" aria-label="主菜单">${actions}</nav>
  ${hint?'<p class="recent">'+hint+'</p>':''}
  ${u.problem?'<p class="fault">'+safe(u.problem)+'</p>':u.recovered?'<p class="fault">上一代写入不完整，继续旅程将恢复到较早一代。</p>':''}`
}

export function soloSetup(ui:UI,cast:string){
  const buttons=keys(C.sizes).map(k=>{
    const d=C.sizes[k]
    return btn('size:'+k,`${d.name}<b>${d.size} m</b><span>${ui.solo?'单人':d.npc+' 名 NPC'}</span>`,'tile'+(ui.size===k?' on':''))
  }).join('')
  return boxPanel(`<p class="folio">FOGTIDE　 /　SOLO DEBUG</p>
   ${head('单人 Debug','仅生成所选角色，保留敌兽与野生动物。')}
   <div class="soloStart">${cast}<section class="soloConfig">
     <h3>海岸范围</h3><div class="sizes">${buttons}</div>
     <h3>开始时间</h3>
     <div class="modes">${btn('tutorial:yes','教学首夜　05:00',ui.teaching?'on':'')}${btn('tutorial:no','自由生存　00:00',!ui.teaching?'on':'')}</div>
     <label class="seed">地图种子<input id="seed" maxlength="40" autocomplete="off" spellcheck="false" value="${safe(ui.seed)}" placeholder="${ui.teaching?'FOG-01':'留空随机生成'}"></label>
     <p class="hint smaller">F2 实时数值　 ·　F3 逐帧查看与音效试听</p>
   </section></div>
   <footer><span class="hint">独立存档　·　不启用本地模型</span>${btn('embark','进入营地　→','gold')}</footer>`,'soloSetup')
}
export function logbook(ui:UI){
  const card=(u:SaveMeta)=>btn((u.ready?'resume:':'retry:')+u.branch,`<div><b>${u.soloActor||u.playerActor?safe(identity(u.soloActor??u.playerActor)?.name)+' · ':''}${safe(u.seed)}</b><p>${C.sizes[u.size||'medium'].name}海岸 · ${stamp(u.tick||0)}</p></div><span class="${u.dead?'coral':'mint'}">${u.dead?'终章':u.ready?'继续':'从晨档另开'}　→</span>`,'record',!u.ready&&!u.dawn)
  return boxPanel(head('旅程记录','选择一段独立旅程，读取后将作为最近存档。')+
    '<div class="scroller logbook">'+[ui.user,...ui.archive].filter((s,i,l)=>(s.ready||s.dawn)&&l.findIndex(q=>q.branch===s.branch)===i).map(card).join('')+'</div>','regular')
}
export function options(pref:Preferences,native:boolean,gpu:boolean){
  const toggle=(name:keyof Preferences,label:string)=>btn('opt:'+name,label+`<b>${pref[name]?'开':'关'}</b>`,'toggle'+(pref[name]?' on':''))
  const volume=(name:'fx'|'music',label:string)=>
    `<label class="level">${label}<input aria-label="${label}" type="range" data-level="${name}" min="0" max="100" step="1" value="${pref[name]}"><output>${pref[name]}</output></label>`
  return boxPanel(head('声音与画面')+
    volume('music','音乐')+volume('fx','音效')+hr+
    '<div class="grid2">'+toggle('mute','静音')+toggle('reduced','减弱动效')+
    toggle('names','显示名称')+toggle('guide','行动提示')+toggle('large','文字 125%')+toggle('soft','兼容画面')+toggle('classic','Q / E 转视角 · Tab 地图')+'</div>'+
    row(`<span class="hint">当前　${gpu?'立体纸景':'兼容纸景'} · 本机保存</span>`+btn('fullscreen','切换全屏 '+kbd('F11')),'spread')+
    '<p class="hint smaller">音乐《潮汐之间》　·　雾潮守灯人</p>','regular options')
}

export function paused(f:Frame,r:Region,native:boolean){
  return boxPanel(`<div class="folio">FOGTIDE　/　${brief(f)}</div>
   <h2>旅程已暂停</h2><p>${dayName(f.t)}　·　${C.sizes[r.size].name}海岸　·　${safe(r.seed)}</p>${hr}
   <div class="pauseActions">${btn('back','继续游戏　'+kbd('Esc'),'gold')}
   ${btn('save','保存旅程')}${btn('help','守灯手册')}${btn('settings','声音与画面')}${btn('menu','保存并回到标题')}
   ${native?btn('exit','保存并退出游戏'):''}</div>`,'slim pause')
}
export function death(f:Frame,r:Region,ui:UI){
  const reason=safe(f.me.harm||'伤势过重')
  const day=calendar(f.diedAt??f.t)
  return boxPanel(`<p class="folio coral">GAME OVER</p><h2>${safe(f.me.name)}已逝</h2>
    <p>第 ${day.day} 日 ${brief(f)}　·　${reason}</p>
    ${hr}<p>${safe(r.seed)}　·　守住 ${f.nights} 夜　·　副灯 ${f.beacons} / 3</p>
    <p class="hint note">${f.solo?'单人旅程中无人施救。':'倒地后未能及时获救。'}这段旅程已结束。可以用同一张海图从${f.tutorial&&day.day===1?'教学起点':'最近的晨档'}另开分支；原记录保留。</p>
    <footer>${btn('menu','回到标题')}${btn('retry','重开这一日　→','gold')}</footer>`,'death regular')
}
export function duty(f:Frame){
  const notes:Record<Policy,string>={guard:f.solo?'优先补给和照料营灯。':'优先补给、照料营灯和救人。',forage:'寻找食物与附近物资。',roam:'沿海岸主动前往路标。'}
  return boxPanel(head('把'+safe(f.me.name)+'交给'+(f.solo?'托管':'同伴 AI'),f.solo?'只控制当前角色，使用内置规则。':'委托给别人的任务不受影响。')+
    keys(policies).map(k=>btn('autopilot:'+k,`<b>${policies[k]}</b>　${notes[k]}`,'duty'+(f.auto&&f.policy===k?' on':''))).join('')+
    '<p class="hint note">交还控制：移动、攻击或交互。只看背包、地图不会中断托管。</p>'+
    (f.auto?btn('manual','立即接管','gold'):''),'regular')
}
