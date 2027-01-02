import {DRY_CARGO,WET_CARGO} from '../../packages/contracts'
import {C,P,HZ,DAY,calendar,clamp,mmss,slots,bagName,isKey,type Frame,type Input,type Cell,type Item,type Recipe,type Slot,type Verb,type Human,type Stack,type PublicActor} from '../../packages/contracts'
import {building} from '../../packages/contracts/interaction'
import {amount,valid,weight,food,kg,grams,countWood,equip,unequip,wearSlot,canEat,fork} from '../../packages/core/items'
import {type Papers,symbols} from './papers'
import {Rig} from './rig'
import {btn,kbd,row,hr,head,boxPanel,brief,safe,UI,el} from './layout'

export const icon=(k:Papers,id:Item,cls='glyph',lit=false)=>{
  const ref=lit&&(id==='lantern'||id==='tinder')?symbols[id]+'-lit':symbols[id]
  return ref?`<svg aria-hidden="true" class="${cls}" viewBox="0 0 64 64"><use href="#it-${ref}"/></svg>`:
    `<img alt="" class="${cls}" draggable="false" src="${k.icons.get(id)||''}">`
}
const label=(s:Stack)=>s.wet?'湿柴':C.items[s.id].name
const mass=(h:Human)=>'总重 '+kg(weight(h.pack))+' · 按格收纳'
const effort=(s:Stack)=>s.uses!==undefined?'耐久 '+s.uses:s.fuel!==undefined?(s.light?'燃烧 ':'剩余 ')+Math.ceil(s.fuel/HZ)+' 秒':
  s.water!==undefined?(s.water?'满桶':'空桶'):''
const health=(s:Stack,t:number)=>{
  const max=s.id==='hatchet'?P.axeUses:s.id==='hammer'?P.hammerUses:P.spearUses
  if(s.uses!==undefined)return s.uses/max
  if(s.fuel!==undefined)return s.fuel/HZ/(s.id==='lantern'?P.lanternSec:P.tinderSec)
  if(s.fresh)return clamp((s.fresh[0]-t)/HZ/C.items[s.id].life,0,1)
  return null
}
const name=(s:Cell,t:number)=>s?(s.fresh&&valid(s,t)===0?'变质 · ':'')+label(s):'空位'
const bagCard=(ui:UI,k:Papers,f:Frame,items:Cell[],area:'bag'|'box'|'overflow',compact=false)=>{
  const list=items.map((s,i)=>{
    const on=ui.sel.area===area&&ui.sel.index===i
    const text=name(s,f.t)
    const id=bagName(i)
    const life=s?health(s,f.t):null
    const inner=`<span class="cell-no">${id}</span>${s?.n&&s.n>1?'<b class="quantity">'+s.n+'</b>':''}
      ${s?icon(k,s.id,'glyph',!!s.light):''}<span class="cell-label">${text}</span>
      ${life===null?'':'<span class="wear" style="width:'+Math.round(life*100)+'%"></span>'}`
    return btn(area+':'+i,inner,'cell'+(s?'':' vacant')+(on?' chosen':'')+(area==='bag'&&ui.move===i?' swap':''),false,id+'　'+text+(s?'　'+effort(s):''))
  }).join('')
  return `<div class="pockets${compact?' compact':''}">${list}</div>`
}
function extraPockets(ui:UI,k:Papers,f:Frame){
  const contents=f.me.pack.gear.body?.contents
  if(!contents)return ''
  return `<div class="extra"><div class="subhead"><b>挎包　${contents.filter(Boolean).length} / ${contents.length}</b><small>卸下后物品留在包内</small></div>
    ${bagCard(ui,k,f,contents,'overflow',true)}</div>`
}
const satchel=(ui:UI,k:Papers,f:Frame,compact=false)=>{
  const h=f.me,p=h.pack
  const detail=(wet:boolean)=>btn('self:'+(wet?WET_CARGO:DRY_CARGO),icon(k,'bundle')+(wet?'湿柴 ×'+p.wet:'干柴 ×'+p.dry),
    'loadbutton'+(ui.sel.area==='self'&&ui.sel.index===(wet?WET_CARGO:DRY_CARGO)?' on':''),false,'选择背架货物')
  return `<section class="pocket"><div class="subhead"><b>随身　${p.bag.filter(Boolean).length} / ${p.bag.length}</b><span>${mass(h)}</span></div>
    ${bagCard(ui,k,f,p.bag,'bag',compact)}
    <div class="rackline"><span>${p.gear.back?'背架　'+countWood(p)+' / 6':'未装背架'}</span>${p.gear.back?detail(false)+detail(true):''}</div>
    ${compact?extraPockets(ui,k,f):''}
    </section>`
}
export function pickBox(f:Frame,ui:UI){return f.boxes.find(q=>q.id===ui.site)}
export function pickCell(f:Frame,ui:UI):Cell{
  const {index:i,slot,area}=ui.sel
  const p=f.me.pack
  if(area==='bag')return p.bag[i]
  if(area==='gear')return p.gear[slot]
  if(area==='overflow')return p.gear.body?.contents?.[i]??null
  if(area==='box')return pickBox(f,ui)?.bag[i]??null
  const n=i===DRY_CARGO?p.dry:p.wet
  return n?{id:'bundle',uid:'',n,wet:i===WET_CARGO}:null
}
function equipment(ui:UI,k:Papers,f:Frame){
  const gear=f.me.pack.gear
  const order:Slot[]=['head','body','feet','mainHand','offHand','back','waist']
  return `<section><div class="subhead"><b>装备　/　七个固定槽位</b></div><div class="gear">${order.map(slot=>{
    const s=gear[slot],locked=slot==='offHand'&&gear.mainHand?.id==='hammer'
    return btn('gear:'+slot,(s?icon(k,s.id,'glyph',!!s.light):'<i class="empty-slot">'+(locked?'×':'—')+'</i>')+
    `<span><small>${C.slots[slot]}</small><b>${s?label(s):locked?'锁定':'空'}</b></span>`,
    'worn'+(ui.sel.area==='gear'&&ui.sel.slot===slot?' on':'')+(locked?' locked':''),false,
    s?effort(s):locked?'碎岩锤占用双手':'空槽')
  }).join('')}</div>${extraPockets(ui,k,f)}</section>`
}

export function actionFor(f:Frame,ui:UI,verb:Verb,key=f.me.id):Input{
  const s=pickCell(f,ui)
  const i=ui.sel.index,box=ui.screen==='box'?pickBox(f,ui):undefined
  const data:Extract<Input,{k:'use'}>={k:'use',verb,selfRev:f.me.pack.rev,key}
  if(ui.sel.area==='gear')data.slot=ui.sel.slot
  else{
    data.idx=i
    if(s?.uid)data.uid=s.uid
  }
  if(verb==='withdraw'||verb==='stow'){
    data.key=box?.id||'camp'
    data.rev=box?.rev??f.boxes.find(q=>q.id==='camp')?.rev
  }
  if(verb==='drop'||verb==='withdraw'||verb==='stow'||verb==='give')data.n=clamp(ui.qty,1,s?.n||1)
  return data
}
export function wearPreview(f:Frame,ui:UI){
  if(ui.sel.area==='gear'&&!pickCell(f,ui)&&ui.sel.slot!=='offHand')return null
  if(ui.sel.area!=='gear'&&(ui.sel.area!=='bag'||!wearSlot(pickCell(f,ui)?.id||'water')))return null
  const h={...f.me,pack:fork(f.me.pack)}
  const err=ui.sel.area==='gear'?unequip(h,ui.sel.slot):equip(h,ui.sel.index)
  if(err)return {err,h:f.me}
  return {err:'',h}
}
export function dress(r:Rig,f:Frame,ui:UI){
  const cn=el<HTMLCanvasElement>('fitting')
  if(!cn)return
  const actor=f.actors.find(a=>a.id===f.me.id)
  if(!actor)return
  const preview=wearPreview(f,ui)
  const h=preview?.h||f.me
  const p=h.pack.gear
  const display:PublicActor={...actor,gear:{},moving:false,pose:'idle',facing:{x:.96,z:.2},torch:!!p.offHand?.light,oil:!!p.waist?.light,full:!!p.mainHand?.water}
  for(const k of slots){const x=p[k];if(x)display.gear[k]=x.id}
  const g=cn.getContext('2d')!
  g.clearRect(0,0,192,192);g.drawImage(r.get(display,0,true),0,0)
}
function itemDetails(s:Stack,f:Frame){
  const id=s.id
  const txt=effort(s)
  const freshness=s.fresh?s.fresh.filter(q=>q>f.t):[]
  const spoiled=s.fresh?s.n-freshness.length:0
  const ratio=freshness.length?(freshness[0]-f.t)/HZ/C.items[id].life:0
  const life=freshness.length?' · '+(ratio>=.5?'新鲜':ratio>.2?'欠新鲜':'临近腐坏')+' · 常温剩 '+Math.ceil((freshness[0]-f.t)/HZ)+' 秒':''
  const taste=spoiled?' · 已坏 '+spoiled+' 份':''
  return `<p><strong>${label(s)} ×${s.n}</strong>　${kg(grams(s))}${txt?'　'+txt:''}${life}${taste}</p>`
}
export const latest=(f:Frame)=>{
  const q=f.chat.at(-1)
  return q&&f.t-q.tick<=4*HZ&&q.kind==='alert'?`<p class="coral reason">${safe(q.text)}</p>`:''
}
function quantity(ui:UI,s:Cell){
  if(!s||s.n<2)return ''
  const n=clamp(ui.qty,1,s.n)
  return `<div class="count">${btn('minus','−','',n<=1)}<strong>${n}</strong>${btn('plus','＋','',n>=s.n)}${btn('all','全部','text')}</div>`
}
export function packPanel(ui:UI,k:Papers,f:Frame){
  const h=f.me,{area,index,slot}=ui.sel,s=pickCell(f,ui)
  const worn=area==='gear'
  const canStow=f.boxes.find(q=>q.id==='camp')
  const light=!!f.targets.find(q=>q.key==='lamp')
  const warning=latest(f)
  const preview=wearPreview(f,ui)
  const trial=preview&&!preview.err
  const ghost=`<canvas id="fitting" width="192" height="192"></canvas><small>${trial?worn?'卸下预览':'试穿预览':'当前穿着'}</small>`
  let detail='',actions=''
  if(ui.move!==undefined){
    detail='移动 '+bagName(ui.move)+'：请点击目标背包格。两格都有物品时直接交换。'
    actions=btn('cancelMove','取消移动','gold')
  }else if(s){
    const meta=C.items[s.id]
    const use=(verb:string,label:string,primary=false,disabled=false)=>btn('item:'+verb,label,primary?'gold':'',disabled)
    const choices=[]
    const special=isKey(C.wear,s.id)?C.wear[s.id].rule:meta.detail
    detail=itemDetails(s,f)+(preview?.err?'<p class="coral">'+safe(preview.err)+'</p>':'<p class="hint">'+safe(special)+'</p>')
    if(area==='overflow'){
      detail+='<p class="hint">左键拿放，右键使用，Shift + 右键放下。</p>'
    }else if(worn){
      if(s.id==='lantern')choices.push(s.fuel?use('toggle',s.light?'熄灭':'点亮',true):use('refuel','装树脂并点亮',true))
      if(s.water)choices.push(use('pour','倒弃淡水',true))
      choices.push(use('unequip','卸下',!choices.length,!!preview?.err))
    }else{
      if(s.id==='drawing')choices.push(use('study','研读图纸',true))
      if(wearSlot(s.id))choices.push(use('equip','装备',true,!!preview?.err))
      if(canEat(s,f.t))choices.push(use('eat','食用 +'+food[s.id],true))
      if(s.id==='bandage')choices.push(use('heal','敷药 +25',true,h.hp>=100))
      if(s.id==='lure'||s.fresh&&s.n>valid(s,f.t))choices.push(use('bait','投饵',true))
      if(s.id==='tinder')choices.push(use('put','插到地上'))
      if(s.id==='bundle'&&!s.wet&&light)choices.push(btn('lamp','添进主灯','gold'))
      if(canStow&&!s.contents)choices.push(use('stow','存入营箱',!choices.length))
      if(area==='bag'){
        choices.push(btn('move','移格'))
        const npcs=f.targets.filter(q=>q.type==='npc')
        if(npcs.length)choices.push(btn('guest','交给同伴'))
      }
      choices.push(use('drop','放下'))
    }
    actions=area==='overflow'?'':quantity(ui,s)+choices.join('')
  }else if(worn&&slot==='offHand'&&h.pack.gear.mainHand?.id==='hammer'){
    detail='副手锁定 · 碎岩锤占用双手，卸下主手即可解除。'
  }else{
    detail=(worn?C.slots[slot]:area==='self'?'背架':'第 '+bagName(index)+' 格')+'目前是空的。'
  }
  return boxPanel(head(safe(f.me.name)+'的行囊','左键拿放 · 右键使用 · Ctrl 拆分 · Alt 查看详情 · Shift + 右键放下')+
    `<div class="twin packbody">${satchel(ui,k,f)}${equipment(ui,k,f)}</div>${hr}
    <section class="selection"><div class="fitting">${ghost}</div><div class="explain">${detail}${warning}
    ${actions?row(actions,'verbs'):''}</div></section>
    <footer><span class="hint">${canStow?btn('box:camp','查看营箱','text'):'靠近营箱可直接存放'}</span>
    ${btn('make','查看制作 '+kbd('B'),'text')}</footer>`,'inventory')
}

export function otherPanel(ui:UI,k:Papers,f:Frame){
  const b=pickBox(f,ui)
  if(!b)return boxPanel(head('已经离开容器')+'<p>靠近后再按 '+ui.actionKey+' 查看。</p>','slim')
  const s=pickCell(f,ui)
  const inbox=ui.sel.area==='box'
  const chosen=s?itemDetails(s,f):'选择格子，物品编号固定。'
  const kettle=b.storage==='kettle'
  const controls=s&&ui.sel.area!=='overflow'&&!s.contents?(kettle?'':quantity(ui,s))+btn(inbox?'item:withdraw':'item:stow',inbox?'←　取到身上':'存入容器　→','gold'):''
  const note=kettle?'每格一份。贝肉、潮菜、海盐加任一食材可煮海湾杂烩。':b.storage==='cooler'?'仅收易腐食材和食物，腐坏速度减半。':'打开此箱时制作优先取用箱中材料。'
  const action=kettle?btn('cook','开始慢煮','gold',b.bag.some(v=>!v||!valid(v,f.t))):btn('make','制作 '+kbd('B'),'text')
  return boxPanel(head(b.name,'左键拿放 · Shift 转移 · Ctrl + Shift 转移半叠 · Alt 查看详情')+
    `<div class="twin storage">${satchel(ui,k,f,true)}
    <section class="${b.storage||''}"><div class="subhead"><b>${b.name}　${b.bag.filter(Boolean).length} / ${b.bag.length}</b></div>
      ${bagCard(ui,k,f,b.bag,'box',true)}</section></div>
    ${hr}<div class="actionline"><div>${chosen}${latest(f)}</div>${row(controls)}</div>
    <footer>${btn('bag','行囊 '+kbd(ui.bagKey),'text')}<p class="hint">${note}</p>${action}</footer>`,'inventory container')
}
export function gift(ui:UI,k:Papers,f:Frame){
  const s=pickCell(f,ui)
  const people=f.targets.filter(q=>q.type==='npc'&&q.allowed)
  let info=''
  if(s)info=itemDetails(s,f)+quantity(ui,s)
  if(!people.length)info+='对方不在近处。'
  return boxPanel(head('当面递送')+info+hr+people.map(q=>row(`<b>${safe(q.title)}</b>`+
    (s?.id==='bandage'?btn('treat:'+q.key,'为其敷药'):'')+
    btn('give:'+q.key,'送给'+q.title,'gold',!s),'spread')).join('')+latest(f),'regular')
}

export function pocket(f:Frame,i:number){
  const s=f.me.pack.bag[i]
  if(!s)return {label:'',title:'空位'}
  const verb:Verb|undefined=s.id==='drawing'?'study':wearSlot(s.id)?'equip':s.id==='bandage'?'heal':canEat(s,f.t)?'eat':undefined
  const label=verb==='study'?'研读':verb==='equip'?s.id==='tinder'?'举火':'装备':verb==='heal'?'包扎':verb==='eat'?'吃':s.fresh&&!valid(s,f.t)?'变质':'查看'
  const fresh=s.fresh?' · 保鲜 '+Math.max(0,Math.ceil((s.fresh[0]-f.t)/HZ))+' 秒':''
  return {verb,label,title:name(s,f.t)+' ×'+s.n+' '+effort(s)+fresh+' · '+label}
}
export const categories=['全部','工具','照明','精炼','生存','食物','服饰','建造','可做']
const tabs:Item[]=['drawing','hatchet','tinder','plank','bandage','soup','brim','locker','bench']
const groups:Record<Exclude<Recipe,'bundle'>,number>={
  hatchet:1,bucket:1,spear:1,hammer:1,tinder:2,lantern:2,lens:2,cord:3,plank:3,
  bandage:4,lure:4,satchel:4,frame:4,fruit:5,soup:5,stew:5,pot:5,
  coat:6,brim:6,boots:6,bench:7,rack:7,chime:7,bed:7,bridge:7,locker:7,cooler:7
}
function inTab(a:Frame['craft'][number],tab:number){
  return a.id!=='bundle'&&(tab===0||groups[a.id]===tab||tab===8&&!a.reason)
}
export function chosenRecipes(ui:UI,f:Frame){
  return f.craft.filter(a=>inTab(a,ui.category))
}
function rail(k:Papers,f:Frame,active=-1){
  return '<nav aria-label="制作分类" class="forge-rail categories">'+categories.map((label,i)=>{
    const list=f.craft.filter(a=>inTab(a,i))
    const ready=list.filter(a=>!a.reason).length
    const unlock=list.some(a=>!a.known&&!a.temporary&&a.prototype&&!a.reason)
    return btn((active===-1?'drawer:':'filter:')+i,icon(k,tabs[i])+'<span>'+label+'</span>'+(unlock?'<i>+</i>':ready?'<i>'+ready+'</i>':''),
      (active===i?'on ':'')+(unlock?'discover':ready?'stocked':''),false,label+' · 可做 '+ready+' 项'+(unlock?' · 可研制新品':''))
  }).join('')+'</nav>'
}
function dockTile(k:Papers,f:Frame,code:string,s:Cell,label:string,key=''){
  const life=s?health(s,f.t):null
  const status=s?name(s,f.t)+' '+effort(s)+(s.n>1?' ×'+s.n:''):label||'空格'
  const sub=label||(!s?'':life!==null?Math.ceil(100*life)+'%':'')
  return btn(code,(key?'<small>'+key+'</small>':'')+(s?icon(k,s.id,'glyph',!!s.light)+(s.n>1?'<b>'+s.n+'</b>':''):'')+
    (sub?'<span>'+sub+'</span>':'')+(life===null?'':'<i style="width:'+Math.max(0,Math.round(100*life))+'%"></i>'),
    'pocket'+(s?' filled':' vacant')+(label?' anchor':''),false,status+' · 左键拿放 / 右键使用')
}
export function quickSlots(f:Frame,k:Papers,open=false){
  const pack=f.me.pack,bag=pack.bag,extra=pack.gear.body?.contents
  const main=bag.map((s,i)=>dockTile(k,f,'pocket:'+i,s,'',i<10?String((i+1)%10):'')).join('')
  const worn=(['mainHand','head','body'] as Slot[]).map(slot=>dockTile(k,f,'gear:'+slot,pack.gear[slot],slot==='mainHand'?'手':slot==='head'?'头':'身')).join('')
  return (open?'':rail(k,f))+'<nav class="pockets" aria-label="随身十五格与装备">'+main+'<em></em>'+worn+'</nav>'+
    (extra?'<nav class="sling" aria-label="挎包八格">'+extra.map((s,i)=>dockTile(k,f,'overflow:'+i,s,'')).join('')+'</nav>':'')
}
const roots:Partial<Record<Item,string>>={
  rush:'营地草丛',twig:'营地灌木',flake:'沿路碎石',resin:'松林边',hardwood:'砍树后拾取',moss:'药坡',
  clam:'浅滩',tideleaf:'营地东南',salt:'盐滩',water:'木桶打水',copper:'低潮拾取',lensShard:'盐洞'
}
// Limit ingredient pins to the same visible terrain and drops the renderer can show.
export function materialSite(f:Frame,id:Item){
  const options=[...f.drops.filter(d=>d.stack.id===id&&valid(d.stack,f.t)).map(d=>({x:d.x,z:d.z,name:C.items[id].name})),
    ...f.resources.filter(n=>n.count>0&&n.item===id).map(n=>({x:n.x,z:n.z,name:n.name}))]
  const distance=(q:{x:number;z:number})=>Math.hypot(f.me.x-q.x,f.me.z-q.z)
  return options.sort((a,b)=>distance(a)-distance(b))[0]
}
export function makes(ui:UI,k:Papers,f:Frame,batch?:Recipe){
  const list=chosenRecipes(ui,f)
  const cur=list.find(q=>q.id===ui.recipe)||list[0]
  const left=list.map(q=>{
    const state=q.prepared?'待放':!q.known&&!q.prototype?'锁定':q.reason?q.affordable?'暂缓':'缺料':q.known||q.temporary?'':'研制'
    return btn('recipe:'+q.id,icon(k,q.id)+'<span>'+C.items[q.id].name+'</span><i>'+state+'</i>',
      'recipe'+(q.id===cur.id?' on':'')+(q.reason?' unavailable':q.prepared?' paid':' ready'),false,C.items[q.id].name)
  }).join('')
  let right='<h3>还缺一些材料</h3><p>切换分类可查看缺少的材料和采集地点。</p>'
  if(cur){
    const id=cur.id,r=C.recipes[id]
    const source=f.boxes.find(b=>b.id===f.openBox&&!b.excludeFromCrafting)
    const rows=cur.ingredients.map((a,j)=>{
      const needs=!cur.prepared&&cur.missing[j]>0
      const sub=needs&&isKey(C.recipes,a)&&a!=='bundle'
      const target=needs&&!sub?materialSite(f,a):undefined
      const guide=needs?(sub?'查看做法 ↗':target?'标记附近材料 ↗':roots[a]||''):''
      const text=icon(k,a)+'<span>'+C.items[a].name+(guide?'<small>'+guide+'</small>':'')+'</span><b class="'+(needs?'coral':'mint')+'">'+(cur.prepared?'已付':cur.counts[j]+' / '+cur.costs[j])+'</b>'
      return sub||target?btn('material:'+a,text,'ingredient'):'<div class="ingredient">'+text+'</div>'
    }).join('')
    const reason=cur.reason||(f.me.action&&batch!==id?'正在进行其他动作。':'')
    const result=cur.delivery==='ground'?'物品会落在脚边':cur.delivery==='cursor'?'行囊已满，成品放在手边':cur.delivery==='equip'?'制成后自动装备':'点击图标制作，再按住可连做'
    const action=building(id)?cur.prepared?'继续放置':'预制并选址':batch===id?'按住连做':cur.prototype&&!cur.temporary?'研制并学习':'制作'
    right='<div class="craft-name">'+icon(k,id)+'<div><h3>'+C.items[id].name+(r.amount>1?' ×'+r.amount:'')+'</h3><p class="hint">'+cur.station+' · '+r.seconds+' 秒</p></div></div>'+
      '<p>'+safe(r.info)+'</p>'+
      (!cur.known&&!cur.prototype&&!cur.prepared&&r.station==='铆钉台'?btn('material:bench','先制作铆钉台 ↗','forge-link'):'')+
      '<div class="needline"><b>'+(cur.prepared?'已付材料':source?source.name+'优先':'随身材料')+'</b><small>可用 / 需要</small></div>'+rows+
      '<p class="'+(reason||cur.delivery==='ground'?'coral':'mint')+' reason">'+(reason||(cur.prepared?'已预制，放置时不会再次扣料。':building(id)?'预制时扣料，取消放置可保留预制件。':result))+'</p>'+
      btn('makeBatch:'+id,action,'gold forge-go',!!reason)
  }
  return '<section class="forge" aria-label="制作">'+rail(k,f,ui.category)+
    '<div class="forge-list"><header><b>'+categories[ui.category]+'</b><small>'+list.length+'</small></header><div class="recipes scroller" id="recipes">'+(left||'暂无配方')+'</div></div>'+
    '<div class="formula scroller">'+right+'<footer>W S 分类 · A D 配方 · 空格确认 '+btn('back','收起','text')+'</footer></div></section>'
}

export function quote(f:Frame,ui:UI){
  const c=calendar(f.t)
  const stock=ui.feed==='self'?f.me.pack.dry:f.hopper?.free??0
  const room=Math.max(0,Math.floor((P.lampMax*HZ-f.fuel)/(P.fuelSec*HZ)))
  const limit=Math.min(room,stock)
  const n=limit?clamp(ui.amount,1,limit):0
  const total=f.fuel+P.fuelSec*HZ*n
  const want=DAY-c.local
  return {stock,room,limit,n,total,want,extra:total-want}
}
export function lampPanel(ui:UI,k:Papers,f:Frame){
  const c=calendar(f.t)
  const {stock,room,limit,n,total,want,extra}=quote(f,ui)
  const q=f.hopper
  const bars=Array.from({length:8},(_,i)=>{
    const now=clamp(f.fuel/HZ/P.fuelSec-i,0,1),after=clamp(total/HZ/P.fuelSec-i,0,1)
    return `<i><b style="width:${(100*after).toFixed(1)}%"></b><strong style="width:${(100*now).toFixed(1)}%"></strong></i>`
  }).join('')
  const note=!q?'已离开灯旁。靠近才能亲手添柴。':!room?'还放不下一整捆，不会扣柴。':!stock?
    ui.feed==='box'?'营箱没有可用干柴。':'背架没有干柴。':extra<0?'到天亮还需 '+Math.ceil(-extra/(HZ*P.fuelSec))+' 捆。':'足够守到天亮。'
  const out=c.local+total
  const until=total?(out>DAY?'次日 '+mmss((out-DAY)/HZ):mmss(out/HZ)):'—'
  const home=ui.feed==='box'
  const desc=f.fuel?'燃烧中 · 剩 '+Math.ceil(f.fuel/HZ)+' 秒':'主灯未点燃'
  const label=!n?'暂无可添干柴':f.fuel?'确认添柴 · '+n+' 捆':'添柴并点灯 · '+n+' 捆'
  return boxPanel(head('风箱灯',desc+'　·　'+brief(f))+
    `<p class="hint">在途 ${f.incoming} 捆 · 预计还缺 ${Math.max(0,Math.ceil(((f.fuel||c.dark?want:c.season.night*HZ)-f.fuel)/(HZ*P.fuelSec))-(f.chestWood||0)-f.incoming)} 捆 · ${ui.pickedSource?"已选来源":"请先选择来源"}</p><div class="sources">
       ${btn('feed:box','营箱 '+(f.chestWood??'—')+' 捆',ui.pickedSource&&home?'on':'')}
       ${btn('feed:self','背架 '+f.me.pack.dry+' 捆',ui.pickedSource&&!home?'on':'')}
    </div>
    <div class="firetop"><div><span class="hint">预计燃时</span><div><b>${Math.ceil(total/HZ)}</b> / 160 秒</div></div>
    <span>距天明 ${Math.ceil(want/HZ)} 秒</span></div>
    <div class="fuelbar">${bars}</div>
    <div class="row spread"><span>每捆 20 秒</span><span class="hint">可添 ${limit} 捆</span></div>
    ${hr}
    <div class="row spread">${btn('less','−','adjust',n<=1)}<h3>投入 ${n} 捆</h3>${btn('morewood','＋','adjust',n>=limit)}</div>
    <div class="estimate"><div class="row spread"><span>预计 ${until} 熄灭</span>
    <b class="${extra<0?'coral':'mint'}">${extra===0?'刚好':(extra<0?'缺 ':'余 ')+Math.ceil(Math.abs(extra)/HZ)+' 秒'}</b></div>
    <p>${note}</p></div>
    ${latest(f)}
    ${btn('ignite',label,'gold whole',!n||!q||!ui.pickedSource)}
    <small class="hint">${stock!==f.chestWood&&home&&q?'其余干柴已被预留。':'暖区 7 米；湿柴不能入灯。'}火把不供暖。</small>`,'lamp')
}
export function stationPanel(ui:UI,k:Papers,f:Frame){
  const s=f.stations.find(q=>q.key===ui.site)
  const a=f.targets.find(q=>q.key===ui.site)
  if(!s||!a)return boxPanel(head('已离开工位')+'<p>走近后再试一次。</p>','slim')
  let body=`<p>${a.sub}</p>`
  if(s.kind==='rack'){
    body='<p>两格分开计时。雨中需有遮蔽；提前取回会重新计时。</p>'+[0,1].map(i=>{
      const sec=s.dry?.[i]
      return row(`<b>${bagName(i)}</b>${sec===undefined?'空位':sec>0?'湿柴 · '+Math.ceil(sec/HZ)+' 秒':'干柴'}`+
        (sec===undefined?btn('hang','挂一捆',f.me.pack.wet?'gold':'',!f.me.pack.wet):btn('collect:'+i,'取回',sec>0?'':'gold')),'spread')
    }).join('')+hr+`背架湿柴 ${f.me.pack.wet} 捆　·　干柴 ${f.me.pack.dry} 捆`
  }else if(s.kind==='beacon'){
    body='<p>续亮副灯，可以驱散四周的夜雾。</p>'+hr+row(`潮棱镜 ${amount(f.me.pack.bag,'lens')} / 1`+
      (s.fixed?'<b class="mint">已修复</b>':btn('repair','修灯 · 3 秒','gold')),'spread')
  }else if(s.kind==='bridge'){
    body='<p>一格栈桥。涨潮时仍可通行。要回收这段桥，请在退潮时站到旁边。</p>'
  }else if(s.kind==='locker'||s.kind==='cooler'){
    body='<p>'+C.items[s.kind].detail+'</p>'+hr+btn('box:'+s.key,'打开'+a.title,'gold')
  }else if(s.kind==='pot'&&s.batch){
    const left=Math.max(0,Math.ceil((s.batch.ready-f.t)/HZ))
    body='<p>'+C.items[s.batch.product].name+(left?' · 慢煮还需 '+left+' 秒':' · 已经煮好')+'</p>'+hr+btn('serve','盛取料理','gold',!!left)
  }else if(s.kind==='pot'||s.kind==='bench'){
    const pot=s.kind==='pot'
    const full=f.me.pack.gear.mainHand?.water
    const stored=pot?row('<b>锅中淡水　'+(s.water?'1':'0')+' / 1</b>'+btn('water',s.water?'锅中已有水':full?'交水 · 留下木桶':'需手持满桶',!s.water&&full?'gold':'',!!s.water||!full),'spread')+hr:''
    body=stored+'<p>'+(pot?'点亮主灯后可按配方烹饪，也可放四份食材慢煮。餐盘要打开才参与取料。':'在台旁首次制作，学会后可随身加工。潮棱镜每次都要在台旁打磨。')+'</p>'+hr+
      row((pot?btn('box:'+s.key,'餐盘')+btn('box:kettle-'+s.key,'四格慢煮'):'')+btn('bench:'+(pot?'soup':'lens'),pot?'烹饪':'加工','gold'),'spread')
  }else{
    const note=s.kind==='chime'?'站在铃旁 6 米内，遇到同屏威胁或附近的主灯余火将尽，风信铃会示警。它不能跨屏传话。':s.kind==='bed'?(f.solo?'单人旅程中没有来客。':'一张铺位可以接纳一名来客。'):'挡雨遮阳；不会跳过时间。'
    body=`<p>${note}</p>`+hr+btn('bag','打开行囊','gold')
  }
  if(s.built==='camp')body+=hr+btn('salvage','拆除'+a.title+'…','text')
  return boxPanel(head(a.title)+body+latest(f),'regular station')
}
