import assert from 'node:assert/strict'
import {C,P,HZ,DAY,at,pos,dist,lamp,box,rope,keys,gearVerbs,recipes,policies,calendar,
  type Aim,type Position,type Human,type Item,type Input,type Verb,type Slot,type Job} from '../packages/contracts'
import type {Identity} from '../packages/contracts/roster'
import {newWorld,type Session} from '../packages/core/world'
import {actor,project} from '../packages/core/project'
import {atFrame,timing} from '../packages/contracts/motion'
import {advance,tick,enqueue,latchInput,legal} from '../packages/core/simulation'
import {amount,blank,cap,food,insert,invariant,lights,weight,woodRoom} from '../packages/core/items'
import {Tile} from '../packages/core/terrain'
import {damage} from '../packages/core/life'
import {validateSave} from '../packages/core/saves'
import {phase} from '../apps/view/rig'

type Use=Extract<Input,{k:'use'}>
const near=(n:number,want:number)=>assert.ok(Math.abs(n-want)<1e-7,n+' != '+want)
function place(h:Human,p:Position){Object.assign(h,pos(p))}
const inputs:Record<Input['k'],boolean>={move:true,walkTo:true,attack:true,stop:true,cancel:true,
  hold:true,craft:true,use:true,control:true,chat:false,seek:true,point:true,access:true,tile:true,prepare:true,place:true,unplan:true}
const social:Verb[]=['give','aid','rescue']
// Reserved protocol names with no player command in work.ts. A new verb must be classified here or exercised.
const reserved:Verb[]=['feed','bridge','chime','plant','empty','confirm']

/** Only these test worlds receive fixtures. Input, clocks and action completion use the shipping rules. */
export function exercise(who:Identity){
  const seen=new Set<Input['k']>(),verbs=new Set<Verb>()
  let sessions=0
  function fresh(kit=false){
    sessions++
    const s=newWorld({size:'small',seed:'FOG-01',tutorial:false,soloActor:who.id},'live-test')
    if(!kit){
      // Quiet, repeatable conditions and an empty pack for each destructive test.
      for(const b of s.w.beasts)b.active=false
      s.player.pack=blank()
      s.player.pack.gear.back=s.make('frame')
    }
    assert.equal(s.w.humans.length,1)
    return s
  }
  function send(s:Session,input:Input,steps=1){
    assert.ok(enqueue(s,s.acknowledged+1,input),who.name+' '+JSON.stringify(input))
    seen.add(input.k)
    if(input.k==='use')verbs.add(input.verb)
    advance(s,steps)
    assert.ok(invariant(s.player),'invalid pack '+JSON.stringify(input))
  }
  function use(s:Session,verb:Verb,key='',extra:Partial<Use>={}){
    send(s,{k:'use',verb,key,...extra})
  }
  function supply(s:Session,item:Item,n=1){
    assert.ok(insert(s.player.pack.bag,s.make(item,n)),item)
    return s.player.pack.bag.findIndex(v=>v?.id===item)
  }
  function finish(s:Session,kind:Job['kind'],seconds:number){
    const j=s.player.action
    assert.equal(j?.kind,kind,who.name+' '+kind+' '+s.w.chat.at(-1)?.text)
    assert.equal(j!.end-j!.start,seconds*HZ)
    advance(s,j!.end-s.t)
    assert.equal(s.player.action?.kind,kind)
    tick(s)
    assert.equal(s.player.action,null)
    assert.ok(invariant(s.player))
  }
  function pose(s:Session){return phase(actor(s,s.player),s.t,false).pose}
  {
    const s=fresh(true),h=s.player,before=structuredClone(s.w)
    for(const input of [{k:'chat' as const,text:'全体，去砍柴'},...social.map(verb=>({k:'use' as const,verb,key:h.id}))]){
      assert.equal(enqueue(s,1,input),false)
    }
    assert.equal(enqueue(s,1,{k:'move',x:1,z:1,sprint:false,actor:'keeper'}),false)
    assert.deepEqual(s.w,before)
    assert.equal(pose(s),'idle')
    for(const d of [at(1,0),at(-1,0),at(0,1),at(0,-1)]){
      const p=pos(h)
      send(s,{k:'move',...d,sprint:false},5)
      near(dist(h,p),2.65*5/HZ);assert.equal(pose(s),'walk')
    }
    const p=pos(h)
    send(s,{k:'move',...at(1,0),sprint:true},HZ)
    near(dist(h,p),4.3);near(h.stamina,100-P.sprint);assert.equal(pose(s),'run')
    near(h.food,P.startFood-P.ration*s.t/DAY)
    send(s,{k:'stop'})
    assert.equal(h.moving,false)
    advance(s,HZ*2);near(h.stamina,100)
    assert(!legal({k:'dash'}))
    const steps=project(s).actions.filter(e=>e.clip==='run'&&e.cue&&e.cue!=='kit')
    assert.deepEqual(steps.map(e=>e.frame),[4,11,19,27])
    send(s,{k:'walkTo',...p},HZ*4)
    assert.ok(dist(h,p)<.5,'path did not reach camp')
  }
  for(const policy of keys(policies)){
    const s=fresh(true)
    send(s,{k:'control',policy,enabled:true},HZ*2)
    assert.equal(s.w.auto,true);assert.equal(s.w.strategy,policy)
    assert.equal(latchInput(s,s.acknowledged+1,{k:'move',x:1,z:0,sprint:false}),true)
    assert.equal(s.w.auto,false);tick(s)
    assert.equal(s.byId.size,1);assert.equal(s.w.orders.length,0)
    validateSave(s.w,s.w.branch,true)
  }
  const strikes=[]
  for(const k of ['spear','hammer'] as const){
    const s=fresh(),h=s.player,w=C.weapons[k],b=s.w.beasts[0]
    h.pack.gear.mainHand=s.make(k)
    Object.assign(b,{x:h.x+.8,z:h.z,active:true,hp:100,recovering:9999})
    const command={k:'attack' as const,x:1,z:0}
    send(s,command)
    const j=h.action!
    assert.equal(j.kind,'strike');assert.equal(pose(s),'strike')
    assert.deepEqual([j.aim?.range,j.aim?.angle,j.end],[w.rangeM,w.angleDeg,w.windup*HZ])
    near(h.stamina,100-w.stamina)
    advance(s,j.end-s.t);assert.equal(b.hp,100)
    tick(s)
    assert.ok(h.impact);assert.equal(h.contact,j.end);assert.equal(b.hp,100-w.damage)
    assert.equal(h.recovery,j.end+w.recovery*HZ)
    if(w.durability)assert.equal(h.pack.gear.mainHand?.uses,w.durability-1)
    send(s,command);assert.equal(h.action,null)
    advance(s,h.recovery-s.t)
    send(s,{...command,x:-1},w.windup*HZ+1)
    assert.equal(h.impact,false);assert.equal(b.hp,100-w.damage)
    if(w.durability)assert.equal(h.pack.gear.mainHand?.uses,w.durability-1)
    strikes.push({id:k,damage:100-b.hp,windup:j.end/HZ,recovery:w.recovery})
  }
  {
    const s=fresh(),h=s.player
    h.pack.gear.mainHand=s.make('hatchet')
    send(s,{k:'attack',x:1,z:0})
    assert.equal(h.action,null);near(h.stamina,100)
    h.pack.gear.mainHand=null
    send(s,{k:'attack',x:1,z:0});assert.equal(h.action,null);near(h.stamina,100)
    h.stamina=0;h.pack.gear.mainHand=s.make('spear')
    send(s,{k:'attack',x:1,z:0});assert.equal(h.action,null)
  }
  for(const k of keys(C.wear)){
    const s=fresh(),h=s.player,slot=C.wear[k].slot as Slot
    h.pack=blank()
    const idx=supply(s,k),id=h.pack.bag[idx]!.uid
    use(s,'equip','',{idx})
    assert.equal(h.pack.gear[slot]?.uid,id)
    assert.equal(actor(s,h).gear[slot],k)
    use(s,'unequip','',{slot})
    assert.equal(h.pack.gear[slot],null)
    assert.equal(h.pack.bag[0]?.uid,id)
  }
  {
    const s=fresh(),h=s.player
    use(s,'equip','',{idx:supply(s,'tinder')})
    assert.ok(lights(h.pack).torch)
    assert.equal(h.pack.gear.offHand?.fuel,HZ*P.tinderSec-1)
    use(s,'equip','',{idx:supply(s,'hammer')})
    assert.equal(h.pack.gear.offHand,null);assert.equal(lights(h.pack).torch,false)
    use(s,'equip','',{idx:0});assert.equal(h.pack.gear.offHand,null)
    use(s,'put','',{idx:0})
    assert.ok(s.w.ground[0].stack.light);assert.ok(s.lit(h))
    use(s,'equip','',{idx:supply(s,'lantern')})
    supply(s,'resin');use(s,'refuel')
    assert.ok(lights(h.pack).oil)
    const fuel=P.lanternSec*HZ-1
    assert.equal(h.pack.gear.waist?.fuel,fuel)
    use(s,'toggle');assert.equal(lights(h.pack).oil,false)
    advance(s,HZ);assert.equal(h.pack.gear.waist?.fuel,fuel)
    use(s,'toggle');advance(s,fuel-1)
    assert.equal(h.pack.gear.waist?.fuel,0);assert.equal(lights(h.pack).oil,false)
    assert.ok(!s.w.ground.some(d=>d.stack.id==='tinder'))
    assert.ok(s.w.ground.some(d=>d.stack.id==='downFeather'))
  }
  {
    const s=fresh(),h=s.player
    place(h,box)
    const idx=supply(s,'twig',2)
    use(s,'use','camp');assert.equal(s.opened,'camp');s.opened=undefined
    use(s,'swap','',{idx,to:9});assert.equal(h.pack.bag[9]?.n,2)
    use(s,'stow','camp',{idx:9,n:2});assert.equal(amount(s.camp.bag,'twig'),2)
    use(s,'withdraw','camp',{idx:0,n:1,rev:s.camp.rev});assert.equal(amount(h.pack.bag,'twig'),1)
    use(s,'drop','',{idx:0});assert.equal(amount(h.pack.bag,'twig'),0)
    const key=s.w.ground[0].key
    use(s,'take',key);assert.equal(amount(h.pack.bag,'twig'),0);finish(s,'take',atFrame(timing.take.contact)/HZ);assert.equal(amount(h.pack.bag,'twig'),1)
    assert.equal(s.w.ground.length,0)
    use(s,'bait','',{idx:supply(s,'lure')});assert.equal(s.w.bait[0].until,s.t-1+6*HZ)
    const tent=s.w.structures.find(q=>q.kind==='tent')!
    place(h,tent);use(s,'rest',tent.key);assert.match(s.w.chat.at(-1)!.text,/遮风/)
  }
  for(const k of keys(food)){
    const s=fresh(),h=s.player
    h.food=30;use(s,'eat','',{idx:supply(s,k)})
    near(h.food,30);finish(s,'eat',atFrame(k==='stew'?timing.meal.contact:timing.eat.contact)/HZ)
    near(h.food,30+food[k]!-P.ration/DAY)
    h.hp=50;supply(s,'bandage');use(s,'heal');assert.equal(h.hp,50);finish(s,'heal',atFrame(24)/HZ);assert.equal(h.hp,50+P.heal)
    assert.equal(amount(h.pack.bag,'bandage'),0)
  }
  {
    const s=fresh(),h=s.player,n=s.nodes.get('brush-home')!
    place(h,n);h.pack.gear.mainHand=s.make('hatchet')
    use(s,'pluck',n.key)
    advance(s,20)
    const events=project(s).actions
    assert.deepEqual(events.filter(e=>e.cue==='chop').map(e=>e.frame),[15,29])
    assert.equal(events.filter(e=>e.kind==='repeat')[0]?.frame,24)
    send(s,{k:'cancel'});assert.equal(n.count,2);assert.equal(h.pack.dry,0)
    n.count=0
    use(s,'dig',n.key);finish(s,'dig',atFrame(timing.dig.pre+timing.dig.contact)/HZ)
    assert.equal(n.planted,false);assert.equal(h.pack.dry,1)
  }
  const chop=Math.ceil(400/C.people[who.base].fitness)
  {
    const s=fresh(),h=s.player,n=s.nodes.get('brush-home')!
    place(h,n);h.pack.gear.mainHand=s.make('hatchet')
    send(s,{k:'hold',value:true});use(s,'pluck',n.key)
    assert.equal(pose(s),'fell');send(s,{k:'hold',value:false})
    send(s,{k:'cancel'});assert.equal(h.action,null);assert.equal(n.count,2)
    use(s,'pluck',n.key);finish(s,'harvest',chop)
    assert.equal(h.pack.dry,1);assert.equal(h.pack.gear.mainHand?.uses,P.axeUses-1)
    use(s,'pluck',n.key,{n:2});finish(s,'harvest',chop)
    assert.equal(n.planted,false);assert.equal(h.pack.dry,3)
    supply(s,'twig');use(s,'sow',n.key);assert.equal(n.planted,true)
    send(s,{k:'move',x:1,z:0,sprint:false});assert.equal(pose(s),'walk')
    send(s,{k:'stop'});use(s,'unequip','',{slot:'back'});assert.ok(h.pack.gear.back)
    place(h,box);use(s,'stow','camp',{idx:15,n:1})
    place(h,lamp);use(s,'fuel','lamp',{n:1,source:'box'})
    assert.equal(s.w.fuel,P.fuelSec*HZ-1)
    use(s,'fuel','lamp',{n:2,source:'self'});assert.equal(s.w.fuel,P.fuelSec*HZ*3-2)
    assert.equal(h.pack.dry,0)
    h.pack.dry=P.frameCap
    assert.equal(woodRoom(h),0);assert.ok(invariant(h))
  }

  {
    const s=fresh(),h=s.player,well=s.nodes.get('well')!,pot=s.w.structures.find(q=>q.kind==='pot')!
    place(h,well);h.pack.gear.mainHand=s.make('bucket')
    const before=weight(h.pack)
    use(s,'pluck',well.key);finish(s,'harvest',2)
    assert.equal(weight(h.pack),before+1000);assert.ok(actor(s,h).full)
    use(s,'unequip','',{slot:'mainHand'});assert.ok(h.pack.gear.mainHand?.water)
    use(s,'pour');assert.equal(weight(h.pack),before)
    use(s,'pluck',well.key);finish(s,'harvest',2)
    place(h,pot);use(s,'water',pot.key)
    assert.equal(weight(h.pack),before);assert.ok(pot.water);assert.equal(h.pack.gear.mainHand?.id,'bucket')
  }
  for(const key of ['rope','light1']){
    const s=fresh(),h=s.player
    s.w.ropeHits=1
    const beacon=s.w.structures.find(q=>q.key==='light1')!
    place(h,key==='rope'?rope:beacon)
    const item=key==='rope'?'cord':'lens'
    supply(s,item);use(s,'repair',key);finish(s,'repair',3)
    assert.equal(amount(h.pack.bag,item),0)
    assert.ok(key==='rope'?s.w.ropeHits===0:beacon.fixed)
  }
  for(const id of recipes){
    if(id==='bundle')continue // The axe action above is the sole route for this recipe.
    const s=fresh(),h=s.player,r=C.recipes[id]
    place(h,at(-2,1));s.w.fuel=60*HZ
    if(r.station==='石臼锅')place(h,s.w.structures.find(q=>q.kind==='pot')!)
    if(r.station==='铆钉台'){
      if(id==='bridge')place(h,at(0,-3.1))
      s.w.structures.push({...pos(h),key:'bench-test',kind:'bench'})
    }
    for(const it of r.inputs){
      if(it.id==='water'){h.pack.gear.mainHand=s.make('bucket');h.pack.gear.mainHand.water=true}
      else supply(s,it.id as Item,it.n)
    }
    const before=structuredClone(h.pack)
    send(s,{k:'craft',id})
    if(id==='cord'){
      send(s,{k:'cancel'});assert.deepEqual(h.pack,before)
      send(s,{k:'craft',id})
    }
    assert.deepEqual(h.pack,before)
    const site=h.action?.location
    finish(s,'craft',r.seconds)
    for(const it of r.inputs){
      if(it.id==='water')assert.equal(h.pack.gear.mainHand?.water,false)
      else assert.equal(amount(h.pack.bag,it.id as Item),0,JSON.stringify({id,site,t:s.t,p:pos(h),input:it,msg:s.w.chat.at(-1)}))
    }
    if(!site){assert.equal(amount(h.pack.bag,id)+Object.values(h.pack.gear).filter(x=>x?.id===id).length-Object.values(before.gear).filter(x=>x?.id===id).length,r.amount,id);continue}
    const built=s.w.structures.at(-1)!
    assert.equal(built.kind,id)
    place(h,built)
    if(id==='rack'){
      h.pack.wet=1
      use(s,'hang',built.key);assert.equal(h.pack.wet,0)
      assert.equal(built.dry?.[0],60*HZ-1)
      advance(s,60*HZ-1);use(s,'collect',built.key,{idx:0})
      assert.equal(h.pack.dry,1)
    }
    if(id!=='bridge'){
      use(s,'salvage',built.key);finish(s,'salvage',2)
      assert.ok(!s.w.structures.includes(built))
      for(const it of r.inputs)assert.equal(amount(h.pack.bag,it.id as Item),Math.ceil(it.n/2))
    }else assert.ok(s.land.extra.has(s.land.index(site.x,site.z)))
  }
  {
    const s=fresh(),h=s.player
    h.food=0;h.stamina=30;h.cold=P.coldTrigger;h.wet=true
    advance(s,P.damagePeriod*HZ)
    near(h.stamina,30+(P.damagePeriod-P.restWait)*P.regen/2)
    near(h.cold,P.coldTrigger+P.damagePeriod*P.wet)
    const hp=h.hp;tick(s)
    assert.equal(h.hp,hp-P.starveDmg-P.frostDmg)
    assert.equal(h.hit,P.damagePeriod*HZ)
    supply(s,'rush',2);send(s,{k:'craft',id:'cord'})
    damage(s,h,1,'受伤')
    assert.equal(h.action,null);assert.equal(amount(h.pack.bag,'rush'),2)
  }
  {
    const s=fresh(),h=s.player
    h.pack.gear.body=s.make('coat');h.wet=true
    advance(s,HZ);near(h.cold,P.wet/2)
    s.w.t=calendar(0).night;s.clock=calendar(s.t)
    advance(s,P.darkFirst)
    assert.equal(h.warnedFor,s.t);assert.equal(h.hp,who.hp);near(h.mist,P.darkFirst/HZ*P.mistRise)
    tick(s);assert.equal(h.hp,Math.max(0,who.hp-P.darkDamage));assert.equal(h.harm,'潮噬')
    const hits=Math.ceil(who.hp/P.darkDamage)
    advance(s,(hits-1)*P.darkPeriod)
    assert.ok(h.down!==null);assert.equal(s.w.diedAt,null)
    advance(s,P.darkPeriod);assert.ok(h.dead)
    validateSave(s.w,s.w.branch,true)
  }
  const resources=[...new Set(fresh().w.nodes.map(n=>n.item))]
  for(const item of resources){
    // Wood and water also have multi-step checks above. Other nodes must work through the same E command.
    if(item==='brush'||item==='water')continue
    const s=fresh(),h=s.player,n=s.w.nodes.find(n=>n.item===item)!
    const count=n.count
    place(h,n)
    if(s.inCave(h)){h.pack.gear.offHand=s.make('tinder');h.pack.gear.offHand.light=true}
    use(s,'pluck',n.key)
    const seconds=['ironSand','clay','sulfur'].includes(item)?6:item==='hardwood'?Math.ceil(260/h.fitness):
      item==='tideleaf'?2:item==='clam'?3:item==='lensShard'?2.5:1
    finish(s,'harvest',seconds)
    assert.equal(n.count,count-1);assert.equal(amount(h.pack.bag,item),1,item)
  }
  for(const kind of keys(C.enemies)){
    const s=fresh(),h=s.player,b=s.w.beasts.find(a=>a.kind===kind)!,def=C.enemies[kind]
    // Place a locked enemy attack in range. The live tick resolves damage, stagger and recovery.
    place(h,at(0,0))
    if(kind==='finEel')place(h,s.land.nearest(h,false,30,p=>s.land.get(p.x,p.z)===Tile.Ford)!)
    b.active=true;b.target=h.id;b.x=h.x-.24;b.z=h.z
    const end=Math.round(HZ*def.windup)
    b.wind={p:pos(b),d:at(1,0),at:end,range:def.reachM,angle:def.angleDeg??0,width:def.widthM??0,shape:def.shape as Aim['shape']}
    advance(s,end)
    assert.equal(h.hp,who.hp)
    tick(s)
    assert.equal(h.hp,who.hp-def.damage,kind);assert.equal(h.harm,def.name)
    assert.equal(b.recovering,end+Math.round(HZ*def.recovery))
    if(kind==='rootVine'){
      assert.equal(h.rootedUntil,end+12);send(s,{k:'move',x:1,z:0,sprint:true},3);assert.equal(h.running,false)
    }
  }
  {
    const s=fresh(),h=s.player
    place(h,s.land.nearest(h,false,30,p=>s.land.get(p.x,p.z)===Tile.Ford)!)
    supply(s,'twig');h.pack.dry=1;s.w.t=s.clock.flood
    tick(s)
    assert.equal(h.hp,who.hp-10);assert.equal(h.pack.dry,0);assert.ok(s.land.ok(h.x,h.z,true))
    assert.equal(s.w.ground[0].stack.id,'bundle')
  }
  {
    const s=fresh(),h=s.player
    s.w.t=7*DAY+Math.floor(C.seasons[1].day/2)*HZ
    advance(s,45*HZ);assert.ok(h.hot)
    place(h,s.w.structures.find(p=>p.kind==='tent')!)
    advance(s,5*HZ);assert.equal(h.hot,false)
    place(h,at(0,0));s.w.t=14*DAY;h.pack.dry=1
    advance(s,20*HZ);assert.ok(h.wet);assert.equal(h.pack.wet,1)
    s.w.t=21*DAY;s.w.fuel=12*HZ;advance(s,10*HZ)
    assert.equal(h.wet,false);assert.equal(h.cold,0)
    s.w.fuel=0;advance(s,HZ);near(h.cold,P.frost)
  }
  {
    // Every actor uses the same mouse, keyboard, cursor and construction protocols.
    const s=fresh(),h=s.player
    place(h,at(-2,1))
    const i=supply(s,'rush',7)
    send(s,{k:'tile',area:'bag',idx:i,op:'move',ctrl:true,selfRev:h.pack.rev,uid:h.pack.bag[i]!.uid})
    assert.equal(h.pack.cursor?.n,3)
    send(s,{k:'point',verb:'drop',key:'',...pos(h),uid:h.pack.cursor!.uid,one:true})
    assert.equal(h.pack.cursor?.n,2);assert.equal(s.w.ground[0].stack.n,1)
    send(s,{k:'tile',area:'bag',idx:0,op:'return',selfRev:h.pack.rev,cursor:h.pack.cursor!.uid})
    send(s,{k:'seek',mode:'action'})
    assert.equal(h.action?.kind,'take');advance(s,HZ)
    assert.equal(amount(h.pack.bag,'rush'),7)
    supply(s,'cord')
    send(s,{k:'prepare',id:'bed'})
    send(s,{k:'unplan'})
    assert.deepEqual(s.w.prepared?.map(q=>q.id),['bed'])
    send(s,{k:'prepare',id:'bed'})
    const target=project(s).preview!.sites[0]
    assert(target)
    send(s,{k:'place',id:'bed',rotation:2,...target})
    finish(s,'craft',C.recipes.bed.seconds)
    assert.equal(s.w.structures.at(-1)?.rotation,2);assert.equal(amount(h.pack.bag,'rush'),3)
    assert.deepEqual(s.w.prepared,[])
    validateSave(s.w,s.w.branch,true)
  }
  {
    const s=fresh(),h=s.player,station=s.w.structures.find(q=>q.kind==='pot')!
    place(h,station);s.w.fuel=30*HZ
    const key='kettle-'+station.key
    send(s,{k:'access',key})
    for(const item of ['clam','salt','tideleaf','tideleaf'] as const){
      const idx=supply(s,item)
      use(s,'stow',key,{idx,n:1})
    }
    use(s,'cook',key)
    assert.equal(station.batch?.product,'chowder')
    advance(s,9*HZ)
    use(s,'serve',key)
    assert.equal(amount(h.pack.bag,'chowder'),1)
    use(s,'study','',{idx:supply(s,'drawing')})
    assert.deepEqual(h.learned,['locker'])
    validateSave(s.w,s.w.branch,true)
  }
  assert.deepEqual([...seen].sort(),keys(inputs).filter(k=>inputs[k]).sort())
  assert.deepEqual([...verbs].sort(),gearVerbs.filter(k=>!social.includes(k)&&!reserved.includes(k)).sort())
  return {sessions,chop,strikes,resources,enemies:keys(C.enemies),inputs:[...seen],verbs:[...verbs],noTarget:social,recipes:recipes.length,gear:keys(C.wear).length}
}
