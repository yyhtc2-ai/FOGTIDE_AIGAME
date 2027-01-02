import assert from 'node:assert/strict'
import {registerEdges} from './edges'
import {C,P,HZ,DAY,calendar,origin,east,well,box,lamp,north,at,pos,dir,dist,dist2,keys,items,recipes,slots,type Input,type Human,type Position,type Item,type Size} from '../packages/contracts'
import {newWorld,Session,human,stopJob} from '../packages/core/world'
import {Land,Tile,generate} from '../packages/core/terrain'
import {tick,advance,enqueue,legal} from '../packages/core/simulation'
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
test('AT-01/15 first-night routes, dry land and single survivor',()=>{
  for(const size of keys(C.sizes)){
    const s=world(size)
    assert.equal(s.w.humans.length,1)
    assert.equal(s.w.humans.filter(a=>a.side==='camp').length,1)
    assert.equal(s.land.pathLength(origin,s.land.highPath(origin,north)!),18)
    assert.equal(s.land.pathLength(origin,s.land.path(origin,north,false)!),12)
    assert.equal(s.land.direct(origin,north,true),false)
    assert.equal(s.w.nodes.filter(n=>n.item==='lensShard').length,3)
    assert(s.w.humans.every(invariant))
    assert(s.w.humans[0].slotCarry)
  }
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
      tick(s);assert.equal(s.clock.day,day+1);assert.equal(s.clock.seq,1);assert.equal(s.w.signal,down?0:day)
    assert(!s.player.dead)
      const a=s.t;advance(s,5);assert.equal(s.t,a+5)
    }
  }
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
  const ok=p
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
  assert.equal(amount(p.pack.bag,'stew'),2)
  assert(invariant(ok)&&invariant(p))
})
test('AT-13/16 production: all 28 recipes use real material, tool and output paths in normal and debug',()=>{
  assert.equal(recipes.length,28)
  let runs=0
  for(const id of recipes)for(const index of [0,1]){
    const s=index?newWorld({size:'medium',seed:'FOG-01',tutorial:true,soloActor:'cen'},'kit-cen'):isolated(),r=C.recipes[id],h=s.player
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
registerEdges(test)
console.log('SUITE',ok,'passed,',failed,'failed in',Math.round(performance.now()-start),'ms')
if(failed)process.exitCode=1
