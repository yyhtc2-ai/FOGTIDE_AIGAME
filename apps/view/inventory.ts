import {C,P,HZ,DAY,calendar,clamp,mmss,slots,bagName,keys,isKey,type Frame,type Input,type Cell,type Item,type Recipe,type Slot,type Verb,type Box,type Human,type Stack,type Target,type PublicActor} from '../../packages/contracts'
import {amount,valid,weight,food,kg,grams,cap,countWood,equip,unequip,wearSlot,canEat,fork} from '../../packages/core/items'
import {type Papers,symbols} from './papers'
import {Rig} from './rig'
import {btn,kbd,row,hr,head,back,tag,boxPanel,brief,safe,stamp,UI,el} from './layout'

export const icon=(k:Papers,id:Item,cls='glyph',lit=false)=>{
  const ref=lit&&(id==='lantern'||id==='tinder')?symbols[id]+'-lit':symbols[id]
  return ref?`<svg aria-hidden="true" class="${cls}" viewBox="0 0 64 64"><use href="#it-${ref}"/></svg>`:
    `<img alt="" class="${cls}" draggable="false" src="${k.icons.get(id)||''}">`
}
const label=(s:Stack)=>s.wet?'湿柴':C.items[s.id].name
const mass=(h:Human)=>`负重　<b class="${weight(h.pack)>cap(h)*.9?'coral':'amber'}">${Number((weight(h.pack)/1000).toFixed(2))}</b> / ${kg(cap(h))}`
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
const bagCard=(ui:UI,k:Papers,f:Frame,items:Cell[],area:'bag'|'box',compact=false)=>{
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
const satchel=(ui:UI,k:Papers,f:Frame,compact=false)=>{
  const h=f.me,p=h.pack
  const detail=(wet:boolean)=>btn('self:'+(wet?11:10),icon(k,'bundle')+(wet?'湿柴 ×'+p.wet:'干柴 ×'+p.dry),
    'loadbutton'+(ui.sel.area==='self'&&ui.sel.index===(wet?11:10)?' on':''),false,'选择背架货物')
  return `<section class="pocket"><div class="subhead"><b>随身　${p.bag.filter(Boolean).length} / 10</b><span>${mass(h)}</span></div>
    ${bagCard(ui,k,f,p.bag,'bag',compact)}
    <div class="rackline"><span>${p.gear.back?'背架　'+countWood(p)+' / 6':'未装背架'}</span>${p.gear.back?detail(false)+detail(true):''}</div>
    </section>`
}
export function pickBox(f:Frame,ui:UI){return f.boxes.find(q=>q.id===ui.site)}
export function pickCell(f:Frame,ui:UI):Cell{
  const {index:i,slot,area}=ui.sel
  const p=f.me.pack
  if(area==='bag')return p.bag[i]
  if(area==='gear')return p.gear[slot]
  if(area==='box')return pickBox(f,ui)?.bag[i]??null
  const n=i===10?p.dry:p.wet
  return n?{id:'bundle',uid:'',n,wet:i===11}:null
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
  }).join('')}</div></section>`
}

export function actionFor(f:Frame,ui:UI,verb:Verb,key='keeper'):Input{
  const s=pickCell(f,ui)
  const i=ui.sel.index,box=pickBox(f,ui)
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
  const life=freshness.length?' · 最早 '+Math.ceil((freshness[0]-f.t)/HZ)+' 秒变质':''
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
    if(worn){
      if(s.id==='lantern')choices.push(s.fuel?use('toggle',s.light?'熄灭':'点亮',true):use('refuel','装树脂并点亮',true))
      if(s.water)choices.push(use('pour','倒弃淡水',true))
      choices.push(use('unequip','卸下',!choices.length,!!preview?.err))
    }else{
      if(wearSlot(s.id))choices.push(use('equip','装备',true,!!preview?.err))
      if(canEat(s,f.t))choices.push(use('eat','食用 +'+food[s.id],true))
      if(s.id==='bandage')choices.push(use('heal','敷药 +25',true,h.hp>=100))
      if(s.id==='lure'||s.fresh&&s.n>valid(s,f.t))choices.push(use('bait','投饵',true))
      if(s.id==='tinder')choices.push(use('put','插到地上'))
      if(s.id==='bundle'&&!s.wet&&light)choices.push(btn('lamp','添进主灯','gold'))
      if(canStow)choices.push(use('stow','存入营箱',!choices.length))
      if(area==='bag'){
        choices.push(btn('move','移格'))
        const npcs=f.targets.filter(q=>q.type==='npc')
        if(npcs.length)choices.push(btn('guest','交给同伴'))
      }
      choices.push(use('drop','放下'))
    }
    actions=quantity(ui,s)+choices.join('')
  }else if(worn&&slot==='offHand'&&h.pack.gear.mainHand?.id==='hammer'){
    detail='副手锁定 · 碎岩锤占用双手，卸下主手即可解除。'
  }else{
    detail=(worn?C.slots[slot]:area==='self'?'背架':'第 '+bagName(index)+' 格')+'目前是空的。'
  }
  return boxPanel(head('老汀的行囊','选中物品预览；点击装备后才会换装。')+
    `<div class="twin packbody">${satchel(ui,k,f)}${equipment(ui,k,f)}</div>${hr}
    <section class="selection"><div class="fitting">${ghost}</div><div class="explain">${detail}${warning}
    ${actions?row(actions,'verbs'):''}</div></section>
    <footer><span class="hint">${canStow?btn('box:camp','查看营箱','text'):'靠近营箱可直接存放'}</span>
    ${btn('make','查看制作 '+kbd('B'),'text')}</footer>`,'inventory')
}

export function otherPanel(ui:UI,k:Papers,f:Frame){
  const b=pickBox(f,ui)
  if(!b)return boxPanel(head('已经离开容器')+'<p>靠近后再按 E 查看。</p>','slim')
  const s=pickCell(f,ui)
  const inbox=ui.sel.area==='box'
  const chosen=s?itemDetails(s,f):'选择格子，物品编号固定。'
  const controls=s?quantity(ui,s)+btn(inbox?'item:withdraw':'item:stow',inbox?'←　取到身上':'存入容器　→','gold'):''
  return boxPanel(head(b.name,'点击左侧随身物品存放，或从右侧取出。')+
    `<div class="twin storage">${satchel(ui,k,f,true)}
    <section><div class="subhead"><b>${b.name}　${b.bag.filter(Boolean).length} / ${b.bag.length}</b></div>
      ${bagCard(ui,k,f,b.bag,'box',true)}</section></div>
    ${hr}<div class="actionline"><div>${chosen}${latest(f)}</div>${row(controls)}</div>
    <footer>${btn('bag','行囊 '+kbd('Tab'),'text')}<p class="hint">背架上的柴不占用随身格。</p>${btn('make','制作 '+kbd('B'),'text')}</footer>`,'inventory container')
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
  const verb:Verb|undefined=wearSlot(s.id)?'equip':s.id==='bandage'?'heal':canEat(s,f.t)?'eat':undefined
  const label=verb==='equip'?s.id==='tinder'?'举火':'装备':verb==='heal'?'包扎':verb==='eat'?'吃':s.fresh&&!valid(s,f.t)?'变质':'查看'
  const fresh=s.fresh?' · 保鲜 '+Math.max(0,Math.ceil((s.fresh[0]-f.t)/HZ))+' 秒':''
  return {verb,label,title:name(s,f.t)+' ×'+s.n+' '+effort(s)+fresh+' · '+label}
}
export function quickSlots(f:Frame,k:Papers){
  return '<nav class="pockets" aria-label="十格行囊">'+f.me.pack.bag.map((s,i)=>{
    const p=pocket(f,i)
    const inner='<small>'+(i+1)%10+'</small>'+(s?icon(k,s.id,'glyph',!!s.light)+'<b>'+(s.n>1?s.n:'')+'</b><span>'+p.label+'</span>':'')
    return btn('pocket:'+i,inner,'pocket'+(s?.id==='tinder'?' spark':''),!s||p.label==='变质',p.title)
  }).join('')+'</nav>'
}
const categories=['全部','照明','食物','工具','建造','可做']
export function chosenRecipes(ui:UI,f:Frame){
  return f.craft.filter(a=>{
    const id=a.id,r=C.recipes[id]
    switch(ui.category){
      case 1:return ['tinder','lantern','lens'].includes(id)
      case 2:return !!food[id]||['lure','pot'].includes(id)
      case 3:return !food[id]&&!['pot','lure','rack','bench','chime','bed','bridge','tinder','lantern','lens'].includes(id)
      case 4:return ['pot','rack','bench','chime','bed','bridge'].includes(id)
      case 5:return !a.reason
      default:return true
    }
  })
}
export function makes(ui:UI,k:Papers,f:Frame){
  const list=chosenRecipes(ui,f)
  const headers=categories.map((p,i)=>btn('filter:'+i,p,i===ui.category?'on':'')).join('')
  const cur=list.find(q=>q.id===ui.recipe)||list[0]
  const left=list.map(q=>btn('recipe:'+q.id,icon(k,q.id)+`<span>${C.items[q.id].name}</span><i>${q.reason?'—':'可做'}</i>`,
    'recipe'+(q.id===cur.id?' on':''))).join('')
  let right='<p>暂无可做的配方。先去附近寻找材料。</p>'
  if(cur){
    const id=cur.id,r=C.recipes[id]
    const rows=r.inputs.map((a,j)=>{
      const count=cur.counts[j]
      return `<div class="ingredient">${icon(k,a.id as Item)}<span>${C.items[a.id as Item].name}</span>
        <b class="${count<a.n?'coral':'mint'}">${count} / ${a.n}</b></div>`
    }).join('')
    const reason=cur.reason||(f.me.action?'正在进行其他动作。':'')
    right=`<div class="craft-name">${icon(k,id)}<div><h3>${C.items[id].name} ×${r.amount}</h3>
       <p class="hint">${cur.station}　·　${r.seconds} 秒</p></div></div>
       <p>${safe(r.info)}</p>
       <div class="needline"><b>每批材料</b><small>可用 / 需要</small></div>${rows}
       <p class="${reason?'coral':'mint'} reason">${reason||'材料齐了，可以开工。'}</p>
       <div class="row spread">${btn('bag','查看行囊 '+kbd('Tab'),'text')}
       ${btn('makeBatch:'+id,'制作一批','gold',!!reason)}</div>`
  }
  return boxPanel(head('制作','只计算完工时仍新鲜的随身材料与近处可用容器。')+
    '<nav class="categories">'+headers+'</nav>'+
    `<div class="bench"><div class="recipes scroller" id="recipes">${left||'没有匹配的配方。'}</div><div class="formula scroller">${right}</div></div>`,'craft')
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
  }else if(s.kind==='pot'||s.kind==='bench'){
    const pot=s.kind==='pot'
    const full=f.me.pack.gear.mainHand?.water
    const stored=pot?row('<b>锅中淡水　'+(s.water?'1':'0')+' / 1</b>'+btn('water',s.water?'锅中已有水':full?'交水 · 留下木桶':'需手持满桶',!s.water&&full?'gold':'',!!s.water||!full),'spread')+hr:''
    body=stored+'<p>'+(pot?'点亮主灯才能煮羹。依次取用随身、餐盘、近旁营箱的材料。陶碗羹先用锅中水。':'近身加工。可以制作桥段、锤、棱镜、蓑衣和灯。')+'</p>'+hr+
      row((pot?btn('box:'+s.key,'餐盘'):'')+btn('bench:'+(pot?'soup':'lens'),pot?'烹饪':'加工','gold'),'spread')
  }else{
    const note=s.kind==='chime'?'站在铃旁 6 米内，遇到同屏威胁或附近的主灯余火将尽，风信铃会示警。它不能跨屏传话。':s.kind==='bed'?'一张铺位可以接纳一名来客。':'挡雨遮阳；不会跳过时间。'
    body=`<p>${note}</p>`+hr+btn('bag','打开行囊','gold')
  }
  if(s.built==='camp')body+=hr+btn('salvage','拆除'+a.title+'…','text')
  return boxPanel(head(a.title)+body+latest(f),'regular station')
}
