import {C,P,DAY,HZ,at,calendar,unit,pos,clamp,dist,dist2,isKey,keys,gearVerbs,slots,policies,box,origin,well,lamp,
 type Position,type Draft,type Human,type Input,type World,type Request,type Pack,type Cell,type Slot,type Verb,type Item} from '../contracts'
import {building,controls,pointVerbs} from '../contracts/interaction'
import {requestPoint,followPoint,stopRoute} from './interaction'
import {accessBox,availableBox} from './kitchen'
import {tileAction} from './tiles'
import {placeSite,prepareSite} from './work'
import {Session,standing,still,stopJob,follow} from './world'
import {darkness,advanceLights,beginHazards,advanceNeeds,updateAid,vitalDamage,dayStart,die} from './life'
import {strike,beastHit,beastThink,faunaStep,humanHit} from './combat'
import {beginCraft,finishWork,playerUse,workInterruption} from './work'
import {amount,consume} from './items'
import {hear,say,completeContractWork,maintain} from '../orders/ledger'
import {actorStep} from '../actors/plan'
import {workSpot,stemUp,treeStem} from './forest'

const validReal=(n:unknown)=>typeof n==='number'&&Number.isFinite(n)&&Math.abs(n)<=1040
const index=(n:unknown)=>typeof n==='number'&&Number.isSafeInteger(n)&&n>=0
const key=(v:unknown)=>typeof v==='string'&&v.length<=80
const flag=(v:unknown)=>v===undefined||typeof v==='boolean'
export function legal(i:unknown):i is Input{
  if(!i||typeof i!=='object'||Array.isArray(i))return false
  const a=i as Input
  if(Object.keys(i).length>15||'actor'in i||'targetId'in i||'owner'in i)return false
  switch(a.k){
    case 'move':return validReal(a.x)&&validReal(a.z)&&typeof a.sprint==='boolean'
    case 'walkTo':return validReal(a.x)&&validReal(a.z)&&(a.resource===undefined||typeof a.resource==='string'&&a.resource.length<=64)
    case 'attack':return validReal(a.x)&&validReal(a.z)&&(a.confirm===undefined||typeof a.confirm==='string'&&a.confirm.length<=32)
    case 'control':return (!a.policy||isKey(policies,a.policy))&&(a.enabled===undefined||typeof a.enabled==='boolean')
    case 'chat':return typeof a.text==='string'&&a.text.length<=120&&!!a.text.trim()&&!/[\x00-\x1f]/.test(a.text)
    case 'hold':return typeof a.value==='boolean'
    case 'access':return key(a.key)
    case 'prepare':return building(a.id)
    case 'place':return building(a.id)&&(a.tx===undefined||key(a.tx))&&validReal(a.x)&&validReal(a.z)&&index(a.rotation)&&a.rotation<8
    case 'unplan':return true
    case 'tile':return ['bag','self','gear','box','overflow'].includes(a.area)&&['move','trade','drop','return','use'].includes(a.op)
      &&index(a.idx)&&index(a.selfRev)&&(a.rev===undefined||index(a.rev))&&flag(a.ctrl)
      &&(a.slot===undefined||slots.includes(a.slot))&&[a.key,a.uid,a.cursor].every(v=>v===undefined||key(v))
    case 'point':return pointVerbs.includes(a.verb)&&key(a.key)&&flag(a.one)&&(a.idx===undefined||index(a.idx)&&a.idx<100)
      &&[a.uid,a.confirm].every(v=>v===undefined||key(v))&&(a.confirm===undefined||a.confirm===a.key&&a.verb==='attack')
      &&(a.verb==='drop'||a.verb==='put'?validReal(a.x)&&validReal(a.z):a.x===undefined&&a.z===undefined)
    case 'seek':return (a.mode==='attack'||a.mode==='action')&&flag(a.repeat)&&flag(a.force)
    case 'craft':return isKey(C.recipes,a.id)
    case 'use':return typeof a.key==='string'&&a.key.length<=64&&gearVerbs.includes(a.verb)
      &&(a.slot===undefined||slots.includes(a.slot))&&(a.source===undefined||a.source==='self'||a.source==='box')
      &&(a.uid===undefined||typeof a.uid==='string'&&a.uid.length<=80)
      &&[a.idx,a.n,a.rev,a.selfRev,a.to].every(v=>v===undefined||Number.isSafeInteger(v)&&v>=0&&v<=Number.MAX_SAFE_INTEGER)
    case 'stop':case 'cancel':return true
    default:return false
  }
}
export function enqueue(s:Session,seq:number,data:unknown){
  if(s.paused||s.w.diedAt!==null||s.input.length>=48||!Number.isSafeInteger(seq)||seq<=s.acknowledged||!legal(data))return false
  if(s.w.solo&&(data.k==='chat'||data.k==='point'&&['talk','give','rescue'].includes(data.verb)||data.k==='use'&&['give','aid','rescue'].includes(data.verb)))return false
  s.input.push(data);s.acknowledged=seq
  return true
}
/**
 * Hand the controller over as soon as the sole writer accepts a directional
 * input. No extra world step: the queued input still moves the actor at 20 Hz.
 * Preserve ordering for mixed batches (e.g. T then W in one tick). Return
 * true only when the host should publish an authoritative same-tick frame.
 */
export function latchInput(s:Session,seq:number,data:unknown){
  if(!enqueue(s,seq,data)||s.input.length!==1||!s.w.auto||!standing(s.player))return false
  const m=s.input[0]
  if(m.k==='control'&&m.enabled!==true){
    // A toggle must not re-enable automation when it runs at the next boundary.
    s.input[0]={...m,enabled:false}
  }else if(m.k!=='cancel'&&(m.k!=='move'||!(m.x||m.z)))return false
  takeBack(s)
  s.walk=[]
  return true
}
function takeBack(s:Session){
  if(!s.w.auto)return
  const h=s.player
  s.w.auto=false;h.mindState=still(s.t,'手动')
  // Committed actions are not rolled back, and post-strike recovery cannot be skipped.
  if(h.action)stopJob(s,h)
  s.note(h.name+'已交回手动。');s.event('manual',h.id,'')
}
export function manual(s:Session,m:Input){
  const h=s.player
  if(!standing(h))return
  if(m.k==='access'){
    const why=accessBox(s,m.key)
    if(why)s.note(why,'alert')
    return
  }
  if(m.k==='unplan'){s.blueprint=undefined;return}
  if(m.k==='point'||m.k==='seek'){
    takeBack(s)
    requestPoint(s,m);return
  }
  if(m.k==='move'){
    if(!m.x&&!m.z)s.directSince=undefined
    else if(s.directSince===undefined)s.directSince=s.t
  }
  if(m.k!=='hold'&&(m.k!=='move'||m.x||m.z))stopRoute(s)
  if(['cancel','stop','control'].includes(m.k)){
    s.pending=s.directSince=undefined
    if(m.k!=='stop')s.blueprint=undefined
  }
  if(m.k==='walkTo'||m.k==='use'||m.k==='craft'||m.k==='move'&&(m.x||m.z))s.pending=undefined
  if(m.k==='walkTo')s.lastEnemy=undefined
  if(m.k==='prepare'||m.k==='place'||m.k==='tile'){
    takeBack(s)
    s.pending=s.harvest=s.approach=undefined;s.walk=[];s.steer=at(0,0)
    const why=m.k==='tile'?tileAction(s,m):m.k==='prepare'?prepareSite(s,m.id):placeSite(s,m.id,m,m.rotation,m.tx)
    if(why)s.note(why,'alert')
    return
  }
  if(['cancel','stop','control','attack','use','walkTo','craft'].includes(m.k)||m.k==='move'&&(m.x||m.z))s.harvest=s.approach=undefined
  if(m.k==='attack'){
    const ready=Math.max(h.recovery,h.freeAt??0)
    if(ready>s.t&&ready-s.t<=P.inputWindow){
      s.pending={input:m,until:s.t+P.inputWindow}
      return
    }
  }
  switch(m.k){
    case 'stop':s.steer=at(0,0);s.sprint=false;s.walk=[];break
    case 'hold':
      s.holding=m.value
      if(!m.value){
        s.harvest=undefined
        if(s.pursuit?.intent.verb==='rescue')stopRoute(s)
      }
      break
    case 'move':
      if(m.x||m.z){
        takeBack(s);s.walk=[]
        if(h.action?.kind!=='strike')stopJob(s,h)
      }
      s.steer=unit(m.x,m.z);s.sprint=m.sprint
      break
    case 'cancel':
      takeBack(s);s.walk=[]
      if(h.action&&h.action.kind!=='strike')stopJob(s,h,'已中止，未耗未完成的材料。')
      break
    case 'walkTo':{
      if(!s.canSee(m))return
      s.walk=[]
      let destination:Position|null=null,stem:number|undefined
      if(m.resource){
        const n=s.nodes.get(m.resource)
        if(!n||!n.count||!s.revealed(n))return
        if(n.stems){
          stem=n.stems.findIndex(p=>dist(p,m)<=.01)
          if(!stemUp(n,stem))return
          destination=treeStem(n,stem)
        }else{
          if(dist(n,m)>.01)return
          destination=workSpot(s.land,n,h,s.clock.closed)
        }
        if(!destination){s.note('树旁没有可落脚的地方。','alert');return}
      }
      const q=destination??s.land.nearest(m,s.clock.closed,3)
      const path=q&&s.land.path(h,q,s.clock.closed)
      if(!path){s.note('那里走不通。','alert');return}
      takeBack(s)
      if(h.action?.kind!=='strike')stopJob(s,h)
      s.approach=m.resource?{key:m.resource,stem}:undefined
      s.steer=at(0,0);s.walk=path;break
    }
    case 'control':
      if(m.policy)s.w.strategy=m.policy
      if(m.enabled??!s.w.auto){
        s.steer=at(0,0);s.walk=[];s.w.auto=true
        h.mindState=still(s.t,'观察环境')
        s.note(h.name+'托管 · '+policies[s.w.strategy]+'。移动或操作即接管。')
        s.event('auto',h.id,s.w.strategy)
      }else takeBack(s)
      break
    case 'attack':{
      takeBack(s);s.walk=[]
      const reason=strike(s,h,m,m.confirm)
      if(reason&&!h.action&&h.recovery<=s.t)s.note(reason,'alert')
      break
    }
    case 'craft':{
      takeBack(s);s.walk=[];s.steer=at(0,0)
      const reason=beginCraft(s,h,m.id)
      if(reason)s.note(reason,'alert');else s.note('开始制作'+C.items[m.id].name+'。移动可中止。')
      break
    }
    case 'use':{
      takeBack(s);s.walk=[];s.steer=at(0,0)
      if(m.key==='guest'&&m.verb==='aid'&&s.w.outpost.guest&&!s.w.outpost.guestSafe&&s.near(h,well)){
        if(amount(h.pack.bag,'bandage')<=1){s.note('需要额外一卷苔布，保留最后一卷救命。','alert');break}
        consume(h.pack.bag,'bandage',1);h.pack.rev++;s.w.outpost.guestSafe=true
        const guest=s.resident('yan')!
        guest.talkUntil=0;s.record(guest,'supplies','备好急救用品',15);s.record(guest,'medicine','履约送药',4)
        s.note('急救箱已补充。再备两张草铺，去东堤告诉'+guest.name+'。','good')
        s.event('guest',h.id,'sent medicine',true);break
      }
      const reason=playerUse(s,m)
      if(!reason&&!h.action)s.activity.immediate(s,h,m.verb,m.key)
      if(!reason&&m.verb==='pluck'&&m.n!==2&&s.holding)s.harvest={key:m.key,at:s.t+6}
      if(reason)s.note(reason,'alert')
      break
    }
  }
}
function manualMovement(s:Session){
  const h=s.player
  if(!standing(h)||s.w.auto)return
  if(h.action||(h.freeAt??h.recovery)>s.t)return
  if(s.directSince!==undefined&&s.t-s.directSince>controls.forget*HZ&&(s.steer.x||s.steer.z))s.lastEnemy=undefined
  const v=s.steer,run=s.sprint&&h.rootedUntil<=s.t&&h.stamina>=P.sprint/HZ
  const speed=run?4.3:2.65
  if(v.x||v.z){
    h.facing=pos(v)
    h.moving=s.land.move(h,v.x*speed/HZ,v.z*speed/HZ,s.clock.closed)
  }else if(s.walk.length&&follow(s,h,s.walk,speed)==='stuck')s.walk=[]
  if(run&&h.moving){h.stamina-=P.sprint/HZ;h.rest=0;h.running=true}
}
function finish(s:Session,h:Human){
  const j=h.action
  if(!j||!standing(h))return
  const reason=workInterruption(s,h,j)
  s.activity.tick(s,h,j,reason)
  if(reason&&s.t<j.end){stopJob(s,h,reason);return}
  if(j.kind==='rescue'){updateAid(s,h,j);return}
  if(s.t<j.end)return
  if(j.kind==='strike'){humanHit(s,h,j);return}
  if(j.order){completeContractWork(s,h,j);return}
  const why=finishWork(s,h,j)
  if(s.controllable(h))h.mindState=still(s.t+(why?20:1),why||'完成')
}
/** Input is applied at boundary w.t; the resulting frame represents the beginning of t+1. */
export function tick(s:Session){
  const w=s.w
  if(s.paused||w.diedAt!==null)return
  s.clock=calendar(w.t)
  if(s.openBox&&!availableBox(s,s.player,s.openBox))s.openBox=undefined
  s.activity.release(s)
  const feet=w.humans.map(pos)
  const requests=s.input
  s.input=[]
  const next:(Draft|Input)[]=[]
  let manualAction=false
  for(const h of w.humans){h.moving=false;h.running=false}
  for(const m of requests){
    if(m.k==='chat'){
      const d=hear(s,m.text)
      if(!d.ambiguous&&d.intent==='cancel')say(s,d)
      else next.push(d)
    }else if(m.k==='hold'){
      // A release cancels an existing hold before its commit boundary. Keep its
      // queue position too: E-down + E-up within one 50 ms step is NOT a hold.
      if(!m.value)s.holding=false
      next.push(m)
    }else if(s.w.auto&&['stop','move','control','cancel','walkTo'].includes(m.k))manual(s,m)
    else{
      if(['use','attack','point','seek','tile','prepare','place'].includes(m.k))manualAction=true
      next.push(m)
    }
  }
  beginHazards(s)
  if(w.diedAt!==null)return
  for(const h of w.humans)vitalDamage(s,h)
  for(const b of w.beasts)if(b.wind&&b.wind.at<=s.t)beastHit(s,b)
  // A press before a strike or harvest commits takes control first.
  if(manualAction)takeBack(s)
  // A cancel or a directional press waiting at this boundary precedes a work contact.
  // Leave the original command in the ordered queue to apply its movement and UI effects.
  const activeJob=s.player.action
  if(activeJob&&activeJob.kind!=='strike'&&activeJob.kind!=='rescue'){
    const stop=next.find(m=>'k' in m&&(m.k==='cancel'||m.k==='move'&&(m.x||m.z)))
    if(stop&&'k' in stop)stopJob(s,s.player,stop.k==='cancel'?'已中止，未耗未完成的材料。':'')
  }
  // Closing a drawer on the contact tick revokes its crafting permission before payment.
  if(activeJob?.kind==='craft'&&next.some(m=>'k' in m&&m.k==='access'&&m.key!==s.openBox))s.openBox=undefined
  for(const h of w.humans){
    const had=h.action
    if(had)finish(s,h)
    if(had&&had.end<=s.t)continue
    if(h.order)actorStep(s,h)
  }
  maintain(s)
  // New instructions share a single ordered inbox. A confirmation submitted
  // before E in the same step must be consumed before evaluating that E press.
  if(s.pending){
    const {input,until}=s.pending,h=s.player
    const ready=Math.max(h.recovery,h.freeAt??0)
    if(until<s.t||s.w.auto||!standing(h)||next.some(m=>'k'in m&&(['cancel','control','stop','attack','seek','point','walkTo','use','craft','tile','prepare','place'].includes(m.k)||m.k==='move'&&(m.x||m.z))))s.pending=undefined
    else if(ready<=s.t){
      s.pending=undefined
      if(input.k!=='attack'||!input.confirm||s.w.humans.some(q=>q.id===input.confirm&&standing(q)&&s.revealed(q)))next.push(input)
    }
  }
  for(const m of next){
    if('k' in m)manual(s,m)
    else say(s,m)
  }
  followPoint(s)
  manualMovement(s)
  const key=s.approach?.key||s.harvest?.key,stem=s.approach?.stem
  if(key){
    const h=s.player,n=s.nodes.get(key)
    if(!standing(h)||!n?.count||stem!==undefined&&!stemUp(n,stem)||!s.revealed(n)||s.w.auto||h.hit===s.t||s.w.beasts.some(b=>b.wind&&dist2(b,h)<36)){
      s.harvest=s.approach=undefined;s.walk=[]
    }else if(!h.action&&s.near(h,stem===undefined?n:treeStem(n,stem))&&(s.approach||s.holding&&s.harvest&&s.harvest.at<=s.t)){
      s.walk=[];s.approach=undefined
      const why=playerUse(s,{k:'use',verb:'pluck',key,idx:stem})
      if(why){s.note(why,'alert');s.harvest=undefined}
    }else if(!s.walk.length&&s.approach)s.approach=undefined
  }
  for(const h of w.humans)if(!h.order&&s.controllable(h))actorStep(s,h)
  for(const b of w.beasts)beastThink(s,b)
  faunaStep(s)
  w.humans.forEach((h,i)=>{
    const d=feet[i]?dist(h,feet[i]):0
    if(d>0&&d<.6)h.stride=(h.stride||0)+d/(h.running?1.8:1.2)
    if(h.action)s.activity.tick(s,h,h.action)
    s.activity.movement(s,h)
    advanceNeeds(s,h)
  })
  for(const h of w.humans)darkness(s,h)
  advanceLights(s)
  w.t++
  s.clock=calendar(w.t)
  if(s.clock.local===0){
    // Simultaneous death precedes the remote signal and the dawn checkpoint.
    for(const h of w.humans)if(!h.dead&&h.down!==null&&w.t>=h.down+P.down*HZ)die(s,h)
    if(w.diedAt===null)dayStart(s)
  }
  s.visit()
}
export function advance(s:Session,steps:number){
  for(let i=0;i<steps&&!s.paused&&s.w.diedAt===null;i++)tick(s)
}
