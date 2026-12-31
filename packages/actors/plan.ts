import {C,P,HZ,DAY,at,pos,dir,lamp,origin,north,east,dist,dist2,clamp,mmss,
 type Thought,type Item,type Job,type Mode,type Human,type Position,type Deposit} from '../contracts'
import {rng,localRandom,hash32} from '../core/terrain'
import {Session,standing,stopJob,still,planAt,follow} from '../core/world'
import {nextMeal,food,amount,consume,insert,swapGear,woodRoom,transfer,eat,weight,cap,valid,lampDistance,receive,fork} from '../core/items'
import {canReachPatient,beginAid} from '../core/life'
import {feed,harvestCheck,startHarvest,beginCraft,craftCheck,finishWork} from '../core/work'
import {weapon,strike,inAim} from '../core/combat'
import {driveOrder,WALK} from '../orders/ledger'

export function needs(h:Human,gap:number){
  const score=(v:number)=>Math.floor(clamp(v,0,50))
  return {food:score(60-h.food),warmth:score(h.cold-30),wood:score(gap/2)}
}
const autonomous=(s:Session,h:Human)=>h!==s.player||s.w.auto
function nearestNode(s:Session,h:Human,ids:Item[],radius=38){
  let best:Deposit|undefined,d=radius*radius
  for(const n of s.w.nodes){
    if(!n.count||!ids.includes(n.item)||dist2(h,n)>=d||!s.available(n.key,h.id,n.count))continue
    if(s.w.beasts.some(b=>b.active&&dist2(b,n)<7&&b.recovering<=s.t&&!(b.kind==='lampMoth'&&!s.clock.dark)))continue
    d=dist2(h,n);best=n
  }
  return best
}
function seek(s:Session,h:Human,node:Deposit|undefined,label:string,score=10){
  if(!node)return false
  if(s.near(h,node)){
    if(!startHarvest(s,h,node)){
      h.mindState={...still(h.action!.end,label),target:node.key,mode:'work',score}
      return true
    }
    return false
  }
  if(!planAt(s,h,node,'seek',label))return false
  h.mindState.target=node.key;h.mindState.score=score
  return true
}
function supply(s:Session,h:Human){
  if(!h.pack.dry||h.side!=='camp')return false
  if(!s.near(h,s.camp))return planAt(s,h,origin,'supply','把柴送回去')
  if(transfer(h,s.camp,'self',10,h.pack.dry,s.uid()))return false
  s.event('supply',h.id,'dry',true);h.mindState=still(s.t+25,'整理背架')
  return true
}
function sustain(s:Session,h:Human){
  if(h.food>=58)return false
  const t=s.t,idx=nextMeal(h,t)
  if(idx!==-1){
    if(!eat(h,idx,t)){
      h.mindState=still(t+20,'吃点东西')
      s.for(h,'托管：补了一份口粮。')
      return true
    }
  }
  const chest=h.side==='camp'?s.camp:h.side==='east'?s.outpost:null
  if(chest&&dist2(h,chest)<36**2){
    const i=chest.bag.findIndex(q=>q&&food[q.id]&&valid(q,t)&&s.available(chest.id+':'+q.id,h.id,amount(chest.bag,q.id,t)))
    if(i>=0){
      if(!s.near(h,chest))return planAt(s,h,h.side==='camp'?origin:east,'eat','回营取口粮')
      if(!transfer(h,chest,'box',i,1,s.uid())){h.mindState=still(t+1,'分口粮');return true}
    }
  }
  if(amount(h.pack.bag,'berry')>=2&&amount(h.pack.bag,'salt')&& !beginCraft(s,h,'fruit'))return true
  const canCook=s.w.structures.find(q=>q.kind==='pot'&&s.warm(q)&&dist(h,q)<20)
  if(canCook&&amount(h.pack.bag,'clam',t)&&amount(h.pack.bag,'tideleaf')>=2){
    if(!s.near(h,canCook))return planAt(s,h,canCook,'eat','去煮羹')
    if(!beginCraft(s,h,'soup'))return true
  }
  const needSalt=amount(h.pack.bag,'berry')>=2,needBerry=!!amount(h.pack.bag,'salt')
  const n=nearestNode(s,h,['tideleaf'],h.food<23?66:26)
  const nearby=nearestNode(s,h,needSalt?['salt']:needBerry?['berry']:['berry','salt'],h.food<23?64:25)
  if(n||nearby){
    const chosen=!n?nearby:!nearby?n:dist(h,n)<dist(h,nearby)+12?n:nearby
    if(chosen&&weight(h.pack)+C.items[chosen.item].grams<=cap(h))return seek(s,h,chosen,'寻找口粮',45)
  }
  return false
}
function planFirstAid(s:Session,h:Human){
  const meds=amount(h.pack.bag,'bandage')
  if(!meds||h.hp<=P.retreat||h===s.player&&meds<=1||h.order)return false
  const patient=s.w.humans.find(q=>q!==h&&q.side===h.side&&!q.dead&&q.down!==null&&
    (!q.rescue||q.rescue===h.id)&&dist2(h,q)<=64&&s.sight(h,q)&&
    (q!==s.player||s.hears(h))&&canReachPatient(s,h,q,dist(q,h)))
  if(!patient)return false
  if(s.near(h,patient)){
    if(!beginAid(s,h,patient)){h.mindState=still(s.t+61,'救人');return true}
    return false
  }
  if(!planAt(s,h,patient,'rescue','赶去救人'))return false
  h.mindState.target=patient.id
  return true
}
function lightPlan(s:Session,h:Human){
  const c=s.clock
  if(!c.dark&&!s.inCave(h)&&h.cold<65)return false
  if(s.lit(h)&&h.cold<65)return false
  if((h.side==='camp'||dist2(h,lamp)<27**2)&&s.w.fuel&&dist2(h,lamp)>40)
    return planAt(s,h,at(-2,1.4),'home','回灯下取暖')
  if(!lampDistance(h.pack)&&amount(h.pack.bag,'tinder')&&swapGear(h,'tinder')){
    h.mindState=still(s.t+35,'举起火把');return true
  }
  const beacon=s.w.structures.find(q=>q.kind==='beacon'&&q.fixed&&dist2(h,q)<30**2)
  if(beacon&&dist2(beacon,h)>25)return planAt(s,h,beacon,'home','借副灯照明')
  return false
}
function prepareWood(s:Session,h:Human,auto:boolean){
  if(h.side!=='camp'||!auto&&h.base!=='cen'&&!/守灯|备柴|伐木/.test(h.duty))return false
  if(s.w.tutorial&&s.clock.day===1&&!auto)return false
  const c=s.clock
  const target=Math.ceil(Math.max(0,Math.min(DAY-c.local,c.season.night*HZ)-s.w.fuel)/(P.fuelSec*HZ))
  const actual=amount(s.camp.bag,'bundle')
  const missing=target-actual
  // NPCs never silently spend wood delivered on a contract on the teaching night.
  const burn=auto||/守灯/.test(h.duty)
  if(burn&&actual>0&&(c.dark&&s.w.fuel< P.fuelSec*HZ||c.local>=c.night-5*HZ&&!s.w.fuel)){
    if(s.near(h,lamp)){feed(s,h,'box',8);h.mindState=still(s.t+20,'看火');return true}
    return planAt(s,h,at(-1,1),'home','去风箱灯添柴')
  }
  if(h.pack.dry&&(!woodRoom(h)||missing<=h.pack.dry||!h.pack.gear.mainHand||c.dark))return supply(s,h)
  if(missing<=0||c.dark||!woodRoom(h)||h.food<18||c.local>=c.night-25*HZ)return false
  if(!swapGear(h,'hatchet')){
    if(!beginCraft(s,h,'hatchet'))return true
    return false
  }
  let wood=s.nodes.get('brush-north')!
  if(!s.available(wood.key,h.id,wood.count))wood=nearestNode(s,h,['brush'],35)!
  if(!wood)return h.pack.dry?supply(s,h):false
  return seek(s,h,wood,'备柴守灯',45)
}
function defend(s:Session,h:Human){
  const threats=s.w.beasts.filter(b=>b.active&&(b.target===h.id||b.wind&&inAim(b.wind,h)||h.side==='camp'&&b.target==='rope'&&h.duty==='巡守')&&dist2(h,b)<49)
  const enemy=s.w.humans.find(p=>standing(p)&&!p.surrendered&&h.side!==p.side&&
    (h.side==='camp'&&p.side==='east'&&p.fightUntil>s.t||h.side==='east'&&h.fightUntil>s.t&&p.side==='camp')&&dist2(p,h)<36)
  const b=threats[0]
  const target=enemy||b
  if(!target)return false
  if(h.hp>P.retreat&&h.stamina>=P.swing&&h.recovery<=s.t&&dist2(h,target)<7){
    if(h.pack.gear.mainHand?.id!=='hammer')swapGear(h,'spear')
    const a=weapon(h)
    if(a&&dist2(h,target)<=a.rangeM*a.rangeM&&!strike(s,h,dir(h,target))){
      h.mindState=still(h.action!.end,'反击');return true
    }
  }
  const d=dir(target,h)
  const close=enemy&&h.side==='east'&&h.hp>P.retreat&&h.base==='shao'
  const q=close?target:s.land.nearest(at(h.x+5*d.x,h.z+5*d.z),true,6)
  return !!q&&planAt(s,h,q,close?'defend':'escape',close?'拦住闯入者':'闪开攻击')
}
function eastPlan(s:Session,h:Human){
  if(h.side!=='east'||h.surrendered)return false
  const o=s.w.outpost
  if(h.base==='shao'&&dist2(s.player,east)<18){
    if(!o.warned){o.warned=s.t;s.reply(h,'这里是东堤的粮仓。退开，我们还能谈。')}
    else if(s.t-o.warned>HZ*4&&dist2(s.player,east)<4)h.fightUntil=s.t+10*HZ
  }
  if(!o.short||h.base!=='wen')return false
  if(!o.knows){
    if(dist2(h,origin)>49)return planAt(s,h,at(5,2),'patrol','找人换粮')
    o.knows=true;s.reply(h,'我们快断粮了。能换一点吃的吗？')
    return true
  }
  if(o.raid&&h.pack.dry===0){
    if(!s.near(h,s.camp))return planAt(s,h,origin,'seek','赶往仓点')
    const i=s.camp.bag.findIndex(q=>q&&food[q.id]&&s.available('camp:'+q.id,h.id,amount(s.camp.bag,q.id,s.t)))
    if(i>=0&&!transfer(h,s.camp,'box',i,1,s.uid())){
      o.raid=0;h.fightUntil=s.t+10*HZ;s.event('raid',h.id,'food',true)
      return planAt(s,h,east,'home','带口粮回东堤')
    }
  }
  return false
}
function daily(s:Session,h:Human){
  const auto=h===s.player,t=s.t
  if(h.duty&&t>=h.dutyUntil)h.duty=''
  if(h.surrendered){h.mindState=still(t+20,'停战');return}
  if(planFirstAid(s,h)||defend(s,h)||eastPlan(s,h))return
  if(h.hp<=P.retreat&&amount(h.pack.bag,'bandage')>(auto?1:0)){
    consume(h.pack.bag,'bandage',1);h.pack.rev++;h.hp=clamp(h.hp+P.heal);h.mindState=still(t+30,'包扎伤口');return
  }
  const v=needs(h,(DAY-s.clock.local-s.w.fuel)/HZ)
  if((v.food>=10||auto&&s.w.strategy==='forage')&&sustain(s,h))return
  if(lightPlan(s,h))return
  if(auto&&s.w.strategy==='roam'){
    const mark=s.w.region.marks.filter(m=>!s.w.known.includes(m.id)).sort((a,b)=>dist2(a,h)-dist2(b,h))[0]
    if(mark&&planAt(s,h,mark,'patrol','探访'+mark.name))return
  }
  if(auto&&s.w.strategy==='forage'){
    const q=nearestNode(s,h,['tideleaf','berry','clam','salt'],24)
    if(q&&seek(s,h,q,'搜集食材'))return
  }
  if((!auto||s.w.strategy==='guard')&&prepareWood(s,h,auto))return
  if(auto){
    if(dist2(h,lamp)>10&&planAt(s,h,at(-1.5,1.3),'home','回到营地'))return
    h.mindState=still(t+20,'留意潮水');return
  }
  if(s.w.tutorial&&s.clock.day===1&&h.side==='camp'){
    if(dist2(h,h.home)>2&&planAt(s,h,h.home,'home','回营歇脚'))return
    h.mindState=still(t+20,h.base==='he'?'照看营地':'检查斧刃')
    return
  }
  if(!s.clock.dark&&t>=h.cooldown){
    const angle=localRandom(hash32(h.id),Math.floor(t/100),123)*Math.PI*2
    const r=h.side==='camp'?2.4:h.base==='lu'?8:4
    const q=s.land.nearest(at(h.home.x+Math.cos(angle)*r,h.home.z+Math.sin(angle)*r),true,4)
    h.cooldown=t+HZ*(7+hash32(h.id)%8)
    if(q&&planAt(s,h,q,'patrol',h.duty||h.role+' · 巡查'))return
  }
  if(dist2(h,h.home)>36&&!s.clock.dark&&planAt(s,h,h.home,'home','返回住处'))return
  h.mindState=still(t+HZ,h.food<25?'寻找口粮':'歇脚')
}
export function actorStep(s:Session,h:Human){
  if(!standing(h)||h.action||!autonomous(s,h)||h.dashLeft||h.recovery>s.t)return
  if(h.order){driveOrder(s,h);return}
  let mind=h.mindState
  if((s.t+hash32(h.id))%HZ===0&&mind.path.length&&mind.mode!=='escape'&&mind.mode!=='rescue'){
    if(planFirstAid(s,h)||defend(s,h))return
    const v=needs(h,0)
    if(v.food>=mind.score+10&&mind.mode==='patrol'&&sustain(s,h))return
  }
  mind=h.mindState
  if(mind.mode==='rescue'&&mind.target){
    const p=s.byId.get(mind.target)
    if(!p||p.dead||p.down===null){h.mindState=still(s.t+1);return}
    if(s.near(h,p)){if(beginAid(s,h,p))h.mindState=still(s.t+20);return}
  }
  if(mind.path.length){
    const r=follow(s,h,mind.path,WALK)
    if(r==='walking')return
    if(r==='stuck'){h.mindState=still(s.t+20,'重看路线');return}
    if(mind.mode==='seek'&&mind.target){
      const node=s.nodes.get(mind.target)
      if(node&&!startHarvest(s,h,node)){h.mindState=still(h.action!.end,'采集'+node.name);return}
    }
    h.mindState=still(s.t+1)
    return
  }
  if(s.t>=mind.next)daily(s,h)
}
