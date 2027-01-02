import {C,keys,dist2,type Tech,type Human,type Box,type Recipe,type Payment,type Item,type Station,type Cell} from '../contracts'
import type {Session} from './world'
import {amount,copyStack,fork,nameOf,overflow,takeAt,valid} from './items'
import {availableBox} from './kitchen'

const none:Tech={wood:0,optics:0,kitchen:0,lost:0}
const dimensions=keys(none)
export function techFor(id:Recipe){
  const station=C.recipes[id].station
  const required={...none}
  if(station==='铆钉台'){
    if(id==='lens'||id==='lantern'||id==='cooler')required.optics=1
    else required.wood=1
  }
  if(station==='石臼锅')required.kitchen=1
  return {required,temporary:station==='石臼锅'||id==='lens',station}
}
export function qualifies(actual:Partial<Tech>,required:Partial<Tech>,margin=0){
  return dimensions.every(d=>(actual[d]??0)+margin>=(required[d]??0))
}
/** A bench teaches on success. Meals require a real hot pot, and lens grinding always needs a bench. */
export function knowledge(s:Session,h:Human,id:Recipe){
  const {required,temporary,station:label}=techFor(id)
  const own={...none,...h.personalTech},levels={...own}
  const known=!temporary&&(qualifies(own,required)||!!h.learned?.includes(id))
  const kind=label==='石臼锅'?'pot':label==='铆钉台'?'bench':undefined
  const station=kind&&!known?s.w.structures.filter(q=>q.kind===kind&&(!q.built||q.built===h.side)&&s.near(h,q,kind==='bench'?4:undefined))
    .sort((a,b)=>dist2(a,h)-dist2(b,h)||a.key.localeCompare(b.key))[0]:undefined
  if(station?.kind==='bench'){levels.wood++;levels.optics++}
  if(station?.kind==='pot')levels.kitchen++
  const prototype=!!station&&qualifies(levels,required)
  const hint=qualifies(levels,required,1)
  return {station,known,prototype,hint,temporary,required,levels}
}
export function learn(s:Session,h:Human,id:Recipe){
  const {temporary,required}=techFor(id)
  if(temporary||qualifies(h.personalTech??none,required)||h.learned?.includes(id))return false
  ;(h.learned??=[]).push(id)
  s.event('learn',h.id,id,true)
  s.for(h,'学会了'+nameOf(id)+'，离开铆钉台也能制作。','good')
  return true
}
export function costs(inputs:readonly {id:string;n:number}[],mod=1){
  const total=new Map<Item,number>()
  if(!Number.isFinite(mod)||mod<=0)throw Error('材料倍率无效')
  for(const part of inputs){
    const id=part.id as Item
    if(!Object.hasOwn(C.items,id)||!Number.isSafeInteger(part.n)||part.n<1)throw Error('配方材料无效')
    total.set(id,(total.get(id)??0)+part.n)
  }
  return [...total].map(([id,n])=>({id,n:Math.max(1,Math.floor(n*mod+.5))}))
}
/** Optional life costs are opt-in. No ordinary coast recipe takes life. */
export function lifeAfterCost(hp:number,due:number){
  return Number.isFinite(hp)&&Number.isFinite(due)&&hp>0&&due>=0&&Math.ceil(hp)>=due?Math.max(1,hp-due):undefined
}
export function materialBoxes(s:Session,h:Human,station?:Station,manual=false){
  if(h.id===s.player.id&&(manual||!s.w.auto)){
    const box=availableBox(s,h,s.openBox)
    return box&&!box.excludeFromCrafting?[box]:[]
  }
  // Companions have their own camp stock permissions and lease accounting.
  const stock=h.side==='camp'?s.camp:h.side==='east'?s.outpost:undefined
  const tray=station?.kind==='pot'?s.w.crates.find(b=>b.id===station.key&&b.faction===h.side):undefined
  const result:Box[]=[]
  if(tray&&!tray.excludeFromCrafting)result.push(tray)
  if(stock&&!stock.excludeFromCrafting&&(s.near(h,stock)||station&&s.near(station,stock)))result.push(stock)
  return result
}
type Source={owner:string; rev:number; bag:Cell[]; box?:Box}
export function planCost(s:Session,h:Human,id:Recipe,end:number,station?:Station,manual=false){
  const p=h.pack
  const boxes=materialBoxes(s,h,station,manual)
  const sources:Source[]=boxes.map(box=>({owner:box.id,box,rev:box.rev,bag:box.bag}))
  sources.push({owner:'bag',rev:p.rev,bag:p.bag})
  const extra=overflow(p)
  if(extra)sources.push({owner:'overflow',rev:p.rev,bag:extra})
  if(p.cursor)sources.push({owner:'cursor',rev:p.rev,bag:[p.cursor]})
  const payment:Payment={actor:h.id,id,packRev:p.rev,picks:[],...(station?{station:station.key}:{})}
  const counts:number[]=[],missing:number[]=[],claims:{key:string;n:number}[]=[]
  const inputs=costs(C.recipes[id].inputs,h.ingredientMod)
  let reason=''
  for(const {id:item,n} of inputs){
    let total=0,need=n
    if(item==='water'){
      const bucket=p.gear.mainHand?.id==='bucket'&&p.gear.mainHand.water
      total=Number(!!station?.water)+Number(!!bucket)
      if(station?.water)payment.water='pot'
      else if(bucket)payment.water='bucket'
      if(!total)reason||='请先往锅里交一桶淡水，或拿着满桶。'
    }else for(const {owner,rev,bag,box} of sources){
      const deadline=s.t+(end-s.t)*(box?.storage==='cooler'?.5:1)*(s.clock.season.id==='win'&&!s.warm(box??h)?.75:1)
      const key=owner+':'+item,stock=amount(bag,item,deadline)
      const free=box?s.available(key,h.id,stock):stock
      total+=free
      if(!free||!need)continue
      const take=Math.min(free,need)
      let left=take
      const slots=bag.flatMap((a,idx)=>a?.id===item&&!a.wet&&valid(a,deadline)?[{idx,a}]:[])
        .sort((a,b)=>a.a.n-b.a.n||(box?b.idx-a.idx:a.idx-b.idx))
      for(const {idx,a} of slots){
        const qty=Math.min(left,valid(a,deadline))
        payment.picks.push({owner,rev,idx,uid:a.uid,id:item,n:qty})
        left-=qty
        if(!left)break
      }
      need-=take
      if(box)claims.push({key,n:take})
    }
    counts.push(total);missing.push(Math.max(0,n-total))
    if(total<n)reason||='还缺 '+(n-total)+' 份'+nameOf(item)+'。'
  }
  return {payment,counts,ingredients:inputs.map(a=>a.id),costs:inputs.map(a=>a.n),missing,claims,reason,boxes}
}
export const stale='取料位置或数量已改变，请重新制作。'
export function samePlan(a:Payment,b:Payment){
  return a.id===b.id&&a.actor===b.actor&&a.packRev===b.packRev&&a.station===b.station&&a.water===b.water&&
    a.picks.length===b.picks.length&&a.picks.every((v,i)=>{
      const q=b.picks[i]
      return v.owner===q.owner&&v.idx===q.idx&&v.rev===q.rev&&v.uid===q.uid&&v.id===q.id&&v.n===q.n
    })
}
/** Debit private copies. Nothing is published until product delivery or construction succeeds. */
export function stagePayment(h:Human,plan:Payment,boxes:Box[],now:number){
  const pack=fork(h.pack),changed=new Map<Box,Cell[]>()
  for(const part of plan.picks){
    let slots:Cell[]|undefined
    if(part.owner==='bag')slots=pack.bag
    else if(part.owner==='overflow')slots=overflow(pack)
    else if(part.owner==='cursor')slots=[pack.cursor??null]
    else{
      const box=boxes.find(b=>b.id===part.owner)
      if(!box||box.rev!==part.rev)return
      slots=changed.get(box)??box.bag.map(copyStack)
      changed.set(box,slots)
    }
    const cell=slots?.[part.idx]
    if(!slots||!cell||cell.uid!==part.uid||cell.id!==part.id||!takeAt(slots,part.idx,part.n,'spent',now))return
    if(part.owner==='cursor'&&!slots[0])delete pack.cursor
  }
  if(plan.water==='bucket'){
    if(!pack.gear.mainHand?.water)return
    pack.gear.mainHand.water=false
  }
  return {pack,commit(station?:Station){
    if(plan.water==='pot'&&station)station.water=false
    pack.rev++;h.pack=pack
    for(const [b,bag] of changed){b.bag=bag;b.rev++}
  }}
}
