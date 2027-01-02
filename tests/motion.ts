import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {DAY,at,pos,calendar,dist,type Input} from '../packages/contracts'
import {atFrame,footFrame,toFrame,tossMotion} from '../packages/contracts/motion'
import {treeBlows,treeContact} from '../packages/contracts/felling'
import {newWorld,type Session} from '../packages/core/world'
import {advance,tick,manual,legal} from '../packages/core/simulation'
import {project,actor} from '../packages/core/project'
import {phase} from '../apps/view/rig'
import {damage,dayStart} from '../packages/core/life'
import {equip,insert,amount} from '../packages/core/items'
import {surface} from '../packages/core/actions'
import {Tile} from '../packages/core/terrain'
import {workSpot,treeStem} from '../packages/core/forest'
import {recover,Saves,validateSave,type SaveIO} from '../packages/core/saves'
import {renderCue,voiceRate,effects,sampleRate,type Effect} from '../apps/view/foley'
import bank from '../content/audio/action-materials.json'

const id='motion-qa'
function setup(){
  const s=newWorld({soloActor:'keeper',seed:'FOG-01',tutorial:true,size:'medium'},id)
  assert.equal(s.w.humans.length,1)
  for(const b of s.w.beasts)b.active=false
  s.w.fauna=[]
  return s
}
const nearest=(s:Session)=>s.w.nodes.find(n=>n.trunk!==undefined&&n.x===-7&&n.z===6)!
const events=(s:Session)=>s.activity.snapshot(s).filter(e=>e.actor===s.player.id)
const active=(s:Session)=>s.player.action
const useTree=(s:Session,k:string,idx=0)=>manual(s,{k:'use',verb:'pluck',key:k,idx})
const sprite=(s:Session)=>phase(actor(s,s.player),s.t-1,false)
const current=(s:Session)=>s.player.pack.gear.mainHand!
function startTree(wild=false,stem=0){
  const s=setup(),h=s.player,n=wild?nearest(s):s.nodes.get('brush-home')!
  const root=treeStem(n,stem)
  Object.assign(h,at(root.x-1,root.z+.05))
  s.visit()
  assert.equal(equip(h,0),'')
  useTree(s,n.key,stem)
  assert.equal(active(s)?.target,n.key)
  return {s,h,n,root,j:h.action!}
}
function attack(hammer=false){
  const s=setup(),h=s.player
  Object.assign(h,at(0,0))
  h.pack.gear.mainHand=s.make(hammer?'hammer':'spear')
  const b=s.w.beasts.find(q=>q.kind==='saltCrab')!
  Object.assign(b,{active:true,x:1.26,z:0,recovering:s.t+300,hp:60})
  const at0=s.t
  manual(s,{k:'attack',x:1,z:0})
  const j=active(s)!
  assert.equal(j?.locked,b.key)
  return {s,h,b,j,at0}
}
const count=(s:Session,cue:string)=>events(s).filter(e=>e.cue===cue).length
let passed=0,failed=0
function test(title:string,fn:()=>void){
  try{fn();console.log('PASS',title);passed++}catch(err){console.error('FAIL',title,err);failed++}
}

test('木材落点 15f / 24f / 29f，最后一击只提交一份产出与耐久',()=>{
  const {s,h,n,j}=startTree()
  tick(s)
  const original=active(s)
  useTree(s,n.key)
  assert.equal(active(s),original)
  advance(s,21)
  const seq=events(s)
  assert.deepEqual(seq.filter(e=>e.kind==='attempt').map(e=>e.frame),[15,29])
  assert.deepEqual(seq.filter(e=>e.kind==='repeat').map(e=>e.frame),[24])
  assert.deepEqual(seq.filter(e=>e.kind==='unlock').map(e=>e.frame),[19])
  assert.equal(new Set(seq.map(e=>e.instance)).size,1)
  assert(seq.every(e=>e.target===n.key))
  assert.equal(new Set(seq.map(e=>e.no)).size,seq.length)
  assert.equal(h.pack.dry,0);assert.equal(current(s).uses,24)
  const expected=treeBlows(j)
  for(let i=2;i<expected;i++){
    advance(s,treeContact(j,i)+1-s.t)
    assert.equal(sprite(s).f,4)
    assert.equal(sprite(s).pose,'fell')
  }
  assert.equal(j.blows,expected)
  assert.equal(count(s,'chop'),expected)
  assert.equal(count(s,'timber'),1)
  assert.equal(h.pack.dry,1);assert.equal(current(s).uses,23)
  assert.equal(n.count,n.cap-1)
  manual(s,{k:'cancel'});advance(s,20)
  assert.equal(h.pack.dry,1);assert.equal(current(s).uses,23)
  assert.equal(sprite(s).pose,'idle')
})
test('未持斧不能砍树，未持武器和采集工具不能近战，旧闪步输入失效',()=>{
  const s=setup(),h=s.player,n=nearest(s)
  Object.assign(h,at(n.x-1,n.z));s.visit()
  useTree(s,n.key)
  assert(!active(s))
  const stamina=h.stamina
  for(const item of [undefined,'hatchet','bucket','tinder'] as const){
    h.pack.gear.mainHand=item?s.make(item):null
    manual(s,{k:'attack',x:1,z:0})
    assert(!active(s));assert.equal(h.stamina,stamina)
    assert.notEqual(sprite(s).pose,'strike')
  }
  assert.equal(count(s,'strike'),0)
  assert(!legal({k:'dash',x:1,z:0}))
})
test('最后落点前撤销、目标失效、换工具或受击，无资源提交或后续音效',()=>{
  for(const mode of ['cancel','target','replace','hurt','move'] as const){
    const {s,h,n,j}=startTree(true)
    advance(s,j.end-j.start-1)
    const last=s.activity.seq,initial=n.count
    switch(mode){
      case 'cancel':s.input.push({k:'cancel'});break
      case 'target':s.nodes.delete(n.key);break
      case 'replace':h.pack.gear.mainHand=s.make('hatchet');break
      case 'hurt':damage(s,h,9,'回归');break
      case 'move':s.input.push({k:'move',x:-1,z:0,sprint:false});break
    }
    advance(s,18)
    assert(!active(s));assert.equal(h.pack.dry,0,mode);assert.equal(n.count,initial)
    assert.equal(current(s).uses,24)
    const tail=events(s).filter(e=>e.no>last&&e.instance===j.instance)
    assert.equal(tail.filter(e=>e.kind==='exit').length,1,mode)
    assert(!tail.some(e=>e.cue||e.result==='完成'),mode)
    assert(!s.land.clearings.has(n.trunk!))
  }
})
test('按住交互可续到下一棵，松开后不再自动续作',()=>{
  for(const hold of [true,false]){
    const s=setup(),h=s.player,n=s.nodes.get('brush-home')!
    Object.assign(h,at(n.x-.39,n.z+.25));s.visit()
    assert.equal(equip(h,0),'')
    manual(s,{k:'hold',value:true})
    useTree(s,n.key)
    advance(s,50)
    if(!hold)manual(s,{k:'hold',value:false})
    advance(s,203)
    assert.equal(h.pack.dry,hold?2:1)
    assert.equal(n.count,hold?0:1)
    assert.equal(current(s).uses,hold?22:23)
    assert(!active(s))
  }
})
test('点选地形树会走到树旁。倒下后场景、碰撞、地图与读档一致',()=>{
  const s=setup(),h=s.player,n=nearest(s)
  const q=workSpot(s.land,n,h,false)
  assert(q&&s.land.ok(q.x,q.z,false))
  assert(!s.land.ok(n.x,n.z,false));assert.equal(s.land.get(n.x,n.z),Tile.Tree)
  assert.equal(equip(h,0),'')
  const m:Input={k:'walkTo',...pos(n),resource:n.key}
  assert(legal(m));manual(s,m)
  assert(s.approach);assert(s.walk.length)
  for(let i=0;i<240&&!active(s);i++)tick(s)
  assert.equal(active(s)?.target,n.key)
  assert(dist(h,n)>0&&s.near(h,n))
  advance(s,130)
  assert.equal(n.count,0);assert.equal(h.pack.dry,1)
  assert(s.land.ok(n.x,n.z,true));assert(project(s).clearings.includes(n.trunk!))
  const w=structuredClone(s.w)
  validateSave(w,id,true)
  const resumed=recover(w)
  assert.equal(resumed.land.get(n.x,n.z),Tile.PineFloor)
  assert.equal(nearest(resumed).count,0)
  assert(resumed.land.ok(n.x,n.z,true))
  assert.equal(events(resumed).length,0)
})
test('同一林地可选第二棵，退出重进不交换倒木或旧落点',()=>{
  const {s,j,n}=startTree(false,1)
  advance(s,53)
  const hits=j.blows!
  assert(hits>1)
  const w=structuredClone(s.w)
  validateSave(w,id,true)
  const r=recover(w);r.paused=false
  assert.equal(r.player.action?.stem,1)
  advance(r,j.end-r.t+1)
  const x=r.nodes.get(n.key)!
  assert.equal(count(r,'chop'),treeBlows(j)-hits)
  assert.equal(count(r,'timber'),1)
  assert.equal(r.player.pack.dry,1)
  assert(!treeStem(x,0).fall&&treeStem(x,1).fall)
  assert.equal(x.count,1)
})
test('挖树桩、补栽与两晨再生。有人站在树根上时延迟复原',()=>{
  const {s,h,n}=startTree(true)
  advance(s,133)
  const wood=s.w.ground.find(q=>q.stack.id==='hardwood')
  assert(wood&&wood.stack.n===3&&s.near(h,wood))
  assert.notEqual(s.land.index(wood.x,wood.z),n.trunk)
  for(let i=0;i<2;i++){
    manual(s,{k:'use',key:n.key,verb:'dig'})
    advance(s,19)
    if(!i){
      assert.equal(sprite(s).pose,'dig');assert.equal(sprite(s).f,4)
      assert.equal(events(s).find(e=>e.cue==='dig')?.frame,26)
      assert.equal(events(s).find(e=>e.clip==='dig'&&e.kind==='attempt')?.frame,26)
    }
    assert.equal(h.pack.dry,2)
    assert.equal(n.planted,false)
  }
  assert(insert(h.pack.bag,s.make('twig')))
  manual(s,{k:'use',key:n.key,verb:'sow'})
  assert.equal(n.planted,true)
  assert.equal(n.next,s.clock.day+2)
  const dawn=(d:number)=>{s.w.t=(d-1)*DAY;s.clock=calendar(s.t);dayStart(s)}
  const due=n.next
  dawn(due-1);assert.equal(n.count,0)
  Object.assign(h,pos(n))
  dawn(due);assert.equal(n.count,0);assert(s.land.ok(n.x,n.z,true))
  Object.assign(h,at(n.x-1,n.z))
  dawn(due+1);assert.equal(n.count,1)
  assert(!s.land.ok(n.x,n.z,true));assert(!n.fall)
  assert(!project(s).clearings.includes(n.trunk!))
})


test('提交边界收到取消或移动，先退出再处理本帧，不能结算或发出命中',()=>{
  for(const m of [{k:'cancel'},{k:'move',x:-1,z:0,sprint:false}] as const){
    const {s,h,n,j}=startTree(true)
    advance(s,j.end-s.t)
    assert.equal(h.action,j)
    const last=s.activity.seq
    s.input.push(m);tick(s)
    assert(!active(s));assert.equal(h.pack.dry,0);assert.equal(n.count,1);assert.equal(current(s).uses,24)
    assert(!events(s).some(e=>e.no>last&&e.instance===j.instance&&e.cue))
    assert.equal(events(s).filter(e=>e.no>last&&e.kind==='exit').length,1)
    assert(!s.land.clearings.has(n.trunk!))
  }
})
test('从伐木中途存档续作，不重复已经结算的落斧',()=>{
  const {s,j}=startTree()
  advance(s,65)
  const w=structuredClone(s.w)
  validateSave(w,id,true)
  assert.equal(w.humans[0].action?.instance,j.instance)
  const r=recover(w);r.paused=false
  assert.equal(r.player.action?.blows,j.blows)
  tick(r);assert(!events(r).some(e=>e.frame<toFrame(65)))
  advance(r,j.end-r.t+1)
  assert.equal(r.player.pack.dry,1)
  assert.equal(count(r,'chop'),treeBlows(j)-j.blows!)
  assert.equal(count(r,'timber'),1)
})
test('拒绝缺失树木记录的存档，禁止在读档时补建资源',()=>{
  const s=setup(),w=structuredClone(s.w)
  const hash=(t:string)=>createHash('sha256').update(t).digest('hex')
  const raw=()=>{
    const json=JSON.stringify(w)
    return JSON.stringify({rev:1,schema:w.schema,branch:id,tick:w.t,json,checksum:hash('1:'+json)})
  }
  const io:SaveIO={hash,branches:()=>[id],latest:()=>id,read:(_,name)=>name==='a'?raw():null,
    replace:()=>assert.fail('unexpected save'),point:()=>assert.fail('unexpected pointer')}
  const loaded=new Saves(io,true).read(id)!
  const resumed=recover(loaded.world)
  assert.equal(nearest(resumed).key,nearest(s).key)
  assert.equal(resumed.w.nodes.length,s.w.nodes.length)
  const home=w.nodes.find(n=>n.key==='brush-home')!
  const stems=home.stems
  delete home.stems
  assert.throws(()=>new Saves(io,true).read(id),/树干记录/)
  home.stems=stems
  w.nodes=w.nodes.filter(n=>n.key!==nearest(s).key)
  assert.throws(()=>new Saves(io,true).read(id),/树木记录/)
  assert.equal(w.nodes.length,s.w.nodes.length-1)
})
test('潮叉在 8f 尝试，12f 解除交互，13f 允许移动，冷却按项目武器表另计',()=>{
  const {s,h,b,j,at0}=attack()
  const uses=current(s).uses!
  advance(s,5)
  assert.equal(b.hp,60);assert.equal(h.action,j)
  tick(s)
  assert.equal(b.hp,42);assert.equal(current(s).uses,uses-1)
  assert.equal(count(s,'shell'),1);assert.equal(count(s,'strike'),1)
  assert.equal(events(s).find(e=>e.kind==='attempt')?.frame,8)
  manual(s,{k:'move',x:-1,z:0,sprint:false})
  advance(s,3)
  assert.equal(s.t,at0+atFrame(13));assert.equal(h.x,0);assert(!h.moving)
  tick(s);assert(h.x<0&&h.moving)
  const cooldown=h.recovery
  assert.equal(cooldown-at0,14)
  assert(h.recovery>s.t)
  manual(s,{k:'stop'})
  advance(s,cooldown-s.t+1)
  assert.deepEqual(events(s).filter(e=>e.kind==='unlock').map(e=>[e.frame,e.result]),
    [[12,'可交互'],[13,'可移动'],[21,'可再攻']])
  assert.equal(b.hp,42)
})
test('原目标离开时不偷换目标。挥动可听，命中声和耐久损耗均为零',()=>{
  const {s,h,b,j}=attack()
  const other=s.w.beasts.find(q=>q!==b)!
  const uses=current(s).uses
  advance(s,3)
  Object.assign(other,{x:b.x,z:b.z,recovering:s.t+300,hp:60,active:true})
  b.x=4
  advance(s,9)
  assert.equal(count(s,'strike'),1)
  for(const cue of ['impact','blunt','shell'])assert.equal(count(s,cue),0)
  assert(events(s).some(e=>e.instance===j.instance&&e.kind==='attempt'&&e.result==='落空'))
  assert.equal(other.hp,60);assert.equal(b.hp,60)
  assert.equal(current(s).uses,uses);assert.equal(h.impact,false)
})
test('碎岩锤保留重击蓄力。命中前受伤清理输入、旧目标与落点',()=>{
  for(const interrupted of [true,false]){
    const {s,h,b,j}=attack(true)
    assert.equal(j.end-j.start,10)
    advance(s,9)
    assert.equal(b.hp,60);assert.equal(count(s,'sweep'),1)
    if(interrupted){
      s.pending={input:{k:'attack',x:1,z:0},until:s.t+2}
      damage(s,h,7,'回归')
      assert(!s.pending);assert(!active(s))
      tick(s)
      assert.equal(sprite(s).pose,'hurt')
    }
    advance(s,5)
    assert.equal(count(s,'hurt'),interrupted?1:0)
    assert.equal(b.hp,interrupted?60:36)
    assert.equal(count(s,'blunt'),interrupted?0:1)
    assert.equal(!!active(s),false)
  }
})
test('低帧率连续跑步的时序与五种地表。跨步投影无重复，起步另计',()=>{
  const s=setup(),h=s.player
  Object.assign(h,at(0,0))
  for(let i=0;i<20;i++)s.land.data[s.land.index(i,0)]=Tile.Trail
  manual(s,{k:'move',x:1,z:0,sprint:true})
  const materials=[Tile.Soil,Tile.PineFloor,Tile.Shale,Tile.Crossing,Tile.Ford,Tile.Trail]
  let no=0
  for(let i=0;i<6;i++){
    const at=atFrame(footFrame(true,i))
    advance(s,at-no)
    s.land.data[s.land.index(h.x+4.3/20,h.z)]=materials[i]
    tick(s);no=at+1
  }
  const f=project(s),steps=f.actions.filter(e=>e.actor===h.id&&e.cue!=='kit')
  assert.deepEqual(steps.map(e=>e.frame),[4,11,19,27,35,43])
  assert.deepEqual(steps.map(e=>e.cue),materials.map(surface))
  assert.deepEqual(steps.map(e=>e.level),[1,1,1,1,1,.6])
  assert.equal(f.actions.filter(e=>e.cue==='kit').length,6)
  assert.deepEqual(project(s).actions,f.actions)
  manual(s,{k:'stop'});advance(s,8)
  assert(!h.gait);assert.equal(sprite(s).pose,'idle')
  assert.equal(events(s).length,f.actions.length)
  manual(s,{k:'move',x:-1,z:0,sprint:false});tick(s)
  manual(s,{k:'move',x:0,z:1,sprint:false});advance(s,2)
  assert.equal(sprite(s).side,'W')
})
test('中断进食恢复饥饿消耗，材料原样保留。两种食品只在各自提交点消耗',()=>{
  for(const id of ['tideleaf','stew'] as const)for(const cancel of [true,false]){
    const s=setup(),h=s.player
    h.food=30
    if(!amount(h.pack.bag,id))assert(insert(h.pack.bag,s.make(id)))
    const n=amount(h.pack.bag,id),idx=h.pack.bag.findIndex(p=>p?.id===id)
    manual(s,{k:'use',verb:'eat',idx,key:''})
    const j=active(s)!
    const frame=id==='tideleaf'?12:28
    assert.equal(j.end-j.start,atFrame(frame))
    advance(s,j.end-s.t)
    assert.equal(h.food,30)
    assert.equal(amount(h.pack.bag,id),n)
    if(cancel)manual(s,{k:'cancel'})
    tick(s)
    assert.equal(amount(h.pack.bag,id),cancel?n:n-1)
    assert(cancel?h.food<30:h.food>30)
    assert.equal(count(s,'eat'),1)
    assert(!h.action)
    const fed=h.food
    advance(s,5)
    assert(h.food<fed)
    assert.equal(events(s).filter(e=>e.kind==='exit').length,1)
  }
})
test('制作中断、重复请求与完成各只触发一次。角色状态不会残留',()=>{
  for(const cancel of [true,false]){
    const s=setup(),h=s.player
    assert(insert(h.pack.bag,s.make('rush',2)))
    const raw=amount(h.pack.bag,'rush'),done=amount(h.pack.bag,'cord')
    manual(s,{k:'craft',id:'cord'})
    advance(s,18)
    manual(s,{k:'craft',id:'cord'})
    assert.equal(count(s,'craft'),1)
    if(cancel)manual(s,{k:'cancel'})
    advance(s,45)
    assert.equal(amount(h.pack.bag,'rush'),raw-(cancel?0:2))
    assert.equal(amount(h.pack.bag,'cord'),done+(cancel?0:1))
    assert.equal(events(s).filter(e=>e.kind==='exit').length,1)
    assert.equal(count(s,'pickup'),cancel?0:1)
    assert(!active(s));assert.equal(sprite(s).pose,'idle')
  }
})
test('拾取在 6f 入包，收手可立即被移动替换。失去物品时禁止假拾取',()=>{
  for(const gone of [true,false]){
    const s=setup(),h=s.player
    const item=s.make('twig'),prev=amount(h.pack.bag,'twig')
    s.dropped(h,item)
    const key=s.w.ground.at(-1)!.key
    manual(s,{k:'use',verb:'take',key})
    assert.equal(active(s)?.kind,'take')
    const frames=[]
    for(let i=0;i<4;i++){tick(s);frames.push(sprite(s).f)}
    assert.deepEqual(frames,[0,1,2,3])
    assert.equal(amount(h.pack.bag,'twig'),prev)
    if(gone)s.w.ground.length=0
    tick(s)
    assert.equal(count(s,'pickup'),gone?0:1)
    assert.equal(amount(h.pack.bag,'twig'),prev+(gone?0:1))
    if(!gone){
      assert.equal(sprite(s).pose,'gather');assert.equal(sprite(s).f,4)
      assert.equal(events(s).find(e=>e.cue==='pickup')?.frame,6)
      manual(s,{k:'move',x:1,z:0,sprint:false})
      tick(s);assert.equal(sprite(s).pose,'walk')
    }
  }
})
test('投饵只有一次消耗，手中道具在离手帧换为飞行物',()=>{
  const s=setup(),h=s.player
  assert(insert(h.pack.bag,s.make('lure')))
  const idx=h.pack.bag.findIndex(p=>p?.id==='lure')
  h.facing=at(-1,0)
  manual(s,{k:'use',verb:'bait',idx,key:''})
  const lure=s.w.bait.at(-1)!
  assert.equal(lure.launch?.side,-1);assert.equal(lure.x,h.x-2.5)
  assert.equal(amount(h.pack.bag,'lure'),0)
  for(let i=0;i<atFrame(18);i++){
    tick(s)
    assert.equal(sprite(s).pose,'throw')
    assert.equal(sprite(s).f>=4,tossMotion(i).released)
  }
  tick(s);assert.equal(sprite(s).pose,'idle')
  assert.equal(tossMotion(13).u,1)
  assert.equal(s.w.bait.length,1)
  assert(!events(s).some(e=>e.clip==='strike'))
})
test('矿点在落点前失效，凿击可听，碎裂和收益不得触发',()=>{
  const s=setup(),h=s.player
  const n=s.w.nodes.find(q=>q.item==='sulfur'&&s.land.ok(q.x-1,q.z,false)&&!s.inCave(q))!
  Object.assign(h,at(n.x-1,n.z));s.visit()
  const prev=amount(h.pack.bag,'sulfur')
  manual(s,{k:'use',verb:'pluck',key:n.key})
  assert(active(s))
  advance(s,atFrame(18))
  n.count=0
  tick(s)
  assert.equal(count(s,'mine'),1)
  assert.equal(count(s,'breakRock'),0)
  assert.equal(amount(h.pack.bag,'sulfur'),prev)
  assert(!active(s))
})
test('仅使用新素材库，所有音效均有效、互异、有限且留有混音余量',()=>{
  assert.equal(sampleRate,24000)
  assert.equal(bank.source,'Sound / FOGTIDE / original motion Foley 2027-01-02')
  assert.equal(Object.keys(bank.pcm16).length,10)
  assert.equal(new Set(Object.values(bank.pcm16)).size,10)
  const keys=Object.keys(effects) as Effect[]
  const content=new Set<string>()
  for(const k of keys){
    const a=renderCue(k)
    assert.equal(renderCue(k),a)
    let peak=0,energy=0
    for(const v of a){assert(Number.isFinite(v));peak=Math.max(peak,Math.abs(v));energy+=v*v}
    assert(peak>.05&&peak<=.8&&Math.sqrt(energy/a.length)>.001,k)
    assert(Math.abs(a[0])<.001&&Math.abs(a.at(-1)!)<.001,'hard cut '+k)
    const hash=createHash('sha256').update(a).digest('hex')
    assert(!content.has(hash),k);content.add(hash)
    for(let i=0;i<6;i++)assert(voiceRate(k,i)>.85&&voiceRate(k,i)<1.2)
  }
  assert.equal(content.size,43)
})
console.log('Solo actor 老汀 / FOG-01 ·',passed,'passed,',failed,'failed')
if(failed)process.exitCode=1
