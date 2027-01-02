import assert from 'node:assert/strict'
import {P,FORMAT,HZ,DAY,at,lamp,calendar,type Input} from '../packages/contracts'
import {Session,newWorld} from '../packages/core/world'
import {advance,tick,enqueue} from '../packages/core/simulation'
import {amount,swapGear} from '../packages/core/items'
import {project} from '../packages/core/project'
import {recover,validateSave,Saves} from '../packages/core/saves'
const world=()=>newWorld({size:'small',tutorial:true,seed:'FOG-01'},'test07')
const issue=(s:Session,m:Input)=>{assert(enqueue(s,s.acknowledged+1,m));tick(s)}
const night=()=>{
  const s=world()
  s.w.t=390*HZ;s.clock=calendar(s.t)
  s.w.beasts=[]
  return s
}
for(const [i,days] of [10,11,9,8].entries()){
  const t=i*7*DAY
  assert.equal(calendar(t+days*600-1).phase,'白昼')
  assert.equal(calendar(t+days*600).phase,'暮光')
  assert.equal(calendar(t+(days+3)*600-1).dark,false)
  assert.equal(calendar(t+(days+3)*600).dark,true)
}
{
  const s=night(),h=s.player
  s.w.fuel=1
  assert(s.lit(at(lamp.x+7,0)));assert(!s.lit(at(lamp.x+7.01,0)))
  tick(s);assert.equal(h.darkSince,null)
  advance(s,40);assert.equal(h.warnedFor,null)
  tick(s);assert.equal(h.warnedFor,h.darkSince!+100)
  advance(s,49)
  const clone=structuredClone(s.w);validateSave(clone,clone.branch)
  const load=recover(clone);load.paused=false
  for(const r of [s,load]){
    advance(r,10);assert.equal(r.player.hp,100)
    tick(r);assert.equal(r.player.hp,45)
    advance(r,120);assert.equal(r.player.down,r.player.darkSince!+220)
    advance(r,40);assert.equal(r.w.diedAt,r.player.darkSince!+260)
    tick(r);assert.equal(r.w.diary.filter(e=>e.type==='death'&&e.who==='keeper').length,1)
  }
}
for(const t of [100,101]){
  const s=night();advance(s,t)
  issue(s,{k:'use',key:'keeper',verb:'equip',idx:3})
  assert.equal(s.player.hp,t===100?100:45);assert.equal(s.player.darkSince,null)
  const p=s.player
  assert(s.lit(at(p.x+4,p.z)));assert(!s.lit(at(p.x+4.01,p.z)))
}
{
  const s=world(),h=s.player
  h.recovery=s.t+3
  assert(swapGear(h,'spear'))
  issue(s,{k:'attack',x:1,z:0})
  assert(!enqueue(s,s.acknowledged+1,{k:'dash'}))
  tick(s);tick(s);assert(!h.action);tick(s);assert.equal((h.action as any)?.kind,'strike')
  s.clearInputs();assert(!s.pending)
}
{
  const s=world(),w=structuredClone(s.w)
  const page=()=>JSON.stringify({rev:1,schema:w.schema,json:JSON.stringify(w),branch:w.branch,tick:w.t,checksum:'test'})
  const db=new Saves({latest:()=>w.branch,branches:()=>[w.branch],read:(_,slot)=>slot==='a'?page():null,replace:()=>assert.fail(),point:()=>assert.fail(),hash:()=> 'test'})
  assert.equal(db.read(w.branch)?.world.schema,FORMAT)
  w.schema=FORMAT-1
  assert.throws(()=>db.read(w.branch),/版本/)
  w.schema=FORMAT;w.config='unknown'
  assert.throws(()=>db.read(w.branch),/配置/)
}
{
  const s=world(),h=s.player
  h.pack.dry=5;Object.assign(h,lamp)
  advance(s,380*HZ-s.t)
  issue(s,{k:'use',key:'lamp',verb:'fuel',n:5,source:'self'})
  assert.equal(h.pack.dry,0);assert.equal(s.w.fuel,1999)
  advance(s,DAY+1-s.t)
  assert.equal(s.w.goodNights,1)
}
console.log('PASS season boundaries, darkness, ignition, buffering and version checks')
