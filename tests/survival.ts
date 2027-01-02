import assert from 'node:assert/strict'
import {C,DAY,HZ,calendar,pos,at,origin,people,keys,type Item} from '../packages/contracts'
import {newWorld} from '../packages/core/world'
import {tick,advance,enqueue} from '../packages/core/simulation'
import {project} from '../packages/core/project'
import {recover,validateSave} from '../packages/core/saves'
import {beastHit,killBeast,strike} from '../packages/core/combat'
import {Tile} from '../packages/core/terrain'
import {dayStart,beginHazards} from '../packages/core/life'

const fresh=()=>newWorld({size:'medium',seed:'FOG-01',tutorial:false},'solo-coast')
for(const size of keys(C.sizes))for(const playerActor of people){
  const s=newWorld({size,seed:'SHELL',tutorial:false,playerActor},'single-1')
  const f=project(s)
  assert.deepEqual(f.actors.map(q=>q.id),[playerActor])
  assert.equal(s.w.humans.length,1)
  assert.equal(f.assistant,undefined)
  assert(!f.targets.some(a=>a.type==='npc'||a.type==='rescue'))
  for(const input of [{k:'chat',text:'hello'},{k:'control',enabled:true},{k:'point',verb:'talk',key:'he'},
    {k:'point',verb:'give',key:'lu'},{k:'use',verb:'rescue',key:'yan'}])assert(!enqueue(s,1,input))
  const markers=s.w.region.marks.filter(m=>m.id.startsWith('wild-'))
  assert.equal(markers.length,C.sizes[size].size/32)
  for(const m of markers){
    assert(s.w.beasts.some(b=>b.key==='den-'+m.id))
    const item=m.kind==='forest'?'resin':m.kind==='hill'?'copper':m.kind==='cove'?'clam':'berry'
    assert(s.w.nodes.some(a=>a.item===item&&Math.hypot(m.x-a.x,m.z-a.z)<14),m.id)
    assert(!s.w.known.includes(m.id))
  }
}
console.log('PASS single survivor, input gate, four habitats and fog of war')
for(const day of [1,2,3,6,9,12,18,27,28]){
  const s=fresh(),w=s.w
  w.t=(day-1)*DAY+calendar((day-1)*DAY).night;s.clock=calendar(w.t)
  beginHazards(s);beginHazards(s)
  const birds=w.beasts.filter(b=>b.key.startsWith('hunt-'))
  assert.equal(birds.length,day%3===0?Math.min(3,1+Math.floor(day/9)):0)
  for(const b of birds){
    assert(Math.hypot(b.x-s.player.x,b.z-s.player.z)>=8)
    assert(b.recovering>=s.t+2*HZ)
  }
  validateSave(w,w.branch)
  const saved=recover(structuredClone(w))
  assert.deepEqual(saved.w.beasts,w.beasts)
  w.t=day*DAY;s.clock=calendar(w.t);dayStart(s)
  assert(!w.beasts.some(q=>q.key.startsWith('hunt-')))
}
console.log('PASS dusk flights, grace period, reload and dawn cleanup')
for(const id of ['spear','hatchet','hammer'] as const){
  const s=fresh(),h=s.player
  Object.assign(h,origin);h.pack.gear.mainHand=s.make(id)
  const b=s.w.beasts.find(b=>b.kind==='mossBoar')!
  s.w.beasts=[b]
  Object.assign(b,{...at(1,0),hp:100,wind:{p:pos(b),at:0,d:at(1,0),range:0,width:.1,shape:'直道'}})
  beastHit(s,b)
  assert.equal(b.counterUntil,b.recovering)
  assert.equal(h.hp,100)
  assert.equal(strike(s,h,at(1,0),'',b.key),'')
  advance(s,h.action!.end+1)
  assert.equal(b.hp,100-Math.round(C.weapons[id].damage*1.5))
  assert.equal(b.counterUntil,undefined)
  assert.equal(h.pack.gear.mainHand.uses,C.weapons[id].durability-1)
}
const s=fresh()
for(const kind of keys(C.enemies)){
  const b=s.w.beasts.find(q=>q.kind===kind)!,n=s.w.ground.length
  killBeast(s,b);killBeast(s,b)
  assert.equal(s.w.ground.length,n+1)
  assert(!b.active)
}
console.log('PASS three retaliation windows and eight single-drop rules')
for(const [tile,mult] of [[Tile.Trail,1.25],[Tile.Moor,.85],[Tile.Soil,1]] as const){
  const s=fresh(),h=s.player
  s.land.data[s.land.index(h.x,h.z)]=tile
  const x=h.x
  assert(enqueue(s,1,{k:'move',x:1,z:0,sprint:false}));tick(s)
  assert(Math.abs(h.x-x-2.65*mult/HZ)<1e-6)
}
console.log('PASS terrain movement rates')

// Endgame boundary cases use staged dawns, independent of the input-only voyage.
for(const [night,fixed,lit,expected] of [[27,3,true,0],[28,2,true,0],[28,3,false,0],[28,3,true,28],[30,3,true,30]] as const){
  const s=fresh(),w=s.w
  const beacons=w.structures.filter(q=>q.kind==='beacon')
  assert.equal(beacons.length,3)
  for(const q of beacons.slice(0,fixed))q.fixed=true
  w.t=night*DAY;s.clock=calendar(w.t);w.lanternStreak=lit
  dayStart(s)
  assert.equal(w.signal||0,expected)
  if(expected){
    w.t+=DAY;s.clock=calendar(w.t);dayStart(s)
    assert.equal(w.signal,expected)
  }
}
console.log('PASS signal timing, missing beacon, interrupted light and one-time reward')
