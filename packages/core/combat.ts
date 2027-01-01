import {C,P,HZ,at,lamp,rope,pos,dir,dist,dist2,unit,clamp,type Aim,type Job,type Human,type Beast,type Position,type Item} from '../contracts'
import {standing,Session,segmentDistance,stopJob} from './world'
import {Tile} from './terrain'
import {damage,floodRetreat} from './life'
import {lampDistance,useTool} from './items'

/** The renderer consumes the very same locked world-space shape. No animation frame is a hit. */
export function inAim(a:Aim,p:Position){
  const dx=p.x-a.p.x,dz=p.z-a.p.z
  const f=dx*a.d.x+dz*a.d.z,d=dx*dx+dz*dz,eps=1e-8
  if(a.shape==='直道')return f>=-eps&&f<=a.range+eps&&Math.abs(dx*a.d.z-dz*a.d.x)<=a.width/2+eps
  if(d>a.range*a.range+eps)return false
  return a.shape==='圆形'||d<eps||f+eps>=Math.sqrt(d)*Math.cos(a.angle*Math.PI/360)
}
export function weapon(h:Human){
  const id=h.pack.gear.mainHand?.id
  return !id?C.weapons.fist:id==='spear'?C.weapons.spear:id==='hammer'?C.weapons.hammer:undefined
}
export function strike(s:Session,h:Human,direction:Position,confirm=''){
  if(h.action||h.recovery>s.t||h.dashLeft||!standing(h))return '先等动作结束。'
  if(confirm){
    const q=s.byId.get(confirm)
    if(h!==s.player||!q||q===h||q.side===h.side||!s.hears(q)||q.surrendered)return '对方已离开视野、停战或成为同伴。'
  }
  const weaponInfo=weapon(h)
  if(!weaponInfo)return '手里的是工具。换潮叉、碎岩锤，或空手攻击。'
  if(h.stamina<P.swing)return '耐力不足。'
  const d=direction.x||direction.z?unit(direction.x,direction.z):pos(h.facing)
  const sentinel=h.base==='shao'&&h.side==='east'
  h.facing=d
  const end=s.t+(sentinel?16:Math.round(weaponInfo.windup*HZ))
  const a:Aim={p:pos(h),d,at:end,range:weaponInfo.rangeM,angle:weaponInfo.angleDeg,width:0,shape:'扇形'}
  h.action={kind:'strike',p:pos(h),start:s.t,end,target:confirm,before:h.pack.rev,aim:a}
  h.stamina-=P.swing;h.rest=0
  return ''
}
export function humanHit(s:Session,h:Human,j:Job){
  const w=weapon(h),a=j.aim
  if(!a||!w||!standing(h)||j.kind!=='strike'||s.t<j.end||h.action!==j)return false
  h.action=null
  h.recovery=s.t+Math.round(w.recovery*HZ)
  const candidates:{id:string;d:number;beast?:Beast;person?:Human}[]=[]
  for(const b of s.w.beasts)if(b.active&&inAim(a,b)&&s.sight(a.p,b))candidates.push({id:b.key,d:dist2(a.p,b),beast:b})
  for(const p of s.w.humans){
    if(h===p||!standing(p)||p.side===h.side||p.surrendered||!inAim(a,p)||!s.sight(a.p,p))continue
    const defending=p.fightUntil>s.t&&p.side==='east'&&h.side==='camp'
    const attacking=h.fightUntil>s.t&&h.side==='east'&&p.side==='camp'
    if(defending||attacking||h===s.player&&j.target===p.id&&s.revealed(p))candidates.push({id:p.id,d:dist2(a.p,p),person:p})
  }
  const selected=candidates.sort((a,b)=>a.d-b.d||a.id.localeCompare(b.id,'en'))[0]
  h.contact=s.t;h.impact=!!selected
  if(!selected)return false
  const damageN=h.base==='shao'&&h.side==='east'?16:w.damage
  if(selected.beast){
    const b=selected.beast
    b.hp=Math.max(0,b.hp-damageN);b.hit=s.t
    if(b.hp===0)killBeast(s,b,h)
    else if(b.wind&&(h.pack.gear.mainHand?.id==='hammer'||b.kind==='lampMoth'||b.kind==='saltCrab'&&b.wind.at-s.t>=7)){
      b.wind=null;b.recovering=s.t+12
    }
  }else if(selected.person){
    const p=selected.person
    if(h===s.player&&p.fightUntil<=s.t){
      s.record(p,'hit:'+s.t,'被老汀袭击',-25)
      for(const witness of s.w.humans)if(witness!==h&&witness!==p&&standing(witness)&&dist(witness,h)<7&&s.sight(witness,h))
        s.record(witness,'saw:'+s.t,'目击袭击',-8)
    }
    if(p.side!=='camp'){p.side='east';p.fightUntil=s.t+HZ*35;s.w.outpost.refused=true}
    damage(s,p,damageN,h.name+'的攻击')
    if(p.side==='east'&&p.hp>0&&p.hp<=P.retreat){p.surrendered=true;p.fightUntil=0;stopJob(s,p);s.reply(p,'我不打了。留我一条路。')}
  }
  if(useTool(h))s.for(h,'武器耐久耗尽。','alert')
  s.event('hit',h.id,selected.id+' -'+damageN)
  return true
}
export function beginDash(s:Session,h:Human,d:Position){
  if(!standing(h)||h.recovery>s.t||h.rootedUntil>s.t||h.dashUntil>s.t||h.dashLeft||h.stamina<P.dash)return false
  if(h.action)stopJob(s,h)
  h.dashDir=d.x||d.z?unit(d.x,d.z):pos(h.facing)
  h.facing=pos(h.dashDir);h.stamina-=P.dash;h.rest=0
  h.dashUntil=s.t+Math.round(P.dashCd*HZ);h.dashLeft=Math.round(P.dashTime*HZ)
  return true
}
export function tickDash(s:Session,h:Human){
  const delta=P.dashM/Math.round(P.dashTime*HZ)
  h.moving=s.land.move(h,delta*h.dashDir.x,delta*h.dashDir.z,s.clock.closed,false)
  h.dashLeft--
}
export function killBeast(s:Session,b:Beast,killer?:Human){
  if(!b.active)return
  const def=C.enemies[b.kind]
  b.wind=null;b.active=false;b.hp=0;b.target='';b.spawnDay=s.clock.day+def.returnDays
  const drop:Item|undefined=b.kind==='saltCrab'?'crabShell':b.kind==='lampMoth'?'mothDust':b.kind==='mossBoar'?'hide':undefined
  if(drop)s.dropped(b,s.make(drop))
  if(s.revealed(b))s.note(def.name+' 已被击退。'+(drop?C.items[drop].name+'落在脚边。':''),'good')
  s.event('beast',killer?.id??'',b.key+':'+b.generation,true)
}
function snapBridge(s:Session){
  if(s.w.ropeHits>=2)return
  s.w.ropeHits=2;s.syncTerrain()
  for(const h of s.w.humans)if(!h.dead&&s.land.get(h.x,h.z)===Tile.Crossing)floodRetreat(s,h)
  if(s.canSee(rope))s.note('剪绳獭咬断了绳桥。西侧高路仍可通行。','alert')
  s.event('bridge','otter','broken',true)
}
export function beastHit(s:Session,b:Beast){
  const a=b.wind
  if(!b.active||!a||s.t<a.at)return
  const def=C.enemies[b.kind]
  b.wind=null;b.recovering=s.t+Math.round(def.recovery*HZ)
  if(b.kind==='ropeOtter'&&b.target==='rope'){
    if(inAim(a,rope)&&s.w.ropeHits<2){
      if(++b.bites>=2)snapBridge(s)
      else {
        s.w.ropeHits=1
        if(s.canSee(rope))s.note('绳结被咬松了！用饵引开剪绳獭。','alert')
      }
    }
    return
  }
  // Only the charge path, not the entire fan, can collide with a pillar.
  for(const h of s.w.humans){
    if(!standing(h)||!inAim(a,h)||!clearLine(s,a.p,h,b.kind==='finEel'))continue
    if(b.kind==='rootVine')h.rootedUntil=s.t+12
    damage(s,h,def.damage,def.name)
    s.event('injury',h.id,b.kind+' -'+def.damage)
  }
  if(['mossBoar','bellBeast','fogCrow','finEel'].includes(b.kind)){
    for(let i=0;i<Math.floor(a.range*5);i++){
      const q=at(b.x+a.d.x*.2,b.z+a.d.z*.2)
      if(b.kind==='bellBeast'&&s.solids.some(v=>segmentDistance(v,b,q)<.47)){
        b.recovering=s.t+4*HZ;break
      }
      if(!s.land.ok(q.x,q.z,s.clock.closed)||!clearLine(s,b,q,b.kind==='finEel'))break
      b.x=q.x;b.z=q.z
    }
  }
}
type Prize={key:string; p:Position; rank:number; distance:number}
function choose(s:Session,b:Beast):Prize|undefined{
  const def=C.enemies[b.kind]
  const list:Prize[]=[]
  const add=(key:string,p:Position,rank:number)=>{
    const distance=dist2(p,b)
    if(distance<=def.acquireM**2&&dist2(p,b.nest)<=def.leashM**2&&s.sight(b,p))list.push({key,p,rank,distance})
  }
  if(b.kind==='ropeOtter'){
    for(const bait of s.w.bait)if(bait.until>s.t)add(bait.key,bait,0)
    if(s.w.ropeHits<2)add('rope',rope,1)
  }
  if(b.kind==='bellBeast')for(const q of s.w.structures)if(q.kind==='beacon'&&q.fixed)add(q.key,q,0)
  if(b.kind==='lampMoth'){
    if(!s.clock.dark)return
    if(s.w.fuel>0)add('lamp',lamp,0)
    for(const q of s.w.structures)if(q.kind==='beacon'&&q.fixed)add(q.key,q,0)
    for(const q of s.w.ground)if(q.stack.id==='tinder'&&q.stack.light&&q.stack.fuel)add(q.key,q,0)
  }
  for(const h of s.w.humans){
    if(!standing(h)||dist2(h,b)>def.acquireM**2)continue
    if(b.kind==='lampMoth'&&!lampDistance(h.pack))continue
    if(b.kind==='finEel'&&(s.land.get(h.x,h.z)!==Tile.Ford||s.clock.closed))continue
    if(b.kind==='saltCrab'&&s.clock.closed)continue
    add(h.id,h,b.kind==='lampMoth'?0:2)
  }
  return list.sort((a,c)=>a.rank-c.rank||a.distance-c.distance||(a.key<c.key?-1:1))[0]
}
/** Same line-of-sight test for contact and the telegraph outline. */
export function clearLine(s:Session,p:Position,q:Position,ford=false){
  if(!s.sight(p,q))return false
  if(!ford)return true
  if(s.clock.closed)return false
  const n=Math.ceil(dist(p,q)*5)||1
  for(let i=0;i<=n;i++){
    if(s.land.get(p.x+(q.x-p.x)*i/n,p.z+(q.z-p.z)*i/n)!==Tile.Ford)return false
  }
  return true
}
function travel(s:Session,b:Beast,p:Position,speed:number){
  if(dist2(b,p)<.001)return
  b.facing=dir(b,p)
  const delta=Math.min(dist(b,p),speed/HZ),dx=b.facing.x*delta,dz=b.facing.z*delta
  if(b.kind==='fogCrow'||b.kind==='lampMoth'||b.kind==='ropeOtter'){
    b.x+=dx;b.z+=dz;b.moving=true
  }else if(b.kind!=='finEel'||s.land.get(b.x+dx,b.z+dz)===Tile.Ford)b.moving=s.land.move(b,dx,dz,s.clock.closed)
}
export function beastThink(s:Session,b:Beast){
  b.moving=false
  if(!b.active||s.w.tutorial&&s.clock.day===1&&!s.clock.dark)return
  if(b.wind&&b.kind==='ropeOtter'&&s.w.bait.length){
    // A lure thrown before the bite removes the locked wedge now, never retroactively.
    const prize=choose(s,b)
    if(prize?.key.startsWith('bait')){
      b.wind=null;b.bites=0;b.target=prize.key
      if(s.w.ropeHits===1)s.w.ropeHits=0
      if(s.revealed(b))s.note('剪绳獭被引开了。','good')
    }
  }
  if(b.wind||b.recovering>s.t)return
  const def=C.enemies[b.kind]
  if(b.kind==='lampMoth'&&!s.clock.dark){b.target='';b.retreat=true}
  if(b.retreat){
    if(dist2(b,b.nest)<.16){b.retreat=false;b.target='';b.lost=0}
    else travel(s,b,b.nest,1.7)
    return
  }
  // Dormant nests only scan at 4 Hz when nobody is in immediate combat.
  if(!b.target&&s.t%5)return
  const prize=choose(s,b)
  if(!prize||dist2(b,b.nest)>def.leashM**2){
    if(++b.lost>=HZ*2||dist2(b,b.nest)>def.leashM**2||b.target==='rope'&&s.w.ropeHits===2){
      b.target='';b.retreat=true;b.bites=0
    }
    return
  }
  b.lost=0
  if(b.target!==prize.key){
    b.bites=0
    if(b.kind==='ropeOtter'&&s.w.ropeHits===1)s.w.ropeHits=0
  }
  b.target=prize.key
  const reach=b.kind==='lampMoth'?2:def.reachM
  const bait=b.target.startsWith('bait')
  if(prize.distance>(bait?.25:reach*reach)){
    if(b.kind!=='rootVine')travel(s,b,prize.p,b.kind==='lampMoth'||b.kind==='fogCrow'?2.45:1.4)
    return
  }
  if(bait)return
  const target=dir(b,prize.p)
  b.facing=target.x||target.z?target:unit(b.facing.x,b.facing.z)
  b.wind={p:b.kind==='lampMoth'?pos(prize.p):pos(b),at:s.t+Math.round(def.windup*HZ),d:pos(b.facing),
    range:def.reachM,angle:def.angleDeg??0,width:def.widthM??0,shape:def.shape as Aim['shape']}
  if(s.revealed(b))s.event('warn',b.key,def.warn)
}
export function faunaStep(s:Session){
  for(const a of s.w.fauna){
    a.moving=false
    const d=dist2(a,s.player)
    if(d<6.25)a.flee=s.t+40
    let goal=a.home
    if(s.clock.foam||s.clock.closed)goal=at(-6,-10)
    if(s.t<a.flee){
      const f=dir(s.player,a)
      goal=at(a.x+f.x*2,a.z+f.z*2)
    }
    if(dist2(a,goal)>.12){
      a.facing=dir(a,goal)
      const v=(s.t<a.flee?3.2:1.2)/HZ
      a.moving=s.land.move(a,a.facing.x*v,a.facing.z*v,s.clock.closed)
    }
    if(s.t>=a.nextDrop){
      if(!s.w.ground.some(x=>x.stack.id==='downFeather'&&dist2(x,a)<9))s.dropped(a,s.make('downFeather'))
      a.nextDrop=s.t+HZ*180
    }
  }
}
