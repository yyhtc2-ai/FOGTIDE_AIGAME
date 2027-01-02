import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {C,DAY,HZ,P,at,dist,keys,people,pos,well,type Input,type Packet,type Person,type Size} from '../packages/contracts'
import {nameAt,personAt,soloCast} from '../packages/contracts/roster'
import {amount,cap,carryLimit,insert,invariant} from '../packages/core/items'
import {damage} from '../packages/core/life'
import {project} from '../packages/core/project'
import {recover,validateSave,Saves} from '../packages/core/saves'
import {advance,enqueue,tick} from '../packages/core/simulation'
import {newWorld,type Session} from '../packages/core/world'
import {Workspace,previewStorage} from '../apps/sim/workspace'

const hash=(text:string)=>createHash('sha256').update(text).digest('hex')
const storage=()=>{
  const data=new Map<string,string>()
  return previewStorage(data,(k,v)=>{data.set(k,v)},hash)
}
const fresh=(playerActor:Person,size:Size='medium',tutorial=true)=>
  newWorld({size,seed:'FOG-01',tutorial,playerActor},'voyage-'+playerActor)
const issue=(s:Session,data:Input)=>{assert(enqueue(s,s.acknowledged+1,data));tick(s)}
function roster(){
  for(const size of keys(C.sizes))for(const id of people)for(const tutorial of [true,false]){
    const s=fresh(id,size,tutorial),h=s.player
    assert.equal(s.w.humans.length,1);assert.equal(h.id,id);assert.equal(h.name,C.people[id].name)
    assert.deepEqual(project(s).visible,[]);assert.equal(carryLimit(h),Infinity);assert(invariant(h))
    assert(!enqueue(s,1,{k:'chat',text:'hi'}));validateSave(s.w,s.w.branch)
    const debug=newWorld({size,seed:'FOG-01',tutorial,soloActor:id},'debug-1')
    assert.deepEqual(debug.player,h);assert.deepEqual(debug.w.region,s.w.region)
  }
}
function firstNight(id:Person,size:Size){
  const s=fresh(id,size),h=s.player
  // Fixed camp supplies isolate light timing from the end-to-end gathering route in voyage.ts.
  h.pack.dry=5;Object.assign(h,{x:-1.65,z:0})
  advance(s,380*HZ-s.t)
  issue(s,{k:'use',verb:'fuel',source:'self',n:5,key:'lamp'})
  advance(s,DAY+1-s.t)
  assert.equal(s.w.goodNights,1);assert(!h.dead);assert.equal(s.w.humans.length,1)
  const db=new Saves(storage()(false));db.save(s)
  const after=recover(db.read(s.w.branch)!.world)
  assert.equal(after.player.id,id);assert.equal(after.w.goodNights,1)
}
function retry(id:Person){
  const host=new Workspace(storage(),packet=>{if(packet.event==='alert')throw Error(packet.message)})
  host.handle({k:'enter',init:{size:'small',seed:'FOG-01',tutorial:true,playerActor:id}})
  const s=host.runtime.s!,branch=s.w.branch
  s.paused=false
  damage(s,s.player,100,'test')
  advance(s,P.down*HZ+1)
  assert(s.player.dead&&s.w.diedAt!==null)
  host.handle({k:'save'})
  assert.equal(host.runtime.saves.meta().playerActor,id)
  host.handle({k:'retry'})
  const next=host.runtime.s!
  assert.notEqual(next.w.branch,branch)
  assert.equal(next.t,300*HZ)
  assert.equal(next.player.id,id)
  assert(next.w.humans.every(a=>!a.dead))
  assert.deepEqual(host.runtime.saves.history().map(r=>[r.branch,r.dead,r.playerActor]),[[branch,true,id]])
  assert(host.close())
}
function invalid(){
  const init={size:'small' as const,seed:'FOG-01',tutorial:true}
  const packets:Packet[]=[]
  const host=new Workspace(storage(),p=>packets.push(p))
  for(const playerActor of ['','unknown','__proto__','constructor','yan-family',null as unknown as string]){
    host.handle({k:'enter',init:{...init,playerActor}})
    assert.equal(host.runtime.s,null)
    assert.equal(packets.at(-1)?.event,'alert')
  }
  for(const solo of [false,true]){
    const isolated=new Workspace(storage(),p=>packets.push(p),solo)
    isolated.handle({k:'enter',init:{...init,playerActor:'cen',soloActor:'lu'}})
    assert.equal(isolated.runtime.s,null)
    assert.equal(packets.at(-1)?.event,'alert')
  }
  const w=fresh('he').w
  delete w.humans[0].slotCarry
  assert.throws(()=>validateSave(w,w.branch))
  w.humans[0].slotCarry=true;w.humans.push(structuredClone(w.humans[0]))
  assert.throws(()=>validateSave(w,w.branch))
}
roster()
invalid()
for(const id of people){
  for(const size of keys(C.sizes))firstNight(id,size)
  retry(id)
  console.log('PASS',C.people[id].name,'· 3 coasts to dawn, save, death/retry and isolation')
}
