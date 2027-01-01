import {P,HZ,at,dir,lamp,origin,east,dist,dist2,clamp,type Human} from '../contracts'
import {localRandom,hash32} from '../core/terrain'
import {Session,standing,still,planAt,follow} from '../core/world'
import {food,amount,consume,swapGear,transfer} from '../core/items'
import {canReachPatient,beginAid} from '../core/life'
import {startHarvest} from '../core/work'
import {weapon,strike,inAim,beginDash,tickDash} from '../core/combat'
import {driveOrder,WALK} from '../orders/ledger'
import {nearestNode,seek,sustain,prepareMeal,lightPlan,lightReserve,hearth,prepareWood,prepare} from './supplies'

export function needs(h:Human,gap:number){
  const score=(v:number)=>Math.floor(clamp(v,0,50))
  return {food:score(60-h.food),warmth:score(h.cold-30),wood:score(gap/2)}
}
const autonomous=(s:Session,h:Human)=>h!==s.player||s.w.auto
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
  if(!close&&dist2(h,h.home)>7**2&&dist2(h.home,target)>25&&
    planAt(s,h,h.home,'escape','撤离险地'))return true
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
  if(!o.short||h.base!=='wen'||s.clock.seq>14||s.clock.dark)return false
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
// Everyone can see the landmark from the high road. There is no remote fuel check
// or free winter heat: a traveller actually walks in with food, and may still freeze.
function refuge(s:Session,h:Human){
  const c=s.clock
  const winter=c.seq>=22||c.seq===21&&c.local>=325*HZ
  if(!winter&&(!h.wet||h.cold<27)&&h.cold<50)return false
  if(h.food<55&&h.pack.bag.some(q=>q&&food[q.id])&&sustain(s,h,true))return true
  const close=dist2(h,lamp)<7**2
  const idx=s.w.humans.indexOf(h)-3
  const angle=(idx*2.39996+.89)
  const r=idx%2?5.8:4.7
  const q=s.land.nearest(at(lamp.x+Math.cos(angle)*r,lamp.z+Math.sin(angle)*r),true,4,p=>dist2(p,lamp)<42)
  if(!close&&q)return planAt(s,h,q,'home','沿高路去盐脊取暖')
  if(!close)return false
  if(h.food<10&&!h.pack.bag.some(q=>q&&food[q.id]))return false
  if((c.rain||h.wet)&&!s.covered(h)&&dist2(h,at(-4.4,-.3))>4.4)return planAt(s,h,at(-4.4,-.3),'home','去篷下避雨')
  if(!c.rain&&q&&dist2(h,q)>2)return planAt(s,h,q,'home','围灯歇息')
  h.mindState=still(s.t+HZ,s.warm(h)?'借火歇脚':'等一盏火')
  return true
}
function takeShelter(s:Session,h:Human){
  const c=s.clock
  const eve=c.seq>=14&&c.seq<=20&&c.dark&&c.local>455*HZ
  const forecast=c.seq>=15&&c.seq<=21&&c.local>=197*HZ&&c.local<205*HZ
  if(!c.rain&&!eve&&!forecast||h.food<18)return false
  if(h.pack.dry&&h.side==='camp')return false
  const roof=s.w.structures.filter(a=>a.kind==='tent'&&dist2(a,h.home)<12**2).sort((a,b)=>dist2(a,h)-dist2(b,h))[0]
  if(!roof)return false
  if(!s.covered(h))return planAt(s,h,roof,'home','入篷避雨')
  h.mindState=still(s.t+HZ,'避雨歇脚')
  return true
}
function dodge(s:Session,h:Human){
  if(h.dashUntil>s.t||h.rootedUntil>s.t||h.stamina<P.dash||h.action?.kind==='strike'||h.action?.kind==='rescue')return false
  if(s.t%3!==0)return false
  const b=s.w.beasts.find(b=>b.active&&b.wind&&b.wind.at-s.t<=8&&b.wind.at>s.t&&dist2(h,b)<50&&inAim(b.wind,h)&&s.sight(h,b))
  const a=b?.wind
  if(!a)return false
  const aside=a.shape==='直道'?at(-a.d.z,a.d.x):dir(a.p,h)
  for(const d of [aside,at(-aside.x,-aside.z),at(-a.d.z,a.d.x),at(a.d.z,-a.d.x)]){
    const q=at(h.x+d.x*P.dashM,h.z+d.z*P.dashM)
    if(inAim(a,q)||!s.land.direct(h,q,s.clock.closed,true))continue
    if(beginDash(s,h,d)){
      h.mindState=still(s.t+4,'闪开攻击')
      tickDash(s,h)
      return true
    }
  }
  return false
}
function daily(s:Session,h:Human){
  const auto=h===s.player,t=s.t
  if(h.duty&&t>=h.dutyUntil)h.duty=''
  if(h.surrendered&&s.t-h.hit<6*HZ){h.mindState=still(t+20,'停战');return}
  if(s.clock.dark&&h.side==='camp'&&s.w.fuel&&dist2(h,lamp)>5**2&&!s.inCave(h)&&planAt(s,h,lamp,'home','回到灯下'))return
  if(!s.clock.dark&&s.clock.local>=s.clock.night-24*HZ&&dist2(h,h.home)>4&&planAt(s,h,h.home,'home','入夜前会合'))return
  if(planFirstAid(s,h)||!h.surrendered&&defend(s,h)||eastPlan(s,h))return
  if(h.hp<=P.retreat&&amount(h.pack.bag,'bandage')>(auto?1:0)){
    consume(h.pack.bag,'bandage',1);h.pack.rev++;h.hp=clamp(h.hp+P.heal);h.mindState=still(t+30,'包扎伤口');return
  }
  if(h.food<20&&sustain(s,h,true))return
  if(hearth(s,h)||h.side==='camp'&&lightPlan(s,h))return
  if(h.side!=='camp'&&refuge(s,h))return
  if(h.side!=='camp'&&lightPlan(s,h))return
  if(takeShelter(s,h))return
  if((h.food<55||s.clock.dark&&h.side==='camp')&&sustain(s,h))return
  // Arrival depends on actually reaching the assigned bed. A detour, a save
  // or an urgent rescue cannot skip the trip or replay the greeting.
  if(h.settling!==undefined){
    if(!h.settling){
      if(dist2(h,h.home)>1){
        if(planAt(s,h,h.home,'home','到新铺位安顿'))return
      }else{
        h.settling=t+36*HZ
        s.event('arrived',h.id,'home')
        s.reply(h,h.id==='yan-family'?'铺上的灯草还是暖的。多谢你送来的苔布。':
          h.id==='yan'?'有地方落脚了。明天把坏掉的东西拿来，我帮你看。':'我到了。这铺位挺好。')
      }
    }
    if(h.settling>t){h.mindState=still(t+HZ,'安顿行李');return}
    if(h.settling)delete h.settling
  }
  if(!s.clock.dark&&lightReserve(s,h))return
  if(auto&&s.w.strategy==='roam'){
    const mark=s.w.region.marks.filter(m=>!s.w.known.includes(m.id)).sort((a,b)=>dist2(a,h)-dist2(b,h))[0]
    if(mark&&planAt(s,h,mark,'patrol','探访'+mark.name))return
  }
  if(auto&&s.w.strategy==='forage'){
    const q=nearestNode(s,h,['tideleaf','berry','clam','salt'],24)
    if(q&&seek(s,h,q,'搜集食材'))return
  }
  if(prepareWood(s,h))return
  if((!auto||s.w.strategy==='guard')&&prepareMeal(s,h))return
  if(h.side==='camp'&&h.base==='he'&&!s.clock.dark&&!(s.w.tutorial&&s.clock.day===1)&&
    amount(h.pack.bag,'bandage')<2&&prepare(s,h,'bandage'))return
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
  if(!standing(h)||!autonomous(s,h))return
  if((s.clock.dark||s.inCave(h))&&!s.lit(h)&&!h.action&&amount(h.pack.bag,'tinder')&&!(s.w.fuel&&dist2(h,lamp)<11**2&&!s.inCave(h))){
    lightPlan(s,h)
  }
  if(h.dashLeft){tickDash(s,h);return}
  if(h.recovery>s.t)return
  if(!h.order&&!h.surrendered&&dodge(s,h))return
  if(h.action)return
  if(h.order){driveOrder(s,h);return}
  let mind=h.mindState
  if((s.t+hash32(h.id))%HZ===0&&mind.path.length&&mind.mode!=='escape'&&mind.mode!=='rescue'){
    if(planFirstAid(s,h)||!h.surrendered&&defend(s,h))return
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
