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
import {hear} from '../packages/orders/ledger'
import {Workspace,previewStorage} from '../apps/sim/workspace'

const hash=(text:string)=>createHash('sha256').update(text).digest('hex')
const storage=()=>{
  const data=new Map<string,string>()
  return previewStorage(data,(k,v)=>{data.set(k,v)},hash)
}
const fresh=(playerActor:Person,size:Size='medium',tutorial=true)=>
  newWorld({size,seed:'FOG-01',tutorial,playerActor},'voyage-'+playerActor)
const issue=(s:Session,data:Input)=>{assert(enqueue(s,s.acknowledged+1,data));tick(s)}
const chat=(s:Session,text:string)=>issue(s,{k:'chat',text})
const recent=(s:Session)=>JSON.stringify(s.w.chat.slice(-5))
const layout=(s:Session)=>hash(JSON.stringify([s.w.region,s.w.nodes,s.w.beasts,s.w.crates,s.w.structures,s.w.fauna]))

function roster(){
  let count=0
  for(const size of keys(C.sizes))for(const tutorial of [true,false]){
    const def=newWorld({size,seed:'FOG-01',tutorial},'default')
    assert.equal(def.player.id,'keeper')
    const baseline=layout(def)
    for(const {id,role,name} of soloCast){
      const s=fresh(id,size,tutorial),w=s.w,h=s.player,f=project(s)
      assert.equal(layout(s),baseline)
      assert.equal(w.solo,undefined)
      assert.equal(w.t,tutorial?300*HZ:0)
      assert.equal(s.byId.size,people.length)
      assert.equal(s.byId.get(id),h)
      assert.equal(f.me.id,id)
      assert(!f.visible.includes(name))
      assert.deepEqual([h.role,h.name,h.base,h.side],[role,name,id,'camp'])
      const d=C.people[id]
      assert(d.intro.length>6&&d.traits)
      assert.equal(carryLimit(h),Infinity)
      assert.equal(h.mind,d.mind)
      assert.deepEqual(h.pack.gear,def.byId.get(id)!.pack.gear)
      for(const item of ['hatchet','spear','bandage','tideleaf','copper','fruit','cord'] as const)
        assert.equal(amount(h.pack.bag,item),amount(def.byId.get(id)!.pack.bag,item))
      for(const [i,a] of w.humans.entries()){
        const post=def.w.humans[i]
        assert.equal(a.id,personAt(id,post.base))
        assert.equal(a.pack.bag.length,15)
        if(i)assert.equal(carryLimit(a),cap(a))
        assert.equal(s.post(a),post.id)
        assert.equal(a.side,post.side)
        assert.deepEqual(pos(a),pos(post))
        assert(invariant(a))
        if(i)assert.deepEqual([a.loyalty,a.trust],[post.loyalty,post.trust])
      }
      validateSave(w,w.branch)
      assert.throws(()=>validateSave(w,w.branch,true))
      if(tutorial){
        assert(f.guide.includes(nameAt(id,'cen'))&&!f.guide.includes(name),f.guide)
        assert(!w.chat.at(-1)!.text.includes(name))
      }
      count++
    }
  }
  console.log('PASS',count,'starts · world, stats, supplies, positions, tutorial, party of five')
}

function firstNight(id:Person,size:Size){
  const s=fresh(id,size),wood=s.resident('cen')!,guard=s.resident('he')!
  assert.equal(wood.pack.gear.mainHand?.id,'hatchet')
  assert.equal(hear(s,guard.name+'，救我！').goal,s.player.name)
  assert.equal(hear(s,'全体，快救我！').goal,s.player.name)
  chat(s,wood.name+'，去砍树。')
  assert.equal(s.w.orders[0]?.wanted,5,recent(s))
  advance(s,59)
  chat(s,guard.name+'，别让灯灭了。')
  assert.equal(s.w.orders[1]?.request.purpose,'KEEP',recent(s))
  advance(s,380*HZ-s.t)
  assert.equal(amount(s.camp.bag,'bundle'),5,recent(s))
  assert.equal(s.w.fuel,0)
  tick(s)
  assert.equal(s.w.fuel,1999)
  advance(s,DAY+1-s.t)
  assert.equal(s.w.goodNights,1,recent(s))
  assert.equal(s.w.diedAt,null)
  assert(s.w.diary.some(e=>e.type==='deliver'&&e.who===wood.id))
  assert(s.w.diary.some(e=>e.type==='feed'&&e.who===guard.id))
  const db=new Saves(storage()(false)),branch=s.w.branch
  db.save(s,true)
  assert.equal(db.meta(branch).playerActor,id)
  assert.equal(db.meta(branch).ready,false)
  db.save(s)
  assert.equal(db.meta().playerActor,id)
  assert.equal(db.meta().soloActor,undefined)
  for(const dawn of [true,false]){
    const resumed=recover(db.read(branch,dawn)!.world)
    assert.equal(resumed.player.id,id)
    assert.equal(resumed.t,s.t)
    assert.equal(resumed.resident('cen')!.id,wood.id)
    assert.equal(resumed.resident('he')!.id,guard.id)
  }
}

function follow(id:Person){
  const s=fresh(id),ally=s.resident('he')!,lead=s.player
  chat(s,ally.name+'，跟我。')
  assert.equal(s.w.orders[0]?.request.goal,'player',recent(s))
  Object.assign(lead,at(-3,-1))
  const before=dist(lead,ally)
  assert(before>2)
  advance(s,6*HZ)
  assert(dist(ally,lead)<before)
  assert.equal(ally.mindState.label,'跟随'+lead.name)
  validateSave(s.w,s.w.branch)
}
function rescue(id:Person){
  const s=fresh(id),h=s.player,patient=s.resident('cen')!
  for(const a of s.w.humans.slice(1))a.mindState.next=DAY
  Object.assign(patient,pos(h))
  h.pack.bag.fill(null)
  assert(insert(h.pack.bag,s.make('bandage')))
  damage(s,patient,100,'test')
  const aid=()=>issue(s,{k:'use',key:patient.id,verb:'rescue'})
  aid()
  const code=project(s).confirmation
  assert(code,recent(s))
  assert.equal(s.w.offers[0].by,h.id)
  chat(s,'确认 '+code)
  assert.equal(h.aidTarget,patient.id)
  aid()
  advance(s,3*HZ+1)
  assert.equal(patient.down,null,recent(s))
  assert.equal(amount(h.pack.bag,'bandage'),0)
  assert(s.w.diary.some(e=>e.type==='rescue'&&e.who===id))
}

function east(id:Person){
  const s=fresh(id),w=s.w,p=s.player,h=s.resident('yan')!
  assert.equal(h.side,'east')
  assert.equal(amount(h.pack.bag,'copper'),3)
  const invite=()=>{Object.assign(p,pos(h));chat(s,h.name+'，来营地一起守灯吧。')}
  invite()
  assert(w.outpost.guest,recent(s))
  Object.assign(p,well)
  while(amount(p.pack.bag,'bandage')<2)assert(insert(p.pack.bag,s.make('bandage')))
  issue(s,{k:'use',key:'guest',verb:'aid'})
  assert.equal(h.trust,44)
  assert(w.outpost.guestSafe)
  assert(s.w.chat.some(m=>m.text.includes('去东堤告诉'+h.name)))
  const beds=['first','second'].map((key,i)=>({key,kind:'bed' as const,...at(1+2*i,-2),built:'camp' as const}))
  w.structures.push(...beds)
  invite()
  const code=project(s).confirmation
  assert(code,recent(s))
  chat(s,'确认 '+code)
  assert.equal(w.outpost.hired,true,recent(s))
  assert.equal(h.side,'camp')
  assert.equal(w.structures.filter(q=>q.owner===h.id).length,2)
  assert.equal(w.humans.length,soloCast.length)
  validateSave(w,w.branch)
  const bad=structuredClone(w)
  bad.humans.at(-1)!.side='east'
  assert.throws(()=>validateSave(bad,bad.branch))
}
function retry(id:Person){
  const host=new Workspace(storage(),packet=>{if(packet.event==='alert')throw Error(packet.message)})
  host.handle({k:'enter',init:{size:'small',seed:'FOG-01',tutorial:true,playerActor:id}})
  const s=host.runtime.s!,branch=s.w.branch
  s.paused=false
  // Remove the rescuers' supplies only for this mortality fixture.
  for(const h of s.w.humans)h.pack.bag.fill(null)
  if(id!=='keeper'){
    const old=s.byId.get('keeper')!
    damage(s,old,100,'test')
    advance(s,P.down*HZ+1)
    assert(old.dead&&s.w.diedAt===null)
  }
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
  w.humans[1].slotCarry=true
  assert.throws(()=>validateSave(w,w.branch))
  delete w.humans[1].slotCarry
  w.humans.splice(1,2,w.humans[2],w.humans[1])
  assert.throws(()=>validateSave(w,w.branch))
}
roster()
invalid()
for(const id of people){
  for(const size of keys(C.sizes))firstNight(id,size)
  retry(id)
  follow(id)
  rescue(id)
  east(id)
  console.log('PASS',C.people[id].name,'· 3 coasts to dawn, save, death/retry, follow, rescue and recruitment')
}
