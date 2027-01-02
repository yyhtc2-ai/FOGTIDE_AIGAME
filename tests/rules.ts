import assert from 'node:assert/strict'
import {registerEdges} from './edges'
import {C,P,HZ,DAY,calendar,origin,east,well,box,lamp,north,at,pos,dir,dist,dist2,keys,items,recipes,slots,type Input,type Human,type Position,type Item,type Size} from '../packages/contracts'
import {newWorld,Session,human,stopJob} from '../packages/core/world'
import {Land,Tile,generate} from '../packages/core/terrain'
import {tick,advance,enqueue,legal,latchInput} from '../packages/core/simulation'
import {nameOf,valid,amount,weight,blank,cap,room,empty,stack,insert,equip,receive,unequip,fillBucket,transfer,consume,swapGear,woodRoom,lights,eat,invariant} from '../packages/core/items'
import {beginCraft,craftCheck,finishWork,loadable,startHarvest,feed,playerUse,listTargets} from '../packages/core/work'
import {damage,dayStart,beginHazards,advanceLights,die,deplete,advanceNeeds,updateAid,vitalDamage,beginAid,canReachPatient} from '../packages/core/life'
import {beastThink,beastHit,humanHit,inAim,killBeast,strike} from '../packages/core/combat'
import {acceptScore,estimate,hear,say,maintain,completeContractWork} from '../packages/orders/ledger'
import {footprint} from '../packages/core/footprint'
import {parse} from '../packages/orders/parse'
import {project} from '../packages/core/project'
import {validateSave,recover} from '../packages/core/saves'

let ok=0,failed=0
const start=performance.now()
function test(name:string,fn:()=>unknown){
  try{fn();console.log('PASS',name);ok++}
  catch(e){console.error('FAIL',name,e);failed++}
}
const world=(size:Size='medium',tutorial=true)=>newWorld({size,seed:'FOG-01',tutorial},'a')
const isolated=()=>{
  const s=world()
  s.w.beasts=[];s.w.fauna=[]
  s.w.humans=s.w.humans.slice(0,3)
  return s
}
const stepAt=(s:Session,t:number)=>{s.w.t=t;s.clock=calendar(t)}
const to=(s:Session,t:number)=>{
  assert(t>=s.t)
  advance(s,t-s.t)
  assert.equal(s.t,t)
}
const issue=(s:Session,a:Input)=>{assert(enqueue(s,s.acknowledged+1,a));tick(s)}
const chat=(s:Session,text:string)=>issue(s,{k:'chat',text})
const q6='阿岑，天黑前去北林砍6捆干柴，送回营地木箱。'
const move4='阿岑，改成一共4捆。'
const last=(s:Session)=>s.w.chat.at(-1)?.text
const jump=(h:Position,p:Position)=>{h.x=p.x;h.z=p.z}
test('AT-01/15 first-night routes, dry land and companion counts',()=>{
  for(const size of keys(C.sizes)){
    const s=world(size)
    assert.equal(s.w.humans.length,C.sizes[size].npc+1)
    assert.equal(s.w.humans.filter(a=>a.side==='camp').length,3)
    assert.equal(s.land.pathLength(origin,s.land.highPath(origin,north)!),18)
    assert.equal(s.land.pathLength(origin,s.land.path(origin,north,false)!),12)
    assert.equal(s.land.direct(origin,north,true),false)
    assert.equal(s.w.nodes.filter(n=>n.item==='lensShard').length,3)
    assert(s.w.humans.every(invariant))
    assert.equal(s.w.humans[1].pack.gear.mainHand!.id,'hatchet')
  }
})
test('AT-03/18 #17 exact ticks, aliases, same-tick work before amendment, no duplicated items',()=>{
  const s=world();const cen=s.w.humans[1]
  chat(s,q6);assert.equal(s.w.orders[0]?.id,17,last(s))
  assert.equal(enqueue(s,1,{k:'chat',text:q6}),false)
  to(s,6241);assert(dist(cen,north)<1e-5);assert.equal(cen.action?.end,6340)
  to(s,6440);assert.equal(cen.pack.dry,1)
  jump(s.player,at(-.8,-10));chat(s,move4)
  assert.equal(cen.pack.dry,2);assert.deepEqual(s.w.orders.map(o=>[o.id,o.rev,o.wanted,o.cargo]),[[17,2,4,2]])
  to(s,6641);assert.equal(cen.pack.dry,4);assert.equal(s.w.orders[0].phase,'returning')
  to(s,6881);assert.equal(cen.action?.end,6940)
  const old=structuredClone(cen.action!)
  to(s,6941);assert.equal(amount(s.camp.bag,'bundle'),4);assert.equal(cen.pack.dry,0)
  assert.equal(s.w.diary.find(q=>q.type==='deliver')?.tick,6940)
  completeContractWork(s,cen,old)
  assert.equal(amount(s.camp.bag,'bundle'),4);assert.equal(s.w.fuel,0);assert.equal(s.w.receipts.length,1)
  assert.equal(cen.pack.gear.mainHand!.uses,20)
})
test('AT-05/18 offscreen @ and all, delayed NPC reply, no catch-up',()=>{
  const s=world();chat(s,q6)
  to(s,6440)
  const cen=s.w.humans[1];assert(!s.hears(cen))
  chat(s,move4);chat(s,'@阿岑，取消备柴。');chat(s,'全体，立即回营。')
  assert.equal(s.w.orders.find(o=>o.id===17)?.wanted,6)
  to(s,7141)
  assert.equal(s.w.diary.find(q=>q.type==='deliver')?.tick,7140)
  assert.equal(amount(s.camp.bag,'bundle'),6);assert.equal(s.w.fuel,0)
  chat(s,'阿岑，汇报进度。');jump(s.player,north);advance(s,5)
  const count=s.w.chat.length;jump(s.player,origin);advance(s,10)
  assert.equal(s.w.chat.length,count);assert.equal(s.w.chat.at(-1)?.kind,'self')
  chat(s,'阿岑，汇报进度。');advance(s,3);assert.match(last(s)!,/6\/6/)
})
test('AT-04/19 score 70 vs 35 / 05:53 counter 2 -> 1 requires another agreement',()=>{
  const s=isolated(),h=s.w.humans[1]
  assert.equal(acceptScore(s,h,hear(s,q6)),70)
  assert.equal(acceptScore(s,h,{...hear(s,q6),route:'low'},15),35)
  stepAt(s,353*HZ);chat(s,q6)
  assert.equal(s.w.offers[0]?.draft.n,2,last(s));assert.equal(s.w.locks.length,0)
  to(s,354*HZ);chat(s,'阿岑，同意。')
  assert.equal(s.w.offers[0]?.draft.n,1,last(s));assert.equal(s.w.orders.length,0)
  chat(s,'阿岑，同意。');assert.equal(s.w.orders[0]?.wanted,1)
  to(s,390*HZ);assert.equal(amount(s.camp.bag,'bundle'),1)
})
test('AT-03 cancel takes precedence over unloading; over-carried amendment does not erase wood',()=>{
  const s=isolated(),cen=s.w.humans[1];chat(s,q6);to(s,7140)
  chat(s,'阿岑，取消备柴。')
  assert.equal(cen.pack.dry,6);assert.equal(amount(s.camp.bag,'bundle'),0)
  const b=isolated();chat(b,q6);to(b,6440);jump(b.player,north);chat(b,'阿岑，改成一共1捆。')
  to(b,6741);assert.equal(amount(b.camp.bag,'bundle'),1);assert.equal(b.w.humans[1].pack.dry,1)
})
test('AT-03 only a committed delivery plays the unloading cue, including when the crate fills at the final step',()=>{
  for(const full of [true,false]){
    const s=isolated(),h=s.w.humans[1]
    chat(s,q6)
    for(let i=0;i<1300&&h.action?.kind!=='unload';i++)tick(s)
    assert.equal(h.action?.kind,'unload')
    to(s,h.action!.end)
    if(full)s.camp.bag=s.camp.bag.map(()=>s.make('hatchet'))
    tick(s)
    const events=s.activity.snapshot(s).filter(e=>e.actor===h.id&&e.clip==='unload')
    assert.equal(events.filter(e=>e.cue==='unload').length,full?0:1)
    assert.equal(events.at(-1)?.result,full?'中断':'完成')
    assert.equal(h.pack.dry,full?6:0)
    assert.equal(s.w.receipts.length,full?0:1)
    assert.equal(s.w.orders.length,0)
  }
})
test('AT-02 takeover uses original key; no uncommitted harvest, no duplicate axe wear',()=>{
  for(const after of [false,true]){
    const s=isolated(),h=s.player,n=s.nodes.get('brush-north')!
    jump(h,n);assert.equal(equip(h,0),'');assert.equal(startHarvest(s,h,n),'');s.w.auto=true
    to(s,h.action!.end+(after?1:0));const x=h.x
    issue(s,{k:'move',x:1,z:0,sprint:false})
    assert(!s.w.auto&&h.x>x);assert.equal(h.pack.dry,after?1:0);assert.equal(h.pack.gear.mainHand?.uses,after?23:24)
  }
})
test('AT-05/13 view projection exposes no companion packs or trust',()=>{
  const s=world(),f=project(s)
  assert.deepEqual(f.visible,['阿岑','禾青'])
  assert(!f.actors.some(a=>'trust'in a||'pack'in a||'memories'in a))
  assert(!legal({k:'move',x:1,z:1,sprint:false,actor:'cen'}))
  assert(!legal({k:'move',x:NaN,z:1,sprint:false}))
  assert(!legal({k:'use',key:'camp',verb:'withdraw',idx:-8}))
  assert(!legal({k:'use',key:'camp',verb:'god'}))
})
test('AT-07/20 whole logs 141→140; 4,5 around dawn',()=>{
  const s=isolated();s.player.pack.dry=1;s.w.fuel=141*HZ
  assert(feed(s,s.player,'self',1));assert.equal(s.player.pack.dry,1)
  advance(s,20);assert.equal(feed(s,s.player,'self',1),'');assert.equal(s.player.pack.dry,0);assert.equal(s.w.fuel,3200)
  for(const n of [4,5]){
    const b=isolated();stepAt(b,390*HZ);b.player.pack.dry=n;assert.equal(feed(b,b.player,'self',n),'')
    to(b,DAY);assert.equal(b.w.fuel,Math.max(0,n*400-90*HZ));assert.equal(b.w.goodNights,n===5?1:0)
  }
})
test('AT-13/14/21 atomic hammer swap, bucket and hands',()=>{
  for(const base of ['keeper','he','yan'] as const){
    const h=human('u',base,origin,'camp',0);h.fitness=80
    h.pack.gear.mainHand=stack('hatchet',1,'axe',0);h.pack.gear.offHand=stack('tinder',1,'fire',0)
    h.pack.bag[0]=stack('hammer',1,'hammer',0)
    for(let i=1;i<h.pack.bag.length;i++)h.pack.bag[i]=stack('rush',1,'rush'+i,0)
    const old=structuredClone(h.pack)
    assert(equip(h,0));assert.deepEqual(h.pack,old)
    h.pack.bag[3]=null;assert.equal(equip(h,0),'')
    assert.equal(h.pack.bag[0]?.id,'hatchet');assert.equal(h.pack.bag.at(3)?.id,'tinder')
    assert.equal(h.pack.gear.mainHand?.id,'hammer');assert.equal(h.pack.gear.offHand,null);assert(invariant(h))
    assert(equip(h,3));h.pack.bag[2]=stack('bucket',1,'water',0)
    assert.equal(equip(h,2),'');const g=weight(h.pack)
    assert.equal(fillBucket(h),'');assert.equal(weight(h.pack),g+1000)
    const before=structuredClone(h.pack);assert(equip(h,0));assert.deepEqual(h.pack,before)
    h.pack.gear.mainHand!.water=false;assert.equal(equip(h,0),'')
    h.pack.bag=empty(15)
    assert.equal(receive(h,h.pack,stack('bundle',6,'wood',0)),'');assert.equal(weight(h.pack),15000)
    assert.equal(woodRoom(h),0);assert.equal(cap(h),18000);assert(unequip(h,'back'))
    assert(receive(h,h.pack,stack('bundle',1,'wood',0)));assert(invariant(h))
  }
})
test('AT-21 carry to chest by actual stack; empty second request and stale version fail',()=>{
  const s=isolated(),h=s.player;h.pack.dry=2;jump(h,origin)
  const a:Input={k:'use',verb:'stow',key:'camp',idx:15,n:2,rev:0,selfRev:0}
  assert.equal(playerUse(s,a),'');assert(playerUse(s,a));assert.equal(amount(s.camp.bag,'bundle'),2)
  assert.equal(transfer(h,s.camp,'box',0,2,'split'),'')
  assert(transfer(h,s.camp,'box',0,1,'split2'));assert.equal(h.pack.dry,2)
})
test('AT-09 16 canonical intent samples',()=>{
  const bad=[]
  for(const k of keys(C.intents)){
    const d=parse(C.intents[k].sample)
    if(k!==d.intent||d.ambiguous)bad.push([k,d])
  }
  assert.deepEqual(bad,[])
})


test('AT-06/24 strict rescue deadline; no second bandage charge, no secret reset',()=>{
  for(const ago of [839,840]){
    const s=isolated(),p=s.player,h=s.w.humans[2]
    jump(h,at(p.x+1.5,p.z));damage(s,p,100,'试验')
    stepAt(s,p.down!+ago)
    const before=amount(h.pack.bag,'bandage')
    const reason=beginAid(s,h,p)
    assert.equal(!!reason,ago===840)
    advance(s,62)
    assert.equal(p.hp,ago===839?30:0);assert.equal(p.dead,ago===840)
    assert.equal(amount(h.pack.bag,'bandage'),before-(ago===839?1:0))
    assert.equal(s.w.diedAt!==null,ago===840)
    const n=s.w.ground.length
    if(p.dead){die(s,p);assert.equal(s.w.ground.length,n)}
  }
})
test('AT-06 interrupted helper and the last life-saving item',()=>{
  const s=isolated(),p=s.player,h=s.w.humans[1];jump(h,at(p.x+1,p.z));damage(s,h,100,'试验')
  h.down=s.t;const n=amount(p.pack.bag,'bandage')
  assert.equal(playerUse(s,{k:'use',key:h.id,verb:'rescue'}),'')
  assert.equal(p.action,null)
  const code=s.w.offers[0].code!
  say(s,hear(s,'确认 '+code))
  assert.equal(playerUse(s,{k:'use',key:h.id,verb:'rescue'}),'')
  assert(p.action);advance(s,20);issue(s,{k:'hold',value:false});assert(!p.action)
  assert.equal(amount(p.pack.bag,'bandage'),n)
  const hp=world().player;hp.hp=50
  assert.equal(canReachPatient(s,p,h,7.5),true)
  stepAt(s,h.down!+38*HZ)
  assert.equal(canReachPatient(s,p,h,7.5),false)
})
test('AT-16/23 hog boundary on tick 24, trail width and replay',()=>{
  for(const when of [21,22]){
    const s=world(),h=s.player,b=s.w.beasts.find(q=>q.kind==='mossBoar')!
    jump(h,origin);b.active=true;b.wind={p:at(-2,0),d:at(1,0),at:s.t+24,range:4.8,width:1.2,shape:'直道',angle:0}
    assert(inAim(b.wind,at(1,.6)));assert(!inAim(b.wind,at(1,.60001)))
    const end=b.wind.at
    stepAt(s,s.t+when);issue(s,{k:'move',x:0,z:1,sprint:true})
    while(s.t<end)tick(s)
    beastHit(s,b);beastHit(s,b)
    assert.equal(h.hp,when===21?100:82);assert(Math.abs(h.stamina-(100-P.sprint*(24-when)/HZ))<1e-6)
  }
})
test('AT-16 crab requires 4 spear contacts; each death has one physical drop',()=>{
  const s=world(),h=s.player;const b=s.w.beasts.find(q=>q.kind==='saltCrab')!
  assert(swapGear(h,'spear'));jump(h,origin);jump(b,at(1.8,0));b.active=true
  for(let i=0;i<4;i++){
    stepAt(s,6000+i*14)
    assert.equal(strike(s,h,at(1,0)),'')
    const j=h.action!
    stepAt(s,j.end)
    assert(humanHit(s,h,j));assert(!humanHit(s,h,j))
    assert.equal(b.hp,Math.max(0,60-18*(i+1)))
  }
  assert.equal(s.t,6047);assert.equal(h.pack.gear.mainHand?.uses,26)
  killBeast(s,b,h);assert.equal(s.w.ground.filter(q=>q.stack.id==='crabShell').length,1)
})
test('AT-16 staged resource recovery, tool wear and cooking expiry',()=>{
  const s=isolated(),h=s.player
  const herbs=s.w.nodes.find(n=>n.item==='tideleaf')!,ore=s.w.nodes.find(n=>n.item==='ironSand')!
  const init=ore.count
  deplete(s,herbs);deplete(s,ore)
  stepAt(s,DAY);dayStart(s);assert.equal(herbs.count,0);assert.equal(ore.count,init-1)
  stepAt(s,DAY*2);dayStart(s);assert.equal(herbs.count,1);assert.equal(ore.count,init-1)
  stepAt(s,DAY*3);dayStart(s);assert.equal(ore.count,init)
  h.pack.bag=empty(15)
  insert(h.pack.bag,s.make('tideleaf',2));insert(h.pack.bag,s.make('clam'))
  s.w.structures.push({...pos(h),key:'pot',kind:'pot'})
  s.w.fuel=Math.floor(C.recipes.soup.seconds*HZ/2)
  assert.equal(beginCraft(s,h,'soup'),'')
  advance(s,121);assert.equal(amount(h.pack.bag,'clam'),1);assert.equal(amount(h.pack.bag,'soup'),0)
  s.w.fuel=350
  assert.equal(beginCraft(s,h,'soup'),'');advance(s,121)
  assert.equal(amount(h.pack.bag,'soup'),2);assert.equal(amount(h.pack.bag,'tideleaf'),0)
  const it=h.pack.bag.findIndex(q=>q?.id==='soup')
  assert.equal(eat(h,it,s.t),'')
  assert(eat(h,it,s.t+DAY))
})
test('AT-17/25 28th and 56th dawn continue, only player death is terminal',()=>{
  for(const day of [28,56]){
    for(const down of [true,false]){
      const s=isolated();stepAt(s,day*DAY-1)
      s.w.structures.filter(a=>a.kind==='beacon').forEach(a=>a.fixed=true)
      s.w.fuel=1;s.w.lanternStreak=true
      if(down)damage(s,s.player,100,'试验')
      die(s,s.w.humans[1]);assert.equal(s.w.diedAt,null)
      tick(s);assert.equal(s.clock.day,day+1);assert.equal(s.clock.seq,1);assert.equal(s.w.signal,down?0:day)
      assert(!s.player.dead);assert(s.w.humans[1].dead)
      const a=s.t;advance(s,5);assert.equal(s.t,a+5)
    }
  }
})
test('AT-08 exact trust and loyalty gates, one-use approval for recruitment',()=>{
  for(const trust of [59,60])for(const loyal of [35,36]){
    const s=world(),h=s.byId.get('lu')!
    jump(h,at(s.player.x+1,s.player.z));h.trust=trust;h.loyalty=loyal
    s.w.structures.push({key:'bed',kind:'bed',...at(3,-2)})
    chat(s,'陆栖，加入我们吧。')
    const accept=trust===60&&loyal===35
    assert.equal(s.w.offers.length,accept?1:0,last(s))
    if(accept){
      const phrase='确认 '+s.w.offers[0].code
      chat(s,phrase);chat(s,phrase)
      assert.equal(h.side,'camp');assert.equal(s.w.structures.filter(q=>q.owner==='lu').length,1)
      assert.equal(s.w.diary.filter(r=>r.type==='recruit').length,1)
    }
  }
})
test('AT-08 barter with physical stock; stale offer cancelled on bag revision',()=>{
  for(const stale of [false,true]){
    const s=world(),h=s.byId.get('yan')!,p=s.player
    jump(h,at(p.x+.2,p.z+.2));insert(p.pack.bag,s.make('soup',2))
    chat(s,C.intents.barter.sample)
    assert.equal(s.w.offers.length,1,last(s))
    const code=s.w.offers[0].code
    if(stale)p.pack.rev++
    chat(s,'确认 '+code);chat(s,'确认 '+code)
    assert.equal(amount(p.pack.bag,'soup'),stale?2:0);assert.equal(amount(p.pack.bag,'copper'),stale?0:1)
    assert.equal(amount(h.pack.bag,'copper'),stale?3:2)
  }
})
test('AT-22 closed ledger 28 nights food and wood budget, not a survival claim',()=>{
  let total=0,batches=0,wood=0,overflow=0
  const pools=[80,80,80]
  for(let day=1;day<=28;day++){
    const c=calendar((day-1)*DAY)
    wood+=Math.ceil(c.season.night/P.fuelSec)
    let last=0
    const drain=(sec:number,extra=0)=>{
      for(let i=0;i<3;i++){const v=(sec-last)*P.ration/P.daySec+extra;pools[i]=Math.max(0,pools[i]-v);total+=v}
      last=sec
    }
    drain(c.night/HZ,2*P.workCost)
    for(let i=0;i<3;i++){
      drain(c.night/HZ+(i+1)*C.recipes.soup.seconds);batches++
      for(let bowl=0;bowl<2;bowl++){
        const x=pools.indexOf(Math.min(...pools))
        overflow+=Math.max(0,pools[x]+P.soupGain-100);pools[x]=Math.min(100,pools[x]+P.soupGain)
      }
    }
    drain(P.daySec)
  }
  assert.deepEqual([total,batches,wood,Math.round(overflow)],[4116,84,154,905])
})
test('AT-03 shared six-leaf request uses six real patches and binds every lease',()=>{
  const s=isolated(),before=s.w.nodes.filter(n=>n.item==='tideleaf').reduce((a,n)=>a+n.count,0)
  chat(s,'全体一共采6份潮菜')
  assert.equal(s.w.orders.reduce((n,q)=>n+q.wanted,0),6,last(s))
  const claims=s.w.locks.filter(l=>l.order)
  assert.equal(claims.reduce((n,l)=>n+l.n,0),6)
  assert.equal(new Set(claims.map(l=>l.id)).size,6)
  const end=Math.max(...s.w.orders.map(o=>o.eta))
  to(s,end+1)
  assert.equal(amount(s.camp.bag,'tideleaf'),6,last(s))
  assert.equal(s.w.orders.length,0);assert.equal(s.w.locks.length,0)
  const after=s.w.nodes.filter(n=>n.item==='tideleaf').reduce((a,n)=>a+n.count,0)
  assert.equal(before-after,6)
})
test('AT-03 amended path releases future plots without erasing already harvested ingredients',()=>{
  const s=isolated()
  chat(s,'禾青，去采六份潮菜')
  const h=s.byId.get('he')!,o=s.w.orders[0]
  assert.equal(o.wanted,6,last(s))
  for(let i=0;i<350&&o.cargo<1;i++)tick(s)
  assert.equal(o.cargo,1)
  chat(s,'禾青，改成一共三份')
  assert.equal(s.w.locks.reduce((a,q)=>a+q.n,0),2)
  advance(s,510)
  assert.equal(amount(s.camp.bag,'tideleaf'),3)
  assert.equal(amount(h.pack.bag,'tideleaf'),2)
  assert.equal(s.w.locks.length,0)
})
test('AT-13 equivalent human state for keeper, resident, visitor; no side exceptions',()=>{
  const s=world()
  const same=['keeper','cen','yan'].map(key=>{
    const h=s.byId.get(key)!
    h.pack=blank();h.fitness=80;h.hp=100
    h.pack.gear.back=s.make('frame')
    insert(h.pack.bag,s.make('hatchet'));insert(h.pack.bag,s.make('tideleaf'))
    assert.equal(equip(h,0),'')
    jump(h,origin);h.food=12
    assert.equal(eat(h,1,s.t),'')
    assert.equal(receive(h,h.pack,s.make('bundle',6)),'')
    assert(receive(h,h.pack,s.make('bundle')))
    damage(s,h,25,'test')
    const hp=h.hp
    damage(s,h,75,'test')
    return [h.pack.bag.length,Object.keys(h.pack.gear).length,weight(h.pack),cap(h),woodRoom(h),h.food,hp,h.down]
  })
  assert.deepEqual(same[0],same[1]);assert.deepEqual(same[0],same[2])
  assert.equal(same[0][5],20);assert.equal(same[0][6],75);assert.equal(same[0][7],s.t)
})
test('AT-07/16 uproot once, spill overflow, replant and wait two dawns',()=>{
  for(const full of [false,true]){
    const s=isolated(),h=s.player,n=s.nodes.get('brush-home')!
    n.count=1;n.next=0
    jump(h,n);assert.equal(equip(h,0),'')
    h.pack.dry=full?woodRoom(h)-1:0
    const wood=h.pack.dry
    assert.equal(playerUse(s,{k:'use',key:n.key,verb:'pluck',n:2}),'')
    to(s,h.action!.end+1)
    assert.equal(h.pack.dry-wood,full?1:2)
    assert.equal(s.w.ground.filter(g=>g.stack.id==='bundle').length,full?1:0)
    assert.equal(n.planted,false);assert.equal(n.count,0)
    assert.equal(h.pack.gear.mainHand!.uses,23)
    stepAt(s,DAY);dayStart(s);assert.equal(n.count,0)
    if(!room(h.pack.bag,'twig')||weight(h.pack)+200>cap(h))h.pack.dry--
    insert(h.pack.bag,s.make('twig'))
    assert.equal(playerUse(s,{k:'use',key:n.key,verb:'sow'}),'')
    stepAt(s,2*DAY);dayStart(s);assert.equal(n.count,0)
    stepAt(s,3*DAY);dayStart(s);assert.equal(n.count,1)
  }
})
test('AT-07 torch, lantern and ground fire share light, not heat or free fuel',()=>{
  const s=isolated(),h=s.player
  assert(swapGear(h,'tinder'));assert(s.lit(h));assert(!s.warm(h))
  advance(s,17)
  assert.equal(unequip(h,'offHand'),'')
  const fire=h.pack.bag.findIndex(q=>q?.id==='tinder')
  assert.equal(h.pack.bag[fire]?.light,false);assert(!s.lit(h))
  advance(s,70)
  assert.equal(h.pack.bag[fire]?.fuel,45*HZ-17)
  assert.equal(playerUse(s,{k:'use',key:'keeper',verb:'put',idx:fire}),'')
  assert(s.lit(h));assert(!s.warm(h))
  advance(s,45*HZ-17)
  assert(!s.lit(h));assert(!s.w.ground.some(g=>g.stack.id==='tinder'))
  insert(h.pack.bag,s.make('lantern'));insert(h.pack.bag,s.make('resin'))
  assert(swapGear(h,'lantern'))
  assert.equal(playerUse(s,{k:'use',key:'keeper',verb:'refuel'}),'')
  advance(s,HZ)
  assert.equal(h.pack.gear.waist?.fuel,89*HZ)
  assert.equal(unequip(h,'waist'),'')
  advance(s,58);assert(swapGear(h,'lantern'))
  assert.equal(h.pack.gear.waist?.fuel,89*HZ)
})
test('AT-06/17 companion expiry across midnight does not skip to the next signal',()=>{
  const s=isolated(),h=s.byId.get('he')!
  stepAt(s,DAY-28)
  damage(s,h,100,'fixture');const due=h.down!+900
  to(s,DAY+2);assert.equal(h.down,DAY-28);assert(!h.dead)
  to(s,due+1);assert(h.dead);assert.equal(s.w.diedAt,null)
})
test('AT-02 cancel an automatic thrust before contact but never undo a hit or skip recovery',()=>{
  for(const offset of [-1,0,1]){
    const s=world(),h=s.player,b=s.w.beasts.find(b=>b.kind==='saltCrab')!
    b.active=true;jump(h,origin);jump(b,at(1.8,0))
    assert(swapGear(h,'spear'));assert.equal(strike(s,h,at(1,0)),'')
    s.w.auto=true
    to(s,h.action!.end+offset)
    const x=h.x
    issue(s,{k:'move',x:-1,z:0,sprint:false})
    assert.equal(s.w.auto,false);assert.equal(h.action,null)
    assert.equal(b.hp,offset===1?42:60)
    assert.equal(h.pack.gear.mainHand?.uses,offset===1?29:30)
    assert.equal(h.stamina,92)
    if(offset===1){
      assert(h.recovery>s.t);assert.equal(h.x,x)
      assert(!legal({k:'dash'}));assert.equal(strike(s,h,at(-1,0)),'先等动作结束。')
    }else assert(h.x<x)
  }
})
test('AT-16 V11 lure mid-windup removes the wedge and resets the bite streak',()=>{
  for(const lure of [true,false]){
    const s=world(),b=s.w.beasts[0]
    stepAt(s,398*HZ)
    jump(s.player,at(5,1));jump(b,at(8,1));b.wind=null;b.target='rope';b.bites=1;s.w.ropeHits=1
    beastThink(s,b)
    assert(b.wind);const due=(b.wind as {at:number}).at
    assert.equal(due,s.t+14)
    assert(!project(s).threats.some(v=>v.key===b.key))
    const fire=s.make('tinder');fire.light=true;s.dropped(s.player,fire)
    assert.equal(project(s).threats.find(v=>v.key===b.key)?.wind?.tied,true)
    stepAt(s,s.t+13)
    if(lure)s.w.bait.push({x:8,z:3,key:'bait-x',until:s.t+120})
    beastThink(s,b)
    assert.equal(!!b.wind,!lure)
    stepAt(s,due);beastHit(s,b)
    assert.equal(s.w.ropeHits,lure?0:2)
    if(lure){
      assert.equal(b.target,'bait-x');assert.equal(b.bites,0)
      for(let i=0;i<119;i++){beastThink(s,b);stepAt(s,s.t+1)}
      assert.equal(s.w.ropeHits,0)
    }
  }
})
test('AT-16 V12 column clips fan, protects the far foot and stops the charge for four seconds',()=>{
  for(const column of [false,true]){
    const s=world(),b=s.w.beasts.find(b=>b.kind==='bellBeast')!
    jump(b,at(-2,0));jump(s.player,at(1,0))
    s.solids=column?[{x:0,z:0,key:'rock',kind:'pillar'}]:[]
    b.active=true;b.wind={p:pos(b),d:at(1,0),shape:'扇形',width:0,range:4,angle:60,at:s.t+28}
    const ink=footprint(s,b.wind)
    assert.equal(!!ink.outline,column)
    if(column)assert(ink.outline!.some(v=>Math.abs(v.z)<.03&&v.x>1.5&&v.x<1.55))
    stepAt(s,b.wind.at);beastHit(s,b)
    assert.equal(s.player.hp,column?100:76)
    assert.equal(b.recovering-s.t,column?80:44)
    assert(column?b.x<-.47:b.x>1.9)
  }
})
test('AT-16 V12 moth locks the original lamp position, not the moving carrier',()=>{
  const s=world(),b=s.w.beasts.find(b=>b.kind==='lampMoth')!,h=s.player
  stepAt(s,402*HZ)
  jump(b,at(1,1));b.nest=pos(b);b.active=true;jump(h,origin)
  assert(swapGear(h,'tinder'));assert(lights(h.pack).torch)
  beastThink(s,b);assert(b.wind);assert.deepEqual(b.wind.p,origin)
  jump(h,at(-2,0));stepAt(s,b.wind.at);beastHit(s,b)
  assert.equal(h.hp,100)
})
test('AT-16 consent does not become permission to hit another neutral',()=>{
  const s=world(),h=s.player,p=s.w.humans[3],other=s.w.humans[4]
  jump(h,origin);jump(p,at(1.8,0));jump(other,at(1.15,0))
  assert(swapGear(h,'spear'))
  assert.equal(strike(s,h,at(1,0),p.id),'')
  let j=h.action!
  const hp=p.hp,second=other.hp
  jump(p,at(25,0));stepAt(s,j.end)
  assert(!humanHit(s,h,j))
  assert.equal(other.hp,second);assert.equal(p.hp,hp);assert.equal(h.pack.gear.mainHand?.uses,30)
  stepAt(s,h.recovery);jump(p,at(1.8,0))
  assert.equal(strike(s,h,at(1,0),p.id),'')
  j=h.action!;stepAt(s,j.end);assert(humanHit(s,h,j))
  assert.equal(hp-p.hp,18);assert.equal(other.hp,second)
})
test('AT-05 wind chimes warn at camp but never relay a distant speaker or a remote alarm',()=>{
  const s=world(),h=s.player
  stepAt(s,400*HZ);s.w.fuel=9*HZ
  s.w.structures.push({key:'test-bell',kind:'chime',...pos(lamp)})
  const n=s.w.chat.length
  jump(h,east);beginHazards(s);assert.equal(s.w.chat.length,n)
  jump(h,lamp);beginHazards(s);assert.equal(s.w.chat.length,n+1)
  assert.equal(s.w.chat.at(-1)?.kind,'alert')
  assert.match(last(s)!,/风信铃/)
  beginHazards(s);assert.equal(s.w.chat.length,n+1)
})
test('AT-25 day 10000 is not a cap; signal and discovered lights persist, time does not wrap',()=>{
  const s=isolated()
  for(const q of s.w.structures)if(q.kind==='beacon')q.fixed=true
  s.w.signal=28;s.w.fuel=100
  stepAt(s,9999*DAY-1);tick(s)
  assert.equal(s.clock.day,10000);assert.equal(s.w.signal,28)
  assert.equal(project(s).relit.length,0)
  const mark=s.mark('light1')
  jump(s.player,mark);s.visit()
  assert.deepEqual(project(s).relit,['light1'])
  stepAt(s,10000*DAY-1);advance(s,3)
  assert.equal(s.clock.day,10001);assert.equal(s.w.signal,28);assert.equal(s.w.diedAt,null)
})
const waterTrip='阿岑，去风井打1桶淡水，送到石臼锅。'
const giveWater='阿岑，把这桶水送到石臼锅。'
test('AT-13/14 G32 water: shared pot buffer and one physical bucket through cooking and relighting',()=>{
  const s=isolated(),pot=s.w.structures.find(q=>q.key==='camp-pot')!,p=s.player
  const supply=s.w.nodes.find(q=>q.item==='water'&&q.name==='风井')!
  const bc=s.make('bucket');p.pack.bag[5]=bc;assert(swapGear(p,'bucket'))
  jump(p,supply);const before=weight(p.pack)
  assert.equal(startHarvest(s,p,supply),'')
  advance(s,2*HZ+1)
  assert.equal(p.pack.gear.mainHand?.water,true)
  assert.equal(weight(p.pack),before+1000)
  const water=()=>playerUse(s,{k:'use',key:pot.key,verb:'water',selfRev:p.pack.rev})
  assert.match(water(),/走近/);assert(!pot.water)
  jump(p,pot)
  assert.equal(water(),'');assert.equal(p.pack.gear.mainHand!.uid,bc.uid)
  assert.equal(weight(p.pack),before);assert.equal(pot.water,true)
  assert.match(water(),/手持/);assert(!p.pack.gear.mainHand!.water)
  assert.equal(fillBucket(p),'');assert.match(water(),/已有/)
  assert.equal(p.pack.gear.mainHand!.water,true)
  const ok=s.w.humans[2]
  jump(ok,pot);insert(ok.pack.bag,s.make('clam'));insert(ok.pack.bag,s.make('clay'))
  assert.match(beginCraft(s,ok,'stew'),/火/)
  s.w.fuel=Math.floor(C.recipes.stew.seconds*HZ/2)
  assert.equal(beginCraft(s,ok,'stew'),'')
  advance(s,C.recipes.stew.seconds*HZ+1)
  assert.equal(pot.water,true);assert.equal(amount(ok.pack.bag,'clay'),1)
  assert.equal(amount(ok.pack.bag,'stew'),0)
  s.w.fuel=24*HZ
  assert.equal(beginCraft(s,ok,'stew'),'');advance(s,6*HZ+1)
  assert.equal(pot.water,false);assert.equal(amount(ok.pack.bag,'stew'),1)
  assert(p.pack.gear.mainHand!.water)
  insert(p.pack.bag,s.make('clam'));insert(p.pack.bag,s.make('clay'))
  assert.equal(beginCraft(s,p,'stew'),'');advance(s,6*HZ+1)
  assert.equal(p.pack.gear.mainHand!.water,false)
  assert.equal(amount(p.pack.bag,'stew'),1)
  assert(invariant(ok)&&invariant(p))
})
test('AT-13/14 G32 Cen: real gift, bid without mutation, well lease, cancel in transit, redeliver and return to axe',()=>{
  const s=isolated(),cen=s.w.humans[1],he=s.w.humans[2],p=s.player
  jump(p,cen)
  const pot=s.w.structures.find(q=>q.key==='camp-pot')!
  const well=s.w.nodes.find(q=>q.item==='water'&&q.name==='风井')!,n=well.count
  const bucket=s.make('bucket'),axe=cen.pack.gear.mainHand!.uid
  p.pack.bag[5]=bucket
  const d=parse(waterTrip)
  assert.equal(d.ambiguous,undefined);assert.equal(d.goal,'well')
  assert.match(estimate(s,cen,d).why,/空木桶/)
  assert.equal(playerUse(s,{k:'use',key:'cen',verb:'give',idx:5,n:1}),'')
  assert(!p.pack.bag[5]);assert.equal(amount(cen.pack.bag,'bucket'),1)
  const old=structuredClone(cen.pack),e=estimate(s,cen,d)
  assert.equal(e.n,1,e.why);assert.deepEqual(cen.pack,old)
  chat(s,waterTrip)
  assert.equal(cen.pack.gear.mainHand!.uid,bucket.uid,last(s))
  assert.equal(s.available(well.key,'keeper',well.count),n-1)
  assert.equal(s.available('water:camp-pot','keeper'),0)
  he.pack.bag[8]=s.make('bucket')
  assert.match(estimate(s,he,{...d,who:he.name}).why,/送水/)
  for(let i=0;i<16*HZ&&!cen.pack.gear.mainHand?.water;i++)tick(s)
  assert(cen.pack.gear.mainHand?.water);assert.equal(well.count,n-1)
  assert(s.hears(cen));chat(s,'阿岑，撤单。')
  assert(!cen.order);assert(cen.pack.gear.mainHand?.water);assert(!pot.water)
  assert.equal(s.available('water:camp-pot','keeper'),1)
  chat(s,q6);assert(!cen.order);assert.match(last(s)!,/满桶/)
  chat(s,giveWater)
  assert(cen.order,last(s));assert.equal(s.w.orders[0].cargo,1)
  for(let i=0;i<20*HZ&&cen.order;i++)tick(s)
  assert(!cen.order)
  assert.equal(pot.water,true);assert.equal(well.count,n-1)
  assert.equal(s.w.receipts.length,1)
  assert.equal(cen.pack.gear.mainHand?.water,false)
  assert.equal(cen.pack.gear.mainHand?.uid,bucket.uid)
  assert.equal(amount(s.camp.bag,'water'),0)
  assert.match(estimate(s,cen,d).why,/还有淡水/)
  chat(s,q6)
  assert(cen.order,last(s));assert.equal(cen.pack.gear.mainHand!.uid,axe)
  assert.equal(amount(cen.pack.bag,'bucket'),1);assert(invariant(cen))
})
test('AT-13/14 G32: water delivered once at the quoted tick, no stock of abstract water',()=>{
  const s=world(),h=s.w.humans[1],p=s.w.structures.find(q=>q.key==='camp-pot')!
  h.pack.bag[6]=s.make('bucket')
  for(const phrase of ['阿岑，把这桶水送到营地木箱','阿岑，去风井打2桶淡水，送到石臼锅','阿岑，别去风井打1桶淡水送到石臼锅','阿岑，去风井采集1份淡水送到营地木箱'])assert(parse(phrase).ambiguous,phrase)
  chat(s,waterTrip)
  const eta=s.w.orders[0].eta
  to(s,eta);assert(!p.water)
  advance(s,1)
  assert(p.water,last(s));assert.equal(s.w.receipts.length,1);assert.equal(s.w.diary.find(q=>q.type==='deliver')?.tick,eta)
  assert.equal(s.w.locks.filter(l=>l.owner===h.id).length,0)
  assert(!h.order);assert.equal(s.w.history.at(-1)?.done,1)
  assert(!s.w.crates.some(b=>amount(b.bag,'water')))
})
test('AT-04/19 dismiss a draft, not a signed order; offscreen drafts cannot be dismissed remotely',()=>{
  const s=isolated(),h=s.w.humans[1]
  chat(s,q6)
  const id=h.order
  assert(id);chat(s,'阿岑，算了。');assert.equal(h.order,id)
  chat(s,'算了');assert.equal(h.order,id)
  chat(s,'阿岑刚才那单算了');assert(!h.order)
  stepAt(s,353*HZ)
  chat(s,q6)
  assert.equal(s.w.offers.length,1,last(s));assert(!h.order)
  const old=pos(h)
  jump(h,north);assert(!s.hears(h))
  chat(s,'阿岑，算了');assert.equal(s.w.offers.length,1)
  jump(h,old);chat(s,'算了')
  assert.equal(s.w.offers.length,0)
  chat(s,'同意');assert(!h.order)
})
test('AT-13/16 production: all 28 recipes use real material, tool and output paths for both human controllers',()=>{
  assert.equal(recipes.length,28)
  let runs=0
  for(const id of recipes)for(const index of [0,1]){
    const s=isolated(),r=C.recipes[id],h=s.w.humans[index]
    const name=h.id+'/'+id
    h.pack=blank();h.fitness=80;h.pack.gear.back=s.make('frame')
    s.w.fuel=100*HZ
    if(id==='bundle'){
      const n=s.w.nodes.find(q=>q.key==='brush-north')!
      const count=n.count
      h.pack.gear.mainHand=s.make('hatchet')
      jump(h,n)
      assert.equal(startHarvest(s,h,n),'')
      to(s,h.action!.end+1)
      assert.equal(h.pack.dry,1);assert.equal(n.count,count-1)
      assert.equal(h.pack.gear.mainHand.uses,P.axeUses-1)
    }else{
      if(r.station==='石臼锅')jump(h,s.w.structures.find(q=>q.kind==='pot')!)
      if(r.station==='铆钉台'){
        const point=id==='bridge'?at(0,-3.1):at(-2,1)
        s.w.structures.push({...point,key:'table-test',kind:'bench'})
        jump(h,point)
      }
      const initial=s.w.structures.length
      for(const it of r.inputs){
        if(it.id==='water'){h.pack.gear.mainHand=s.make('bucket');assert.equal(fillBucket(h),'')}
        else assert(insert(h.pack.bag,s.make(it.id as Item,it.n)),name)
      }
      const before=structuredClone(h.pack)
      const b=craftCheck(s,h,id,s.t+r.seconds*HZ)
      assert.equal(b.info.reason,'',name+' · '+b.info.reason)
      assert.deepEqual(before,h.pack)
      assert.equal(beginCraft(s,h,id),'',name)
      const end=s.t+r.seconds*HZ
      to(s,end);assert.deepEqual(h.pack,before,name+' premature debit')
      tick(s)
      if(b.place){
        assert.equal(s.w.structures.length,initial+1,name)
        assert.equal(s.w.structures.at(-1)?.kind,id,name)
        if(id==='bridge')assert(s.land.extra.has(s.land.index(b.place.x,b.place.z)))
      }else{
        const v=amount(h.pack.bag,id,s.t)+Object.values(h.pack.gear).filter(x=>x?.id===id).length-Object.values(before.gear).filter(x=>x?.id===id).length
        assert.equal(v,r.amount,name+' output')
      }
      for(const it of r.inputs)if(it.id!=='water')assert.equal(amount(h.pack.bag,it.id as Item),0,name+' residue')
    }
    assert(invariant(h));runs++
  }
  assert.equal(runs,56)
})
test('G32 He and Cen: one hot meal, one rain cape, interrupted claims release, no borrowing private bags',()=>{
  const s=world(),p=s.player,cook=s.byId.get('he')!,tailor=s.byId.get('cen')!
  const pot=s.w.structures.find(a=>a.key==='camp-pot')!,dish=s.w.crates.find(a=>a.id===pot.key)!
  for(const h of [cook,tailor]){
    h.side='camp';h.pack=blank();h.hp=100;h.trust=75;h.fitness=80
  }
  jump(p,pot);jump(cook,pot);s.w.fuel=52*HZ
  const potBefore=structuredClone(dish.bag)
  assert(insert(dish.bag,s.make('clam')))
  assert(insert(s.camp.bag,s.make('clay')))
  assert.equal(beginCraft(s,cook,'stew'),'请先往锅里交一桶淡水，或拿着满桶。')
  p.pack.bag[8]=s.make('bucket');assert(swapGear(p,'bucket'));assert.equal(fillBucket(p),'')
  assert.equal(playerUse(s,{k:'use',key:pot.key,verb:'water'}),'')
  chat(s,'禾青，做1碗陶碗羹。');assert(cook.order,last(s))
  assert(s.w.locks.some(a=>a.owner===cook.id&&a.id==='camp-pot:clam'))
  assert(s.w.locks.some(a=>a.owner===cook.id&&a.id==='camp:clay'))
  assert.match(playerUse(s,{k:'use',key:pot.key,verb:'withdraw',idx:0,n:1}),/预留/)
  chat(s,'禾青，撤单。');assert(pot.water);assert(!cook.order)
  assert.equal(amount(dish.bag,'clam'),1);assert.equal(amount(s.camp.bag,'clay'),1)
  assert(!s.w.locks.some(a=>a.owner===cook.id))
  chat(s,'禾青，做1碗陶碗羹。')
  advance(s,6*HZ+1)
  assert.equal(amount(cook.pack.bag,'stew'),1)
  assert.equal(amount(s.camp.bag,'clay'),0);assert.deepEqual(dish.bag,potBefore);assert(!pot.water)
  s.w.structures.push({...at(-1,2),key:'table-near-tailor',kind:'bench'})
  jump(tailor,at(-1,2))
  insert(tailor.pack.bag,s.make('rush',6));insert(tailor.pack.bag,s.make('downFeather',3));insert(tailor.pack.bag,s.make('cord',2))
  chat(s,'阿岑，做1件芦羽蓑衣。');assert(tailor.order,last(s))
  advance(s,8*HZ+1)
  assert.equal(amount(tailor.pack.bag,'coat'),1)
  assert.equal(amount(p.pack.bag,'coat'),0)
  assert(!tailor.pack.gear.body)
  assert.equal(amount(tailor.pack.bag,'downFeather'),0)
  assert(invariant(tailor)&&invariant(cook))
})
test('AT-13/14 spill only on actual death: the same empty bucket can be recovered safely',()=>{
  const s=isolated(),h=s.w.humans[1],p=s.player
  const bucket=s.make('bucket')
  h.pack.bag[5]=bucket;assert(swapGear(h,'bucket'));assert.equal(fillBucket(h),'')
  damage(s,h,100,'受伤')
  assert(!h.dead);assert(h.pack.gear.mainHand?.water)
  assert.match(receive(p,p.pack,h.pack.gear.mainHand!),/满桶/)
  die(s,h)
  const d=s.w.ground.find(g=>g.stack.uid===bucket.uid)!
  assert.equal(d.stack.water,false);jump(p,d)
  assert.equal(playerUse(s,{k:'use',key:d.key,verb:'take'}),'')
  assert(s.w.ground.some(g=>g.stack.uid===bucket.uid));to(s,p.action!.end+1)
  assert.equal(p.pack.gear.mainHand?.uid,bucket.uid);assert.equal(p.pack.gear.mainHand?.water,false)
  assert(invariant(p));assert(!s.w.ground.some(g=>g.stack.uid===bucket.uid))
})
test('AT-03/07/16 builder walks to the pier; interrupted dismantling leaves everything; half per ingredient once',()=>{
  const s=isolated(),h=s.player,worker=s.w.humans[1]
  for(const [item,n] of [['twig',3],['cord',2]] as const)assert(insert(s.camp.bag,s.make(item,n),true))
  chat(s,C.intents.build.sample)
  const order=s.w.orders[0]
  assert(order,last(s))
  assert.equal(order.phase,'going');assert(!worker.action)
  assert(s.w.locks.some(q=>q.id==='camp:cord'&&q.n===2))
  const end=order.eta
  to(s,end);assert.equal(s.w.humans[1].action?.kind,'craft')
  assert.equal(amount(s.camp.bag,'cord'),2)
  tick(s)
  const rack=s.w.structures.find(q=>q.kind==='rack'&&q.built==='camp')!
  assert(rack,last(s));assert.equal(amount(s.camp.bag,'cord'),0)
  assert(dist(rack,worker)<=1.9);assert(!worker.order)
  jump(h,rack)
  const remove=()=>playerUse(s,{k:'use',key:rack.key,verb:'salvage'})
  rack.dry=[0];assert.match(remove(),/架上/)
  rack.dry=[];assert.equal(remove(),'')
  advance(s,2*HZ-1) // The due step now commits before manual cancellation.
  issue(s,{k:'cancel'});assert(s.w.structures.includes(rack));assert.equal(amount(h.pack.bag,'cord'),0)
  assert.equal(remove(),'');advance(s,2*HZ+1)
  assert(!s.w.structures.includes(rack))
  assert.equal(amount(h.pack.bag,'twig'),2);assert.equal(amount(h.pack.bag,'cord'),1)
  assert(remove());assert.equal(amount(h.pack.bag,'twig'),2)
  assert.equal(s.w.diary.filter(e=>e.type==='salvage').length,1)
})
test('AT-07/13/16 protected structures and contents: no magic refunds or lost meals with a full bag',()=>{
  const s=isolated(),p=s.player
  const remove=(key:string)=>playerUse(s,{k:'use',key,verb:'salvage'})
  const pot=s.w.structures.find(q=>q.kind==='pot')!
  jump(p,pot);assert.match(remove(pot.key),/只能拆/)
  s.w.fuel=100*HZ
  assert(insert(p.pack.bag,s.make('flake',3)))
  assert(insert(p.pack.bag,s.make('twig',2)))
  assert.equal(beginCraft(s,p,'pot'),'');advance(s,6*HZ+1)
  const extra=s.w.structures.find(q=>q.kind==='pot'&&q.built==='camp')!
  jump(p,extra)
  const tray=s.w.crates.find(b=>b.id===extra.key)!
  assert(tray);tray.bag[0]=s.make('clam')
  assert.match(remove(extra.key),/餐盘/)
  tray.bag[0]=null;extra.water=true;assert.match(remove(extra.key),/水/)
  extra.water=false
  for(let i=0;i<p.pack.bag.length;i++)p.pack.bag[i]=s.make('rush')
  const before=JSON.stringify(p.pack)
  assert.match(remove(extra.key),/放不下/);assert.equal(JSON.stringify(p.pack),before)
  p.pack.bag[1]=null;assert.match(remove(extra.key),/放不下/)
  p.pack.bag[9]=null;assert.equal(remove(extra.key),'');advance(s,41)
  assert(!s.w.crates.includes(tray));assert(s.w.structures.includes(pot))
  assert.equal(amount(p.pack.bag,'twig'),1);assert.equal(amount(p.pack.bag,'flake'),2)
  const bed={...pos(p),key:'my-bed',kind:'bed',built:'camp',owner:'cen'} as const
  s.w.structures.push(bed);assert.match(remove(bed.key),/有人住/)
})
test('AT-15 pier continuity under both tides: clear the deck and remove the outer segment first',()=>{
  const s=isolated(),p=s.player
  const add=(n:number)=>{
    const q={...at(0,n),key:'bridge'+n,kind:'bridge',built:'camp'} as const
    s.w.structures.push(q);s.syncTerrain();return q
  }
  const land=s.land,before=land.flood(true).count
  const first=add(-4),second=add(-5)
  assert.equal(land.flood(true).count,before+2)
  const remove=(key:string)=>playerUse(s,{k:'use',key,verb:'salvage'})
  jump(p,first);assert.match(remove(first.key),/桥面/)
  jump(p,at(0,-3));assert.match(remove(first.key),/断开/)
  jump(p,first);stepAt(s,360*HZ);assert.match(remove(second.key),/涨潮/)
  stepAt(s,302*HZ)
  const low=land.flood(false).count
  assert.equal(remove(second.key),'');advance(s,41)
  assert.equal(land.flood(true).count,before+1)
  jump(p,at(0,-3));assert.equal(remove(first.key),'');advance(s,41)
  assert.equal(land.flood(true).count,before);assert.equal(land.flood(false).count,low)
  assert.equal(amount(p.pack.bag,'twig'),4)
  assert.equal(amount(p.pack.bag,'cord'),2)
  assert.equal(amount(p.pack.bag,'copper'),2)
  assert.equal(amount(p.pack.bag,'lensShard'),0)
})
test('AT-02/12 real input latch: immediate authority switch without time travel or uncommitted movement',()=>{
  const m={k:'move',x:0,z:-1,sprint:false} as const
  for(const command of [m,{k:'cancel'} as const,{k:'control'} as const]){
    const s=isolated(),vanilla=isolated()
    for(const q of [s,vanilla]){
      q.w.auto=true
      q.player.action={kind:'harvest',p:pos(q.player),target:'brush-north',before:q.player.pack.rev,start:q.t-20,end:q.t,item:'bundle'}
    }
    const before=pos(s.player),stamp=s.t
    assert(!latchInput(s,0,m));assert(s.w.auto)
    assert(latchInput(s,1,command))
    assert.equal(s.t,stamp)
    assert.deepEqual(pos(s.player),before)
    const f=project(s)
    assert.equal(f.seq,1);assert.equal(f.auto,false);assert(!s.player.action)
    assert(!latchInput(s,1,m))
    assert.equal(s.w.diary.filter(e=>e.type==='manual').length,1)
    enqueue(vanilla,1,command)
    tick(s);tick(vanilla)
    assert.deepEqual(s.w,vanilla.w)
  }
  const s=isolated()
  assert(!latchInput(s,1,{k:'control'}))
  assert(!latchInput(s,2,m));tick(s)
  assert(!s.w.auto);assert.equal(s.w.diary.filter(e=>e.type==='manual').length,1)
})
test('AT-08 resupply reopens a pact. Two reserved beds, one recruit, same five identities',()=>{
  for(const size of keys(C.sizes)){
    const s=world(size),h=s.byId.get('yan')!,p=s.player,w=s.w
    const count=w.humans.length,invite=C.intents.recruit.sample
    const talkToYan=()=>{jump(p,h);chat(s,invite)}
    const aid=()=>issue(s,{k:'use',key:'guest',verb:'aid'})
    assert.equal(h.trust,25);assert.equal(h.loyalty,30)
    talkToYan()
    assert(w.outpost.guest,last(s));assert.equal(h.talkUntil,s.t-1+DAY)
    assert.equal(w.offers.length,0)
    jump(p,well);aid();assert.equal(amount(p.pack.bag,'bandage'),1);assert(!w.outpost.guestSafe)
    assert(insert(p.pack.bag,s.make('bandage',1)))
    aid();aid()
    assert.equal(amount(p.pack.bag,'bandage'),1)
    assert.equal(h.trust,44);assert(!h.talkUntil)
    const bed=(key:string,x:number)=>w.structures.push({key,kind:'bed',...at(x,-2),built:'camp'})
    bed('cot1',1);talkToYan()
    assert.equal(w.offers.length,0);assert.equal(h.trust,44)
    bed('cot2',3);talkToYan()
    assert.equal(w.offers.length,1,last(s))
    const first='确认 '+w.offers[0].code
    const second=w.structures.at(-1)!
    second.owner='other';chat(s,first);assert(!w.outpost.hired)
    assert.equal(w.humans.length,count);assert.equal(h.trust,44)
    delete second.owner
    talkToYan()
    const code='确认 '+w.offers[0].code
    chat(s,code);chat(s,code)
    assert.equal(h.trust,60,last(s));assert.equal(h.side,'camp');assert(w.outpost.hired)
    assert.equal(w.humans.length,count);assert.equal(count,5)
    assert.equal(second.owner,h.id);assert.equal(w.structures.at(-2)!.owner,h.id)
    assert.equal(w.diary.filter(e=>e.type==='recruit').length,1)
    validateSave(w,w.branch)
    const reload=recover(structuredClone(w)),yan=reload.byId.get('yan')!
    assert.equal(reload.byId.size,5);assert(dist(yan,h)<.01);const from=dist(yan,yan.home)
    assert(reload.paused);reload.paused=false
    advance(reload,HZ*3);assert(dist(yan,yan.home)<from)
    die(reload,yan)
    assert(!reload.w.structures.at(-1)!.owner);assert(!reload.w.structures.at(-2)!.owner)
    assert.equal(reload.w.diedAt,null);validateSave(reload.w,reload.w.branch)
  }
})
test('AT-08 no duplicates, no sixth recruit or alternate identities',()=>{
  const s=world(),copy=s.byId.get('lu')!
  jump(s.player,copy)
  chat(s,copy.name+'，加入我们吧。')
  assert(!s.w.outpost.guest,last(s));assert.equal(s.byId.size,5)
  assert(!s.w.offers.length)
  assert.deepEqual([...s.byId.keys()],['keeper','cen','he','lu','yan'])
  const extra=structuredClone(s.w)
  extra.humans.push({...extra.humans[2],id:'guest-apprentice'})
  assert.throws(()=>validateSave(extra,extra.branch))
  extra.humans.splice(2,1)
  assert.throws(()=>validateSave(extra,extra.branch))
})
test('AT-06/09 last bandage: Enter then E in one tick, stale confirmations gone, sub-tick tap is NOT a hold',()=>{
  for(const tap of [true,false]){
    const s=world(),p=s.player,h=s.w.humans[1]
    jump(h,at(p.x+1,p.z));damage(s,h,100,'试验')
    jump(s.byId.get('he')!,east) // isolate this hold from the autonomous medic
    const aid={k:'use',key:h.id,verb:'rescue'} as const
    const press=(a:Input)=>assert(enqueue(s,s.acknowledged+1,a))
    issue(s,aid)
    const code=project(s).confirmation
    assert(code&&code===s.w.offers[0]?.code)
    press({k:'chat',text:'确认 '+code});press(aid)
    if(tap)press({k:'hold',value:false})
    tick(s)
    assert.equal(project(s).confirmation,undefined)
    assert.equal(s.w.offers.length,0)
    assert.equal(s.holding,!tap)
    assert.equal(h.rescue,p.id)
    advance(s,3*HZ)
    assert.equal(amount(p.pack.bag,'bandage'),tap?1:0)
    assert.equal(h.rescue,'')
    assert.equal(h.down===null,!tap)
    if(tap){
      issue(s,aid)
      const next=project(s).confirmation
      assert(next&&next!==code)
      chat(s,'确认 '+code)
      assert.equal(project(s).confirmation,next)
      jump(p,east);assert.equal(project(s).confirmation,undefined)
    }
  }
})
test('AT-09 UI offers require the real proposal, not just chat history',()=>{
  const s=world(),h=s.byId.get('yan')!,p=s.player
  jump(h,at(p.x+.2,p.z+.2));insert(p.pack.bag,s.make('soup',2))
  chat(s,C.intents.barter.sample)
  const code=s.w.offers[0]?.code
  assert(code&&project(s).confirmation===code)
  const saved=pos(p);jump(p,east);assert(!project(s).confirmation)
  jump(p,saved);assert.equal(project(s).confirmation,code)
  chat(s,'确认 '+code);assert(!project(s).confirmation)
  assert(s.w.chat.some(q=>q.text.includes(code)))
})
registerEdges(test)
console.log('SUITE',ok,'passed,',failed,'failed in',Math.round(performance.now()-start),'ms')
if(failed)process.exitCode=1
