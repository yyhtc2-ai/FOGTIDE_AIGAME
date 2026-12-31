import {C,P,DAY,HZ,slots,items,type Item,type Pack,type Human,type Box,type Stack,type Cell,type Gear,type Slot,type Recipe,isKey,clamp} from '../contracts'

export const kg=(g:number)=>Number((g/1000).toFixed(2))+' kg'
export const nameOf=(id:Item)=>C.items[id].name
export const wearSlot=(id:Item):Slot|undefined=>isKey(C.wear,id)?C.wear[id].slot as Slot:undefined
export const countWood=(p:Pack)=>p.dry+p.wet
export const cap=(h:Human)=>(P.baseLoad+Math.floor(h.fitness/P.statStep))*1000
export const food:Partial<Record<Item,number>>={tideleaf:P.tideGain,soup:P.soupGain,fruit:P.fruitGain,stew:P.stewGain}
export const canEat=(s:Cell,t:number)=>!!s&&!!food[s.id]&&valid(s,t)>0
export const valid=(s:Cell,t:number)=>!s?0:s.fresh?s.fresh.filter(x=>x>t).length:s.n
export const stackLimit=(id:Item,storage=false)=>storage&&id==='bundle'?10:C.items[id].stack
export const empty=(n:number):Cell[]=>Array.from({length:n},()=>null)
export function blank():Pack {
  return {rev:0,bag:empty(10),gear:{mainHand:null,offHand:null,body:null,head:null,back:null,waist:null,feet:null},dry:0,wet:0}
}
export function stack(id:Item,n:number,uid:string,t:number,wet=false):Stack{
  const s:Stack={id,n,uid}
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
  return s.fresh?{...s,fresh:s.fresh.slice()}:{...s}
}
export function fork(p:Pack):Pack{
  const gear={...p.gear}
  for(const slot of slots)gear[slot]=copyStack(p.gear[slot])
  return {...p,bag:p.bag.map(copyStack),gear}
}
export function grams(s:Cell){return s?C.items[s.id].grams*s.n+(s.water?C.items.water.grams:0):0}
export function weight(p:Pack){
  let g=countWood(p)*C.items.bundle.grams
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
  for(const s of bag)if(!s)n+=limit;else if(s.id===id&&!!s.wet===wet)n+=Math.max(0,limit-s.n)
  return n
}
export function woodRoom(h:Human){
  if(h.pack.gear.back?.id!=='frame')return 0
  return Math.max(0,Math.min(P.frameCap-countWood(h.pack),Math.floor((cap(h)-weight(h.pack))/C.items.bundle.grams)))
}
/** All-or-nothing stack merge; preserve every batch deadline. Equipment never stacks. */
export function insert(bag:Cell[],src:Stack,storage=false){
  const {id}=src,limit=stackLimit(id,storage)
  if(src.n<1||!Number.isSafeInteger(src.n)||!limit||src.n>room(bag,id,storage,!!src.wet))return false
  let left=src.n
  for(const s of bag){
    if(!s||s.id!==id||!!s.wet!==!!src.wet||s.n>=limit)continue
    const add=Math.min(limit-s.n,left)
    if(s.fresh&&src.fresh)s.fresh.push(...src.fresh.slice(src.n-left,src.n-left+add))
    s.fresh?.sort((a,b)=>a-b)
    s.n+=add;left-=add
    if(left===0)return true
  }
  let serial=0
  while(left>0){
    const i=bag.indexOf(null),n=Math.min(left,limit)
    const entry=copyStack(src)
    entry.n=n
    if(serial)entry.uid+='.'+serial
    if(src.fresh)entry.fresh=src.fresh.slice(src.n-left,src.n-left+n)
    bag[i]=entry;left-=n;serial++
  }
  return true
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
  if(weight(p)+grams(s)>cap(h))return '超出负重上限，先存放一些物品。'
  if(s.id==='bundle'){
    if(p.gear.back?.id!=='frame')return '要先装备木背架。'
    if(countWood(p)+s.n>P.frameCap)return '背架只装六捆干湿柴。'
    if(s.wet)p.wet+=s.n;else p.dry+=s.n
  }else if(!insert(p.bag,s))return '十格行囊放不下，先腾出一格。'
  return ''
}
export function equip(h:Human,idx:number):string{
  const p=fork(h.pack),s=p.bag[idx]
  if(!s)return '这个格子是空的。'
  const slot=wearSlot(s.id)
  if(!slot)return '这不是可穿戴的物件。'
  if(slot==='offHand'&&p.gear.mainHand?.id==='hammer')return '碎岩锤占用双手，先卸下它。'
  p.bag[idx]=null
  const displace:Slot[]=s.id==='hammer'?['mainHand','offHand']:[slot]
  for(const k of displace){
    const old=p.gear[k]
    if(!old)continue
    if(old.water)return '桶里有水，先倒掉或交给锅。'
    if(k==='back'&&countWood(p)>0)return '卸下背架前先把柴存进营箱。'
    if(old.id==='lantern'||old.id==='tinder')old.light=false
    if(!p.bag[idx])p.bag[idx]=old
    else if(!insert(p.bag,old))return '还需一个空格放回副手物品，本次未换装。'
    p.gear[k]=null
  }
  p.gear[slot]=s
  if(s.id==='tinder')s.light=true
  if(s.id==='lantern'&&s.fuel)s.light=true
  if(weight(p)>cap(h))return '换装超过负重上限。'
  p.rev++;h.pack=p
  return ''
}
export function unequip(h:Human,slot:Slot):string{
  const p=fork(h.pack),s=p.gear[slot]
  if(!s)return slot==='offHand'&&p.gear.mainHand?.id==='hammer'?'副手被碎岩锤锁定。':'这里没有装备。'
  if(s.water)return '满桶不能入包，请先倒水。'
  if(slot==='back'&&countWood(p))return '背架上还有柴。'
  if(s.id==='lantern'||s.id==='tinder')s.light=false
  if(!insert(p.bag,s))return '行囊已满，先腾出一格。'
  p.gear[slot]=null;p.rev++;h.pack=p
  return ''
}
export function swapGear(h:Human,id:Gear){
  if(slots.some(k=>h.pack.gear[k]?.id===id))return true
  const idx=h.pack.bag.findIndex(s=>s?.id===id)
  return idx>=0&&equip(h,idx)===''
}
/** The same transfer code serves camp stock, workstation output and trade containers. */
export function transfer(h:Human,b:Box,from:'box'|'self',idx:number,n:number,uid:string){
  const p=fork(h.pack),bag=b.bag.map(copyStack)
  let s:Stack|null=null
  if(from==='self'&&(idx===10||idx===11)){
    if(!Number.isInteger(n)||n<1||n>(idx===10?p.dry:p.wet))return '架上没有这么多柴。'
    if(idx===10)p.dry-=n;else p.wet-=n
    s=stack('bundle',n,uid,0,idx===11)
  }else s=takeAt(from==='box'?bag:p.bag,idx,n,uid)
  if(!s)return '物品或数量已改变。'
  if(from==='self'){
    if(!insert(bag,s,true))return '箱里已放不下。'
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
  const p=h.pack,s=p.bag[index]
  if(!s||!food[s.id])return '这件物品不能直接吃。'
  if(!valid(s,t))return '食物已坏，只能当诱饵。'
  if(h.food>=99.9999)return '已经吃饱了。'
  const gain=food[s.id]!
  takeAt(p.bag,index,1,'meal',t)
  h.food=clamp(h.food+gain);h.hungerTicks=0;p.rev++
  return ''
}
export function nextMeal(h:Human,t:number){
  let idx=-1,due=Infinity
  for(let i=0;i<10;i++){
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
  if(weight(h.pack)+C.items.water.grams>cap(h))return '取水还需要 1 kg 余重。'
  s.water=true;h.pack.rev++
  return ''
}
export function pulseLight(p:Pack){
  const o=p.gear.waist
  if(o?.light&&o.fuel&&--o.fuel<=0){o.light=false;p.rev++}
  const t=p.gear.offHand
  if(t?.light&&t.fuel&&--t.fuel<=0){p.gear.offHand=null;p.rev++}
  p.rev+=burnStored(p.bag)
}
export function burnStored(bag:Cell[]){
  let changes=0
  for(let j=0;j<bag.length;j++){
    const s=bag[j]
    if(s?.id==='tinder'&&s.light&&s.fuel&&--s.fuel<=0){bag[j]=null;changes++}
  }
  return changes
}
export function invariant(h:Human){
  const p=h.pack
  if(p.bag.length!==10||Object.keys(p.gear).length!==7||slots.some(k=>!(k in p.gear)))return false
  if(p.gear.mainHand?.id==='hammer'&&p.gear.offHand)return false
  for(const key of slots){
    const a=p.gear[key]
    if(a&&(a.id==='bucket'?typeof a.water!=='boolean':a.water!==undefined))return false
  }
  if(countWood(p)>P.frameCap||p.wet<0||p.dry<0||!Number.isInteger(p.wet)||!Number.isInteger(p.dry)||countWood(p)&&!p.gear.back||weight(p)>cap(h))return false
  if(slots.some(k=>p.gear[k]&&(p.gear[k]!.n!==1||wearSlot(p.gear[k]!.id)!==k)))return false
  return validCells(p.bag,false)
}
export function validCells(bag:Cell[],store:boolean){
  return bag.every(x=>x===null||x&&isKey(C.items,x.id)&&Number.isInteger(x.n)&&x.n>0&&x.n<=stackLimit(x.id,store)&&!x.water&&(!C.items[x.id].life||x.fresh&&x.fresh.length===x.n))
}
