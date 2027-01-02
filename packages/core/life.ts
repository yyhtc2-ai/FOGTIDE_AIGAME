import {
  C,P,DAY,HZ,at,origin,lamp,east,dist,dist2,pos,mmss,clamp,slots,keys,type Position,type Human,type Stack,type Job,type Deposit,type Item,type Order
} from '../contracts'
import {atFrame,timing} from '../contracts/motion'
import {Session,still,standing,stopJob,estimateMealValue} from './world'
import {Tile} from './terrain'
import {amount,consume,insert,empty,blank,weight,grams,food,valid,nextMeal,lights,lampDistance,pulseLight,burnStored,age} from './items'

export function damage(s:Session,h:Human,n:number,source:string){
  if(!standing(h)||n<=0)return
  h.hp=Math.max(0,h.hp-n);h.hit=s.t;h.harm=source
  if(h.action)stopJob(s,h,'受伤中断了动作。')
  h.freeAt=Math.max(h.freeAt??0,s.t+atFrame(timing.hit.unlock))
  h.busyUntil=Math.max(h.busyUntil??0,s.t+atFrame(timing.hit.unlock))
  h.moving=h.running=false
  if(h===s.player){s.pursuit=s.blueprint=s.pending=s.approach=s.harvest=undefined;s.walk=[]}
  s.activity.hurt(s,h)
  if(h===s.player)s.alarm=s.t+7
  if(h.hp>0)return
  stopJob(s,h);h.down=s.t;h.moving=h.running=false
  h.mindState=still(s.t,'倒地')
  s.release(h)
  if(h===s.player){
    s.w.auto=false;s.clearInputs()
    s.note('你倒下了。可从晨档重试。','alert')
  }else if(s.revealed(h))s.note(h.name+' 倒下了，需要一卷苔布！','alert')
  s.event('down',h.id,source,true)
}
export function retireOrder(s:Session,h:Human,result:string,trust=0){
  const w=s.w,o=w.orders.find(o=>o.actor===h.id)
  if(!o){h.order=null;return}
  w.history.push({id:o.id,who:h.id,at:s.t,done:o.received,wanted:o.wanted,reason:result})
  if(w.history.length>40)w.history.shift()
  s.record(h,'order'+o.id,result,trust);s.release(h,o.id)
  if(h.action?.order===o.id)stopJob(s,h)
  s.event('order-end',h.id,'#'+o.id+' '+result+' '+o.received+'/'+o.wanted,true)
  h.order=null;h.mindState=still(s.t+35,'整理行囊')
  w.orders=w.orders.filter(a=>a!==o);w.offers=w.offers.filter(a=>a.by!==h.id)
}
export function die(s:Session,h:Human){
  if(h.dead)return
  const w=s.w
  stopJob(s,h);retireOrder(s,h,'死亡')
  h.dead=true;h.moving=false;s.release(h)
  if(h.rescue){
    const rescuer=s.byId.get(h.rescue)
    if(rescuer)stopJob(s,rescuer)
    h.rescue=''
  }
  const p=h.pack
  for(const item of [...slots.map(k=>p.gear[k]),...p.bag,p.cursor])if(item){
    if(item.id==='lantern')item.light=false
    if(item.id==='bucket'&&item.water){item.water=false;s.event('spill',h.id,item.uid)}
    s.dropped(h,item)
  }
  if(p.dry)s.dropped(h,s.make('bundle',p.dry))
  if(p.wet)s.dropped(h,s.make('bundle',p.wet,true))
  h.pack=blank();h.pack.rev=p.rev+1
  w.offers=w.offers.filter(x=>x.by!==h.id)
  for(const b of w.structures)if(b.owner===h.id)delete b.owner
  if(h===s.player){
    w.diedAt=w.t;w.auto=false;s.clearInputs()
  }else if(s.revealed(h))s.note(h.name+' 没能醒来。遗物留在原处。','alert')
  s.event('death',h.id,h.harm,true)
}
export const canReachPatient=(s:Session,h:Human,p:Human,travel:number)=>{
  if(!standing(h)||p.dead||p.down===null||h===p||p.rescue&&p.rescue!==h.id||!amount(h.pack.bag,'bandage'))return false
  const need=Math.ceil(Math.max(0,travel-P.aidRange)/1.5*HZ-1e-8)+P.aidTime*HZ
  return s.t+need<p.down+P.down*HZ
}
export function beginAid(s:Session,h:Human,p:Human,held=false,order?:number):string{
  if(p.rescue&&p.rescue!==h.id)return '已经有人在施救。'
  if(!s.near(h,p))return '还要再靠近一些。'
  if(!amount(h.pack.bag,'bandage'))return '行囊里没有苔布。'
  if(!canReachPatient(s,h,p,dist(h,p)))return '不足三秒，已经来不及起救。'
  if(h===s.player&&s.w.auto&&amount(h.pack.bag,'bandage')===1)return '托管不动用最后一卷苔布。'
  if(h.action&&h.action.kind==='rescue'&&h.action.target===p.id)return ''
  stopJob(s,h)
  p.rescue=h.id
  h.action={kind:'rescue',target:p.id,start:s.t,end:s.t+P.aidTime*HZ,p:pos(h),before:h.pack.rev,held,order}
  s.reserve('rescue:'+p.id,h)
  return ''
}
export function updateAid(s:Session,h:Human,j:Job){
  const p=s.byId.get(j.target)
  if(!p||p.rescue!==h.id||!standing(h)||p.dead||p.down===null||!s.near(h,p)||dist2(h,j.p)>.0001||
      j.held&&!s.holding||h.hit>=j.start||!amount(h.pack.bag,'bandage')){
    stopJob(s,h,'救援已中断，未扣苔布。');return
  }
  if(s.t<j.end)return
  if(s.t>=p.down+P.down*HZ||!consume(h.pack.bag,'bandage',1)){stopJob(s,h);return}
  const injury=p.down
  h.pack.rev++
  p.rescue='';p.down=null;p.risen=s.t;p.hp=P.aidHp;p.hit=-1000
  p.mindState=still(s.t+5,'刚刚恢复');p.hungerTicks=p.coldTicks=p.mistTicks=0
  if(p===s.player){s.w.auto=false;s.clearInputs();s.note(h.name+' 用一卷苔布救起了你。','good')}
  if(h===s.player){p.talkUntil=0;s.record(p,'saved'+injury,h.name+'伸出了手',15);s.note(p.name+' 已经醒来。','good')}
  s.event('rescue',h.id,p.id,true)
  stopJob(s,h,'',true)
  if(j.order)retireOrder(s,h,'完成救援',4)
  if(h!==s.player)s.reply(h,p===s.player?'别急着走，先喘口气。':p.name+'醒了。')
}
export function heaviest(s:Session,h:Human){
  const p=h.pack
  let i=-1,g=0
  for(let j=0;j<p.bag.length;j++){
    const score=grams(p.bag[j])
    if(score>g){i=j;g=score}
  }
  let loot:Stack|null=null
  if(p.cursor&&grams(p.cursor)>Math.max(g,Math.max(p.dry,p.wet)*C.items.bundle.grams)){
    loot=p.cursor;delete p.cursor
  }else if(Math.max(p.dry,p.wet)*C.items.bundle.grams>g){
    const wet=p.wet>p.dry
    loot=s.make('bundle',wet?p.wet:p.dry,wet)
    if(wet)p.wet=0;else p.dry=0
  }else if(i>=0){loot=p.bag[i];p.bag[i]=null}
  if(loot){p.rev++;s.dropped(h,loot)}
  return loot
}
/** A tide surge moves occupants onto dry ground before inventory loss. */
export function floodRetreat(s:Session,h:Human){
  const near=s.land.nearest(h,true,40,p=>s.land.get(p.x,p.z)!==Tile.Crossing)
  if(!near)return false
  h.x=near.x;h.z=near.z;h.mindState=still(s.t+10,'退潮避险')
  stopJob(s,h)
  if(h===s.player)s.walk=[]
  if(standing(h)){
    const item=heaviest(s,h)
    damage(s,h,10,'潮水冲击')
    s.for(h,'潮水把你推回岸上，生命 −10。'+(item?item.n+' 份'+C.items[item.id].name+' 落在岸边。':''),'alert')
  }
  return true
}
export function deplete(s:Session,n:Deposit,qty=1){
  if(n.count<qty)return false
  n.count-=qty
  const k=n.item,day=s.clock.day
  const delay=k==='ironSand'||k==='clay'||k==='sulfur'?3:['tideleaf','salt','kelpGel'].includes(k)?2:1
  if(!n.next)n.next=day+delay
  return true
}
export function dayStart(s:Session){
  const {day}=s.clock,w=s.w
  if(day<2)return
  const old=day-1,lit=w.lanternStreak
  if(lit)w.goodNights++
  w.lastNight=lit?'第 '+old+' 夜，灯火未断。':'第 '+old+' 夜，主灯曾熄灭。'
  if(!w.signal&&old>=28&&lit&&standing(s.player)&&w.structures.filter(a=>a.kind==='beacon'&&a.fixed).length===3){
    w.signal=old
    s.note('三座副灯应答了远航信号。岛上的故事还在继续。','good');s.event('signal',s.player.id,String(old))
  }
  w.lanternStreak=true
  s.note('第 '+day+' 日 · '+s.clock.season.name+'。'+w.lastNight,lit?'good':'info')
  for(const n of w.nodes){
    if(!n.next||n.next>day||n.count===n.cap||n.item==='lensShard'||n.planted===false)continue
    if(n.item==='brush'){
      if(n.trunk!==undefined){
        // Don't let a tree grow through someone who slept, fought or saved on a stump.
        const onRoot=(p:{x:number;z:number})=>s.land.index(p.x,p.z)===n.trunk
        if(w.humans.some(h=>!h.dead&&onRoot(h))||w.beasts.some(b=>b.active&&onRoot(b))||
            w.fauna.some(onRoot)||w.ground.some(onRoot)||w.structures.some(onRoot)){
          n.next=day+1
          continue
        }
        s.land.setCleared(n.trunk,false)
      }
      if(n.stems){
        const oldest=n.stems.filter(p=>p.fall).sort((a,b)=>a.fall!.at-b.fall!.at)[0]
        if(oldest)delete oldest.fall
      }
      delete n.planted
      delete n.fall
    }
    n.count++
    n.next=n.count===n.cap?0:day+(['tideleaf','salt','kelpGel'].includes(n.item)?2:['clay','ironSand','sulfur'].includes(n.item)?3:1)
  }
  // Only loose, unspent shards wash ashore. A crafted prism is never recreated.
  for(const drop of [...w.ground])if(drop.stack.id==='lensShard'){
    for(const n of w.nodes)if(n.item==='lensShard'&&n.count<n.cap){
      const a=Math.min(drop.stack.n,n.cap-n.count)
      n.count+=a;drop.stack.n-=a
      if(!drop.stack.n)break
    }
  }
  w.ground=w.ground.filter(d=>d.stack.n>0)
  w.beasts=w.beasts.filter(b=>!b.key.startsWith('hunt-'))
  for(const b of w.beasts){
    if(!b.active&&day>=b.spawnDay&&!s.canSee(b.nest)){
      const tile=s.land.get(b.nest.x,b.nest.z)
      if(b.kind!=='ropeOtter'&&b.kind!=='finEel'&&!s.land.ok(b.nest.x,b.nest.z,false)||tile===Tile.Crossing)continue
      b.hp=C.enemies[b.kind].hp;b.generation++;b.active=true;b.target='';b.wind=null;b.recovering=s.t+30
      b.x=b.nest.x;b.z=b.nest.z;b.hit=-1000;b.retreat=false;b.bites=0;b.moving=false
    }
  }
  s.dawn=true;s.event('dawn','',w.lastNight,true)
}
// A flight follows the player every third dusk. Attacks use the normal wind-up and collision rules.
function nightFlight(s:Session){
  const day=s.clock.day
  if(day%3!==0||s.w.beasts.some(b=>b.key.startsWith('hunt-')))return
  const count=Math.min(3,1+Math.floor(day/9)),h=s.player
  for(let i=0;i<count;i++){
    const a=day*2.4+i*Math.PI*2/count
    const land=s.land.nearest(at(h.x+10*Math.cos(a),h.z+10*Math.sin(a)),true,8,q=>dist2(h,q)>=64&&dist2(h,q)<196)
    if(!land)continue
    s.w.beasts.push({...pos(land),nest:pos(land),key:'hunt-'+day+'-'+i,kind:'fogCrow',
      hp:C.enemies.fogCrow.hp,active:true,spawnDay:day,generation:1,facing:at(1,0),moving:false,hit:-500,
      target:'',lost:0,recovering:s.t+HZ*(2+i*3),wind:null,bites:0,retreat:false})
  }
  s.event('flight',h.id,String(day))
}
export function beginHazards(s:Session){
  const {local,warning,flood,night}=s.clock,w=s.w
  for(const h of w.humans){
    if(!h.dead&&h.down!==null&&s.t>=h.down+HZ*2)die(s,h)
  }
  if(w.diedAt!==null)return
  // Physical camp warning only. Neither names nor dialogue can travel through a bell.
  if(s.t%5===0)for(const q of w.structures){
    if(q.kind!=='chime'||(q.ringUntil??0)>s.t||!s.revealed(q)||dist2(q,s.player)>36)continue
    const threat=w.beasts.some(b=>b.active&&b.wind&&dist2(q,b)<=36&&s.revealed(b))
    const dying=s.clock.dark&&w.fuel>0&&w.fuel<=10*HZ&&w.fuel<DAY-local&&dist2(q,lamp)<49&&s.revealed(lamp)
    if(threat||dying){
      q.ringUntil=s.t+12*HZ
      s.note(threat?'风信铃急响，附近有危险！':'风信铃轻响，主灯余火不到 10 秒。','alert')
    }
  }
  if(local===warning){s.note('潮水漫上浅滩，30 秒后封闭。请走西岸高路。','alert');s.event('tide','', 'warning')}
  if(local===flood){
    for(const h of w.humans)if(!h.dead&&!s.land.ok(h.x,h.z,true))floodRetreat(s,h)
    s.note('潮水封住浅滩。走西侧高路。','alert');s.event('tide','','high')
  }
  if(s.clock.day%3===0&&local===night-30*HZ)s.note('鸦群逼近，30 秒后入夜。备好光源和武器。','alert')
  if(local===night){nightFlight(s);s.note(w.fuel?'入夜了，注意灯膛余量。':'夜雾来了，主灯未点。',w.fuel?'info':'alert');s.event('night','','')}
}
/** Consume one interval [t,t+1). Damage accumulated over it goes first on the next boundary. */
export function advanceNeeds(s:Session,h:Human){
  if(!standing(h))return
  const c=s.clock,p=h.pack
  const last=h.food
  if(h.action?.kind!=='eat')h.food=Math.max(0,h.food-P.ration/DAY)
  if(h.action&&(h.action.item==='bundle'||h.action.item==='ironSand'||h.action.item==='hammer'||h.action.item==='hardwood')){
    if(++h.labor>=P.workSec*HZ){h.labor=0;h.food=clamp(h.food-P.workCost)}
  }
  if(h.food<1e-8)h.food=0
  if(last>=P.lowFood&&h.food<P.lowFood)s.for(h,'饱食不足 20，耐力恢复减半。','alert')
  const wetRain=c.rain&&!s.covered(h),warm=s.warm(h)
  if(wetRain){
    h.wet=true;h.warmTicks=0
    if((p.dry>0||p.cursor?.id==='bundle'&&!p.cursor.wet)&&++h.wetTicks>=HZ*20){
      if(p.cursor?.id==='bundle')p.cursor.wet=true
      p.wet+=p.dry;p.dry=0;p.rev++;h.wetTicks=0
      s.for(h,'干柴被雨淋湿了。用高脚晒架烘回干柴。','alert')
    }
  }else if(warm){
    if(++h.warmTicks>=10*HZ){h.wet=false;h.wetTicks=0}
  }else h.warmTicks=0
  if(c.sun&&!s.shade(h)){
    h.shadeTicks=0
    if(++h.heatTicks>=HZ*45)h.hot=true
  }else if(++h.shadeTicks>=5*HZ){h.heatTicks=0;h.hot=false}
  if(++h.rest>P.restWait*HZ)h.stamina=clamp(h.stamina+P.regen/HZ*((h.food<P.lowFood||h.hot)?.5:1))
  const coldRate=(c.season.id==='win'?P.frost:0)+(h.wet?P.wet:0)
  h.cold=clamp(h.cold+(warm?-P.warm:coldRate*(p.gear.body?.id==='coat'?.5:1))/HZ)
  const inDark=(c.dark||s.inCave(h))&&!s.lit(h)
  const before=h.mist
  h.mist=clamp(h.mist+(inDark?P.mistRise:-P.mistFall)/HZ)
  if(h.mist>99.99999)h.mist=100
  if(h.cold>99.99999)h.cold=100
  if(before<P.mapFade&&h.mist>=P.mapFade)s.for(h,'迷向了。回到有光的地方，地图才会清晰。','alert')
  if(h.action?.kind!=='eat')h.hungerTicks=h.food<=0?h.hungerTicks+1:0
  h.coldTicks=h.cold>=P.coldTrigger-1e-8?h.coldTicks+1:0
  h.mistTicks=h.mist>=100?h.mistTicks+1:0

}
export function vitalDamage(s:Session,h:Human){
  const every=P.damagePeriod*HZ
  if(!standing(h))return
  if(h.action?.kind!=='eat'&&h.hungerTicks>=every){h.hungerTicks=0;damage(s,h,P.starveDmg,'饥饿')}
  if(h.coldTicks>=every){h.coldTicks=0;damage(s,h,P.frostDmg,'失温')}

}
/** Sample every foot before consuming the last tick of ANY carried light. */
export function darkness(s:Session,h:Human){
  if(h.dead)return
  if((!s.clock.dark&&!s.inCave(h))||s.lit(h)){
    h.darkSince=h.nextDarkHit=h.warnedFor=null
    return
  }
  if(h.darkSince===null){h.darkSince=s.t;h.nextDarkHit=s.t+P.darkFirst}
  const due=h.nextDarkHit!
  if(s.t>=due){
    h.nextDarkHit=due+P.darkPeriod;h.warnedFor=null
    if(h.down!==null){h.harm='潮噬';die(s,h)}
    else damage(s,h,P.darkDamage,'潮噬')
    s.event('tide-hit',h.id,String(h.hp),true)
  }else if(s.t>=due-P.darkWarning&&h.warnedFor!==due){
    h.warnedFor=due
    if(h===s.player)s.note('黑潮靠近 · 立即举火或回到光里！','alert')
  }
}
export function advanceLights(s:Session){
  const w=s.w
  const cold=s.clock.season.id==='win'
  for(const h of w.humans)if(!h.dead){
    const p=h.pack
    pulseLight(p)
    const chilled=cold&&!s.warm(h)
    for(const a of p.bag)if(a?.fresh||a?.contents)age(a,s.t,1,1,chilled)
    if(p.cursor)age(p.cursor,s.t,1,1,chilled)
    if(p.gear.body?.contents)age(p.gear.body,s.t,1,1,chilled)
  }
  if(!w.fuel)for(const o of w.orders)if(o.request.purpose==='KEEP'&&s.t>=o.watchFrom!&&s.t<o.due)o.brokenAt??=s.t
  if(!w.fuel&&s.clock.dark)w.lanternStreak=false
  if(w.fuel&&--w.fuel===0){
    if(s.clock.local!==DAY-1&&s.canSee(lamp))s.note('风箱灯熄灭了。','alert')
    s.event('extinguished','','')
  }
  for(const b of w.crates){
    b.rev+=burnStored(b.bag)
    for(const a of b.bag)if(a?.fresh)age(a,s.t,1,b.storage==='cooler'?.5:1,cold&&!s.warm(b))
  }
  for(const q of w.structures){
    if(q.dry&&(!s.clock.rain||s.covered(q)))q.dry=q.dry.map(t=>Math.max(0,t-1))
    if(q.batch?.ready===s.t+1&&s.near(s.player,q))s.note(C.items[q.batch.product].name+'煮好了，靠近石臼锅盛取。','good')
  }
  for(let i=w.ground.length-1;i>=0;i--){
    const g=w.ground[i]
    if(g.stack.fresh||g.stack.contents)age(g.stack,s.t,1,1.5,cold&&!s.warm(g))
    if(g.stack.contents)burnStored(g.stack.contents)
    if(g.stack.id==='tinder'&&g.stack.light&&g.stack.fuel&&--g.stack.fuel<=0)w.ground.splice(i,1)
  }
}
