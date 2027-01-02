/** Compare the actor in normal play and in isolation, then run two-person actions in normal play. */
import assert from 'node:assert/strict'
import {HZ,P,at,pos} from '../packages/contracts'
import type {Identity} from '../packages/contracts/roster'
import {newWorld,still} from '../packages/core/world'
import {startHarvest} from '../packages/core/work'
import {beginAid,damage} from '../packages/core/life'
import {actor} from '../packages/core/project'
import {tick,advance} from '../packages/core/simulation'
import {phase} from '../apps/view/rig'

function stage(who:Identity,solo=false){
  const s=newWorld({size:'medium',seed:'FOG-01',tutorial:true,...(solo?{soloActor:who.id}:{})},'motion-party')
  for(const b of s.w.beasts)b.active=false
  for(const h of s.w.humans)h.mindState=still(s.t+60*HZ,'等待')
  return {s,h:s.byId.get(who.id)!}
}
function tree(who:Identity,solo:boolean){
  const {s,h}=stage(who,solo),n=s.nodes.get('brush-home')!,p=n.stems![0]
  Object.assign(h,at(p.x+.8,p.z))
  h.pack.gear.mainHand=s.make('hatchet')
  assert.equal(startHarvest(s,h,n,undefined,false,0),'')
  const start=s.t,end=h.action!.end,poses=[],cues=[]
  let cursor=0
  while(s.t<=end){
    tick(s)
    const a=actor(s,h)
    assert.equal(a.id,who.id)
    const {pose,f,side}=phase(a,s.t-1,false)
    assert.equal(pose,'fell')
    poses.push([f,side])
    for(const e of s.activity.snapshot(s)){
      if(e.no<=cursor||e.actor!==who.id||e.clip!=='fell')continue
      cursor=e.no
      if(e.cue)cues.push({at:e.at-start,frame:e.frame,cue:e.cue,variant:e.variant})
    }
  }
  assert.equal(n.count,1)
  assert.equal(h.pack.dry,1)
  assert.equal(p.fall?.by,who.id)
  assert.equal(h.pack.gear.mainHand?.uses,P.axeUses-1)
  assert.equal(cues.find(e=>e.cue==='chop')?.frame,15)
  assert.equal(cues.at(-1)?.cue,'timber')
  return {poses,cues}
}
export function checkParty(who:Identity){
  const normal=tree(who,false)
  assert.deepEqual(normal,tree(who,true),who.name+' normal / solo timing')
  // Rotate patients so each identity is checked as both a responder and a survivor.
  const {s,h}=stage(who)
  const i=s.w.humans.indexOf(h),p=s.w.humans[(i+1)%s.w.humans.length]
  const home=pos(s.player)
  Object.assign(h,home)
  Object.assign(p,at(home.x+.5,home.z))
  h.pack.bag[9]=s.make('bandage')
  const before=h.pack.bag.filter(q=>q?.id==='bandage').reduce((v,q)=>v+q!.n,0)
  damage(s,p,100,'盐螯蟹')
  assert.equal(p.down,s.t)
  assert.equal(beginAid(s,h,p),'')
  const end=h.action!.end
  tick(s)
  assert.equal(phase(actor(s,h),s.t-1,false).pose,'work')
  assert.equal(actor(s,h).pose,'rescue')
  const events=()=>s.activity.snapshot(s).filter(e=>e.actor===h.id&&e.clip==='rescue')
  assert.equal(events().filter(e=>e.loop&&e.cue==='wrap').length,1)
  advance(s,end-s.t+1)
  assert.equal(p.risen,end)
  assert.equal(p.hp,P.aidHp)
  assert.equal(p.down,null)
  assert.equal(phase(actor(s,p),s.t-1,false).f,4)
  assert.equal(h.pack.bag.filter(q=>q?.id==='bandage').reduce((v,q)=>v+q!.n,0),before-1)
  assert.equal(events().at(-1)?.result,'完成')
  assert.equal(events().at(-1)?.kind,'exit')
  return {steps:normal.poses.length,cues:normal.cues.length,patient:p.name,hp:p.hp}
}
