import {DRY_CARGO,WET_CARGO} from '../contracts'
import {
  C,P,HZ,refunds,at,lamp,rope,dist2,pos,isKey,clamp,
  type Human,type Position,type Item,type Job,type Station,type StationType,type Deposit,type Input,type Target,type Cell,type Stack
} from '../contracts'
import {building,clearForTorch} from '../contracts/interaction'
import {atFrame,timing} from '../contracts/motion'
import {Session,standing,stopJob} from './world'
import {Land} from './terrain'
import {treeSide,treeStem,firstStem,stemUp} from './forest'
import {
  fromCursor,amount,copyStack,carryLimit,weight,receive,fork,collect,storeIn,consume,stack,takeAt,woodRoom,
  useTool,nameOf,valid,food,unequip,equip,eat,transfer,fillBucket
} from './items'
import {beginAid,deplete} from './life'
import {commitBuild} from './crafting'
export {beginCraft,craftCheck,findPlace,workshop,prepareSite,sites,placeSite} from './crafting'
import {accessBox,availableBox,kettleId,cook} from './kitchen'
import {learn} from './materials'
import {scatter} from './loot'

type Use = Extract<Input,{k:'use'}>
export const stationName:Record<StationType,string>={locker:'榫木箱',cooler:'冰盐柜',pot:'石臼锅',rack:'高脚晒架',bench:'铆钉台',bridge:'栈桥段',chime:'风信铃',bed:'草铺',tent:'避雨篷',shelter:'棚屋',beacon:'副灯',pillar:'石柱'}
const furnaceMax=P.lampMax*HZ,per=P.fuelSec*HZ
export function loadable(fuel:number,stock:number){
  return Math.max(0,Math.min(stock,Math.floor((furnaceMax-fuel)/per)))
}
export function feed(s:Session,h:Human,source:'self'|'box'|'cursor',n:number){
  if(!s.near(h,lamp))return '要站在风箱灯旁，才能亲手添柴。'
  if(!standing(h)||h.side!=='camp')return '目前不能动用这盏灯。'
  // The box and the lamp share a short fixed hopper. This does not grant remote bag access.
  const count=source==='cursor'?(h.pack.cursor?.id==='bundle'&&!h.pack.cursor.wet?h.pack.cursor.n:0):source==='self'?h.pack.dry:s.available('camp:bundle',h.id,amount(s.camp.bag,'bundle'))
  if(count<1)return source!=='box'?'背架上没有干柴。':'营箱没有可用干柴。'
  n=loadable(s.w.fuel,Math.min(n,count))
  if(n<=0)return '灯膛还放不下一整捆，未扣柴。'
  if(source==='cursor'){fromCursor(h.pack,n,'fire');h.pack.rev++}
  else if(source==='self'){h.pack.dry-=n;h.pack.rev++}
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
/** One measured dose stays in the pot. A full bucket never becomes a bag stack. */
export function deliverWater(s:Session,h:Human,key:string){
  const pot=s.w.structures.find(q=>q.key===key&&q.kind==='pot')
  if(!standing(h)||!pot||!s.near(h,pot))return '请走近石臼锅。'
  const bucket=h.pack.gear.mainHand
  if(bucket?.id!=='bucket'||!bucket.water)return '需要手持一桶淡水。'
  if(pot.batch)return '慢煮结束并盛出后才能交水。'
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
function pickStem(s:Session,h:Human,n:Deposit){
  if(!n.stems)return 0
  let best=-1,d=Infinity
  for(const [i,p] of n.stems.entries()){
    if(p.fall||dist2(h,p)>=d||!s.sight(h,p))continue
    if(s.w.humans.some(a=>a!==h&&a.action?.target===n.key&&a.action.stem===i))continue
    best=i;d=dist2(h,p)
  }
  return best<0?firstStem(n):best
}
export function harvestCheck(s:Session,h:Human,n:Deposit,stem=pickStem(s,h,n)){
  const id=n.item==='brush'?'bundle':n.item
  const root=treeStem(n,stem)
  if(!s.near(h,root))return '再靠近一点。'
  if(!s.available(n.key,h.id,n.count))return n.count?'已经有人约好要取这里的材料。':'这里还没有恢复。'
  if(id==='bundle'&&(!stemUp(n,stem)||s.w.humans.some(a=>a!==h&&a.action?.target===n.key&&a.action.stem===stem)))return '这棵树已倒下或正在砍伐。'
  if(id==='bundle'&&(h.pack.gear.mainHand?.id!=='hatchet'||!h.pack.gear.mainHand.uses))return '先在行囊装备片石斧。'
  if(id==='bundle'&&!woodRoom(h))return '木背架或负重已满，先卸柴。'
  if(id==='water'){
    if(h.pack.gear.mainHand?.id!=='bucket')return '先拿上空木桶。'
    if(h.pack.gear.mainHand.water)return '木桶已经盛满。'
    return weight(h.pack)+1000<=carryLimit(h)?'':'还要空出 1 kg 余重。'
  }
  if(n.item==='copper'&&s.clock.closed)return '铜片没入水中，要等退潮。'
  return receive(h,fork(h.pack),stack(id,1,'trial',s.t))
}
export function startHarvest(s:Session,h:Human,n:Deposit,order?:number,pullRoot=false,stem=pickStem(s,h,n)){
  if(!standing(h)||h.action||(h.busyUntil??0)>s.t)return '请先完成手头的事。'
  const reason=harvestCheck(s,h,n,stem)
  if(reason)return reason
  const id=n.item==='brush'?'bundle':n.item
  if(!order)s.reserve(n.key,h)
  if(n.item==='brush'){
    h.facing=at(treeSide(h,treeStem(n,stem)),0)
    h.moving=h.running=false
  }
  h.action={kind:'harvest',p:pos(h),target:n.key,start:s.t,end:s.t+Math.round(gatherSeconds(h,n.item)*HZ),
    before:h.pack.rev,item:id,order,held:pullRoot,...(n.item==='brush'?{stem,tool:h.pack.gear.mainHand?.uid}:{})}
  return ''
}
export function harvest(s:Session,h:Human,j:Job){
  const n=s.nodes.get(j.target)
  if(!n||!j.item||j.item!==(n.item==='brush'?'bundle':n.item))return '采集点已失效。'
  const stem=j.stem??pickStem(s,h,n)
  const why=harvestCheck(s,h,n,stem)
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
  if(n.item==='brush'){
    const root=treeStem(n,stem)
    root.fall={at:s.t,by:h.id,side:treeSide(h,root),remaining:n.count}
    if(n.trunk!==undefined&&!n.count)s.land.setCleared(n.trunk,true)
    if(h===s.player&&!s.w.auto){
      scatter(s,root,n.key,{fixed:[{id:'hardwood',n:3}],chance:[{id:'resin',chance:.25}]},h)
      s.for(h,'树旁有硬木，拾取后可在铆钉台刨板。')
    }
    s.event('fell',h.id,n.key)
  }
  if(item==='copper'&&h===s.player&&!h.learned?.includes('locker')&&!s.w.tutorialDone.includes('drawing')){
    scatter(s,n,n.key,{fixed:[{id:'drawing'}]})
    s.observe('drawing')
    s.for(h,'铜片下压着一张榫木箱图纸，拾起后右键研读。','good')
  }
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
/** Re-check the instance, tool and world target before every contact, including the last. */
export function workInterruption(s:Session,h:Human,j:Job){
  if(h.action!==j||!standing(h))return '动作已失效。'
  if(j.kind==='rescue'||j.kind==='carry'||j.kind==='unload')return ''
  if(h.hit>j.start||dist2(h,j.p)>.05)return '动作中断。'
  if(j.before!==h.pack.rev||j.tool&&h.pack.gear.mainHand?.uid!==j.tool)return '工具或行囊已变动。'
  if(j.kind==='harvest'){
    const n=s.nodes.get(j.target)
    if(!n||!n.count||j.item!==(n.item==='brush'?'bundle':n.item))return '采集点已失效。'
    if(n.item==='brush')return harvestCheck(s,h,n,j.stem)
    if(!s.near(h,n))return '目标已经离开。'
  }
  if(j.kind==='dig')return dig(s,h,j.target,false)
  return ''
}
function dig(s:Session,h:Human,key:string,apply:boolean){
  const n=s.nodes.get(key)
  if(!n||n.item!=='brush'||n.count||n.planted!==undefined||!s.near(h,n))return '这里没有可挖的树桩。'
  if(!woodRoom(h))return '先腾出一捆干柴的位置。'
  if(!apply)return ''
  const reason=receive(h,h.pack,s.make('bundle'))
  if(reason)return reason
  n.planted=false;h.pack.rev++
  s.event('uproot',h.id,key,true);s.for(h,'挖出树根，获得干柴 ×1。补栽后才会再生。','good')
  return ''
}
function tend(s:Session,h:Human,key:string,apply:boolean,cursor?:string){
  const target=s.byId.get(key)
  if(!target||!standing(target)||!s.near(h,target))return '现在不能敷药。'
  if(target.hp>=100)return '没有伤口。'
  if(cursor?h.pack.cursor?.uid!==cursor||h.pack.cursor.id!=='bandage':!amount(h.pack.bag,'bandage'))return '缺少苔布。'
  if(!apply)return ''
  if(cursor)fromCursor(h.pack,1,'spent')
  else if(!consume(h.pack.bag,'bandage',1))return '缺少苔布。'
  h.pack.rev++;target.hp=clamp(target.hp+P.heal)
  s.for(h,'敷药完成，'+target.name+'生命 '+Math.floor(target.hp)+'。','good')
  return ''
}
export function finishWork(s:Session,h:Human,j:Job){
  let reason=''
  if(!standing(h)||dist2(h,j.p)>.05||h.hit>j.start)reason='动作中断。'
  else if(h.pack.rev!==j.before&&j.kind!=='carry')reason='背包发生变化，请重新操作。'
  else if(j.kind==='craft'&&isKey(C.recipes,j.target))reason=commitBuild(s,h,j.target,j).reason
  else if(j.kind==='harvest')reason=workInterruption(s,h,j)||harvest(s,h,j)
  else if(j.kind==='dig')reason=dig(s,h,j.target,true)
  else if(j.kind==='take')reason=pickup(s,h,j.target,true,j.uid)
  else if(j.kind==='heal')reason=tend(s,h,j.target,true,j.cursor?j.uid:undefined)
  else if(j.kind==='eat'){
    const i=j.idx??-1
    reason=(j.cursor?h.pack.cursor:h.pack.bag[i])?.uid!==j.uid?'食物位置已改变。':eat(h,i,s.t)
    if(!reason)s.for(h,'吃下'+nameOf(j.item!)+'。饱食 '+Math.floor(h.food)+'。','good')
  }
  else if(j.kind==='salvage')reason=salvage(s,h,j.target,true)
  else if(j.kind==='repair')reason=finishRepair(s,h,j.target)
  else reason='没有对应的动作。'
  stopJob(s,h,reason,!reason)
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
  if(!q||q.built!==h.side||!isKey(C.recipes,q.kind)||!building(q.kind))return '只能拆除自己营地搭建的设施。'
  if(!standing(h)||!s.near(h,q))return '请走到设施旁。'
  if(q.owner)return '铺位已经有人住，不能拆。'
  if(q.dry?.length)return '请先取下架上的柴。'
  const tray=w.crates.find(b=>b.id===key)
  const kettle=w.crates.find(b=>b.id===kettleId(key))
  if(q.batch||kettle?.bag.some(Boolean))return '先取回慢煮锅里的食材或成品。'
  if(q.water||q.kind==='pot'&&tray?.bag.some(Boolean))return '请先用完锅里的水，取走餐盘里的东西。'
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
  if(tray){
    for(const item of tray.bag)if(item)s.dropped(q,item)
    w.crates.splice(w.crates.indexOf(tray),1)
  }
  if(kettle)w.crates.splice(w.crates.indexOf(kettle),1)
  if(s.openBox===key||s.openBox===kettle?.id)s.openBox=undefined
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
  for(const n of s.localNodes(h,onlyNear?1:2)){
    if(dist2(h,n)>600)continue
    if(n.count)make(treeStem(n,pickStem(s,h,n)),n.key,'resource',n.item==='brush'?'砍树':n.item==='water'?'打水':'采集'+C.items[n.item].name,n.name,
      n.item==='brush'?(h.pack.gear.mainHand?.id!=='hatchet'?'先装备片石斧':n.count===1?'留根可再生 · Shift + E 连根砍下':'还剩 '+n.count+' 棵 · 每棵 '+gatherSeconds(h,n.item)+' 秒'):
        '还可取 '+n.count+' 份 · '+gatherSeconds(h,n.item)+' 秒','pluck',3)
    else if(n.item==='brush'&&n.planted===undefined)make(n,n.key,'resource','挖树桩','树桩','挖出再得 1 捆干柴 · 需要补栽','dig',5)
    else if(n.planted===false)make(n,n.key,'resource','补栽树根','空树穴','需要枝条 ×1','sow',3)
  }
  for(const g of s.w.ground)make(g,g.key,'drop','拾取'+nameOf(g.stack.id),nameOf(g.stack.id),'×'+g.stack.n,'take',1)
  for(const a of s.w.structures)if((a.kind!=='bridge'||a.built===h.side)&&a.kind!=='pillar'){
    const label=a.kind==='beacon'?s.mark(a.key).name:stationName[a.kind]
    make(a,a.key,'station',a.kind==='beacon'&&!a.fixed?'修复'+label:'查看'+label,label,
      a.kind==='beacon'?a.fixed?'火种已续':'消耗一枚潮棱镜':a.kind==='tent'?'遮阳避雨':a.batch?a.batch.ready>s.t?'慢煮中 · '+Math.ceil((a.batch.ready-s.t)/HZ)+' 秒':'已煮好 · 可以盛取':
        a.kind==='pot'?a.water?'已有淡水 · 1 份':'可交水 · 0 / 1':'靠近使用','use',3)
  }
  if(s.w.ropeHits)make(rope,'rope','rope','修补绳桥','西桥桩','需要草绳 ×1','repair',1)
  return all.sort((a,b)=>a.score-b.score||(a.key<b.key?-1:1))
}
function pickup(s:Session,h:Human,key:string,apply:boolean,uid?:string){
  const i=s.w.ground.findIndex(d=>d.key===key)
  const d=s.w.ground[i]
  if(!d||uid&&d.stack.uid!==uid)return '地上的东西已经被取走。'
  if(!s.near(h,d)||!s.revealed(d))return '离得太远或看不见了。'
  const p=fork(h.pack),source:Cell[]=[copyStack(d.stack)]
  let serial=s.w.serial
  const move=collect(h,p,source,()=>'i'+(++serial).toString(36))
  if(!move.accepted){
    if(move.full)s.event('inventoryfull',h.id,key+' ground')
    return '无法收纳，物品仍留在地面。'
  }
  if(!apply)return ''
  s.w.serial=serial
  p.rev++;h.pack=p
  if(source[0])d.stack=source[0]
  else s.w.ground.splice(i,1)
  if(move.displaced)s.dropped(h,move.displaced)
  if(move.full)s.event('inventoryfull',h.id,key+' '+(move.remainder?'ground':'cursor'))
  const tip=(move.full&&p.cursor?' · 行囊已满，拿在手边':'')+(move.remainder?' · 地上还剩 '+move.remainder+' 件':'')
  s.for(h,'拾起 '+nameOf(d.stack.id)+' ×'+move.accepted+tip+'。','good')
  s.event('pick',h.id,key+' +'+move.accepted,true)
  return ''
}
export function playerUse(s:Session,x:Use):string{
  const h=s.player,p=h.pack,n=x.n??1,carried=x.source==='cursor',i=carried?-1:x.idx??-1,g=carried?p.cursor:p.bag[i],k=x.key
  if(carried&&(!g||!x.uid||x.uid!==g.uid||n>g.n))return '光标物品已变动。'
  if(!standing(h))return '倒地时只能求救或查询。'
  if(!Number.isSafeInteger(n)||n<=0||n>99)return '数量不正确。'
  const lightControl=x.verb==='toggle'||x.verb==='refuel'||x.verb==='equip'&&(g?.id==='tinder'||g?.id==='lantern')
  if(h.action||!lightControl&&s.t<(h.busyUntil??h.recovery))return '当前动作还没结束。'
  if(x.selfRev!==undefined&&x.selfRev!==p.rev)return '行囊已变动，请重选。'
  if(x.uid&&x.verb!=='withdraw'&&g?.uid!==x.uid)return '物品位置发生变化。'
  if(x.verb==='use'){
    const target=listTargets(s).find(a=>a.key===k)
    if(!target?.allowed)return target?.sub??'这里没有能交互的东西。'
    if(target.type==='crate')accessBox(s,k)
    s.opened=k;return ''
  }
  if(x.verb==='study'){
    if(g?.id!=='drawing'||!g.teaches)return '请选择一张图纸。'
    if(!learn(s,h,g.teaches))return '这张图纸的做法已经掌握。'
    if(carried)fromCursor(p,1,'learned')
    else takeAt(p.bag,i,1,'learned')
    p.rev++
    return ''
  }
  if(x.verb==='cook'||x.verb==='serve')return cook(s,h,k,x.verb==='serve')
  if(x.verb==='pluck'){
    const d=s.nodes.get(k)
    return d&&s.revealed(d)?startHarvest(s,h,d,undefined,x.n===2,d.item==='brush'?x.idx:undefined):'采集点已消失。'
  }
  if(x.verb==='sow'){
    const d=s.nodes.get(k)
    if(!d||!s.near(h,d)||d.planted!==false)return '这里不需要补种。'
    if(carried&&g?.id==='twig')fromCursor(p,1,'planted')
    else if(carried||!consume(p.bag,'twig',1))return '要先带一根枝条。'
    d.planted=true;d.next=s.clock.day+2;p.rev++;s.note('已经补栽，两晨后恢复。')
  }
  if(x.verb==='take'&&!s.w.ground.some(d=>d.key===k&&s.revealed(d)))return '看不见那件物品。'
  if(x.verb==='take'||x.verb==='eat'||x.verb==='heal'||x.verb==='aid'||x.verb==='dig'){
    const kind=x.verb==='aid'?'heal':x.verb
    const key=x.verb==='heal'?h.id:k
    const why=kind==='take'?pickup(s,h,key,false):kind==='dig'?dig(s,h,key,false):kind==='heal'?tend(s,h,key,false,carried?g?.uid:undefined):
      !g||!food[g.id]?'这件物品不能直接吃。':!valid(g,s.t)?'食物已坏，只能当诱饵。':h.food>=99.9999?'已经吃饱了。':''
    if(why)return why
    const frame=kind==='eat'?(g?.id==='stew'?timing.meal:timing.eat).contact:kind==='take'?timing.take.contact:
      kind==='dig'?timing.dig.pre+timing.dig.contact:24
    h.action={kind,target:key,start:s.t,end:s.t+atFrame(frame),p:pos(h),before:p.rev,
      ...(kind==='eat'?{idx:i,item:g!.id,uid:g!.uid}:kind==='take'?{uid:s.w.ground.find(d=>d.key===k)!.stack.uid}:{}),...(carried?{cursor:true,uid:g!.uid}:{})}
    return ''
  }
  if(x.verb==='equip'||x.verb==='unequip'){
    if(x.verb==='equip'&&!g)return '没有可装备的物品。'
    const err=x.verb==='equip'?equip(h,i):x.slot?unequip(h,x.slot):'没有选择栏位。'
    if(err)return err
    s.observe('gear');s.event('equip',h.id,x.verb+' '+(x.slot||g?.id),true)
    return ''
  }
  if(x.verb==='swap'){
    if(x.to===undefined||!Number.isInteger(x.to)||x.to<0||x.to>=p.bag.length||!g)return '请选择实际物品。'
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
  if(x.verb==='drop'){
    let drop:Stack|null=null
    if(i===DRY_CARGO&&p.dry>=n){drop=s.make('bundle',n);p.dry-=n}
    else if(i===WET_CARGO&&p.wet>=n){drop=s.make('bundle',n,true);p.wet-=n}
    else drop=takeAt(p.bag,i,n,s.uid())
    if(!drop)return '没有可放下的物品。'
    p.rev++;s.dropped(h,drop)
  }
  if(x.verb==='put'){
    if(g?.id!=='tinder'||!g.fuel)return '先选一支引火束。'
    if(!s.land.ok(h.x,h.z,true)||!clearForTorch(h,s.w.structures,s.w.ground))return '脚边不能插火把，换个位置。'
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
    s.w.bait.push({...q,key:'bait'+s.uid(),until:s.t+120,launch:{...pos(h),at:s.t,side:h.facing.x<0||!h.facing.x&&h.look===-1?-1:1}})
    s.note('诱饵已投出，能引开剪绳獭 6 秒。','good')
  }
  if(x.verb==='stow'||x.verb==='withdraw'){
    const b=availableBox(s,h,k)
    if(!b||b.faction!==h.side||!s.near(h,b))return '请先靠近自己的木箱或餐盘。'
    if(x.rev!==undefined&&b.rev!==x.rev)return '箱里的东西变了，请重新选择。'
    const incoming=x.verb==='withdraw'
    if(incoming){
      const a=b.bag[i]
      if(!a||x.uid&&a.uid!==x.uid)return '选中的物品已移动。'
      if(s.available(b.id+':'+a.id,h.id,amount(b.bag,a.id,0,!!a.wet))<n)return '材料已预留。'
    }
    if(carried&&g){
      if(incoming)return '不能使用光标物取出物品。'
      const a=fork(p),bag=b.bag.map(copyStack),part=fromCursor(a,b.storage==='kettle'?1:n,s.uid())
      if(!part||!storeIn(b,bag,part))return '容器不能接收这件物品或没有空位。'
      b.bag=bag;b.rev++;a.rev++;h.pack=a
      if(b.id==='camp'&&part.id==='bundle')s.observe('wood')
      s.event('transfer',h.id,k+' stow '+part.n,true)
      return ''
    }
    const err=transfer(h,b,incoming?'box':'self',i,n,s.uid())
    if(err)return err
    if(b.id==='camp'&&!incoming&&(i===DRY_CARGO||i===WET_CARGO))s.observe('wood')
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
      if(rack.dry.length>=2)return '两格晒架都满了。'
      if(carried&&g?.id==='bundle'&&g.wet)fromCursor(p,1,'rack')
      else if(!carried&&p.wet)p.wet--
      else return '架上没有湿柴。'
      rack.dry.push(60*HZ)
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
      s.w.offers=s.w.offers.filter(a=>a.by!==h.id)
      s.w.offers.push({by:h.id,code,until:s.t+P.confirm*HZ,version:p.rev+':'+patient.down,draft:{who:k,intent:'rescue',n:1,raw:'亲手施救'}})
      s.note('给'+patient.name+'用最后一卷苔布？按 Enter 发送“确认 '+code+'”，再按住施救。','alert')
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
    if(g.id==='bandage'&&amount(p.bag,'bandage')+(carried?g.n:0)<=n)return '保留最后一卷，用于紧急施救。'
    const a=fork(p),b=fork(other.pack),part=carried?fromCursor(a,n,s.uid(),s.t):takeAt(a.bag,i,n,s.uid(),s.t)
    if(!part)return '没有足够的新鲜物资。'
    const err=receive(other,b,part)
    if(err)return '对方装不下这件东西。'
    a.rev++;b.rev++;h.pack=a;other.pack=b
    const useful=!!food[part.id]||part.id==='bandage'
    if(useful)s.record(other,'gift'+s.clock.day,'收下了'+h.name+'送的'+nameOf(part.id),4)
    s.reply(other,'收到了，谢谢你。')
  }
  s.event('use',h.id,x.verb,true)
  return ''
}
