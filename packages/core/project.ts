import {C,P,HZ,DAY,VIEW_HEIGHT,SCALE_Z,at,pos,keys,dist2,dist,clamp,slots,recipes,mmss,lamp,rope,well,origin,
 type Human,type Frame,type PublicActor,type CraftInfo,type Item,type Slot,type Job,type Target} from '../contracts'
import {standing,Session} from './world'
import {jobClip,instanceOf} from '../contracts/motion'
import {treeSide,treeStem,firstStem} from './forest'
import {footprint} from './footprint'
import {building,inView,viewHeight} from '../contracts/interaction'
import {craftCheck,listTargets,sites} from './work'
import {amount,countWood,lights,lampDistance} from './items'

export function actor(s:Session,h:Human):PublicActor{
  const p=h.pack,j=h.action,down=h.down!==null
  const gear:Partial<Record<Slot,Item>>={}
  for(const k of slots)if(p.gear[k])gear[k]=p.gear[k]!.id
  const state:PublicActor={
    id:h.id,name:h.name,role:h.duty||h.role,base:h.base,side:h.side,...pos(h),down,hostile:h.fightUntil>s.t&&!h.surrendered,
    stride:h.stride,contact:h.contact,impact:h.impact,downAt:h.down??undefined,risen:h.risen,
    moving:h.moving,running:h.running,facing:pos(h.facing),hit:h.hit,gear,...lights(p),carries:countWood(p),wet:p.wet>0,
    full:!!p.gear.mainHand?.water,surrendered:h.surrendered,
    pose:down?'down':h.moving?'walk':j?.kind??'idle',gait:h.gait,look:h.look,
    ...(j?{clip:jobClip(j),instance:instanceOf(h,j),started:j.start,stops:j.end}:{}),
    progress:j?clamp((s.t-j.start)/(j.end-j.start),0,1):0
  }
  const gesture=s.activity.gesture(s,h)
  if(gesture){
    Object.assign(state,gesture)
    state.progress=clamp((s.t-gesture.started)/(gesture.stops-gesture.started),0,1)
  }
  if(j?.kind==='harvest'&&j.item==='bundle'){
    const n=s.nodes.get(j.target)
    if(n?.item==='brush'){
      state.pose='harvest'
      const stem=j.stem??firstStem(n)
      state.felling={key:n.key,stem,start:j.start,end:j.end,side:treeSide(h,treeStem(n,stem))}
    }
  }
  if(j?.kind==='strike'&&j.aim)state.attack=footprint(s,j.aim)
  if(down)state.rescueLeft=Math.max(0,2*HZ+h.down!-s.t)
  if(h.hit>s.t-40&&h.side==='east')state.hpPct=h.hp
  return state
}
const nByState=(s:Session,h:Human)=>{
  const a=[]
  if(h.hp<=P.retreat&&standing(h))a.push('重伤')
  if(h.food<20)a.push(h.food<=0?'饥饿失血':'饥饿')
  if(h.hot)a.push('暴晒')
  if(h.wet)a.push('淋湿')
  if(h.cold>=35)a.push('寒意 '+Math.floor(h.cold))
  if(h.mist>=35)a.push('迷向 '+Math.floor(h.mist))
  if(h.rootedUntil>s.t)a.push('缠足')
  return a
}
export function guidance(s:Session,stock:number|null){
  const h=s.player,c=s.clock,w=s.w
  if(h.dead)return '这次旅程到此为止。'
  if(h.down!==null)return '即将结束本次旅程，可从晨档重试。'
  if(h.food<20)return '饱食不足，按 I 先吃潮菜或羹。'
  if(h.mist>=60)return '迷向严重。点火把或退回营地。'
  if(h.cold>=80)return '快回风箱灯旁取暖。'
  const min=Math.ceil(c.season.night/P.fuelSec)
  if(c.dark){
    if(!s.revealed(lamp)&&!s.near(h,lamp))return "留在光里 · 靠近营地查看灯火"
    const short=Math.ceil(Math.max(0,DAY-c.local-w.fuel)/(HZ*P.fuelSec))
    if(!short)return '余火足够到天明。趁灯亮，做点吃的。'
    return !w.fuel?'风箱灯未燃 · 近灯按 J 添柴':'守到天明还需要 '+short+' 捆干柴。'
  }
  if(!w.fuel&&c.day===1){
    if(h.pack.dry)return '带柴回到风箱灯，点灯或按 J 添柴。'
    if(!stock&&h.pack.gear.mainHand?.id!=='hatchet')return amount(h.pack.bag,'hatchet')?'右键或数字键装备片石斧，找树备柴。':'拾取枝条和石片，按 B 制作片石斧。'
    if(!stock)return '砍树拾柴 · 入夜前备好 '+min+' 捆。'
  }
  if(stock!==null&&stock>=min&&!w.fuel){
    const earliest=mmss((DAY-min*P.fuelSec*HZ)/HZ)
    return c.local>=DAY-min*P.fuelSec*HZ?'现在靠近风箱灯，按 J 添柴。':'柴已够。'+earliest+' 后在灯旁按 J 添柴。'
  }
  if(c.day>1&&c.phase==='白昼')return w.signal?'远航信号已发。今天仍要照顾营地。':amount(h.pack.bag,'lens')?'按 Tab 看远航图，带潮棱镜去副灯。':amount(h.pack.bag,'lensShard')>=2?'到铆钉台打磨潮棱镜。按 B 查配方。':'按 Tab 看远航图，循着旧图找盐洞。'
  return '今晚至少 '+min+' 捆 · '+(stock===null?'回营查箱':'营箱 '+stock+' 捆')
}
const cache=new WeakMap<Session,{key:string;list:CraftInfo[]}>()
export function craftList(s:Session){
  const h=s.player
  const key=[Math.floor(s.t/4),h.x,h.z,h.facing.x,h.facing.z,h.pack.rev,s.openBox,s.w.auto,
    s.w.crates.map(b=>b.id+'@'+b.rev),s.w.structures.map(b=>b.key+Number(!!b.water)+Number(!!b.batch)),s.w.fuel>0,
    s.w.locks.map(a=>a.id+'@'+a.owner+'@'+a.n),s.w.prepared?.map(q=>q.tx),h.learned,h.ingredientMod].join(':')
  const memo=cache.get(s)
  if(memo?.key===key)return memo.list
  const list=recipes.map(id=>craftCheck(s,h,id,s.t+C.recipes[id].seconds*HZ,undefined,building(id),true).info)
  cache.set(s,{key,list})
  return list
}
export function project(s:Session):Frame{
  const w=s.w,h=s.player
  const nearby=(p:{x:number;z:number},margin=5)=>inView(p.x-h.x,p.z-h.z,s.angle,s.distance,s.ratio,margin)
  const targets=listTargets(s)
  const exposed=(s.clock.dark||s.inCave(h))&&!s.lit(h)
  const layer=s.inCave(h)
  const lightZones:(import('../contracts').Position&{radius:number})[]=[]
  function add(p:import('../contracts').Position,radius:number){
    if(radius&&s.inCave(p)===layer&&nearby(p,radius+2))lightZones.push({...pos(p),radius})
  }
  if(w.fuel)add(lamp,P.warmZone)
  for(const q of w.humans)if(!q.dead)add(q,lampDistance(q.pack))
  for(const q of w.ground)if(q.stack.id==='tinder'&&q.stack.light&&q.stack.fuel)add(q,4)
  for(const q of w.structures)if(q.kind==='beacon'&&q.fixed)add(q,6)
  if(s.revealed(lamp)||s.near(h,lamp))s.observed={fuel:w.fuel,at:w.t}
  const incoming=0
  const stock=s.revealed(s.camp)||s.near(h,lamp)?amount(s.camp.bag,'bundle'):null
  const actors=w.humans.filter(q=>q===h||!q.dead&&s.revealed(q)).map(q=>actor(s,q))
  const resources:Frame['resources']=[],silhouettes:Frame['silhouettes']=[]
  const reach=Math.ceil((Math.hypot(s.ratio,1/SCALE_Z)*viewHeight(s.distance)/2+10)/16)
  for(const n of s.localNodes(h,reach)){
    const tree=n.item==='brush'
    // A crown can enter the viewport well before the roots.
    if(!nearby(n,tree?9:5))continue
    if(!s.clock.dark&&!s.inCave(n)||s.lit(n))resources.push(n)
    else if(tree&&n.count)silhouettes.push({...n,count:1,cap:1,fall:undefined,stems:undefined})
  }
  const frame:Frame={
    ...(w.solo?{solo:true as const}:{}),
    actions:s.activity.snapshot(s),actionSeq:s.activity.seq,lightZones,exposed,incoming,observedAt:s.observed?.at,t:w.t,session:s.ticket,seq:s.acknowledged,paused:s.paused,auto:w.auto,policy:w.strategy,me:h,actors,
    threats:w.beasts.filter(b=>b.active&&s.revealed(b)&&!(b.kind==='lampMoth'&&!s.clock.dark))
      .map(b=>b.wind?{...b,wind:footprint(s,b.wind,b.kind==='finEel',b.kind==='ropeOtter'&&b.target==='rope',Math.round(C.enemies[b.kind].windup*HZ))}:b),
    fauna:w.fauna.filter(a=>s.revealed(a)),resources,silhouettes,clearings:[...s.land.clearings],
    boxes:w.crates.filter(b=>b.faction==='camp'&&s.near(h,b)),stations:w.structures.filter(q=>nearby(q)&&(!s.clock.dark&&!s.inCave(q)||s.lit(q))),
    drops:w.ground.filter(a=>s.revealed(a)),bait:w.bait.filter(a=>s.revealed(a)),
    visible:actors.filter(q=>q.id!==h.id&&!q.down).map(q=>q.name),
    targets,craft:craftList(s),chat:w.chat,known:w.known,explored:w.explored,fuel:s.observed?.fuel??0,chestWood:stock,night:w.lastNight,
    nights:w.goodNights,diedAt:w.diedAt,signal:w.signal,relit:w.structures.filter(a=>a.kind==='beacon'&&a.fixed&&w.known.includes(a.key)).map(a=>a.key),beacons:w.structures.filter(a=>a.kind==='beacon'&&a.fixed).length,
    ropeHits:w.ropeHits,notices:nByState(s,h),tutorial:w.tutorial,tutorialDone:w.tutorialDone,
    historyCount:w.chat.filter(a=>a.kind==='npc').length,guide:guidance(s,stock),alarm:s.alarm
  }
  if(s.near(h,lamp)&&stock!==null)frame.hopper={free:s.available('camp:bundle',h.id,stock),rev:s.camp.rev}
  if(s.blueprint)frame.preview=sites(s,s.blueprint)
  if(s.pursuit)frame.pursuit={key:s.pursuit.intent.key,verb:s.pursuit.intent.verb}
  if(s.challenge){frame.challenge=s.challenge;s.challenge=undefined}
  if(s.openBox)frame.openBox=s.openBox
  if(s.opened){frame.opened=s.opened;s.opened=undefined}
  return frame
}
