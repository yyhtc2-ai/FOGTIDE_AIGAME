import {
  C,P,HZ,refunds,at,box,lamp,rope,well,pier,origin,dist2,dist,pos,keys,slots,isKey,clamp,
  type Recipe,type Pack,type Human,type Position,type Item,type CraftInfo,type Job,type Box,type Station,
  type StationType,type Deposit,type Input,type Target,type Slot,type Gear,type Cell,type Stack
} from '../contracts'
import {Session,standing,stopJob} from './world'
import {Tile,Land} from './terrain'
import {
  amount,empty,copyStack,cap,weight,room,receive,fork,insert,consume,stack,takeAt,woodRoom,
  useTool,nameOf,valid,food,unequip,equip,eat,transfer,fillBucket,countWood
} from './items'
import {beginAid,deplete} from './life'

type Use = Extract<Input,{k:'use'}>
const buildables:Partial<Record<Recipe,StationType>>={pot:'pot',rack:'rack',bench:'bench',bridge:'bridge',chime:'chime',bed:'bed'}
export const stationName:Record<StationType,string>={pot:'石臼锅',rack:'高脚晒架',bench:'铆钉台',bridge:'栈桥段',chime:'风信铃',bed:'草铺',tent:'避雨篷',shelter:'棚屋',beacon:'副灯',pillar:'石柱'}
const furnaceMax=P.lampMax*HZ,per=P.fuelSec*HZ
export function loadable(fuel:number,stock:number){
  return Math.max(0,Math.min(stock,Math.floor((furnaceMax-fuel)/per)))
}
export function feed(s:Session,h:Human,source:'self'|'box',n:number){
  if(!s.near(h,lamp))return '要站在风箱灯旁，才能亲手添柴。'
  if(!standing(h)||h.side!=='camp')return '目前不能动用这盏灯。'
  // The box and the lamp share a short fixed hopper. This does not grant remote bag access.
  const count=source==='self'?h.pack.dry:s.available('camp:bundle',h.id,amount(s.camp.bag,'bundle'))
  if(count<1)return source==='self'?'背架上没有干柴。':'营箱没有可用干柴。'
  n=loadable(s.w.fuel,Math.min(n,count))
  if(n<=0)return '灯膛还放不下一整捆，未扣柴。'
  if(source==='self'){h.pack.dry-=n;h.pack.rev++}
  else {
    if(!consume(s.camp.bag,'bundle',n))return '木箱的库存已变。'
    s.camp.rev++
  }
  const before=s.w.fuel
  s.w.fuel+=per*n
  s.event('feed',h.id,n+' @ '+s.w.fuel,true);s.observe('fire')
  s.for(h,(before?'添了':'点燃风箱灯，用了')+n+' 捆。余火 '+Math.ceil(s.w.fuel/HZ)+' 秒。','good')
  return ''
}
export function findPlace(s:Session,h:Human,k:StationType,custom?:Position){
  if(k==='bridge'){
    const free=(q:Position)=>s.land.get(q.x,q.z)===Tile.Ford&&!s.land.extra.has(s.land.index(q.x,q.z))
    const p=custom||s.land.nearest(h,false,3,free)
    return p&&free(p)&&dist(p,h)<=3.65&&s.sight(h,p)?pos(p):null
  }
  const free=(p:Position)=>{
    const tile=s.land.get(p.x,p.z)
    return tile!==Tile.Crossing&&tile!==Tile.Ford&&s.land.ok(p.x,p.z,true)
      &&[lamp,box,rope,well].every(a=>dist2(a,p)>1.62)
      &&s.w.structures.every(a=>dist2(a,p)>2.1)
      &&s.w.nodes.every(n=>n.count<1||dist2(p,n)>.85)
      &&s.w.crates.every(a=>dist2(a,p)>1.6)
      &&(k!=='pot'||dist2(lamp,p)<=P.warmZone**2)
  }
  if(custom)return free(custom)&&s.near(h,custom,1.9)?pos(custom):null
  // Being exactly at the workbench leaves no legal 1.32 m slot. Try the next reachable ring.
  for(const gap of [1.32,1.86])for(let i=0;i<16;i++){
    const angle=Math.atan2(h.facing.z,h.facing.x)+i*Math.PI/8
    const p=at(Math.round((h.x+Math.cos(angle)*gap)*10)/10,Math.round((h.z+Math.sin(angle)*gap)*10)/10)
    if(free(p)&&s.sight(h,p))return p
  }
  return null
}
export function workshop(s:Session,h:Human,id:Recipe,chosen?:Position){
  const r=C.recipes[id]
  const type=buildables[id]
  let station:Station|undefined
  let reason='',label=r.station
  if(id==='bundle')reason='要装备片石斧，靠近枯枝堆按 E。'
  if(id==='bridge'&&s.clock.closed)reason='浅滩已封，退潮后才能施工。'
  if(id==='pot'&&!s.warm(h))reason='要在点亮的主灯旁建锅。'
  if(r.station==='石臼锅'||r.station==='铆钉台'){
    const k=r.station==='石臼锅'?'pot':'bench'
    station=s.w.structures.filter(q=>q.kind===k&&s.near(h,q)).sort((a,b)=>dist2(a,h)-dist2(b,h))[0]
    if(!station)reason='请靠近'+r.station+'。'
    else if(k==='pot'&&!s.warm(station))reason='锅边主灯没有火。'
    else label+=' · 近身'
  }
  const place=type?findPlace(s,h,type,chosen):undefined
  if(type&&!place&&!reason)reason=type==='bridge'?'台旁没有可架桥的浅水。':'周围没有可用地面，换个位置。'
  if(type&&place&&s.available('site:'+s.land.index(place.x,place.z),h.id)<1)reason='这块地已有人开工。'
  return {station,reason,place,label,type}
}
function materialBox(s:Session,h:Human,station?:Station){
  const b=h.side==='camp'?s.camp:h.side==='east'?s.outpost:undefined
  return b&&(s.near(h,b)||station&&s.near(station,b))?b:undefined
}
export function craftCheck(s:Session,h:Human,id:Recipe,end:number,chosen?:Position,apply=false){
  const r=C.recipes[id],base=workshop(s,h,id,chosen)
  const dish=base.station?.kind==='pot'?s.w.crates.find(q=>q.id===base.station!.key&&q.faction===h.side):undefined
  const b=materialBox(s,h,base.station)
  const sources=(dish?b?[dish,b]:[dish]:b?[b]:[]).map(box=>({box,bag:box.bag.map(copyStack),changed:false}))
  const p=fork(h.pack)
  const counts:number[]=[],claims:{key:string;n:number}[]=[]
  let reason=base.reason,fromPot=false
  for(const input of r.inputs){
    const item=input.id as Item,n=input.n
    if(item==='water'){
      fromPot=!!base.station?.water
      const bucket=p.gear.mainHand
      const count=Number(fromPot)+Number(bucket?.id==='bucket'&&!!bucket.water)
      counts.push(count)
      if(!count&&!reason)reason='请先往锅里交一桶淡水，或拿着满桶。'
      if(!fromPot&&bucket?.water)bucket.water=false
      continue
    }
    const owned=amount(p.bag,item,end)
    let total=owned
    const shared=sources.map(src=>{
      const key=src.box.id+':'+item
      const free=s.available(key,h.id,amount(src.bag,item,end))
      total+=free
      return {src,key,free}
    })
    counts.push(total)
    if(total<n){
      if(!reason)reason='还缺 '+(n-total)+' 份'+nameOf(item)+'。'
      continue
    }
    const takeSelf=Math.min(n,owned)
    if(takeSelf)consume(p.bag,item,takeSelf,end)
    let left=n-takeSelf
    for(const {src,key,free} of shared){
      const take=Math.min(left,free)
      if(!take)continue
      consume(src.bag,item,take,end);src.changed=true
      claims.push({key,n:take});left-=take
    }
  }
  if(!reason&&!base.type){
    const out=stack(id,r.amount,apply?s.uid():'trial',end)
    reason=receive(h,p,out)
  }
  if(!reason&&apply){
    if(fromPot&&base.station)base.station.water=false
    p.rev++;h.pack=p
    for(const {box,bag,changed} of sources)if(changed){box.bag=bag;box.rev++}
    if(base.type&&base.place){
      const key=base.type+'-'+s.uid()
      const q:Station={...pos(base.place),key,kind:base.type,built:h.side}
      if(base.type==='rack')q.dry=[]
      s.w.structures.push(q)
      if(base.type==='pot')s.w.crates.push({...pos(q),id:key,name:'锅边餐盘',faction:h.side,bag:empty(6),rev:0})
      s.syncTerrain()
    }
    s.observe('craft')
    s.event('craft',h.id,id+' '+r.amount,true)
    s.for(h,'完成：'+C.items[id].name+' ×'+r.amount+'。','good')
  }
  const info:CraftInfo={id,reason,counts,station:base.label}
  return {info,claims,place:base.place,lock:base.station?.key}
}
export function beginCraft(s:Session,h:Human,id:Recipe,order?:number,chosen?:Position){
  if(h.action||!standing(h))return '手上还有动作。'
  const end=s.t+C.recipes[id].seconds*HZ
  const c=craftCheck(s,h,id,end,chosen)
  if(c.info.reason)return c.info.reason
  if(c.lock&&!s.available('tool:'+c.lock,h.id))return '工位正在使用。'
  for(const a of c.claims)s.reserve(a.key,h,a.n)
  if(c.lock)s.reserve('tool:'+c.lock,h)
  if(c.place)s.reserve('site:'+s.land.index(c.place.x,c.place.z),h)
  h.action={kind:'craft',target:id,start:s.t,end,p:pos(h),before:h.pack.rev,item:id,order,location:c.place??undefined}
  return ''
}
/** One measured dose stays in the pot. A full bucket never becomes a bag stack. */
export function deliverWater(s:Session,h:Human,key:string){
  const pot=s.w.structures.find(q=>q.key===key&&q.kind==='pot')
  if(!standing(h)||!pot||!s.near(h,pot))return '请走近石臼锅。'
  const bucket=h.pack.gear.mainHand
  if(bucket?.id!=='bucket'||!bucket.water)return '需要手持一桶淡水。'
  if(pot.water)return '锅里已有一份淡水。'
  if(!s.available('water:'+key,h.id))return '已经有人在送这桶水了。'
  if(!s.available('tool:'+key,h.id))return '锅里正在做饭。水留在桶里，稍后再交。'
  pot.water=true;bucket.water=false;h.pack.rev++
  s.event('water',h.id,key+' +1 '+bucket.uid,true)
  s.for(h,'淡水已入锅，木桶还在手里。','good')
  return ''
}
export function gatherSeconds(h:Human,id:Item){
  if(id==='brush'||id==='bundle')return Math.ceil(400/h.fitness)
  if(['ironSand','clay','sulfur'].includes(id))return 6
  if(id==='hardwood')return Math.ceil(260/h.fitness)
  if(id==='water'||id==='tideleaf')return 2
  if(id==='clam')return 3
  if(id==='lensShard')return 2.5
  return 1
}
export function harvestCheck(s:Session,h:Human,n:Deposit){
  const id=n.item==='brush'?'bundle':n.item
  if(!s.near(h,n))return '再靠近一点。'
  if(!s.available(n.key,h.id,n.count))return n.count?'已经有人约好要取这里的材料。':'这里还没有恢复。'
  if(id==='bundle'&&h.pack.gear.mainHand?.id!=='hatchet')return '先在行囊装备片石斧。'
  if(id==='bundle'&&!woodRoom(h))return '木背架或负重已满，先卸柴。'
  if(id==='water'){
    if(h.pack.gear.mainHand?.id!=='bucket')return '先拿上空木桶。'
    if(h.pack.gear.mainHand.water)return '木桶已经盛满。'
    return weight(h.pack)+1000<=cap(h)?'':'还要空出 1 kg 余重。'
  }
  if(n.item==='copper'&&s.clock.closed)return '铜片没入水中，要等退潮。'
  return receive(h,fork(h.pack),stack(id,1,'trial',s.t))
}
export function startHarvest(s:Session,h:Human,n:Deposit,order?:number,pullRoot=false){
  if(!standing(h)||h.action)return '请先完成手头的事。'
  const reason=harvestCheck(s,h,n)
  if(reason)return reason
  const id=n.item==='brush'?'bundle':n.item
  if(!order)s.reserve(n.key,h)
  h.action={kind:'harvest',p:pos(h),target:n.key,start:s.t,end:s.t+Math.round(gatherSeconds(h,n.item)*HZ),
    before:h.pack.rev,item:id,order,held:pullRoot}
  return ''
}
export function harvest(s:Session,h:Human,j:Job){
  const n=s.nodes.get(j.target)
  if(!n||!j.item)return '采集点已失效。'
  const why=harvestCheck(s,h,n)
  if(why)return why
  const item=j.item
  if(item==='water'){
    const err=fillBucket(h)
    if(err)return err
  }else{
    const p=fork(h.pack)
    const err=receive(h,p,s.make(item))
    if(err)return err
    p.rev++;h.pack=p
  }
  deplete(s,n)
  const uprooted=n.item==='brush'&&j.held&&n.count===0
  if(uprooted){
    n.planted=false
    const bonus=s.make('bundle')
    const excess=receive(h,h.pack,bonus)
    if(excess)s.dropped(n,bonus)
    s.for(h,excess?'树根多出一捆。背不下，放在树穴旁了。':'连根取得两捆。补栽枝条后才会再生。','good')
    s.event('uproot',h.id,n.key,true)
  }
  if(item==='bundle'&&useTool(h))s.for(h,'片石斧用坏了。','alert')
  if(h===s.player)s.observe('harvest')
  s.event('take',h.id,item+' '+n.key)
  if(!uprooted)s.for(h,'获得 '+nameOf(item)+' ×1。','good')
  return ''
}
export function finishWork(s:Session,h:Human,j:Job){
  let reason=''
  if(!standing(h)||dist2(h,j.p)>.05||h.hit>j.start)reason='动作中断。'
  else if(h.pack.rev!==j.before&&j.kind!=='carry')reason='背包发生变化，请重新操作。'
  else if(j.kind==='craft'&&isKey(C.recipes,j.target))reason=craftCheck(s,h,j.target,s.t,j.location,true).info.reason
  else if(j.kind==='harvest')reason=harvest(s,h,j)
  else if(j.kind==='salvage')reason=salvage(s,h,j.target,true)
  else if(j.kind==='repair')reason=finishRepair(s,h,j.target)
  else reason='没有对应的动作。'
  stopJob(s,h)
  if(reason)s.for(h,reason,'alert')
  return reason
}
// A new bridge can only add traversable tiles. Removing one needs a real
// before/after flood-fill: a lone remaining platform must not become an island.
function bridgeRemoval(s:Session,target:Station){
  const land=s.land,i=land.index(target.x,target.z)
  if(s.clock.closed||s.clock.foam)return '涨潮时不能拆栈桥，请等退潮。'
  const onDeck=(p:Position)=>land.index(p.x,p.z)===i
  if(s.w.humans.some(p=>!p.dead&&onDeck(p))||s.w.ground.some(onDeck))return '桥面上还有人或东西，先清空桥面。'
  const without=new Land(land.size,land.data)
  without.broken=land.broken
  for(const n of land.extra)if(i!==n)without.extra.add(n)
  for(const high of [false,true]){
    const before=land.flood(high).seen,after=without.flood(high).seen
    for(let n=0;n<after.length;n++)if(n!==i&&before[n]&&!after[n])return '会留下断开的栈桥，请从尽头往回拆。'
  }
  return ''
}
export function salvage(s:Session,h:Human,key:string,apply=false){
  const w=s.w,q=w.structures.find(p=>p.key===key)
  if(!q||q.built!==h.side||!isKey(C.recipes,q.kind)||buildables[q.kind]!==q.kind)return '只能拆除自己营地搭建的设施。'
  if(!standing(h)||!s.near(h,q))return '请走到设施旁。'
  if(q.owner)return '铺位已经有人住，不能拆。'
  if(q.dry?.length)return '请先取下架上的柴。'
  const tray=w.crates.find(b=>b.id===key)
  if(q.water||tray?.bag.some(Boolean))return '请先用完锅里的水，取走餐盘里的东西。'
  if(!s.available('tool:'+key,h.id)||!s.available('water:'+key,h.id)||w.locks.some(a=>a.id.startsWith(key+':')))
    return '工位有人使用或有预留材料。'
  if(q.kind==='bridge'){
    const why=bridgeRemoval(s,q)
    if(why)return why
  }
  const plan=refunds(q),pack=fork(h.pack)
  let serial=w.serial
  for(const v of plan){
    const why=receive(h,pack,stack(v.id,v.n,'i'+(++serial).toString(36),s.t))
    if(why)return '返还材料放不下。'+why
  }
  if(!apply)return ''
  // One commit after all slots, ownership and both tides have been checked again.
  w.serial=serial
  h.pack=pack;h.pack.rev++
  w.structures.splice(w.structures.indexOf(q),1)
  if(tray)w.crates.splice(w.crates.indexOf(tray),1)
  s.syncTerrain()
  const what=plan.map(v=>nameOf(v.id)+' ×'+v.n).join('、')
  s.for(h,'拆下'+stationName[q.kind]+'，收回'+what+'。','good')
  s.event('salvage',h.id,key+' '+what,true)
  return ''
}
function repairNeed(s:Session,h:Human,key:string){
  if(key==='rope'){
    if(!s.near(h,rope))return '请靠近西桥桩。'
    if(!s.w.ropeHits)return '绳桥完好。'
    if(!amount(h.pack.bag,'cord'))return '需要一条草绳。'
  }else{
    const m=s.w.structures.find(p=>p.kind==='beacon'&&p.key===key)
    if(!m||!s.near(h,m))return '要站在副灯旁。'
    if(m.fixed)return '副灯已修好。'
    if(!amount(h.pack.bag,'lens'))return '缺少潮棱镜：在铆钉台用镜片 ×2、废铜 ×2、树脂 ×1 打磨。'
  }
  return ''
}
function finishRepair(s:Session,h:Human,key:string){
  const reason=repairNeed(s,h,key)
  if(reason)return reason
  const isRope=key==='rope'
  if(!consume(h.pack.bag,isRope?'cord':'lens',1))return '材料不足。'
  h.pack.rev++
  if(isRope){
    s.w.ropeHits=0
    for(const b of s.w.beasts)if(b.kind==='ropeOtter')b.bites=0
    s.syncTerrain()
  }else s.w.structures.find(p=>p.key===key)!.fixed=true
  s.event('repair',h.id,key,true)
  s.for(h,isRope?'桥绳重新拉紧了。':'副灯重新亮了。','good')
  return ''
}


export function listTargets(s:Session,h=s.player,onlyNear=true):Target[]{
  const all:Target[]=[]
  const make=(p:Position,key:string,type:Target['type'],label:string,title:string,sub:string,verb:Target['verb'],rank:number,allowed=true)=>{
    const q=dist2(h,p)
    if(onlyNear&&q>P.aidRange**2+1e-8||key!=='lamp'&&!s.revealed(p)||onlyNear&&!s.sight(h,p))return
    all.push({...pos(p),key,type,label,title,sub,verb,score:rank+q,allowed})
  }
  make(lamp,'lamp','light','查看风箱灯','风箱灯',s.w.fuel?'余火 '+Math.ceil(s.w.fuel/HZ)+' 秒':'未点燃 · 每捆 20 秒','use',2)
  for(const b of s.w.crates)if(b.id==='camp'||b.id==='east')make(b,b.id,'crate','查看'+b.name,b.name,
    b.faction===h.side?'整理物资 · 20 格':'有主的木箱，不能擅取','use',2,b.faction===h.side)
  for(const p of s.w.humans){
    if(p===h||p.dead)continue
    if(p.down!==null)make(p,p.id,'rescue','按住救起'+p.name,p.name,'苔布 ×1 · 需连续 3 秒','rescue',-5)
    else make(p,p.id,'npc','与'+p.name+'交谈',p.name,p.role,'use',6)
  }
  for(const n of s.w.nodes){
    if(dist2(h,n)>600)continue
    if(n.count)make(n,n.key,'resource',n.item==='brush'?'砍柴':n.item==='water'?'打水':'采集'+C.items[n.item].name,n.name,
      n.item==='brush'&&n.count===1?'最后一捆 · Shift + E 可连根取走':'还可取 '+n.count+' 份 · '+gatherSeconds(h,n.item)+' 秒','pluck',3)
    else if(n.planted===false)make(n,n.key,'resource','补栽树根','空树穴','需要枝条 ×1','sow',3)
  }
  for(const g of s.w.ground)make(g,g.key,'drop','拾取'+nameOf(g.stack.id),nameOf(g.stack.id),'×'+g.stack.n,'take',1)
  for(const a of s.w.structures)if((a.kind!=='bridge'||a.built===h.side)&&a.kind!=='pillar'){
    const label=a.kind==='beacon'?s.mark(a.key).name:stationName[a.kind]
    make(a,a.key,'station',a.kind==='beacon'&&!a.fixed?'修复'+label:'查看'+label,label,
      a.kind==='beacon'?a.fixed?'火种已续':'消耗一枚潮棱镜':a.kind==='tent'?'遮阳避雨':a.kind==='pot'?a.water?'已有淡水 · 1 份':'可交水 · 0 / 1':'靠近使用','use',3)
  }
  if(s.w.ropeHits)make(rope,'rope','rope','修补绳桥','西桥桩','需要草绳 ×1','repair',1)
  return all.sort((a,b)=>a.score-b.score||(a.key<b.key?-1:1))
}
function pickup(s:Session,h:Human,key:string){
  const i=s.w.ground.findIndex(d=>d.key===key)
  if(i<0)return '地上的东西已经被取走。'
  const d=s.w.ground[i]
  if(!s.near(h,d))return '离得太远了。'
  const p=fork(h.pack)
  const error=receive(h,p,d.stack)
  if(error)return error
  p.rev++;h.pack=p
  s.w.ground.splice(i,1);s.for(h,'拾起 '+nameOf(d.stack.id)+' ×'+d.stack.n+'。','good')
  s.event('pick',h.id,key,true)
  return ''
}
export function playerUse(s:Session,x:Use):string{
  const h=s.player,p=h.pack,n=x.n??1,i=x.idx??-1,g=p.bag[i],k=x.key
  if(!standing(h))return '倒地时只能求救或查询。'
  if(!Number.isSafeInteger(n)||n<=0||n>99)return '数量不正确。'
  if(h.action||s.t<h.recovery||h.dashLeft)return '当前动作还没结束。'
  if(x.selfRev!==undefined&&x.selfRev!==p.rev)return '行囊已变动，请重选。'
  if(x.uid&&x.verb!=='withdraw'&&g?.uid!==x.uid)return '物品位置发生变化。'
  if(x.verb==='use'){
    const target=listTargets(s).find(a=>a.key===k)
    if(!target?.allowed)return target?.sub??'这里没有能交互的东西。'
    s.opened=k;return ''
  }
  if(x.verb==='pluck'){
    const d=s.nodes.get(k)
    return d&&s.revealed(d)?startHarvest(s,h,d,undefined,x.n===2):'采集点已消失。'
  }
  if(x.verb==='sow'){
    const d=s.nodes.get(k)
    if(!d||!s.near(h,d)||d.planted!==false)return '这里不需要补种。'
    if(!consume(p.bag,'twig',1))return '要先带一根枝条。'
    d.planted=true;d.next=s.clock.day+2;p.rev++;s.note('已经补栽，两晨后恢复。')
  }
  if(x.verb==='take'&&!s.w.ground.some(d=>d.key===k&&s.revealed(d)))return '看不见那件物品。'
  if(x.verb==='take')return pickup(s,h,k)
  if(x.verb==='equip'||x.verb==='unequip'){
    const err=x.verb==='equip'?equip(h,i):x.slot?unequip(h,x.slot):'没有选择栏位。'
    if(err)return err
    s.observe('gear');s.event('equip',h.id,x.verb+' '+(x.slot||g?.id),true)
    return ''
  }
  if(x.verb==='swap'){
    if(x.to===undefined||!Number.isInteger(x.to)||x.to<0||x.to>=10||!g)return '请选择实际物品。'
    p.bag[i]=p.bag[x.to];p.bag[x.to]=g;p.rev++
  }
  if(x.verb==='water')return deliverWater(s,h,k)
  if(x.verb==='pour'){
    if(!p.gear.mainHand?.water)return '没拿着满桶。'
    p.gear.mainHand.water=false;p.rev++
  }
  if(x.verb==='refuel'||x.verb==='toggle'){
    const oil=p.gear.waist
    if(!oil||oil.id!=='lantern')return '先把提灯挂上腰。'
    if(x.verb==='refuel'){
      if(oil.fuel)return '提灯里还有油。'
      if(!consume(p.bag,'resin',1))return '需要树脂一份。'
      oil.fuel=P.lanternSec*HZ;oil.light=true
    }else{
      if(!oil.fuel)return '提灯没油了。'
      oil.light=!oil.light
    }
    p.rev++
  }
  if(x.verb==='eat'){
    const e=eat(h,i,s.t)
    if(e)return e
    s.note('吃下'+nameOf(g!.id)+'。饱食 '+Math.floor(h.food)+'。','good')
  }
  if(x.verb==='heal'||x.verb==='aid'){
    const target=x.verb==='aid'?s.byId.get(k):h
    if(!target||!standing(target)||!s.near(h,target))return '现在不能敷药。'
    if(target.hp>=100)return '没有伤口。'
    if(!consume(p.bag,'bandage',1))return '缺少苔布。'
    p.rev++;target.hp=clamp(target.hp+P.heal)
    s.note('敷药完成，'+target.name+'生命 '+Math.floor(target.hp)+'。','good')
  }
  if(x.verb==='drop'){
    let drop:Stack|null=null
    if(i===10&&p.dry>=n){drop=s.make('bundle',n);p.dry-=n}
    else if(i===11&&p.wet>=n){drop=s.make('bundle',n,true);p.wet-=n}
    else drop=takeAt(p.bag,i,n,s.uid())
    if(!drop)return '没有可放下的物品。'
    p.rev++;s.dropped(h,drop)
  }
  if(x.verb==='put'){
    if(g?.id!=='tinder'||!g.fuel)return '先选一支引火束。'
    const drop=takeAt(p.bag,i,1,s.uid())
    if(!drop)return '引火束已不在行囊。'
    drop.light=true;p.rev++;s.dropped(h,drop)
    s.note('将火把插在地上，照亮周围 4 米。','good')
  }
  if(x.verb==='bait'){
    if(!g||!(g.id==='lure'||g.fresh&&g.n>valid(g,s.t)))return '需要响壳饵或坏食物。'
    takeAt(p.bag,i,1,'bait')
    p.rev++
    const q=at(h.x+2.5*h.facing.x,h.z+2.5*h.facing.z)
    s.w.bait.push({...q,key:'bait'+s.uid(),until:s.t+120})
    s.note('诱饵已投出，能引开剪绳獭 6 秒。','good')
  }
  if(x.verb==='stow'||x.verb==='withdraw'){
    const b=s.w.crates.find(v=>v.id===k)
    if(!b||b.faction!==h.side||!s.near(h,b))return '请先靠近自己的木箱或餐盘。'
    if(x.rev!==undefined&&b.rev!==x.rev)return '箱里的东西变了，请重新选择。'
    const incoming=x.verb==='withdraw'
    if(incoming){
      const a=b.bag[i]
      if(!a||x.uid&&a.uid!==x.uid)return '选中的物品已移动。'
      if(s.available(b.id+':'+a.id,h.id,amount(b.bag,a.id,0,!!a.wet))<n)return '材料已预留。'
    }
    const err=transfer(h,b,incoming?'box':'self',i,n,s.uid())
    if(err)return err
    if(b.id==='camp'&&!incoming&&(i===10||i===11))s.observe('wood')
    s.event('transfer',h.id,k+' '+x.verb+' '+n,true)
    return ''
  }
  if(x.verb==='fuel'){
    if(x.source==='box'&&x.rev!==undefined&&s.camp.rev!==x.rev)return '营箱库存已改变，请再确认一次。'
    return feed(s,h,x.source??'self',n)
  }
  if(x.verb==='hang'||x.verb==='collect'){
    const rack=s.w.structures.find(q=>q.key===k&&q.kind==='rack')
    if(!rack?.dry||!s.near(h,rack))return '要靠近晒架。'
    if(x.verb==='hang'){
      if(!p.wet||rack.dry.length>=2)return p.wet?'两格晒架都满了。':'架上没有湿柴。'
      p.wet--;rack.dry.push(60*HZ)
    }else{
      if(rack.dry[i]===undefined)return '这一格是空的。'
      if(!woodRoom(h))return '背架或负重不足。'
      if(rack.dry[i]>0)p.wet++;else p.dry++
      rack.dry.splice(i,1)
    }
    p.rev++
  }
  if(x.verb==='salvage'){
    const why=salvage(s,h,k)
    if(why)return why
    s.reserve('tool:'+k,h)
    h.action={kind:'salvage',target:k,start:s.t,end:s.t+HZ*2,p:pos(h),before:p.rev}
    return ''
  }
  if(x.verb==='repair'){
    const why=repairNeed(s,h,k)
    if(why)return why
    h.action={kind:'repair',target:k,start:s.t,end:s.t+HZ*3,p:pos(h),before:p.rev}
    return ''
  }
  if(x.verb==='rescue'){
    const patient=s.byId.get(k)
    if(!patient||patient.down===null||patient.dead)return '没有可施救的目标。'
    if(amount(p.bag,'bandage')===1&&(h.aidConsent<=s.t||h.aidTarget!==patient.id)){
      const code='C'+(++s.w.serial+6)
      s.w.offers=s.w.offers.filter(a=>a.by!=='keeper')
      s.w.offers.push({by:'keeper',code,until:s.t+P.confirm*HZ,version:p.rev+':'+patient.down,draft:{who:k,intent:'rescue',n:1,raw:'亲手施救'}})
      s.note('给'+patient.name+'用最后一卷苔布？按 Enter 发送“确认 '+code+'”，再按住 E。','alert')
      return ''
    }
    const reason=beginAid(s,h,patient,true)
    if(!reason){s.holding=true;h.aidConsent=-1}
    return reason
  }
  if(x.verb==='rest'){
    const q=s.w.structures.find(q=>q.key===k&&(q.kind==='bed'||q.kind==='tent'))
    if(!q||!s.near(h,q))return '请靠近草铺或篷。'
    s.note('这里能遮风，世界仍在继续。可按 Esc 暂停并保存。')
  }
  if(x.verb==='give'){
    const other=s.byId.get(k)
    if(!other||other===h||!standing(other)||!s.near(h,other)||!g||!s.hears(other))return '对方不在近处。'
    if(g.id==='bandage'&&amount(p.bag,'bandage')<=n)return '保留最后一卷，用于紧急施救。'
    const a=fork(p),b=fork(other.pack),part=takeAt(a.bag,i,n,s.uid(),s.t)
    if(!part)return '没有足够的新鲜物资。'
    const err=receive(other,b,part)
    if(err)return '对方装不下这件东西。'
    a.rev++;b.rev++;h.pack=a;other.pack=b
    const useful=!!food[part.id]||part.id==='bandage'
    if(useful)s.record(other,'gift'+s.clock.day,'收下了老汀送的'+nameOf(part.id),4)
    s.reply(other,'收到了，谢谢你。')
  }
  s.event('use',h.id,x.verb,true)
  return ''
}
