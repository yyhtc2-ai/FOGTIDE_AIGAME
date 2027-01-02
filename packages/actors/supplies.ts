import {DRY_CARGO,WET_CARGO} from '../contracts'
import {C,P,HZ,DAY,origin,lamp,north,at,dist2,type Deposit,type Human,type Item,type Position,type Recipe} from '../contracts'
import {Session,still,planAt} from '../core/world'
import {food,amount,swapGear,woodRoom,transfer,nextMeal,eat,valid,lampDistance,weight,carryLimit,room,unequip} from '../core/items'
import {startHarvest,beginCraft,feed} from '../core/work'
import {workSpot} from '../core/forest'

const unit=P.fuelSec*HZ
const owns=(h:Human,k:Item,t=0)=>amount(h.pack.bag,k,t)
const guardian=(s:Session,h:Human)=>h===s.player?s.w.strategy==='guard':/守灯/.test(h.duty)
const lesson=(s:Session,h:Human)=>s.w.tutorial&&s.clock.day===1&&h!==s.player&&h.side==='camp'
const wait=(s:Session,h:Human,text:string,n=HZ)=>{
  h.mindState=still(s.t+n,text)
  return true
}
function safe(s:Session,h:Human,n:Deposit){
  for(const b of s.w.beasts){
    if(!b.active||b.kind==='lampMoth'&&!s.clock.dark||b.kind==='finEel'||dist2(b,h)>16**2||!s.sight(h,b))continue
    if(dist2(b,n)<(C.enemies[b.kind].acquireM+.35)**2)return false
  }
  return true
}
/** Autonomous foraging is based on a local sighting, never a nearest-neighbour query over the entire island. */
export function nearestNode(s:Session,h:Human,ids:Item[],radius=16,center?:Position,limit=18){
  let best:Deposit|undefined,d=Math.min(radius,16)**2
  const anchor=center??(h.side==='camp'?origin:h.home)
  for(const n of s.localNodes(h)){
    if(!n.count||dist2(h,n)>=d||dist2(n,anchor)>limit**2||!ids.includes(n.item)||!s.available(n.key,h.id,n.count))continue
    if(!s.sight(h,n)||!safe(s,h,n))continue
    if((s.clock.dark||s.inCave(n))&&!s.lit(n))continue
    d=dist2(h,n);best=n
  }
  return best
}
export function seek(s:Session,h:Human,node:Deposit|undefined,label:string,score=10){
  if(!node)return false
  const k=node.item
  if(k!=='brush'&&(!room(h.pack.bag,k)||weight(h.pack)+C.items[k].grams>carryLimit(h)))return false
  if(s.near(h,node)){
    if(startHarvest(s,h,node))return false
    h.mindState={...still(h.action!.end,label),target:node.key,mode:'work',score}
    return true
  }
  const spot=workSpot(s.land,node,h)
  if(!spot||!planAt(s,h,spot,'seek',label))return false
  h.mindState.target=node.key;h.mindState.score=score
  return true
}
const actions:Partial<Record<Recipe,string>>={cord:'搓绳子',hatchet:'补制石斧',tinder:'备引火束',bandage:'备苔布',fruit:'腌红果',soup:'煮潮菜羹'}
function make(s:Session,h:Human,id:Recipe){
  if(beginCraft(s,h,id))return false
  h.mindState={...still(h.action!.end,actions[id]??'制作'),mode:'work'}
  return true
}
/** Each preparation performs exactly one real job: a component, a harvest or the finished recipe. */
export function prepare(s:Session,h:Human,id:'hatchet'|'cord'|'tinder'|'fruit'|'bandage'):boolean{
  for(const ingredient of C.recipes[id].inputs){
    const k=ingredient.id as Item
    if(owns(h,k)>=ingredient.n)continue
    if(k==='cord')return prepare(s,h,'cord')
    return seek(s,h,nearestNode(s,h,[k]),'收集'+C.items[k].name,28)
  }
  return make(s,h,id)
}
function eatNow(s:Session,h:Human,i:number){
  if(eat(h,i,s.t))return false
  s.for(h,'托管：补了一份口粮。')
  return wait(s,h,'吃点东西')
}
export function sustain(s:Session,h:Human,emergency=false){
  if(h.food>=55&&(!s.clock.dark||h.food>80||owns(h,'soup',s.t)))return false
  const hungry=h.food<21
  const idx=nextMeal(h,s.t),bag=h.pack.bag
  const pot=h.side==='camp'?s.w.structures.find(q=>q.kind==='pot'&&dist2(q,h)<18**2):null
  const meal=pot&&owns(h,'clam',s.t+6*HZ)&&owns(h,'tideleaf')>=2
  if(idx>=0&&h.food<55&&(hungry||bag[idx]?.id!=='tideleaf'||!pot))return eatNow(s,h,idx)
  const b=h.side==='camp'?s.camp:h.side==='east'?s.outpost:null
  if(h.food<55&&b&&dist2(h,b)<14**2){
    const i=b.bag.findIndex(q=>q&&food[q.id]&&valid(q,s.t)&&s.available(b.id+':'+q.id,h.id,amount(b.bag,q.id,s.t)))
    if(i>=0){
      if(!s.near(h,b))return planAt(s,h,b,'eat','回营取口粮')
      if(!transfer(h,b,'box',i,1,s.uid()))return wait(s,h,'分口粮',1)
    }
  }
  if(meal&&s.warm(pot)&&s.w.fuel>6*HZ){
    if(!s.near(h,pot))return planAt(s,h,pot,'eat','去煮羹')
    if(!s.available('tool:'+pot.key,h.id))return wait(s,h,'在锅边等候',10)
    if(make(s,h,'soup'))return true
  }
  if(owns(h,'berry')>=2&&owns(h,'salt')&&make(s,h,'fruit'))return true
  if(!hungry&&emergency)return false
  if(s.clock.dark&&h.food>10)return false
  if(hungry&&idx!==-1)return eatNow(s,h,idx)
  if(pot&&!hungry&&!s.clock.dark&&h.food-P.ration*(s.clock.night-s.clock.local)/DAY>9)return false
  if(meal&&h.food>23)return false
  if(prepare(s,h,'fruit'))return true
  if(idx!==-1)return eatNow(s,h,idx)
  if(seek(s,h,nearestNode(s,h,['tideleaf']),'寻找口粮',45))return true
  if(hungry&&dist2(h,h.home)>64)return planAt(s,h,h.home,'home','回住处找吃的')
  return false
}
/** Don't eat the second salad leaf first. Collect a pair and a clam by day; cook only at a hot pot. */
export function prepareMeal(s:Session,h:Human){
  if(s.clock.dark||lesson(s,h)||s.clock.local>s.clock.night-25*HZ||h.food>82||owns(h,'soup',s.t))return false
  if(h.side!=='camp'){
    const target=s.clock.seq<=21?Math.min(16,Math.max(1,s.clock.seq-3)):0
    if(owns(h,'fruit')<target&&h.food<=82)return prepare(s,h,'fruit')
    return false
  }
  if(s.clock.day===1&&s.w.tutorial)return false
  if(owns(h,'tideleaf')>=2&&owns(h,'clam',s.t+12*HZ))return false
  if(s.clock.day>1&&owns(h,'fruit')&&h.food>62)return false
  const id=owns(h,'tideleaf')<2?'tideleaf':'clam'
  if(id==='clam'&&s.clock.local>=s.clock.flood-10*HZ)return false
  if(seek(s,h,nearestNode(s,h,[id],16,origin,15),id==='clam'?'去滩头挖贝':'摘菜备晚饭',30))return true
  if(dist2(h,origin)>11**2)return planAt(s,h,origin,'home','回营备餐')
  if(owns(h,'fruit')<1&&h.food<60)return prepare(s,h,'fruit')
  return false
}
export function lightPlan(s:Session,h:Human){
  const c=s.clock,here=s.inCave(h),camp=h.side==='camp'
  if(!c.dark&&!here&&h.cold<50)return false
  if(s.warm(h)&&h.cold>=50)return wait(s,h,'围炉取暖')
  if(s.lit(h)&&h.cold<50)return false
  if((here||c.dark)&&!s.lit(h)&&owns(h,'tinder')&&(here||!s.w.fuel||dist2(h,lamp)>11**2)){
    if(swapGear(h,'tinder'))return wait(s,h,'举火避险')
  }
  if((camp||dist2(h,lamp)<24**2||h.cold>53)&&s.w.fuel&&dist2(h,lamp)>40)
    return planAt(s,h,at(-2,1.4),'home','回灯下取暖')
  if(!c.dark&&!here)return false
  if(camp&&c.dark&&!here&&dist2(h,lamp)>7**2&&h!==s.player)
    return planAt(s,h,at(-1.3,1.4),'home','返回灯塔')
  if(s.lit(h))return false
  const beacon=s.w.structures.find(q=>q.kind==='beacon'&&q.fixed&&dist2(h,q)<16**2&&s.sight(h,q))
  if(beacon&&dist2(beacon,h)>25)return planAt(s,h,beacon,'home','借副灯照明')

  if(!lampDistance(h.pack)&&owns(h,'tinder')){
    if(h.pack.gear.mainHand?.id==='hammer')unequip(h,'mainHand')
    if(swapGear(h,'tinder'))return wait(s,h,'举起火把')
  }
  return false
}
export function lightReserve(s:Session,h:Human){
  if(h.side==='camp'||s.clock.dark||s.inCave(h))return false
  const ownTicks=(v:Human)=>v.pack.bag.reduce((t,q)=>t+(q?.id==='tinder'?q.fuel||0:0),0)
  const group=s.w.humans.filter(v=>!v.dead&&v.down===null&&v.side!=='camp'&&dist2(h.home,v.home)<=9&&s.sight(h.home,v.home))
  const held=group.reduce((t,v)=>t+ownTicks(v),0)
  if(held>=s.clock.season.night*HZ||lampDistance(h.pack))return false
  if(prepare(s,h,'tinder'))return true
  return false
}
function supply(s:Session,h:Human,wet=false){
  const qty=wet?h.pack.wet:h.pack.dry
  if(!qty||h.side!=='camp')return false
  if(!s.near(h,s.camp))return planAt(s,h,origin,'supply','把柴送回去')
  if(transfer(h,s.camp,'self',wet?WET_CARGO:DRY_CARGO,qty,s.uid()))return false
  s.event('supply',h.id,wet?'wet':'dry',true)
  return wait(s,h,'整理背架')
}
/** Wait until even the last partial interval fits. Daytime heat is separately accounted for. */
export function hearth(s:Session,h:Human){
  if(h.side!=='camp'||lesson(s,h)||!guardian(s,h)||s.w.orders.some(o=>o.request.purpose==='KEEP'))return false
  const c=s.clock,remaining=DAY-c.local,stock=s.available('camp:bundle',h.id,amount(s.camp.bag,'bundle'))
  const early=(Math.ceil(c.season.night/P.fuelSec)*P.fuelSec-c.season.night)*HZ
  const tend=c.local>=c.night-early-13*HZ
  const chill=h.cold>42||s.w.humans.some(v=>!v.dead&&dist2(v,lamp)<7**2&&v.cold>=54)
  if(!tend&&(s.w.fuel||!chill))return false
  if(h.pack.dry&&(!stock||!s.near(h,lamp)))return supply(s,h)
  if(!stock)return false
  if(tend&&s.w.fuel>0&&(s.w.fuel>=remaining||s.w.fuel>11*HZ))return false
  if(!s.near(h,lamp))return planAt(s,h,at(-1,1),'home','去风箱灯添柴')
  const go=c.night-early
  if(tend&&c.local<go&&(!chill||stock<=Math.ceil(c.season.night/P.fuelSec)))return wait(s,h,'守候点灯时辰',Math.min(HZ,go-c.local))
  const goal=tend?Math.ceil((remaining-s.w.fuel)/unit):1
  if(goal>0&&!feed(s,h,'box',goal))return wait(s,h,'看火')
  return false
}
export function prepareWood(s:Session,h:Human){
  if(h.side!=='camp'||lesson(s,h)||!(guardian(s,h)||s.post(h)==='cen'||/备柴|伐木/.test(h.duty)))return false
  const c=s.clock,wet=c.rain
  const target=Math.ceil(Math.max(0,c.season.night*HZ-s.w.fuel)/unit)
  // Only transferred stock counts as available. A cutter's own dry load can trigger the return trip.
  const actual=amount(s.camp.bag,'bundle')
  const reserve=c.seq>=10&&c.seq<=28?(c.seq<15?7*(c.seq-9):c.seq<=21?28:10):0
  const missing=target+reserve-actual-s.w.orders.reduce((n,o)=>n+(o.request.intent==='gather'&&o.request.item==='bundle'?o.wanted-o.received:0),0)
  if(h.pack.wet&&(!woodRoom(h)||!wet))return supply(s,h,true)
  if(h.pack.dry&&(!woodRoom(h)||missing<=h.pack.dry||!h.pack.gear.mainHand||c.dark||wet||c.local>=c.night-32*HZ))return supply(s,h)
  if(missing<=0||wet||c.dark||!woodRoom(h)||h.food<15||c.local>=c.night-40*HZ)return false
  if(h.food<42&&actual>=target&&owns(h,'tideleaf')<2&&!owns(h,'soup',s.t))return false
  if(!swapGear(h,'hatchet'))return prepare(s,h,'hatchet')
  let wood=nearestNode(s,h,['brush'],16,origin,20)
  if(!wood&&dist2(h,north)>7**2&&actual<target){
    if(h.pack.dry)return supply(s,h)
    return planAt(s,h,north,'seek','走高路去北林')
  }
  if(!wood)return h.pack.dry?supply(s,h):false
  return seek(s,h,wood,'砍树备柴',45)
}
