/** Integration checks with the real input queue, sim, view projection and click selection. */
import assert from 'node:assert/strict'
import {C,P,HZ,at,pos,dist,box,lamp,people,type Input,type Frame,type Position,type Person} from '../packages/contracts'
import {basis,controls,snap,type Point,type TileAction} from '../packages/contracts/interaction'
import {newWorld,type Session} from '../packages/core/world'
import {advance,enqueue,legal,manual,tick} from '../packages/core/simulation'
import {project} from '../packages/core/project'
import {findAction,findEnemy} from '../packages/core/interaction'
import {blank,amount,weight,invariant} from '../packages/core/items'
import {validateSave,recover} from '../packages/core/saves'
import {HeldPointer,processedInput,pick,spot,tileAt,type Modifiers,type Choice} from '../apps/view/controls'
import type {Hover} from '../apps/view/scene'
import type {UI} from '../apps/view/layout'

let failures=0,passed=0
function check(label:string,fn:()=>void){
  try{fn();console.log('PASS',label);passed++}
  catch(e){failures++;console.error('FAIL',label,(e as Error).stack?.slice(0,690))}
}
const none:Modifiers={altKey:false,ctrlKey:false,shiftKey:false},ctrl={...none,ctrlKey:true},shift={...none,shiftKey:true}
function start(id?:Person|'normal'){
  const s=newWorld({size:'medium',seed:'FOG-01',tutorial:true,...(id==='normal'?{}:{soloActor:id??'keeper'})},'input-acceptance')
  for(const b of s.w.beasts)b.active=false
  s.player.pack=blank()
  s.player.pack.gear.back=s.make('frame')
  return s
}
function send(s:Session,m:Input){
  assert(enqueue(s,s.acknowledged+1,m),JSON.stringify(m))
  tick(s)
  assert(invariant(s.player))
}
function arrive(s:Session,n=200){
  for(let i=0;i<n&&(s.walk.length||s.pursuit||s.player.action);i++)tick(s)
  assert(!s.walk.length&&!s.pursuit&&!s.player.action,'unfinished '+JSON.stringify(s.pursuit))
}
const roughly=(n:number,want:number)=>assert(Math.abs(n-want)<1e-6,n+' != '+want)
const hover=(kind:Hover['kind'],id:string,p:Position):Hover=>({...pos(p),id,kind,name:id,sub:'',radius:.42,height:1.55})
function click(s:Session,code:string,mods=none,key=0,boxOpen=false,digit=false){
  if(boxOpen&&s.openBox!=='camp')send(s,{k:'access',key:'camp'})
  const ui={screen:boxOpen?'box':'',site:'camp'} as UI
  const tile=tileAt(project(s),ui,code,mods,key,digit)
  assert(tile,'unknown tile '+code)
  if(!tile.inspect)send(s,tile.data)
  return tile
}
function closeDrop(s:Session){
  const h=s.player
  s.dropped(h,s.make('twig',1))
  const d=s.w.ground.at(-1)!
  d.x=h.x+4;d.z=h.z
  return d
}
check('01 · 0.10 s click, exact 8/30 boundary, 0.30 s drag, inner radius and release',()=>{
  const s=start(),h=s.player,p=at(h.x+3,h.z+1),src=pos(h)
  const c=pick(project(s),p,undefined,none,true,false).left!
  assert.equal(c.action.k,'walkTo')
  const held=new HeldPointer(2,0,c,0,s.t)
  send(s,c.action)
  assert(!held.poll(.1,project(s),p))
  assert(!held.poll(8/30,project(s),p))
  assert(!held.drag&&s.walk.length)
  arrive(s);assert(dist(h,src)>2)
  const v=held.poll(.3,project(s),at(h.x-2,h.z))
  assert(held.drag&&v&&v!=='end'&&v.k==='move'&&v.x<0)
  send(s,v)
  const inner=held.poll(.32,project(s),pos(h))
  assert(inner&&inner!=='end'&&inner.k==='move'&&!inner.x&&!inner.z)
  send(s,{k:'stop'})
  const stopped=pos(h);advance(s,10);roughly(dist(h,stopped),0)
  const structure=pick(project(s),lamp,hover('station','lamp',lamp),none,true,false)
  assert.equal(structure.left?.action.k,'point')
  assert(!structure.left?.mode)
})
check('02 · eight camera headings, W+D, W+S, transfer from path to direct control',()=>{
  const s=start(),h=s.player
  send(s,{k:'walkTo',x:h.x+3,z:h.z+1})
  assert(s.walk.length)
  for(let i=0;i<8;i++){
    const b=basis(i),q=b.move(1,-1),p=b.screen(q.x,q.z)
    roughly(p.x,Math.SQRT1_2);roughly(p.z,-Math.SQRT1_2)
    roughly(Math.hypot(q.x,q.z),1)
    s.angle=b
    send(s,{k:'move',...q,sprint:false})
    assert(!s.walk.length);roughly(dist(s.steer,q),0)
    send(s,{k:'move',...b.move(0,1-1),sprint:false})
    roughly(Math.hypot(s.steer.x,s.steer.z),0)
    const back=b.world(p.x,p.z)
    roughly(dist(q,back),0)
  }
  s.lastEnemy='yan';send(s,{k:'move',x:-1,z:0,sprint:false})
  advance(s,Math.floor(HZ*.2)-1);assert.equal(s.lastEnemy,'yan')
  advance(s,3);assert(!s.lastEnemy)
})
check('03 · Alt precedes Ctrl, held item takes priority, matching secondary action disappears',()=>{
  const s=start('normal'),h=s.player,yan=s.byId.get('yan')!,flags={...ctrl,altKey:true}
  Object.assign(yan,{x:h.x+1,z:h.z})
  h.pack.gear.mainHand=s.make('spear')
  const hit=hover('actor',yan.id,yan),select=(m:Modifiers)=>pick(project(s),yan,hit,m,true,false)
  assert.equal(select(flags).left?.action.k,'info')
  assert.equal((select(ctrl).left!.action as Point).verb,'attack')
  assert(!select(none).right)
  h.pack.cursor=s.make('twig',2)
  const withItem=select(flags)
  assert.equal((withItem.left!.action as Point).verb,'give')
  assert.equal(withItem.right?.action.k,'recall')
  assert.equal((withItem.left!.action as Point).uid,h.pack.cursor.uid)
  const tile=click(s,'pocket:0',{...flags,shiftKey:true})
  assert(tile.inspect&&h.pack.cursor.n===2)
})
check('04 · Space radius 6 versus 3, active work and invalidated targets',()=>{
  const s=start(),h=s.player,d=closeDrop(s)
  assert.equal(dist(h,d),4)
  assert.equal(findAction(s)?.key,d.key)
  s.steer=at(0,-1)
  assert.notEqual(findAction(s)?.key,d.key)
  s.steer=at(0,0)
  send(s,{k:'seek',mode:'action'})
  assert.equal(s.pursuit?.intent.key,d.key)
  s.w.ground.splice(s.w.ground.indexOf(d),1)
  tick(s);assert(!s.pursuit&&!s.walk.length)
  s.dropped(h,s.make('twig'));send(s,{k:'seek',mode:'action'})
  assert.equal(h.action?.kind,'take')
  const job=h.action
  send(s,{k:'seek',mode:'action',repeat:true})
  assert.equal(job,h.action);assert(!s.pursuit)
  arrive(s);assert.equal(amount(h.pack.bag,'twig'),1)
})
check('05 · F, Ctrl+F and precise forced targeting never bypass allegiance, confirmation or weapon rules',()=>{
  const s=start('normal'),h=s.player,cen=s.byId.get('cen')!,yan=s.byId.get('yan')!
  Object.assign(cen,{x:h.x+.4,z:h.z})
  Object.assign(yan,{x:h.x+1,z:h.z})
  assert(!findEnemy(s,true))
  manual(s,{k:'point',key:yan.id,verb:'attack'});assert(!s.challenge&&!h.action)
  h.pack.gear.mainHand=s.make('spear')
  const before=cen.hp
  for(const q of [h,cen])manual(s,{k:'point',key:q.id,verb:'attack',confirm:q.id})
  assert(!s.challenge&&!h.action)
  assert(!findEnemy(s));assert.equal(findEnemy(s,true)?.key,yan.id)
  manual(s,{k:'seek',mode:'attack',force:true})
  assert.equal(project(s).challenge,yan.id)
  assert(!project(s).challenge&&!h.action)
  manual(s,{k:'point',key:yan.id,verb:'attack'})
  assert.equal(project(s).challenge,yan.id)
  manual(s,{k:'point',key:yan.id,verb:'attack',confirm:yan.id})
  assert.equal(project(s).me.action?.locked,yan.id)
  const hp=yan.hp
  advance(s,9)
  assert(yan.hp<hp);assert.equal(cen.hp,before)
  assert.equal(findEnemy(s)?.key,yan.id)
  yan.surrendered=true;assert(!findEnemy(s,true))
  assert(!legal({k:'point',key:'yan',verb:'attack',confirm:'he'}))
})

check('06 · 7 → 4 + 1 + 2, box transfers in both directions, drop and stale revisions',()=>{
  const s=start(),h=s.player
  Object.assign(h,pos(box))
  h.pack.bag[0]=s.make('twig',7)
  const total=()=>amount(h.pack.bag,'twig')+amount(s.camp.bag,'twig')+(h.pack.cursor?.n||0)+s.w.ground.filter(q=>q.stack.id==='twig').reduce((a,q)=>a+q.stack.n,0)
  const original=total(),kg=weight(h.pack)
  const first=click(s,'bag:0',ctrl)
  assert.equal(h.pack.cursor?.n,3)
  click(s,'bag:1',ctrl)
  assert.deepEqual([h.pack.bag[0]?.n,h.pack.bag[1]?.n,h.pack.cursor?.n],[4,1,2])
  roughly(weight(h.pack),kg)
  const after=JSON.stringify(h.pack)
  send(s,first.data);assert.equal(JSON.stringify(h.pack),after)
  click(s,'bag:0',{...ctrl,shiftKey:true},0,true);assert.equal(h.pack.bag[0]?.n,2)
  const i=s.camp.bag.findIndex(q=>q?.id==='twig')
  assert(i>=0);click(s,'box:'+i,shift,0,true)
  const count=amount(h.pack.bag,'twig')
  click(s,'bag:0',{...ctrl,shiftKey:true},2,true)
  assert.equal(amount(h.pack.bag,'twig'),count-1)
  assert.equal(h.pack.cursor?.n,2)
  click(s,'bag:1')
  assert(!h.pack.cursor);assert.equal(total(),original)
  validateSave(s.w,s.w.branch,true)
})
check('07 · right click, digit shortcuts, equipment locks, inspect, single ground drop, recall',()=>{
  const s=start(),h=s.player
  const uid=s.make('spear')
  h.pack.bag[0]=uid
  click(s,'pocket:0',none,2,false,true)
  assert.equal(h.pack.gear.mainHand?.uid,uid.uid)
  click(s,'gear:mainHand')
  assert.equal(h.pack.cursor?.uid,uid.uid)
  click(s,'gear:offHand');assert.equal(h.pack.cursor?.uid,uid.uid)
  click(s,'gear:mainHand');assert(!h.pack.cursor)
  click(s,'gear:mainHand',none,2)
  assert(!h.pack.gear.mainHand)
  const i=h.pack.bag.findIndex(q=>q?.uid===uid.uid)
  assert(i>=0)
  click(s,'pocket:'+i,shift,2,false,true)
  assert.equal(s.w.ground.at(-1)?.stack.uid,uid.uid)
  h.pack.bag[i]=s.make('twig',4)
  click(s,'pocket:'+i)
  const pt=at(h.x+.4,h.z),f=project(s)
  const c=pick(f,pt,undefined,ctrl,true,false)
  assert.equal(c.right?.action.k,'recall')
  assert(c.left?.action.k==='point'&&c.left.action.one)
  send(s,c.left.action)
  assert.equal(project(s).me.pack.cursor?.n,3)
  const m:TileAction={k:'tile',area:'bag',idx:0,op:'return',selfRev:h.pack.rev,cursor:project(s).me.pack.cursor?.uid}
  send(s,m);assert(!h.pack.cursor);assert.equal(amount(h.pack.bag,'twig'),3)
  send(s,c.left.action);assert.equal(amount(h.pack.bag,'twig'),3)
  validateSave(s.w,s.w.branch,true)
})
check('08 · prepare, cancel, reload, reject illegal site, interrupt, then place exactly once',()=>{
  const s=start(),h=s.player
  h.pack.bag[0]=s.make('rush',8);h.pack.bag[1]=s.make('cord',2)
  const prepare={k:'prepare',id:'bed'} as const
  send(s,prepare);assert.deepEqual(s.w.prepared?.map(q=>q.id),['bed'])
  const cost=(q:Session)=>[amount(q.player.pack.bag,'rush'),amount(q.player.pack.bag,'cord')]
  assert.deepEqual(cost(s),[4,1])
  send(s,{k:'unplan'});assert(!project(s).preview)
  validateSave(s.w,s.w.branch,true)
  const q=recover(structuredClone(s.w));q.paused=false
  assert(!q.blueprint);send(q,prepare);assert.deepEqual(cost(q),[4,1])
  const bad={k:'place',id:'bed',x:63.25,z:-21.2,rotation:3} as const
  send(q,bad);assert(!q.player.action)
  const f=project(q),p=f.preview?.sites[0]
  assert(p);assert(spot(f,p)?.valid);assert(!spot(f,bad)?.valid)
  assert.deepEqual(snap('bed',at(p.x+.2,p.z-.1)),p)
  const build={...bad,...p}
  send(q,build);assert.equal(project(q).me.action?.kind,'craft')
  send(q,{k:'cancel'});assert.deepEqual(q.w.prepared?.map(q=>q.id),['bed'])
  send(q,prepare);send(q,build);arrive(q)
  assert(!q.w.prepared?.length)
  assert.deepEqual(cost(q),[4,1])
  const placed=()=>q.w.structures.filter(v=>v.kind==='bed'&&v.rotation===3&&dist(v,p)<.01)
  assert.equal(placed().length,1)
  send(q,build);assert(!q.player.action);assert.equal(placed().length,1)
  validateSave(q.w,q.w.branch,true)
})
check('09a · ordinary fuel requests use hold threshold, cooldown, identity and expiry',()=>{
  const s=start(),h=s.player
  Object.assign(h,pos(lamp));s.w.fuel=0
  h.pack.cursor=s.make('bundle',5)
  const target=hover('station','lamp',lamp)
  const option=()=>pick(project(s),lamp,target,none,true,false).left!
  const c=option();assert.equal(c.mode,'repeat')
  const hold=new HeldPointer(1,0,c,0,s.t),initial=h.pack.cursor.n
  assert(c.action.k==='point')
  const retry=(t:number)=>hold.poll(t,project(s),lamp,option())
  let requests=1
  send(s,c.action);assert(!retry(8/30));assert(!retry(.1))
  for(const t of [.3,.31,.48,.51,.7,.72]){
    const m=retry(t)
    if(!m)continue
    assert(m!=='end');requests++;send(s,m)
  }
  const committed=initial-(h.pack.cursor?.n||0)
  assert.equal(requests,4);assert.equal(committed,requests)
  assert.equal(retry(1.73),'end')
  assert.equal(hold.poll(.9,project(s),lamp,undefined),'end')
  console.log('FUEL',JSON.stringify({requests,committed,left:h.pack.cursor?.n}))
})
check('09b · one work request, no repeat timer, release after second start commits two trees',()=>{
  for(const member of people){
    const s=start(member),h=s.player,n=s.nodes.get('brush-home')!
    Object.assign(h,pos(n));h.pack.gear.mainHand=s.make('hatchet')
    const c=pick(project(s),n,{...hover('resource',n.key,n),stem:0},none,true,false).left!
    assert(c.action.k==='point'&&c.mode==='work')
    const held=new HeldPointer(1,0,c,0,s.t)
    send(s,{k:'hold',value:true});send(s,c.action)
    assert(!held.poll(.35,project(s),n,c));assert(!held.drag)
    assert.equal(h.action?.kind,'harvest')
    const key=h.action?.target
    send(s,{k:'seek',mode:'action',repeat:true})
    assert.equal(h.action?.target,key)
    const end=h.action!.end
    advance(s,end-s.t+1)
    assert.equal(h.pack.dry,1)
    assert.equal(project(s).me.action?.kind,'harvest')
    send(s,{k:'hold',value:false})
    arrive(s)
    assert.equal(h.pack.dry,2);assert.equal(n.count,0);assert.equal(h.pack.gear.mainHand.uses,P.axeUses-2)
    console.log('TREES',JSON.stringify({actor:h.name,requests:1,committed:h.pack.dry,wear:P.axeUses-h.pack.gear.mainHand.uses!}))
  }
})
check('10 · busy, auto and cancellation cannot turn a click into a late attack or an extra harvest',()=>{
  const s=start(),h=s.player,n=s.nodes.get('brush-home')!
  Object.assign(h,pos(n));h.pack.gear.mainHand=s.make('hatchet')
  send(s,{k:'hold',value:true})
  send(s,{k:'point',key:n.key,verb:'pluck',idx:0})
  send(s,{k:'hold',value:false})
  arrive(s);advance(s,9);assert.equal(n.count,1);assert.equal(h.pack.dry,1)
  h.pack.gear.mainHand=s.make('spear');h.recovery=s.t+P.inputWindow
  send(s,{k:'attack',x:1,z:0});assert(s.pending)
  send(s,{k:'move',x:1,z:0,sprint:false});advance(s,P.inputWindow+2)
  assert(!s.pending&&!h.action&&h.stamina===100)
})
check('11 · pending rescue requires a live hold, including release on route',()=>{
  const s=start('normal'),h=s.player,patient=s.byId.get('cen')!
  Object.assign(patient,{x:h.x+4,z:h.z,down:s.t,hp:0})
  send(s,{k:'hold',value:true})
  send(s,{k:'point',verb:'rescue',key:patient.id})
  assert(s.pursuit&&s.walk.length)
  send(s,{k:'hold',value:false})
  assert(!s.pursuit&&!s.walk.length&&!h.action)
})
check('12 · held attacks keep the same target, reset on contact and expire after five seconds of pursuit',()=>{
  const s=start('normal'),h=s.player,yan=s.byId.get('yan')!
  Object.assign(yan,{x:h.x+1,z:h.z,fightUntil:s.t+30*HZ})
  h.pack.gear.mainHand=s.make('spear')
  const f=project(s),c=pick(f,yan,hover('actor',yan.id,yan),none,true,false).left!
  assert(c.mode==='attack'&&c.action.k==='point')
  const held=new HeldPointer(1,0,c,0,s.t)
  assert(!held.poll(.016,f,yan))
  assert.deepEqual(held.poll(.24,f,yan),c.action)
  const time=s.t+controls.chase*HZ
  assert.equal(held.poll(5,{...f,t:time},yan),'end')
  for(const impact of [true,false]){
    const retry=new HeldPointer(2,0,c,0,s.t)
    const frame={...f,t:time,me:{...f.me,contact:time-12,impact}}
    assert.equal(retry.poll(5,frame,yan),c.action)
    assert.equal(retry.poll(6,{...frame,actors:[]},yan),'end')
    assert.equal(retry.poll(10,{...frame,t:time+5*HZ},yan),'end')
  }
})
check('13 · all five can cancel a cursor meal and heal without ever consuming an adjacent stack',()=>{
  for(const id of people){
    const s=start(id),h=s.player
    h.food=20;h.hp=40
    const first=s.make('soup',4),other=s.make('soup',2)
    first.fresh=[200,240,400,600].map(n=>s.t+n)
    const life=first.fresh.slice()
    h.pack.bag[0]=first;h.pack.bag[1]=other
    click(s,'bag:0',ctrl)
    const uid=project(s).me.pack.cursor!.uid
    assert.notEqual(uid,first.uid)
    const portion=()=>project(s).me.pack.cursor
    assert.deepEqual(portion()?.fresh,life.slice(0,2))
    assert.deepEqual(h.pack.bag[0]?.fresh,life.slice(2))
    const select=(verb:'eat'|'heal')=>{
      const q=pick(project(s),h,hover('self',id,h),none,true,false).left!
      assert(q.action.k==='point'&&q.action.verb===verb)
      send(s,q.action)
      assert.equal(project(s).me.action?.kind,verb)
    }
    select('eat');send(s,{k:'cancel'})
    assert.equal(portion()?.uid,uid)
    assert.deepEqual(portion()?.fresh,life.slice(0,2))
    select('eat');arrive(s)
    assert(h.food>25)
    assert.deepEqual(portion()?.fresh,[life[1]])
    assert.equal(amount(h.pack.bag,'soup'),4)
    assert.equal(h.pack.bag[1]?.uid,other.uid)
    click(s,'bag:0')
    const mean=life.slice(1).reduce((sum,t)=>sum+t,0)/3
    assert.deepEqual(h.pack.bag[0]?.fresh,[mean,mean,mean])
    const bandage=s.make('bandage')
    h.pack.bag[3]=bandage;h.pack.bag[4]=s.make('bandage')
    click(s,'bag:4')
    select('heal');arrive(s)
    assert.equal(h.hp,40+P.heal)
    assert.equal(h.pack.bag[3]?.uid,bandage.uid)
    assert(!portion())
    validateSave(s.w,s.w.branch,true)
  }
})
check('14 · all five reject a reserved item, preserve an interrupted box meal and return overflow only once',()=>{
  for(const id of people){
    const s=start(id),h=s.player
    Object.assign(h,pos(box))
    s.camp.bag[0]=s.make('soup',2);h.food=30
    const lockOwner='test-lock'
    s.w.locks.push({id:'camp:soup',owner:lockOwner,order:0,n:2,changed:s.t,renewed:s.t,until:s.t+80})
    const initial=JSON.stringify(s.camp.bag)
    click(s,'box:0',none,2,true)
    assert.equal(JSON.stringify(s.camp.bag),initial)
    assert(!h.action&&!h.pack.cursor)
    s.w.locks=s.w.locks.filter(q=>q.owner!==lockOwner)
    click(s,'box:0',none,2,true)
    const meal=project(s).me.pack.cursor!
    assert.equal(meal.n,1);assert.equal(s.camp.bag[0]?.n,1)
    assert.equal(project(s).me.action?.kind,'eat')
    send(s,{k:'cancel'})
    assert.equal(project(s).me.pack.cursor?.uid,meal.uid)
    h.pack.bag=h.pack.bag.map(()=>s.make('cord',1))
    const m:TileAction={k:'tile',area:'bag',idx:0,op:'return',selfRev:h.pack.rev,cursor:meal.uid}
    send(s,m);send(s,m)
    assert(!project(s).me.pack.cursor)
    assert.equal(s.w.ground.filter(q=>q.stack.uid===meal.uid).length,1)
    assert.equal(s.camp.bag[0]?.n,1)
    assert.equal(amount(h.pack.bag,'cord'),15)
    validateSave(s.w,s.w.branch,true)
  }
})
check('15 · continuous crafting ignores an older frame and a same-tick receipt',()=>{
  const s=start()
  s.player.pack.bag[0]=s.make('rush',4)
  for(const seq of [1,2]){
    const before=project(s)
    tick(s)
    const delayed=project(s)
    assert.equal(delayed.seq,seq-1)
    assert(!processedInput(before,delayed,seq))
    assert(enqueue(s,seq,{k:'craft',id:'cord'}))
    assert(!processedInput(delayed,project(s),seq))
    tick(s)
    const running=project(s)
    assert(processedInput(delayed,running,seq))
    assert.equal(running.me.action?.kind,'craft')
    arrive(s)
    assert.equal(amount(s.player.pack.bag,'cord'),seq)
  }
  assert.equal(amount(s.player.pack.bag,'rush'),0)
})
console.log('CONTROL SUITE',passed,'passed,',failures,'failed')
if(failures)process.exitCode=1
