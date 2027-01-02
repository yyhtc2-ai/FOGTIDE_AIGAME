/** Acceptance cases from CODEX_ITEM_SYSTEMS §11 adapted to the coast's items and keyed save format. */
import assert from 'node:assert/strict'
import {C,HZ,at,pos,box,refunds,type Input,type Item,type Stack} from '../packages/contracts'
import {newWorld,shoreStock,type Session} from '../packages/core/world'
import {advance,enqueue,tick} from '../packages/core/simulation'
import {project} from '../packages/core/project'
import {blank,amount,empty,invariant,overflow,tryMove,transfer,stack,age,weight,compactSpoiled,room} from '../packages/core/items'
import {beginCraft,craftCheck,commitBuild,spaced,prepareSite,sites} from '../packages/core/crafting'
import {qualifies,planCost,costs,lifeAfterCost} from '../packages/core/materials'
import {startHarvest,salvage} from '../packages/core/work'
import {cook,accessBox,kettleId,simmer} from '../packages/core/kitchen'
import {rollLoot} from '../packages/core/loot'
import {Saves,recover,validateSave} from '../packages/core/saves'
import {die} from '../packages/core/life'
import {rng} from '../packages/core/terrain'
import {tileAction} from '../packages/core/tiles'

let passed=0,failed=0
function test(label:string,fn:()=>void){
  try{fn();passed++;console.log('PASS',label)}
  catch(e){console.error('FAIL',label,(e as Error).stack?.slice(0,650));failed++}
}
function start(){
  const s=newWorld({size:'small',seed:'FOG-01',soloActor:'keeper',tutorial:false},'items-test')
  for(const b of s.w.beasts)b.active=false
  const h=s.player
  h.pack=blank();h.pack.gear.back=s.make('frame')
  Object.assign(h,box)
  return s
}
function send(s:Session,m:Input){
  assert(enqueue(s,s.acknowledged+1,m))
  tick(s)
  assert(invariant(s.player))
}
function finish(s:Session){
  assert(s.player.action,'missing action '+s.w.chat.at(-1)?.text)
  advance(s,s.player.action.end-s.t+1)
  assert(!s.player.action&&invariant(s.player))
}
const check=(s:Session)=>validateSave(s.w,s.w.branch,true)
function restore(s:Session){
  check(s)
  const loaded=recover(JSON.parse(JSON.stringify(s.w)))
  loaded.paused=false
  return loaded
}
function bench(s:Session){s.w.structures.push({...at(-1,1),kind:'bench',key:'table'})}
function click(s:Session,i:number,ctrl=true){
  const p=s.player.pack
  send(s,{k:'tile',area:'bag',op:'move',idx:i,ctrl,selfRev:p.rev,uid:p.bag[i]?.uid,cursor:p.cursor?.uid})
}
function take(s:Session,item:Stack){
  s.dropped(s.player,item)
  const key=s.w.ground.at(-1)!.key
  send(s,{k:'use',verb:'take',key})
  if(s.player.action)finish(s)
}
test('01 / half, one and invalid split',()=>{
  const s=start(),h=s.player
  h.pack.bag[0]=s.make('twig',5)
  click(s,0);assert.deepEqual([h.pack.bag[0]?.n,h.pack.cursor?.n],[3,2])
  click(s,0);assert.deepEqual([h.pack.bag[0]?.n,h.pack.cursor?.n],[4,1])
  const before=structuredClone(h.pack)
  for(const n of [0,-1,1.2,Infinity,9])assert.equal(tryMove(h.pack.bag,0,h.pack.bag[0].uid,n,[],()=>s.uid()).accepted,0)
  assert.deepEqual(h.pack,before)
})
test('02 / weighted age applies only to accepted units',()=>{
  const a=stack('clam',18,'a',0),b=stack('clam',5,'b',0)
  a.fresh!.fill(100);b.fresh!.fill(40)
  const from=[b],to=[a]
  const move=tryMove(from,0,b.uid,5,[{bag:to,owner:'tray'}],()=>assert.fail())
  assert.equal(move.reason,'PARTIAL')
  assert.deepEqual([a.n,a.fresh![0],b.n,b.fresh![0]],[20,94,3,40])
  assert.equal(a.fresh!.length,20);assert.equal(b.fresh!.length,3)
})
test('03 / tool breaks only on successful final contact, tree gives distinct loot',()=>{
  const s=start(),h=s.player,n=s.nodes.get('brush-home')!
  Object.assign(h,pos(n))
  h.pack.gear.mainHand=s.make('hatchet');h.pack.gear.mainHand.uses=1
  assert.equal(startHarvest(s,h,n),'');send(s,{k:'cancel'})
  assert.equal(h.pack.gear.mainHand.uses,1);assert.equal(s.w.ground.length,0)
  assert.equal(startHarvest(s,h,n),'');finish(s)
  assert.equal(h.pack.gear.mainHand,null);assert.equal(h.pack.dry,1)
  assert.equal(s.w.ground.find(d=>d.stack.id==='hardwood')?.stack.n,3)
  check(s)
})
test('04 / 100 seconds on ground, carried, refrigerated and cold',()=>{
  const s=start(),h=s.player
  h.pack.bag[0]=s.make('clam')
  s.dropped(h,s.make('clam'))
  const fridge={...pos(h),id:'ice',storage:'cooler' as const,name:'冰盐柜',rev:0,bag:empty(9),faction:h.side}
  s.w.crates.push(fridge)
  s.w.structures.push({...pos(h),kind:'cooler',key:'ice',built:h.side})
  fridge.bag[0]=s.make('clam')
  const first=fridge.bag[0].fresh![0]
  advance(s,100*HZ)
  assert.deepEqual([s.w.ground[0].stack,h.pack.bag[0],fridge.bag[0]].map(q=>(first-(q!.fresh![0]-s.t))/HZ),[150,100,50])
  const frozen=s.make('clam');age(frozen,s.t,100*HZ,1,true)
  assert.equal((frozen.fresh![0]-s.t)/HZ,C.items.clam.life+25)
  h.pack.bag[1]=s.make('twig')
  assert(transfer(h,fridge,'self',1,1,s.uid()));assert.equal(h.pack.bag[1].id,'twig');check(s)
})
test('05 / overflow partial stack before vacant main slot',()=>{
  const s=start(),h=s.player
  h.pack.gear.body=s.make('satchel')
  overflow(h.pack)![7]=s.make('twig',4)
  take(s,s.make('twig',3))
  assert.equal(overflow(h.pack)![7]?.n,7);assert(!h.pack.bag.some(Boolean))
  assert.equal(weight(h.pack),2850);check(s)
})
test('06 / full bag uses cursor then leaves different stack on ground',()=>{
  const s=start(),h=s.player
  h.pack.bag=h.pack.bag.map(()=>s.make('rush',10))
  take(s,s.make('cord',2))
  assert.equal(h.pack.cursor?.n,2)
  const other=s.make('resin',2);take(s,other)
  assert.equal(s.w.ground.length,1);assert.equal(s.w.ground[0].stack.uid,other.uid)
  assert.equal(h.pack.cursor?.id,'cord')
  assert(s.w.diary.some(v=>v.type==='inventoryfull'));check(s)
})
test('07 / displaced satchel retains ownership through pickup, death and load',()=>{
  const s=start(),h=s.player,old=s.make('satchel'),newer=s.make('satchel')
  h.pack.gear.body=old
  const item=s.make('clam',2);old.contents![3]=item
  take(s,newer)
  assert.equal(h.pack.gear.body?.uid,newer.uid)
  assert.equal(s.w.ground.find(d=>d.stack.uid===old.uid)?.stack.contents?.[3]?.uid,item.uid)
  overflow(h.pack)![0]=s.make('twig',3)
  die(s,h);die(s,h)
  const q=restore(s)
  assert.equal(q.w.ground.filter(d=>d.stack.uid===newer.uid).length,1)
  assert.equal(q.w.ground.find(d=>d.stack.uid===newer.uid)?.stack.contents?.[0]?.n,3)
})
test('08 / item taken before pickup contact is never duplicated',()=>{
  const s=start(),h=s.player
  s.dropped(h,s.make('rush',4))
  send(s,{k:'use',key:s.w.ground[0].key,verb:'take'})
  s.camp.bag[0]=s.w.ground.shift()!.stack;s.camp.rev++
  finish(s)
  assert.equal(amount(h.pack.bag,'rush'),0);assert.equal(amount(s.camp.bag,'rush'),4);check(s)
})
test('09 / exhausted plant cannot be picked twice',()=>{
  const s=start(),h=s.player,n=s.w.nodes.find(q=>q.item==='rush')!
  n.count=1;Object.assign(h,pos(n))
  assert.equal(startHarvest(s,h,n),'');finish(s)
  assert(startHarvest(s,h,n));assert.equal(amount(h.pack.bag,'rush'),1)
})
test('10 / fixed and independent rows, repeated rolls, fallback resets',()=>{
  const r=[.20,.70]
  const loot=rollLoot({fixed:[{id:'flake',n:3},{id:'copper'},{id:'ironSand'}],shared:[{id:'copper',chance:.25},{id:'ironSand',chance:.6}]},()=>r.shift()!)
  const count=(id:Item)=>loot.reduce((n,q)=>n+(q.id===id?q.n:0),0)
  assert.deepEqual([count('flake'),count('copper'),count('ironSand')],[3,2,1])
  const table={pool:{draws:2,items:[{id:'rush' as const,weight:1}]},chance:[{id:'salt' as const,chance:.5}],fallback:[{id:'twig' as const}]}
  for(const v of [.1,.9])assert.deepEqual(rollLoot(table,()=>v).map(a=>a.id),['rush','rush',v===.1?'salt':'twig'])
})
test('11 / only the open chest, then bag, extra and cursor; stable tie breaks',()=>{
  const s=start(),h=s.player
  h.pack.gear.body=s.make('satchel')
  s.camp.bag[0]=s.make('hardwood');s.camp.bag[8]=s.make('hardwood')
  h.pack.bag[1]=s.make('hardwood',5);h.pack.bag[4]=s.make('hardwood',2)
  overflow(h.pack)![1]=s.make('hardwood');h.pack.cursor=s.make('hardwood')
  const plan=()=>planCost(s,h,'plank',s.t)
  const picks=()=>plan().payment.picks.map(({owner,idx,n})=>[owner,idx,n])
  assert.deepEqual(picks(),[['bag',4,2],['bag',1,2]])
  send(s,{k:'access',key:'camp'})
  assert.deepEqual(picks(),[['camp',8,1],['camp',0,1],['bag',4,2]])
  assert.deepEqual(plan().counts,[11])
  send(s,{k:'access',key:''});assert.deepEqual(plan().counts,[9])
  h.pack.bag[1]=null
  assert.deepEqual(picks(),[['bag',4,2],['overflow',1,1],['cursor',0,1]])
  bench(s);assert.equal(beginCraft(s,h,'plank'),'');finish(s)
  assert(!h.pack.cursor);assert.equal(amount(h.pack.bag,'plank'),1);check(s)
})
test('12 / equipped tools do not count as crafting materials',()=>{
  const s=start(),p=s.player.pack
  p.gear.mainHand=s.make('hammer')
  assert.equal(amount(p.bag,'hammer'),0)
  assert.equal(amount(p.bag,'frame'),0)
  assert(!qualifies({wood:10},{lost:1}))
})
test('13 / interrupted research does not debit or teach; success persists',()=>{
  const s=start(),h=s.player
  h.pack.bag[0]=s.make('hardwood',8)
  assert(craftCheck(s,h,'plank',s.t).info.reason);bench(s)
  send(s,{k:'craft',id:'plank'});send(s,{k:'cancel'})
  assert.equal(amount(h.pack.bag,'hardwood'),8);assert(!h.learned)
  send(s,{k:'craft',id:'plank'});finish(s)
  assert.deepEqual(h.learned,['plank'])
  const q=restore(s);q.w.structures=q.w.structures.filter(a=>a.kind!=='bench')
  send(q,{k:'craft',id:'plank'});finish(q)
  assert.deepEqual(q.player.learned,['plank']);assert.equal(amount(q.player.pack.bag,'plank'),2)
})

function prepay(){
  const s=start(),h=s.player
  bench(s);h.pack.bag[0]=s.make('plank',3)
  send(s,{k:'prepare',id:'locker'})
  assert.equal(amount(h.pack.bag,'plank'),0)
  assert.equal(h.learned?.[0],'locker')
  assert.equal(s.w.prepared?.length,1)
  return s
}
test('14 / paid locker survives cancel and save, places away from station, spills contents once',()=>{
  const s=prepay()
  send(s,{k:'unplan'})
  const q=restore(s),h=q.player
  assert(!q.blueprint&&!q.openBox)
  q.w.structures=q.w.structures.filter(v=>v.kind!=='bench')
  send(q,{k:'prepare',id:'locker'})
  const preview=project(q).preview!
  assert(preview.tx&&preview.sites[0])
  const cmd={k:'place',id:'locker',rotation:2,tx:preview.tx,...preview.sites[0]} as const
  send(q,cmd);finish(q);send(q,cmd)
  assert.equal(q.w.prepared?.length,0)
  const boxes=q.w.crates.filter(v=>v.storage==='locker')
  assert.equal(boxes.length,1);assert.equal(boxes[0].bag.length,9)
  assert.equal(q.w.completed?.length,1)
  assert.equal(q.w.diary.filter(v=>v.type==='prepare').length,1)
  const b=boxes[0],item=q.make('hatchet');b.bag[5]=item
  Object.assign(h,pos(b))
  send(q,{k:'use',verb:'salvage',key:b.id});finish(q)
  assert.equal(q.w.ground.filter(v=>v.stack.uid===item.uid).length,1)
  assert.equal(amount(h.pack.bag,'plank'),2)
  assert(salvage(q,h,b.id,true));assert.equal(amount(h.pack.bag,'plank'),2);check(q)
})
test('15 / strict minimum spacing and occupancy changed while building',()=>{
  assert(!spaced(at(0,0),at(.99,0),1));assert(spaced(at(0,0),at(1,0),1));assert(spaced(box,box,0))
  const s=prepay(),preview=sites(s,'locker'),p=preview.sites[0]
  send(s,{k:'place',id:'locker',tx:preview.tx,rotation:0,...p})
  s.w.structures.push({...p,kind:'bed',key:'unexpected'})
  finish(s);assert.equal(s.w.prepared?.[0].tx,preview.tx)
  assert(!s.w.structures.some(v=>v.kind==='locker'))
})
test('16 / a lens requires a physical bench on every build; a drawing teaches exactly once',()=>{
  const s=start(),h=s.player
  bench(s)
  for(const [i,a] of C.recipes.lens.inputs.entries())h.pack.bag[i]=s.make(a.id as Item,a.n)
  send(s,{k:'craft',id:'lens'});finish(s)
  assert.equal(amount(h.pack.bag,'lens'),1);assert(!h.learned?.includes('lens'))
  s.w.structures=s.w.structures.filter(v=>v.kind!=='bench')
  assert(!craftCheck(s,h,'lens',s.t).info.prototype)
  for(let i=0;i<2;i++){
    h.pack.bag[6]=s.make('drawing')
    send(s,{k:'use',verb:'study',key:'',idx:6})
    assert.equal(amount(h.pack.bag,'drawing'),i)
  }
  assert.deepEqual(h.learned,['locker'])
})
test('17 / cost rounding and full or damaged salvage use separate bases',()=>{
  const input=[{id:'plank',n:1},{id:'plank',n:2}]
  assert.deepEqual(costs(input,.5),[{id:'plank',n:2}]);assert.equal(costs(input,.4)[0].n,1)
  assert.deepEqual([1,2,3,4,5].map(n=>costs([{id:'plank',n}],.5)[0].n),[1,1,2,2,3])
  assert.deepEqual(refunds({...box,key:'locker',kind:'locker',built:'camp'}),[{id:'plank',n:2}])
  assert.deepEqual(rollLoot({salvage:{id:'locker',remaining:.5}},()=>0),[{id:'plank',n:1}])
  const s=start();bench(s);s.player.ingredientMod=.5;s.player.pack.bag[0]=s.make('plank',2)
  assert.equal(prepareSite(s,'locker'),'');assert.equal(amount(s.player.pack.bag,'plank'),0)
})
test('18 / four single slots, freshness, sealed save, deterministic serving and full bag retry',()=>{
  const s=start(),h=s.player,pot=s.w.structures.find(q=>q.kind==='pot')!,key=kettleId(pot.key)
  Object.assign(h,pos(pot));s.w.fuel=60*HZ
  assert.equal(accessBox(s,key),'')
  const b=s.w.crates.find(v=>v.id===key)!
  h.pack.bag[0]=s.make('clam',5);h.pack.bag[0].fresh!.fill(.6*C.items.clam.life*HZ)
  assert.equal(transfer(h,b,'self',0,5,s.uid()),'')
  assert.equal(b.bag[0]?.n,1);assert.equal(h.pack.bag[0]?.n,4)
  assert(cook(s,h,key,false))
  b.bag[1]=s.make('tideleaf');b.bag[2]=s.make('salt');b.bag[3]=s.make('berry')
  assert.equal(planCost(s,h,'soup',s.t,pot).counts[0],0)
  assert.equal(cook(s,h,key,false),'')
  assert(!b.bag.some(Boolean)&&!s.openBox)
  assert.equal(pot.batch?.product,'chowder');assert.equal(pot.batch?.ratio,.8)
  assert(accessBox(s,key));assert(cook(s,h,key,true))
  advance(s,2*HZ)
  const q=restore(s),who=q.player,k=q.w.structures.find(a=>a.key===pot.key)!
  assert.deepEqual(k.batch,pot.batch)
  advance(q,k.batch!.ready-q.t)
  who.pack.bag=who.pack.bag.map(()=>q.make('rush'))
  assert(cook(q,who,key,true));assert(k.batch)
  who.pack.bag[0]=null;assert.equal(cook(q,who,key,true),'')
  const dish=who.pack.bag.find(a=>a?.id==='chowder')!
  assert.equal(dish.fresh![0]-q.t,Math.round(.8*C.items.chowder.life*HZ))
  assert(cook(q,who,key,true));assert.equal(amount(who.pack.bag,'chowder'),1)
  assert.equal(simmer([q.make('salt'),q.make('salt'),q.make('salt'),q.make('salt')],q.t,()=>0).product,'mash')
  check(q)
})
test('19 / optional life cost floor (isolated rule, not enabled on the coast)',()=>{
  assert.equal(lifeAfterCost(20,20),1);assert.equal(lifeAfterCost(19,20),undefined)
  assert.equal(lifeAfterCost(19.1,20),1);assert.equal(lifeAfterCost(30,20),10)
})
test('20 / reject closed drawer and replaced instance even when total count is unchanged',()=>{
  for(const mode of ['close','swap','revision','load']){
    const s=start(),h=s.player
    s.camp.bag[0]=s.make('rush',2);h.pack.bag[2]=s.make('rush',2)
    send(s,{k:'access',key:'camp'});send(s,{k:'craft',id:'cord'})
    assert.equal(h.action?.payment?.picks[0].owner,'camp')
    if(mode==='close')send(s,{k:'access',key:''})
    if(mode==='swap')s.camp.bag[0]=s.make('rush',2)
    if(mode==='revision')s.camp.rev++
    const q=mode==='load'?restore(s):s
    finish(q)
    assert.equal(amount(q.player.pack.bag,'cord'),0,mode)
    assert.equal(amount(q.camp.bag,'rush'),2);assert.equal(amount(q.player.pack.bag,'rush'),2)
  }
})
test('21 / injected spawn failure, retry and replay return the same id',()=>{
  const s=prepay(),preview=sites(s,'locker'),h=s.player
  send(s,{k:'place',id:'locker',tx:preview.tx,rotation:0,...preview.sites[0]})
  const j=h.action!
  assert(commitBuild(s,h,'locker',j).reason)
  assert.equal(s.w.prepared?.[0].tx,preview.tx)
  advance(s,j.end-s.t)
  assert(commitBuild(s,h,'locker',j,()=>{throw Error('fixture')}).reason)
  assert.equal(s.w.prepared?.[0].tx,preview.tx);assert(!s.w.completed)
  const first=commitBuild(s,h,'locker',j)
  assert(!first.reason&&first.key)
  assert.deepEqual(commitBuild(s,h,'locker',j),first)
  finish(s)
  assert.equal(s.w.structures.filter(q=>q.kind==='locker').length,1)
  const q=restore(s)
  assert.deepEqual(commitBuild(q,q.player,'locker',j),first)
  assert.equal(q.w.diary.filter(e=>e.type==='craft').length,1)
})
test('22 / partial pickup leaves four on the same ground entity',()=>{
  const s=start(),h=s.player
  h.pack.bag=h.pack.bag.map(()=>s.make('rush',10))
  h.pack.bag[3]=s.make('twig',9);h.pack.cursor=s.make('resin')
  const part=s.make('twig',5);take(s,part)
  assert.equal(h.pack.bag[3]?.n,10);assert.equal(s.w.ground[0].stack.n,4)
  assert.equal(s.w.ground[0].stack.uid,part.uid);check(s)
})
test('23 / duplicate ownership and recursive bag rejected; reject mismatched config and unversioned paid record',()=>{
  const s=start(),p=s.player.pack
  p.gear.body=s.make('satchel')
  overflow(p)![0]=s.make('twig')
  p.cursor=overflow(p)![0]!
  assert.throws(()=>check(s),/重复/)
  delete p.cursor
  overflow(p)![1]=s.make('satchel')
  assert.throws(()=>check(s));overflow(p)![1]=null
  const old={...s.w,config:'obsolete',prepared:['bed']}
  const page=()=>JSON.stringify({schema:old.schema,rev:1,checksum:'ok',branch:old.branch,tick:old.t,json:JSON.stringify(old)})
  const db=new Saves({read:(_,k)=>k==='a'?page():null,replace:()=>assert.fail(),latest:()=>old.branch,branches:()=>[old.branch],point:()=>assert.fail(),hash:()=>'ok'},true)
  assert.throws(()=>db.read(old.branch),/配置/)
  old.config=C.fingerprint
  assert.throws(()=>db.read(old.branch),/预制件/)
  assert.equal(old.prepared[0],'bed')
})
test('24 / 2,000 random transfers preserve quantity, identity, max stack, and destination',()=>{
  const s=start(),random=rng('items-24'),a=empty(6),b=empty(6)
  for(let i=0;i<5;i++)a[i]=s.make('twig',i+5)
  for(let k=0;k<2000;k++){
    const [from,to]=random()<.5?[a,b]:[b,a]
    const idx=Math.floor(random()*6),src=from[idx]
    if(!src)continue
    const n=1+Math.floor(random()*src.n),before=src.n
    const moved=tryMove(from,idx,src.uid,n,[{bag:to,owner:'dest'}],()=>s.uid())
    assert.equal(before,moved.accepted+moved.remainder)
    const all=a.concat(b).filter((q):q is Stack=>!!q)
    assert.equal(new Set(all.map(x=>x.uid)).size,all.length)
    assert.equal(amount(all,'twig'),35);assert(all.every(x=>x.n>0&&x.n<=10))
  }
})
test('25 / Shift fills available slots only, stale and closed drawers reject clicks',()=>{
  const s=start(),h=s.player,b=s.camp,source=s.make('twig',5)
  h.pack.bag[3]=source
  b.bag=b.bag.map(()=>s.make('rush',10));b.bag[0]=s.make('twig',9)
  const move=()=>tileAction(s,{k:'tile',area:'bag',op:'trade',idx:3,key:'camp',selfRev:h.pack.rev,uid:source.uid,rev:b.rev})
  assert(move());assert.equal(source.n,5)
  assert.equal(accessBox(s,'camp'),'')
  assert.equal(move(),'')
  assert.equal(b.bag[0]!.n,10);assert.equal(h.pack.bag[3]!.n,4);assert.equal(h.pack.bag[3]!.uid,source.uid)
  assert(move());assert.equal(h.pack.bag[3]!.n,4)
  h.pack.bag=h.pack.bag.map(()=>s.make('rush',10));h.pack.bag[3]=s.make('twig',9)
  const back=()=>tileAction(s,{k:'tile',area:'box',op:'trade',idx:0,key:'camp',selfRev:h.pack.rev,uid:b.bag[0]!.uid,rev:b.rev})
  assert.equal(back(),'');assert.equal(h.pack.bag[3]!.n,10);assert.equal(b.bag[0]!.n,9)
  accessBox(s,'');assert(back());assert.equal(b.bag[0]!.n,9)
  check(s)
})
test('26 / return prefers previous slot, including equipped satchel, without reaching a closed chest',()=>{
  const s=start(),h=s.player
  const back=()=>send(s,{k:'tile',area:'bag',op:'return',idx:0,selfRev:h.pack.rev,cursor:h.pack.cursor!.uid})
  h.pack.bag[7]=s.make('twig',2)
  click(s,7,false);back()
  assert(!h.pack.bag[0]);assert.equal(h.pack.bag[7]!.n,2)
  h.pack.gear.body=s.make('satchel')
  const item=s.make('rush',3);overflow(h.pack)![5]=item
  send(s,{k:'tile',area:'overflow',op:'move',idx:5,selfRev:h.pack.rev,uid:item.uid})
  back();assert(!h.pack.bag[0]);assert.equal(overflow(h.pack)![5]!.uid,item.uid);check(s)
})
test('27 / four trees to twelve hardwood, three planks, one paid locker and two refunded planks',()=>{
  const s=start(),h=s.player,n=s.nodes.get('brush-north')!
  h.pack.gear.mainHand=s.make('hatchet')
  Object.assign(h,pos(n))
  for(let i=0;i<4;i++){
    send(s,{k:'use',key:n.key,verb:'pluck'})
    finish(s)
    const wood=s.w.ground.find(a=>a.stack.id==='hardwood')!
    assert(wood&&s.near(h,wood))
    send(s,{k:'use',key:wood.key,verb:'take'});finish(s)
    assert.equal(amount(h.pack.bag,'hardwood'),(i+1)*3)
  }
  assert.equal(h.pack.dry,4)
  Object.assign(h,box);bench(s)
  for(let i=0;i<3;i++){
    send(s,{k:'craft',id:'plank'});finish(s)
    assert.equal(amount(h.pack.bag,'hardwood'),8-i*4);assert.equal(amount(h.pack.bag,'plank'),i+1)
  }
  send(s,{k:'prepare',id:'locker'})
  const tx=s.w.prepared?.[0].tx!
  assert(tx);send(s,{k:'unplan'});assert.equal(amount(h.pack.bag,'plank'),0)
  const q=restore(s)
  Object.assign(q.player,at(5,3))
  send(q,{k:'prepare',id:'locker'})
  const p=sites(q,'locker').sites.find(v=>q.near(q.player,v));assert(p)
  send(q,{k:'place',id:'locker',tx,rotation:4,...p});finish(q)
  const key='locker-'+tx
  assert.equal(q.w.structures.filter(a=>a.key===key).length,1)
  send(q,{k:'use',key,verb:'salvage'});finish(q)
  assert.equal(amount(q.player.pack.bag,'plank'),2)
  assert.deepEqual(q.player.learned,['plank','locker'])
  assert(!q.w.crates.some(b=>b.id===key));check(q)
})
test('28 / invalid torch placement preserves cursor UID, valid deployment burns that exact instance',()=>{
  const s=start(),h=s.player,a=s.make('tinder')
  h.pack.cursor=a
  const deploy=(x:number,z:number)=>send(s,{k:'point',verb:'put',key:'',uid:a.uid,x,z})
  deploy(box.x,box.z)
  assert.equal(h.pack.cursor?.uid,a.uid);assert.equal(s.w.ground.length,0)
  deploy(box.x,box.z+1)
  assert(!h.pack.cursor);assert.equal(s.w.ground[0]?.stack.uid,a.uid)
  assert(s.w.ground[0].stack.light)
  const b=s.make('tinder')
  h.pack.cursor=b
  send(s,{k:'point',verb:'put',key:'',uid:b.uid,x:box.x,z:box.z+1.1})
  assert.equal(h.pack.cursor?.uid,b.uid);assert.equal(s.w.ground.length,1)
  check(s)
})
test('29 / corrupt durability, nested gear, batch, technology and payment states fail closed',()=>{
  const s=start(),h=s.player,p=h.pack
  p.gear.mainHand=s.make('hatchet');p.gear.mainHand.uses=0
  assert.throws(()=>check(s));p.gear.mainHand=s.make('hatchet')
  p.gear.mainHand.contents=empty(8);assert.throws(()=>check(s));delete p.gear.mainHand.contents
  p.bag[1]=s.make('tinder');p.bag[1].fuel=-2
  assert.throws(()=>check(s));p.bag[1]=null
  h.learned=['lens'];assert.throws(()=>check(s));delete h.learned
  const pot=s.w.structures.find(v=>v.kind==='pot')!
  pot.batch={product:'chowder',ready:s.t+100,ratio:1.2}
  assert.throws(()=>check(s));delete pot.batch
  p.bag[0]=s.make('rush',2)
  send(s,{k:'craft',id:'cord'})
  check(s);h.action!.payment!.picks[0].n=-1
  assert.throws(()=>check(s))
})
test('30 / four-slot kettle resolves tied priorities by weight and forbids raw tools',()=>{
  const s=start(),parts=[s.make('tideleaf'),s.make('tideleaf'),s.make('berry'),s.make('fruit')]
  assert.equal(simmer(parts,0,()=>0).product,'soup')
  assert.equal(simmer(parts,0,()=>.99).product,'fruit')
  assert.throws(()=>simmer([s.make('hatchet'),...parts.slice(1)],0,()=>.5))
  const pot=s.w.structures.find(v=>v.kind==='pot')!,key=kettleId(pot.key)
  Object.assign(s.player,pos(pot));assert.equal(accessBox(s,key),'')
  s.player.pack.bag[0]=s.make('hatchet')
  const b=s.w.crates.find(q=>q.id===key)!
  assert(transfer(s.player,b,'self',0,1,s.uid()));assert(!b.bag.some(Boolean))
  assert.equal(s.player.pack.bag[0]?.id,'hatchet');check(s)
})
test('31 / autonomous cleanup frees three slots without deleting bait or changing a fresh piece',()=>{
  const s=start(),h=s.player,p=h.pack
  const spoiled=(id:'clam'|'soup',n=1)=>{
    const q=s.make(id,n);q.fresh!.fill(0);return q
  }
  const fresh=s.make('clam')
  p.bag=[spoiled('soup'),s.make('spear'),s.make('bandage'),spoiled('soup'),spoiled('soup'),s.make('twig',2),
    spoiled('clam'),spoiled('clam',2),s.make('flake'),fresh,...Array.from({length:5},()=>s.make('rush'))]
  const before=weight(p)
  assert.equal(room(p.bag,'clam'),19)
  const raw=p.bag.map(q=>q!.uid)
  advance(s,25)
  assert.deepEqual(p.bag.map(q=>q!.uid),raw,'manual input must retain every slot')
  send(s,{k:'control',enabled:true,policy:'guard'})
  advance(s,5)
  assert.equal(h.pack.bag.filter(q=>!q).length,3)
  assert.equal(h.pack.bag[0]!.n,3);assert.equal(h.pack.bag[6]!.n,3)
  assert.equal(h.pack.bag[9]!.uid,fresh.uid);assert.equal(amount(h.pack.bag,'clam',s.t),1)
  assert.equal(weight(h.pack),before);assert.equal(compactSpoiled(h.pack,s.t),0)
  assert.equal(s.w.diary.filter(q=>q.type==='merge').length,1);check(s)
})

test('32 / hand recipes, placement and equipment share one contact second',()=>{
  for(const [id,r] of Object.entries(C.recipes))if(id!=='bundle')assert.equal(r.seconds,1,id)
  const s=start(),h=s.player
  h.pack.bag[10]=s.make('flake',2);h.pack.bag[11]=s.make('twig',2);h.pack.dry=1
  send(s,{k:'craft',id:'hatchet'})
  assert.equal(h.action!.end-h.action!.start,HZ);assert.equal(Boolean(h.pack.gear.mainHand),false)
  finish(s)
  assert.equal(h.pack.gear.mainHand?.id,'hatchet')
  const held=h.pack.gear.mainHand!.uid
  send(s,{k:'craft',id:'hatchet'});finish(s)
  assert.equal(h.pack.gear.mainHand!.uid,held);assert.equal(amount(h.pack.bag,'hatchet'),1)
  assert.equal(h.pack.dry,1);assert.equal(h.pack.bag.length,15)
  h.pack.bag[11]=s.make('rush')
  send(s,{k:'use',verb:'drop',idx:11,key:h.id,n:1})
  assert.equal(h.pack.dry,1);assert.equal(s.w.ground.at(-1)?.stack.id,'rush')
  check(s)
})
test('33 / finished goods use cursor then ground, without consuming on hover',()=>{
  const s=start(),h=s.player
  h.pack.bag=h.pack.bag.map(()=>s.make('moss'))
  s.camp.bag[0]=s.make('rush',4);s.camp.bag[1]=s.make('moss',2)
  for(const delivery of ['cursor','ground']){
    send(s,{k:'access',key:'camp'})
    const before=structuredClone(h.pack)
    const id=delivery==='cursor'?'cord':'bandage'
    assert.equal(craftCheck(s,h,id,s.t+HZ).info.delivery,delivery)
    assert.deepEqual(before,h.pack)
    send(s,{k:'craft',id});finish(s)
    if(delivery==='cursor'){
      assert.equal(h.pack.cursor?.id,'cord')
      send(s,{k:'tile',area:'bag',idx:0,op:'move',selfRev:h.pack.rev,cursor:h.pack.cursor!.uid,uid:h.pack.bag[0]!.uid})
      assert.equal(h.pack.cursor?.id,'moss')
    }
  }
  assert.equal(amount(h.pack.bag,'cord'),1)
  assert.equal(s.w.ground.filter(d=>d.stack.id==='bandage').length,1)
  assert.equal(amount(s.camp.bag,'rush'),1);check(s)
})
test('34 / 30 independent coast starts have a dry gathering route and enough for the full starter set',()=>{
  for(const size of ['small','medium','large'] as const)for(let i=0;i<10;i++){
    const s=newWorld({size,seed:'KIT-'+i,soloActor:'keeper',tutorial:false},'shore-test')
    const have=new Map<string,number>()
    for(const n of s.w.nodes){
      if(n.trunk!==undefined||Math.hypot(n.x-s.player.x,n.z-s.player.z)>11)continue
      const path=s.land.highPath(s.player,n)
      if(path&&s.land.pathLength(s.player,path)<=12)have.set(n.item,(have.get(n.item)??0)+n.count)
    }
    for(const [id,n] of shoreStock)assert((have.get(id)??0)>=n,size+' '+i+' '+id)
    // No initial tools, starter items or random drops included in the budget.
    have.set('hardwood',(have.get('hardwood')??0)+3*(have.get('brush')??0))
    for(const id of ['hatchet','cord','bench','tinder','bandage','satchel','plank','plank','plank','locker','cord','spear','pot','bucket'] as const){
      for(const part of C.recipes[id].inputs){
        const rest=(have.get(part.id)??0)-part.n
        assert(rest>=0,id+' needs '+part.id);have.set(part.id,rest)
      }
      have.set(id,(have.get(id)??0)+C.recipes[id].amount)
    }
  }
})
test('35 / physical cargo stays separate from slot capacity, companions retain their weight limits',()=>{
  const s=start(),h=s.player
  for(let i=0;i<14;i++)h.pack.bag[i]=s.make('hardwood',10)
  h.pack.dry=6
  take(s,s.make('twig',2))
  assert.equal(h.pack.bag[14]?.id,'twig')
  assert(invariant(h));assert(!invariant({...h,slotCarry:undefined}))
  const q=restore(s)
  assert.equal(q.player.pack.dry,6);assert.equal(q.player.pack.bag[14]?.n,2)
})
console.log('ITEM SUITE',passed,'passed,',failed,'failed')
if(failed)process.exitCode=1
