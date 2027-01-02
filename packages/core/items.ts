import {BAG_SLOTS,DRY_CARGO,WET_CARGO} from '../contracts'
import {C,P,HZ,slots,type Item,type Pack,type Human,type Box,type Stack,type Cell,type Gear,type Slot,isKey,clamp} from '../contracts'

export const kg=(g:number)=>Number((g/1000).toFixed(2))+' kg'
export const nameOf=(id:Item)=>C.items[id].name
export const wearSlot=(id:Item):Slot|undefined=>isKey(C.wear,id)?C.wear[id].slot as Slot:undefined
export const countWood=(p:Pack)=>p.dry+p.wet+(p.cursor?.id==='bundle'?p.cursor.n:0)
export const cap=(h:Human)=>(P.baseLoad+Math.floor(h.fitness/P.statStep))*1000
// The player's pockets are slot-based. NPCs still need a mass budget for supply orders.
export const carryLimit=(h:Human)=>h.slotCarry?Infinity:cap(h)
export const food:Partial<Record<Item,number>>={tideleaf:P.tideGain,soup:P.soupGain,fruit:P.fruitGain,stew:P.stewGain,chowder:42,mash:10}
export const canEat=(s:Cell,t:number)=>!!s&&!!food[s.id]&&valid(s,t)>0
export const valid=(s:Cell,t:number)=>!s?0:s.fresh?s.fresh.filter(x=>x>t).length:s.n
export const stackLimit=(id:Item,storage=false)=>storage&&id==='bundle'?10:C.items[id].stack
export const empty=(n:number):Cell[]=>Array.from({length:n},()=>null)
export function blank():Pack {
  return {rev:0,bag:empty(BAG_SLOTS),gear:{mainHand:null,offHand:null,body:null,head:null,back:null,waist:null,feet:null},dry:0,wet:0}
}
export function stack(id:Item,n:number,uid:string,t:number,wet=false):Stack{
  const s:Stack={id,n,uid}
  if(id==='satchel')s.contents=empty(8)
  if(id==='drawing')s.teaches='locker'
  if(id==='hatchet')s.uses=P.axeUses
  if(id==='spear')s.uses=P.spearUses
  if(id==='hammer')s.uses=P.hammerUses
  if(id==='tinder'){s.fuel=HZ*P.tinderSec;s.light=false}
  if(id==='lantern'){s.fuel=0;s.light=false}
  if(id==='bucket')s.water=false
  if(id==='bundle')s.wet=wet
  if(C.items[id].life)s.fresh=Array(n).fill(t+C.items[id].life*HZ)
  return s
}
export function copyStack(s:Stack):Stack
export function copyStack(s:Cell):Cell
export function copyStack(s:Cell):Cell{
  if(!s)return null
  if(s.contents)return {...s,contents:s.contents.map(copyStack)}
  return s.fresh?{...s,fresh:s.fresh.slice()}:{...s}
}
export function fork(p:Pack):Pack{
  const gear={...p.gear}
  for(const slot of slots)gear[slot]=copyStack(p.gear[slot])
  return {...p,...(p.cursor?{cursor:copyStack(p.cursor)}:{}),bag:p.bag.map(copyStack),gear}
}
export const overflow=(p:Pack)=>p.gear.body?.id==='satchel'?p.gear.body.contents:undefined
export function grams(s:Cell):number{
  return s?C.items[s.id].grams*s.n+(s.water?C.items.water.grams:0)+(s.contents?.reduce((n,q)=>n+grams(q),0)??0):0
}
export function accepts(b:Box,s:Stack){
  if(s.id==='satchel'||s.water)return false
  if(b.storage==='cooler')return !!C.items[s.id].life
  if(b.storage==='kettle')return ingredients.has(s.id)
  return true
}
export const ingredients=new Set<Item>(['clam','tideleaf','berry','fruit','salt','soup','stew','chowder','mash'])
export function freshness(s:Stack,t:number){
  if(!s.fresh)return 1
  return clamp((s.fresh[0]-t)/(C.items[s.id].life*HZ),0,1)
}
/** Deadlines already age at normal speed as world time advances. Apply only the difference. */
export function age(s:Stack,t:number,dt:number,rate=1,cold=false){
  if(s.contents)for(const part of s.contents)if(part)age(part,t,dt,1,cold)
  if(!s.fresh)return
  const offset=dt*(1-rate*(cold?.75:1))
  for(let i=0;i<s.n;i++){
    const until=s.fresh[i]
    if(until>t)s.fresh[i]=Math.max(0,until+offset)
    if(s.fresh[i]<=t+dt)s.fresh[i]=0
  }
}
export function weight(p:Pack){
  let g=(p.dry+p.wet)*C.items.bundle.grams+grams(p.cursor??null)
  for(const k of slots)g+=grams(p.gear[k])
  for(const v of p.bag)g+=grams(v)
  return g
}
export function amount(bag:Cell[],id:Item,t=0,wet=false){
  let n=0
  for(const s of bag)if(s?.id===id&&(id!=='bundle'||!!s.wet===wet))n+=valid(s,t)
  return n
}
export function room(bag:Cell[],id:Item,storage=false,wet=false){
  const limit=stackLimit(id,storage)
  let n=0
  for(const s of bag)if(!s)n+=limit;else if(s.id===id&&!!s.wet===wet&&(!s.fresh||s.fresh[0]>0))n+=Math.max(0,limit-s.n)
  return n
}
/** Restore working space in an autonomous pack without spending bait or touching edible units. */
export function compactSpoiled(p:Pack,t:number){
  const bag=p.bag
  if(bag.filter(a=>!a).length>=3)return 0
  let freed=0
  for(let i=bag.length-1;i>0;i--){
    const src=bag[i]
    if(!src?.fresh||valid(src,t))continue
    for(let j=0;j<i&&bag[i];j++){
      const dst=bag[j]
      if(!dst||!compatible(src,dst)||valid(dst,t))continue
      const n=Math.min(src.n,stackLimit(src.id)-dst.n)
      if(!n)continue
      merge(dst,takeAt(bag,i,n,'merged')!)
      if(!bag[i])freed++
      p.rev++
    }
  }
  return freed
}
export function woodRoom(h:Human){
  if(h.pack.gear.back?.id!=='frame')return 0
  return Math.max(0,Math.min(P.frameCap-countWood(h.pack),Math.floor((carryLimit(h)-weight(h.pack))/C.items.bundle.grams)))
}
export function compatible(a:Stack,b:Stack){
  return a.id===b.id&&!!a.wet===!!b.wet&&!a.water&&!b.water&&!a.contents&&!b.contents&&
    (!a.fresh||!!b.fresh&&!!a.fresh[0]===!!b.fresh[0])
}
/** Only accepted units contribute to the stack's weighted expiration. */
function merge(target:Stack,part:Stack){
  if(target.fresh&&part.fresh){
    const dates=target.fresh.concat(part.fresh)
    target.fresh=dates.fill(dates.reduce((sum,t)=>sum+t,0)/dates.length)
  }
  target.n+=part.n
}
export type Destination={bag:Cell[]; owner:string; storage?:boolean; single?:boolean; idx?:number}
export type MoveResult={accepted:number; remainder:number; reason:''|'PARTIAL'|'SLOT_REJECTED'|'TARGET_MOVED'
  locations:{owner:string;idx:number;uid:string;n:number}[]}
/** All regions are searched for partial stacks before empty slots. A remainder stays in its source slot. */
export function tryMove(source:Cell[],idx:number,uid:string,qty:number,to:Destination[],next:()=>string):MoveResult{
  const src=source[idx],locations:MoveResult['locations']=[]
  if(!src||uid!==src.uid||!Number.isSafeInteger(qty)||qty<1||qty>src.n)
    return {accepted:0,remainder:src?.n??0,reason:'TARGET_MOVED',locations}
  let left=qty
  for(const vacant of [false,true])for(const d of to){
    if(!left)break
    const limit=d.single?1:stackLimit(src.id,d.storage)
    if(!limit||src.water||d.storage&&src.contents||src.contents===d.bag)continue
    for(let i=d.idx??0;i<d.bag.length&&left;i++){
      if(d.idx!==undefined&&i!==d.idx)break
      if(i<0||!Number.isInteger(i)||source===d.bag&&i===idx)continue
      const dest=d.bag[i]
      if(!dest!==vacant||dest&&!compatible(dest,src))continue
      const n=Math.min(limit-(dest?.n??0),left)
      if(n<=0)continue
      const part=takeAt(source,idx,n,n===src.n?src.uid:dest?'merged':next())!
      if(dest)merge(dest,part)
      else d.bag[i]=part
      locations.push({owner:d.owner,idx:i,uid:d.bag[i]!.uid,n});left-=n
    }
  }
  return {accepted:qty-left,remainder:source[idx]?.n??0,locations,reason:left===0?'':left===qty?'SLOT_REJECTED':'PARTIAL'}
}
function capacity(to:Destination[],src:Stack){
  let count=0
  for(const d of to){
    const limit=d.single?1:stackLimit(src.id,d.storage)
    for(const dest of d.bag)
      if(!dest)count+=limit
      else if(compatible(dest,src))count+=Math.max(0,limit-dest.n)
  }
  return count
}
export function insert(bag:Cell[],src:Stack,storage=false){
  const to=[{bag,owner:'slot',storage}]
  if(src.n<1||!Number.isSafeInteger(src.n)||src.water||storage&&src.contents||src.n>capacity(to,src))return false
  let serial=0
  return !tryMove([copyStack(src)],0,src.uid,src.n,to,()=>src.uid+'.'+(++serial)).reason
}
export function takeAt(bag:Cell[],idx:number,n:number,uid:string,t?:number):Stack|null{
  const cell=bag[idx]
  if(!cell||!Number.isSafeInteger(n)||n<=0||(t!==undefined?valid(cell,t):cell.n)<n)return null
  if(cell.n===n){bag[idx]=null;return cell}
  const part=copyStack(cell)
  part.uid=uid;part.n=n
  if(cell.fresh){
    const offset=t===undefined?0:cell.fresh.findIndex(e=>e>t)
    if(offset<0)return null
    part.fresh=cell.fresh.splice(offset,n)
  }
  cell.n-=n
  return part
}
/** Splitting a stack creates exactly one new physical instance and preserves expiry order. */
export function fromCursor(p:Pack,n:number,uid:string,t?:number){
  const single=[p.cursor??null],part=takeAt(single,0,n,uid,t)
  if(!single[0])delete p.cursor
  return part
}
export function consume(bag:Cell[],id:Item,n:number,t=0,wet=false){
  if(n<0||!Number.isSafeInteger(n)||amount(bag,id,t,wet)<n)return false
  while(n-->0){
    let index=-1,earliest=Infinity
    for(let j=0;j<bag.length;j++){
      const s=bag[j]
      if(!s||s.id!==id||id==='bundle'&&!!s.wet!==wet)continue
      const time=s.fresh?s.fresh.find(v=>v>t):0
      if(time!==undefined&&time<earliest){index=j;earliest=time}
    }
    if(index===-1||!takeAt(bag,index,1,'spent',t))throw Error('物品账本异常 / '+id)
  }
  return true
}
export function receive(h:Human,p:Pack,s:Stack):string {
  if(s.water)return '满桶不能放进行囊。'
  if(weight(p)+grams(s)>carryLimit(h))return '超出负重上限，先存放一些物品。'
  if(s.id==='bundle'){
    if(p.gear.back?.id!=='frame')return '要先装备木背架。'
    if(countWood(p)+s.n>P.frameCap)return '背架只装六捆干湿柴。'
    if(s.wet)p.wet+=s.n;else p.dry+=s.n
  }else{
    const to:Destination[]=[{bag:p.bag,owner:'bag'}],extra=overflow(p)
    if(extra&&!s.contents)to.push({bag:extra,owner:p.gear.body!.uid})
    if(s.n>capacity(to,s))return '行囊放不下，先腾出一格。'
    let serial=0
    if(tryMove([copyStack(s)],0,s.uid,s.n,to,()=>s.uid+'.'+(++serial)).reason)return '行囊放不下。'
  }
  return ''
}
export function equip(h:Human,idx:number):string{
  const p=fork(h.pack),s=idx===-1?p.cursor:p.bag[idx]
  if(!s)return '这个格子是空的。'
  const slot=wearSlot(s.id)
  if(!slot)return '这不是可穿戴的物件。'
  if(slot==='offHand'&&p.gear.mainHand?.id==='hammer')return '碎岩锤占用双手，先卸下它。'
  if(idx===-1)delete p.cursor
  else p.bag[idx]=null
  const displace:Slot[]=s.id==='hammer'?['mainHand','offHand']:[slot]
  for(const k of displace){
    const old=p.gear[k]
    if(!old)continue
    if(old.water)return '桶里有水，先倒掉或交给锅。'
    if(k==='back'&&countWood(p)>0)return '卸下背架前先把柴存进营箱。'
    if(old.id==='lantern'||old.id==='tinder')old.light=false
    if(idx===-1&&!p.cursor)p.cursor=old
    else if(idx!==-1&&!p.bag[idx])p.bag[idx]=old
    else if(!insert(p.bag,old))return '还需一个空格放回副手物品，本次未换装。'
    p.gear[k]=null
  }
  p.gear[slot]=s
  if(s.id==='tinder')s.light=true
  if(s.id==='lantern'&&s.fuel)s.light=true
  if(weight(p)>carryLimit(h))return '换装超过负重上限。'
  p.rev++;h.pack=p
  return ''
}
export function unequip(h:Human,slot:Slot,toCursor=false):string{
  const p=fork(h.pack),s=p.gear[slot]
  if(!s)return slot==='offHand'&&p.gear.mainHand?.id==='hammer'?'副手被碎岩锤锁定。':'这里没有装备。'
  if(s.water)return '满桶不能入包，请先倒水。'
  if(slot==='back'&&countWood(p))return '背架上还有柴。'
  if(s.id==='lantern'||s.id==='tinder')s.light=false
  if(toCursor){
    if(p.cursor)return '请先放下手边物品。'
    p.cursor=s
  }else if(!insert(p.bag,s))return '行囊已满，先腾出一格。'
  p.gear[slot]=null;p.rev++;h.pack=p
  return ''
}
export function swapGear(h:Human,id:Gear){
  if(slots.some(k=>h.pack.gear[k]?.id===id))return true
  const idx=h.pack.bag.findIndex(s=>s?.id===id)
  return idx>=0&&equip(h,idx)===''
}
/** Ground pickups can be partial. The caller keeps the original entity for any unaccepted quantity. */
export function collect(h:Human,p:Pack,source:Cell[],next:()=>string){
  const src=source[0]!,slot=wearSlot(src.id)
  const result:MoveResult&{displaced?:Stack;full?:boolean}={accepted:0,remainder:src.n,locations:[],reason:'SLOT_REJECTED'}
  let free=carryLimit(h)-weight(p)
  const equipped=slot&&p.gear[slot]
  if(slot&&(!equipped||src.id==='satchel')&&(!equipped||equipped.id==='satchel'||equipped.id==='coat')
    &&!(slot==='offHand'&&p.gear.mainHand?.id==='hammer')&&!(src.id==='hammer'&&p.gear.offHand)){
    const displace=equipped?.id==='satchel'?equipped:undefined
    if(displace)free+=grams(displace)
    if(grams(src)<=free){
      if(equipped&&!displace&&!insert(p.bag,equipped))result.displaced=equipped
      if(displace)result.displaced=displace
      p.gear[slot]=src
      if((src.id==='lantern'||src.id==='tinder')&&src.fuel)src.light=true
      source[0]=null
      return {...result,accepted:1,remainder:0,reason:'' as const,locations:[{owner:slot,idx:0,uid:src.uid,n:1}]}
    }
  }
  const limit=Math.min(src.n,Math.floor(free/Math.max(1,grams(src)/src.n)))
  if(limit<=0||src.contents)return result
  if(src.id==='bundle'){
    const n=Math.min(limit,p.gear.back?P.frameCap-countWood(p):0)
    if(n>0){
      const part=takeAt(source,0,n,'frame')!
      if(part.wet)p.wet+=n;else p.dry+=n
      result.accepted=n;result.remainder-=n
      result.locations.push({owner:'frame',idx:part.wet?WET_CARGO:DRY_CARGO,uid:p.gear.back!.uid,n})
    }
  }else{
    const extra=overflow(p),to:Destination[]=[{bag:p.bag,owner:'bag'}]
    if(extra)to.push({bag:extra,owner:p.gear.body!.uid})
    Object.assign(result,tryMove(source,0,src.uid,limit,to,next))
    if(result.accepted<limit){
      result.full=true
      const cursor=[p.cursor??null]
      const held=tryMove(source,0,src.uid,limit-result.accepted,[{bag:cursor,owner:'cursor'}],next)
      result.accepted+=held.accepted;result.remainder=held.remainder;result.locations.push(...held.locations)
      if(cursor[0])p.cursor=cursor[0]
    }
  }
  result.reason=result.remainder?result.accepted?'PARTIAL':'SLOT_REJECTED':''
  return result
}

export function storeIn(b:Box,bag:Cell[],part:Stack){
  if(!accepts(b,part))return false
  if(b.storage!=='kettle')return insert(bag,part,true)
  if(part.n!==1||!bag.includes(null))return false
  bag[bag.indexOf(null)]=part
  return true
}
/** Shift-click may fill the last free space. Explicit quantities and orders stay all-or-nothing. */
export function tradeLimit(h:Human,b:Box,fromBox:boolean,src:Stack){
  if(!fromBox){
    if(!accepts(b,src))return 0
    if(b.storage==='kettle')return Number(b.bag.includes(null))
    return capacity([{bag:b.bag,owner:b.id,storage:true}],src)
  }
  if(src.id==='bundle')return woodRoom(h)
  const p=h.pack,extra=overflow(p)
  const space:Destination[]=[{bag:p.bag,owner:'bag'}]
  if(extra&&!src.contents)space.push({bag:extra,owner:p.gear.body!.uid})
  const limit=Math.floor((carryLimit(h)-weight(p))/Math.max(1,grams(src)/src.n))
  return Math.max(0,Math.min(limit,capacity(space,src)))
}
/** The same transfer code serves camp stock, workstation output and trade containers. */
export function transfer(h:Human,b:Box,from:'box'|'self'|'overflow',idx:number,n:number,uid:string){
  const p=fork(h.pack),bag=b.bag.map(copyStack)
  if(from!=='box'&&b.storage==='kettle'&&n>1)n=1
  let s:Stack|null=null
  if(from==='self'&&(idx===DRY_CARGO||idx===WET_CARGO)){
    if(!Number.isInteger(n)||n<1||n>(idx===DRY_CARGO?p.dry:p.wet))return '架上没有这么多柴。'
    if(idx===DRY_CARGO)p.dry-=n;else p.wet-=n
    s=stack('bundle',n,uid,0,idx===WET_CARGO)
  }else s=takeAt(from==='box'?bag:from==='overflow'?overflow(p)??[]:p.bag,idx,n,uid)
  if(!s)return '物品或数量已改变。'
  if(from!=='box'){
    if(!storeIn(b,bag,s))return accepts(b,s)?'容器里已放不下。':'这件东西不符合容器要求。'
  }else{
    const error=receive(h,p,s)
    if(error)return error
  }
  p.rev++;h.pack=p
  b.bag=bag;b.rev++
  return ''
}
export function useTool(h:Human){
  const s=h.pack.gear.mainHand
  if(!s||s.uses===undefined)return false
  s.uses--;h.pack.rev++
  if(s.uses===0){h.pack.gear.mainHand=null;return true}
  return false
}
export function eat(h:Human,index:number,t:number){
  const p=h.pack,s=index===-1?p.cursor:p.bag[index]
  if(!s||!food[s.id])return '这件物品不能直接吃。'
  if(!valid(s,t))return '食物已坏，只能当诱饵。'
  if(h.food>=99.9999)return '已经吃饱了。'
  const gain=food[s.id]!
  if(index===-1)fromCursor(p,1,'meal',t)
  else takeAt(p.bag,index,1,'meal',t)
  h.food=clamp(h.food+gain);h.hungerTicks=0;p.rev++
  return ''
}
export function nextMeal(h:Human,t:number){
  let idx=-1,due=Infinity
  for(let i=0;i<h.pack.bag.length;i++){
    const s=h.pack.bag[i]
    if(!s||!canEat(s,t))continue
    const deadline=s.fresh?.find(v=>v>t)??Number.MAX_SAFE_INTEGER
    if(deadline<due){idx=i;due=deadline}
  }
  return idx
}
export function lights(p:Pack){
  const t=p.gear.offHand,o=p.gear.waist
  return {torch:!!(t&&t.light&&t.fuel),oil:!!(o&&o.light&&o.fuel)}
}
export function lampDistance(p:Pack){
  const o=p.gear.waist,t=p.gear.offHand
  return o?.light&&o.fuel?5:t?.light&&t.fuel?4:0
}
export function fillBucket(h:Human):string{
  const s=h.pack.gear.mainHand
  if(s?.id!=='bucket')return '需要把空木桶拿在主手。'
  if(s.water)return '桶已经满了。'
  if(weight(h.pack)+C.items.water.grams>carryLimit(h))return '取水还需要 1 kg 余重。'
  s.water=true;h.pack.rev++
  return ''
}
export function pulseLight(p:Pack){
  const o=p.gear.waist
  if(o?.light&&o.fuel&&--o.fuel<=0){o.light=false;p.rev++}
  const t=p.gear.offHand
  if(t?.light&&t.fuel&&--t.fuel<=0){p.gear.offHand=null;p.rev++}
  if(p.cursor?.id==='tinder'&&p.cursor.light&&p.cursor.fuel&&--p.cursor.fuel<=0){delete p.cursor;p.rev++}
  if(p.cursor?.contents)p.rev+=burnStored(p.cursor.contents)
  p.rev+=burnStored(p.bag)
  if(overflow(p))p.rev+=burnStored(overflow(p)!)
}
export function burnStored(bag:Cell[]){
  let changes=0
  for(let j=0;j<bag.length;j++){
    const s=bag[j]
    if(s?.contents)changes+=burnStored(s.contents)
    if(s?.id==='tinder'&&s.light&&s.fuel&&--s.fuel<=0){bag[j]=null;changes++}
  }
  return changes
}
function validState(s:Stack,equipped=false){
  if(typeof s.uid!=='string'||!s.uid||s.uid.length>80)return false
  if(s.id==='satchel'?!validSatchel(s):s.contents!==undefined)return false
  if(s.id==='drawing'?s.teaches!=='locker':s.teaches!==undefined)return false
  if(s.id==='bucket'?typeof s.water!=='boolean'||s.water&&!equipped:s.water!==undefined)return false
  if(s.id==='bundle'?typeof s.wet!=='boolean':s.wet!==undefined)return false
  const uses=s.id==='hatchet'?P.axeUses:s.id==='spear'?P.spearUses:s.id==='hammer'?P.hammerUses:0
  if(uses?!Number.isSafeInteger(s.uses)||s.uses!<1||s.uses!>uses:s.uses!==undefined)return false
  if(s.id==='tinder'||s.id==='lantern'){
    const max=(s.id==='tinder'?P.tinderSec:P.lanternSec)*HZ
    if(!Number.isSafeInteger(s.fuel)||s.fuel!<0||s.fuel!>max||typeof s.light!=='boolean'||!s.fuel&&(s.id==='tinder'||s.light))return false
  }else if(s.fuel!==undefined||s.light!==undefined)return false
  return !C.items[s.id].life?s.fresh===undefined:Array.isArray(s.fresh)&&s.fresh.length===s.n&&s.fresh.every((v,i)=>Number.isFinite(v)&&v>=0&&(!i||v>=s.fresh![i-1]))
}
export function invariant(h:Human){
  const p=h.pack
  if(!Number.isSafeInteger(p.rev)||p.rev<0)return false
  if(p.bag.length!==BAG_SLOTS||Object.keys(p.gear).length!==7||slots.some(k=>!(k in p.gear)))return false
  if(p.gear.mainHand?.id==='hammer'&&p.gear.offHand)return false
  for(const key of slots){
    const a=p.gear[key]
    if(a&&(!isKey(C.items,a.id)||a.n!==1||wearSlot(a.id)!==key||!validState(a,true)))return false
  }
  if(!validCells(p.bag,false)||p.cursor!==undefined&&(!p.cursor||!validCells([p.cursor],true)))return false
  if(countWood(p)>P.frameCap||p.wet<0||p.dry<0||!Number.isInteger(p.wet)||!Number.isInteger(p.dry)||countWood(p)&&!p.gear.back||weight(p)>carryLimit(h))return false
  return true
}
function validSatchel(s:Stack):boolean{
  return Array.isArray(s.contents)&&s.contents.length===8&&s.contents.every(q=>q===null||q.id!=='satchel'&&!q.contents)&&validCells(s.contents,false)
}
export function validCells(bag:Cell[],store:boolean):boolean{
  return bag.every(x=>x===null||x&&isKey(C.items,x.id)&&Number.isInteger(x.n)&&x.n>0&&x.n<=stackLimit(x.id,store)&&validState(x))
}
