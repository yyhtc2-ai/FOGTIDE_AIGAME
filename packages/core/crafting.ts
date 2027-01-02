import {C,HZ,P,at,box,lamp,well,rope,dist2,dist,pos,type Recipe,type StationType,type Station,type Box,type Human,type Position,
  type CraftInfo,type Job,type Payment,type Stack,type Cell} from '../contracts'
import {building,snap,type Building,type Preview} from '../contracts/interaction'
import {Session,standing} from './world'
import {Tile} from './terrain'
import {empty,collect,receive,stack,nameOf} from './items'
import {knowledge,learn,planCost,samePlan,stagePayment,stale} from './materials'

export function spaced(p:Position,block:Position,radius:number){
  return radius===0||dist2(p,block)>=radius*radius
}
export function findPlace(s:Session,h:Human,k:StationType,custom?:Position){
  if(k==='bridge'){
    const free=(q:Position)=>s.land.get(q.x,q.z)===Tile.Ford&&!s.land.extra.has(s.land.index(q.x,q.z))
    const p=custom||s.land.nearest(h,false,3,free)
    return p&&free(p)&&dist(p,h)<=3.65&&s.sight(h,p)?pos(p):null
  }
  const gap=k==='locker'?1:k==='cooler'?1.5:Math.sqrt(2.1)
  const free=(p:Position)=>{
    for(const n of s.localNodes(p))if((n.count||n.trunk!==undefined)&&dist2(p,n)<=.85)return false
    const tile=s.land.get(p.x,p.z)
    return tile!==Tile.Crossing&&tile!==Tile.Ford&&s.land.ok(p.x,p.z,true)
      &&[lamp,box,rope,well].every(a=>dist2(a,p)>1.62)
      &&s.w.structures.every(a=>spaced(p,a,gap))
      &&s.w.crates.every(a=>spaced(p,a,Math.min(gap,Math.sqrt(1.6))))
      &&(k!=='pot'||dist2(lamp,p)<=P.warmZone**2)
  }
  if(custom)return free(custom)&&s.near(h,custom,1.9)?pos(custom):null
  for(const radius of [1.32,1.86])for(let i=0;i<16;i++){
    const angle=Math.atan2(h.facing.z,h.facing.x)+i*Math.PI/8
    const p=at(Math.round((h.x+Math.cos(angle)*radius)*10)/10,Math.round((h.z+Math.sin(angle)*radius)*10)/10)
    if(free(p)&&s.near(h,p,1.9))return p
  }
  return null
}
const pending=(s:Session,id:Recipe)=>s.w.prepared?.find(q=>q.id===id)
export function workshop(s:Session,h:Human,id:Recipe,chosen?:Position,buffer=false){
  const r=C.recipes[id],paid=h===s.player?pending(s,id):undefined
  const type=building(id)?id:undefined
  const tech=knowledge(s,h,id),station=paid?undefined:tech.station
  let reason='',label=r.station
  if(id==='bundle')reason='先装备片石斧，左键点树干砍树。'
  if(id==='bridge'&&s.clock.closed)reason='浅滩已封，退潮后才能施工。'
  if(id==='pot'&&!s.warm(h))reason='要在点亮的主灯旁建锅。'
  if(!paid&&!tech.known){
    if(!tech.prototype)reason||='请靠近'+r.station+(tech.temporary?'。':'，首次制作后即可学会。')
    else if(station?.kind==='pot'&&station.batch)reason='四格锅正在慢煮或等候盛取。'
    else if(station?.kind==='pot'&&!s.warm(station))reason='锅边主灯没有火。'
    label+=tech.temporary?' · 每次需要':' · 首次研制'
  }else if(tech.known&&r.station==='铆钉台')label='已学会 · 可随身制作'
  const place=type&&!buffer?findPlace(s,h,type,chosen):undefined
  if(type&&!buffer&&!place&&!reason)reason=type==='bridge'?'附近没有可架桥的浅水。':'周围没有可用地面，换个位置。'
  if(type&&place&&s.available('site:'+s.land.index(place.x,place.z),h.id)<1)reason='这块地已有人开工。'
  if(station&&!s.available('tool:'+station.key,h.id))reason='工位正在使用。'
  return {station,reason,place,label:paid?'已有预制件':label,type,paid,tech}
}
function evaluate(s:Session,h:Human,id:Recipe,end:number,chosen?:Position,buffer=false,expected?:Payment,manual=false){
  const base=workshop(s,h,id,chosen,buffer)
  const plan=planCost(s,h,id,end,base.station,manual)
  const {payment,counts,costs,missing,claims,boxes}=plan
  let reason=base.reason
  if(!base.paid)reason||=expected&&!samePlan(expected,payment)?stale:plan.reason
  const stage=base.paid||reason?undefined:stagePayment(h,payment,boxes,s.t)
  if(!base.paid&&!stage)reason||=stale
  // Simulate delivery on the paid copy. Hovering never allocates a world uid or drops loot.
  let delivery:CraftInfo['delivery'],spill:Stack|undefined
  if(stage&&!base.type){
    const out=stack(id,C.recipes[id].amount,'i'+(s.w.serial+1).toString(36),end)
    if(h===s.player&&(manual||!s.w.auto)){
      const source:Cell[]=[out]
      let part=0
      const result=collect(h,stage.pack,source,()=>out.uid+'.'+(++part))
      spill=result.displaced??source[0]??undefined
      delivery=spill?'ground':result.locations.some(x=>x.owner==='cursor')?'cursor':
        Object.values(stage.pack.gear).includes(out)?'equip':'bag'
    }else reason=receive(h,stage.pack,out)
  }
  const info:CraftInfo={id,delivery,reason,counts,costs,missing,ingredients:plan.ingredients,temporary:base.tech.temporary,known:base.tech.known,prototype:base.tech.prototype,
    hint:base.tech.hint,affordable:!plan.reason,station:base.label,...(base.paid?{prepared:true}:{})}
  return {info,claims:base.paid?[]:claims,place:base.place,lock:base.station?.key,base,stage,payment,spill}
}
/** Pure query. A tooltip can never allocate identifiers, lock a bench, or spend stock. */
export function craftCheck(s:Session,h:Human,id:Recipe,end:number,chosen?:Position,buffer=false,manual=false){
  const {info,claims,place,lock,payment}=evaluate(s,h,id,end,chosen,buffer,undefined,manual)
  return {info,claims,place,lock,payment}
}
function spend(s:Session,h:Human,q:ReturnType<typeof evaluate>){
  q.stage!.commit(q.base.station)
  const payment=q.payment
  s.event('consume',h.id,payment.id+' '+payment.picks.map(p=>p.owner+'/'+p.idx+' '+p.uid+' −'+p.n).join(', '))
  if(!q.base.tech.known&&!q.base.tech.temporary)learn(s,h,payment.id)
}
export function prepareSite(s:Session,id:Building){
  const h=s.player
  if(!standing(h)||h.action||(h.busyUntil??0)>s.t)return '先完成手里的动作。'
  if(!pending(s,id)){
    const q=evaluate(s,h,id,s.t,undefined,true)
    if(q.info.reason)return q.info.reason
    const paid={id,tx:s.uid(),paidAt:s.t}
    spend(s,h,q)
    ;(s.w.prepared??=[]).push(paid)
    s.event('prepare',h.id,id+' '+paid.tx,true)
    s.activity.immediate(s,h,'swap',id)
  }
  s.blueprint=id
  return ''
}
export function sites(s:Session,id:Building):Preview{
  const h=s.player,sites:Position[]=[],paid=pending(s,id),result={id,sites,tx:paid?.tx}
  if(!paid||!standing(h)||h.action||id==='pot'&&!s.warm(h)||id==='bridge'&&s.clock.closed)return result
  const center=snap(id,h),unit=id==='bridge'?1:.5
  for(let j=-4;j<=4;j++)for(let i=-4;i<=4;i++){
    const p=at(center.x+i*unit,center.z+j*unit)
    if(!s.revealed(p)||!s.available('site:'+s.land.index(p.x,p.z),h.id))continue
    if(findPlace(s,h,id,p))sites.push(p)
  }
  return result
}
export function placeSite(s:Session,id:Building,p:Position,rotation:number,tx?:string){
  if(tx&&s.w.completed?.some(q=>q.tx===tx&&q.id===id))return ''
  if(tx&&pending(s,id)?.tx!==tx)return '这份预制件已变更。'
  if(s.blueprint!==id||!sites(s,id).sites.some(v=>v.x===p.x&&v.z===p.z))return '此处不能放置，请选绿色位置。'
  const why=beginCraft(s,s.player,id,undefined,pos(p),rotation)
  if(!why)s.blueprint=undefined
  return why
}
export function beginCraft(s:Session,h:Human,id:Recipe,order?:number,chosen?:Position,rotation?:number){
  if(h.action||!standing(h)||(h.busyUntil??0)>s.t)return '手上还有动作。'
  const end=s.t+C.recipes[id].seconds*HZ
  const c=craftCheck(s,h,id,end,chosen)
  if(c.info.reason)return c.info.reason
  for(const a of c.claims)s.reserve(a.key,h,a.n)
  if(c.lock)s.reserve('tool:'+c.lock,h)
  if(c.place)s.reserve('site:'+s.land.index(c.place.x,c.place.z),h)
  h.action={kind:'craft',target:id,start:s.t,end,p:pos(h),before:h.pack.rev,item:id,order,location:c.place??undefined,
    ...(c.info.prepared?{buffered:true,rotation,tx:pending(s,id)!.tx}:{payment:c.payment})}
  return ''
}

function buildParts(h:Human,id:Building,p:Position,key:string,rotation?:number){
  const structure:Station={...pos(p),key,kind:id,built:h.side,...(rotation!==undefined?{rotation}:{})}
  if(id==='rack')structure.dry=[]
  let box:Box|undefined
  if(id==='pot'||id==='locker'||id==='cooler'){
    box={...pos(p),id:key,name:id==='pot'?'锅边餐盘':nameOf(id),faction:h.side,bag:empty(id==='pot'?6:9),rev:0}
    if(id!=='pot')box.storage=id
  }
  return {structure,box}
}
type Factory=(...args:Parameters<typeof buildParts>)=>ReturnType<typeof buildParts>|undefined
/** Idempotent commit. Build the entity and optional storage before changing any authoritative state. */
export function commitBuild(s:Session,h:Human,id:Recipe,j:Job,create:Factory=buildParts):{reason:string;key?:string}{
  const w=s.w,prior=j.tx&&w.completed?.find(q=>q.tx===j.tx&&q.id===id)
  if(prior)return {reason:'',key:prior.key}
  const paid=h===s.player?pending(s,id):undefined
  if(j.buffered&&(!paid||j.tx!==paid.tx)||paid&&!j.buffered)return {reason:'预制件已使用或变更。'}
  if(h.action!==j||s.t<j.end||!standing(h)||j.kind!=='craft'||j.target!==id||dist2(h,j.p)>.05||h.hit>j.start||h.pack.rev!==j.before)return {reason:'动作已中断。'}
  const q=evaluate(s,h,id,s.t,j.location,false,j.payment)
  if(q.info.reason)return {reason:q.info.reason}
  let key:string|undefined
  if(q.base.type&&q.place){
    key=id+'-'+(paid?.tx??s.uid())
    if(w.structures.some(v=>v.key===key))return {reason:'工位标识已存在。'}
    let parts:ReturnType<Factory>
    try{parts=create(h,q.base.type,q.place,key,j.rotation)}catch{parts=undefined}
    if(!parts?.structure||parts.structure.kind!==id||parts.structure.key!==key||dist2(parts.structure,q.place)!==0||
        (id==='locker'||id==='cooler'||id==='pot')&&parts.box?.id!==key)return {reason:'设施未能生成，请重试，已有材料和预制件均保留。'}
    if(paid){
      w.prepared=w.prepared!.filter(v=>v.tx!==paid.tx)
      ;(w.completed??=[]).push({tx:paid.tx,id,key})
    }else spend(s,h,q)
    w.structures.push(parts.structure)
    if(parts.box)w.crates.push(parts.box)
    s.syncTerrain()
  }else{
    // The sole writer has not advanced the serial since staging the output.
    s.uid()
    spend(s,h,q)
    if(q.spill)s.dropped(h,q.spill)
    if(q.info.delivery==='equip')s.event('equip',h.id,'craft '+id,true)
  }
  s.observe('craft')
  s.event('craft',h.id,id+' '+C.recipes[id].amount+(key?' '+key:''),true)
  const note=q.spill?' · '+nameOf(q.spill.id)+'已放在脚边':q.info.delivery==='cursor'?' · 手持中':q.info.delivery==='equip'?' · 已装备':''
  s.for(h,'完成：'+nameOf(id)+' ×'+C.recipes[id].amount+note+'。','good')
  return {reason:'',key}
}
