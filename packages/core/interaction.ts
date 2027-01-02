import {HZ,P,at,dir,dist2,box,lamp,rope,type Input,type Position,type Deposit} from '../contracts'
import {controls,clearForTorch,type Point} from '../contracts/interaction'
import {Session,standing} from './world'
import {stemUp,treeStem,workSpot} from './forest'
import {playerUse} from './work'
import {fromCursor,canEat,wearSlot,woodRoom} from './items'
import {strike,weapon} from './combat'

type Seek=Extract<Input,{k:'seek'}>
const walking=(s:Session)=>!!(s.steer.x||s.steer.z)
const busy=(s:Session)=>!!s.player.action||(s.player.busyUntil??s.player.recovery)>s.t
const point=(verb:Point['verb'],key:string,idx?:number):Point=>({k:'point',verb,key,idx})
const visible=(s:Session,p:Position)=>s.inCave(s.player)===s.inCave(p)&&s.revealed(p)
const enemy=(s:Session,key:string)=>{
  const q=s.byId.get(key)
  if(q)return q!==s.player&&q.side!==s.player.side&&standing(q)&&!q.surrendered&&visible(s,q)?q:undefined
  return s.w.beasts.find(b=>b.key===key&&b.active&&b.hp>0&&(b.kind!=='lampMoth'||s.clock.dark)&&visible(s,b))
}

/** Keyboard queries intentionally ignore hover, UI rank and proximity sorting. */
export function findAction(s:Session):Point|undefined{
  const h=s.player,gear=h.pack.gear.mainHand
  const range=walking(s)?controls.walking:controls.search
  const available=(p:Position)=>dist2(h,p)<=range*range&&visible(s,p)
  for(const d of s.w.ground)if(available(d))return point('take',d.key)
  for(const n of s.localNodes(h)){
    if(!n.count||!s.available(n.key,h.id,n.count))continue
    if(n.item==='brush'){
      if(gear?.id!=='hatchet'||!gear.uses||!woodRoom(h))continue
      for(const [i,r] of (n.stems??[n]).entries())if(stemUp(n,i)&&available(r)&&
        !s.w.humans.some(q=>q!==h&&q.action?.target===n.key&&q.action.stem===i))return point('pluck',n.key,i)
      continue
    }
    if(n.item==='water'&&(gear?.id!=='bucket'||gear.water)||n.item==='copper'&&s.clock.closed)continue
    if(available(n))return point('pluck',n.key)
  }
  for(const q of s.w.structures){
    const i=q.kind==='rack'?q.dry?.findIndex(t=>!t):-1
    if(i!==undefined&&i>=0&&available(q)&&woodRoom(h))return point('collect',q.key,i)
  }
}
export function findEnemy(s:Session,force=false):Point|undefined{
  const h=s.player,w=weapon(h)
  if(!w)return
  const reach=w.rangeM+(walking(s)?0:controls.search)
  const within=(p:Position,r:number)=>dist2(h,p)<=(reach+.33+r+.1)**2
  const targets=s.w.beasts.filter(b=>within(b,.45)&&enemy(s,b.key))
  const rank=(b:typeof targets[number])=>dist2(h,b)-(b.key===s.lastEnemy?1.5:0)-(b.wind?1:0)
  targets.sort((a,b)=>rank(a)-rank(b)||a.key.localeCompare(b.key))
  if(targets.length)return point('attack',targets[0].key)
}
function resource(s:Session,m:Point,n:Deposit){
  if(m.verb==='dig')return n.item==='brush'&&!n.count&&n.planted===undefined?n:null
  if(m.verb==='sow')return n.planted===false?n:null
  if(!n.count)return null
  if(n.item!=='brush')return n
  const index=m.idx??0
  return stemUp(n,index)?treeStem(n,index):null
}
/** Resolve every key again on arrival. A changed stack, a dark target or a felled stem ends the route. */
function locate(s:Session,m:Point):Position|undefined|null{
  const h=s.player,held=h.pack.cursor,q=s.byId.get(m.key)
  if(m.uid&&held?.uid!==m.uid)return
  switch(m.verb){
    case 'attack':return enemy(s,m.key)
    case 'talk':case 'give':return !s.w.solo&&q&&q!==h&&standing(q)?q:null
    case 'rescue':return s.holding&&!s.w.solo&&q&&q!==h&&!q.dead&&q.down!==null?q:null
    case 'pluck':case 'dig':case 'sow':{
      const n=s.nodes.get(m.key)
      return n?resource(s,m,n):null
    }
    case 'take':return s.w.ground.find(d=>d.key===m.key)
    case 'equip':case 'eat':case 'heal':return m.key===h.id?h:null
    case 'drop':case 'put':
      if(m.x===undefined||m.z===undefined||!s.land.ok(m.x,m.z,true))return
      return at(m.x,m.z)
    case 'fuel':return m.key==='lamp'?lamp:null
    case 'stow':return s.w.crates.find(b=>b.id===m.key&&b.faction===h.side)
    case 'use':
      if(m.key==='east')return s.outpost
      if(m.key==='camp')return box
      if(m.key==='lamp')return lamp
      return s.w.structures.find(q=>q.key===m.key&&q.kind!=='pillar')
    case 'repair':if(m.key==='rope')return s.w.ropeHits?rope:null
      return s.w.structures.find(q=>q.key===m.key&&q.kind==='beacon'&&!q.fixed)
    case 'water':case 'hang':case 'collect':
      return s.w.structures.find(q=>q.key===m.key&&q.kind===(m.verb==='water'?'pot':'rack'))
  }
}
function reason(s:Session,m:Point){
  const h=s.player,hand=h.pack.gear.mainHand,item=h.pack.cursor
  if(m.verb==='put'&&!clearForTorch(at(m.x!,m.z!),s.w.structures,s.w.ground))return '附近有设施或火把，换个位置。'
  if(m.verb==='attack'&&!weapon(h))return '攻击需要装备片石斧、潮叉或碎岩锤。'
  if(m.verb==='pluck'){
    const n=s.nodes.get(m.key)
    if(n?.item==='brush'&&(hand?.id!=='hatchet'||!hand.uses))return '先装备片石斧。'
    if(n?.item==='brush'&&!woodRoom(h))return '木背架或负重已满，先卸柴。'
    if(n?.item==='water'&&(hand?.id!=='bucket'||hand.water))return '先拿上空木桶。'
  }
  if(['eat','heal','equip','drop','put','fuel','give','stow','hang'].includes(m.verb)&&(!item||m.uid!==item.uid))return '光标物品已变动。'
  if(m.uid){
    if(!item||m.uid!==item.uid)return '光标物品已变动。'
    if(m.verb==='eat'&&!canEat(item,s.t)||m.verb==='heal'&&item.id!=='bandage'||
        m.verb==='equip'&&!wearSlot(item.id)||m.verb==='put'&&(item.id!=='tinder'||!item.fuel)||
        m.verb==='fuel'&&(item.id!=='bundle'||item.wet)||m.verb==='hang'&&(item.id!=='bundle'||!item.wet))return '物品不匹配。'
  }
  return ''
}
function applyPoint(s:Session,m:Point,p:Position){
  const h=s.player,verb=m.verb
  if(verb==='talk'){s.opened=m.key;return ''}
  if(verb==='attack'){
    const why=strike(s,h,dir(h,p),m.confirm,m.key)
    if(!why)s.lastEnemy=m.key
    return why
  }
  if(verb==='drop'||verb==='put'){
    const item=h.pack.cursor!
    const part=fromCursor(h.pack,verb==='put'||m.one?1:item.n,s.uid())
    if(!part)return '光标物品已变动。'
    if(verb==='put')part.light=true
    h.pack.rev++
    s.dropped(p,part)
    s.event('use',h.id,verb,true)
    s.activity.immediate(s,h,verb,part.id)
    return ''
  }
  const why=playerUse(s,{k:'use',verb,key:m.key,idx:m.idx,...(m.uid?{uid:m.uid,source:'cursor' as const}:{})})
  if(!why&&!h.action)s.activity.immediate(s,h,verb,m.key)
  if(!why&&verb==='pluck'&&s.holding)s.harvest={key:m.key,at:s.t+6}
  return why
}


export function stopRoute(s:Session){
  if(s.pursuit)s.walk=[]
  s.pursuit=undefined
}
export function followPoint(s:Session){
  const q=s.pursuit
  if(!q)return
  const h=s.player,m=q.intent,p=locate(s,m)
  const end=(why='')=>{stopRoute(s);if(why)s.note(why,'alert')}
  if(!standing(h)||s.w.auto||h.hit===s.t||!p||!visible(s,p)||h.pack.gear.mainHand?.uid!==q.tool)return end()
  if(m.verb==='attack'&&s.t-q.began>=controls.chase*HZ)return end('追击目标已走远。')
  if(busy(s))return
  const why=reason(s,m)
  if(why)return end(why)
  const range=m.verb==='attack'?weapon(h)!.rangeM:P.aidRange
  if(s.near(h,p,range)){
    if(m.verb==='attack'&&Math.max(h.recovery,h.freeAt??0)>s.t)return
    stopRoute(s)
    const issue=applyPoint(s,m,p)
    if(issue)s.note(issue,'alert')
    return
  }
  if(!s.walk.length||s.t>=q.repath&&dist2(s.walk.at(-1)!,p)>.25){
    const n=s.nodes.get(m.key)
    const where=n?.trunk!==undefined?workSpot(s.land,n,h,s.clock.closed):s.land.nearest(p,s.clock.closed,2,v=>s.near(v,p,range))
    const path=where&&s.land.path(h,where,s.clock.closed)
    if(!path?.length||!where||dist2(h,where)<.0001)return end('没有能靠近目标的路。')
    s.walk=path;q.repath=s.t+Math.ceil(.25*HZ)
  }
}
export function requestPoint(s:Session,input:Point|Seek){
  const h=s.player
  const search=input.k==='seek',attack=search?input.mode==='attack':input.verb==='attack'
  if(s.blueprint||busy(s)||search&&input.repeat&&(s.pursuit||attack&&walking(s)))return
  if(attack&&!weapon(h)){
    if(!search||!input.repeat)s.note('攻击需要装备片石斧、潮叉或碎岩锤。','alert')
    return
  }
  if(attack&&s.t<h.recovery&&h.recovery-s.t>P.inputWindow)return
  const m=search?input.mode==='action'?findAction(s):findEnemy(s,input.force):input
  if(!m){
    if(search&&!input.repeat)s.note(attack?'附近没有可攻击的目标。':'附近没有可用的采集目标。')
    return
  }
  const current=s.pursuit?.intent
  if(current&&current.verb===m.verb&&current.key===m.key&&current.idx===m.idx&&current.uid===m.uid&&current.x===m.x&&current.z===m.z)return
  const p=locate(s,m)
  if(!p||!visible(s,p))return
  const why=reason(s,m)
  if(why){s.note(why,'alert');return}
  const person=s.byId.get(m.key)
  if(m.verb==='attack'&&person&&person.fightUntil<=s.t&&m.confirm!==m.key){
    if(!search||input.force)s.challenge=person.id
    return
  }
  if(m.confirm&&(!person||m.confirm!==person.id))return
  s.pending=s.harvest=s.approach=undefined
  s.walk=[]
  if(!search||!attack||!walking(s))s.steer=at(0,0)
  s.pursuit={intent:m,began:s.t,repath:s.t,tool:h.pack.gear.mainHand?.uid}
  followPoint(s)
}
