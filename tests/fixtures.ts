/**
 * Drive only an isolated test profile. Nothing in apps/ imports this module.
 * The desktop executable has no test mode; all interactions go through normal input.
 */
import path from 'node:path'
import {mkdirSync,mkdtempSync,copyFileSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {at,east,box,HZ,rope,pos,type Size} from '../packages/contracts'
import {newWorld,still,type Session} from '../packages/core/world'
import {stack,invariant,amount,swapGear} from '../packages/core/items'
import {advance} from '../packages/core/simulation'
import {damage} from '../packages/core/life'
import {disk} from '../apps/desktop/storage'
import {Saves} from '../packages/core/saves'

const seed='FOG-01'
type Sample='rescue'|'death'|'hammer'|'one'|'both'|'bench'|'forge'|'combat'|'kitchen'|'lure'
export function makeFixture(run:string,kind:Sample,size:Size='medium',prepare?:(s:Session)=>void){
  assert(/^[\w-]+$/.test(run))
  const root=path.resolve('build','proof',run)
  mkdirSync(root,{recursive:true})
  const profile=mkdtempSync(path.join(root,'fixture-'+kind+'-'))
  const files=path.join(profile,'Voyages')
  const id='voyage-'+kind
  const db=new Saves(disk(files))
  const s=newWorld({size,seed,tutorial:true},id)
  const h=s.player,cen=s.byId.get('cen')!
  db.save(s,true);db.save(s,true)
  if(kind==='death'||kind==='rescue'){
    for(const a of s.w.humans.slice(kind==='death'?1:2)){
      Object.assign(a,east);a.home={...east};a.mindState=still(s.t+120*HZ,'在东堤歇脚')
    }
    if(kind==='death'){
      damage(s,h,100,'盐螯蟹')
      advance(s,HZ*31)
      assert.equal(h.down,s.t-HZ*31)
      assert.equal(h.rescue,'')
    }else{
      Object.assign(cen,at(h.x+.95,h.z))
      damage(s,cen,100,'盐螯蟹')
      assert.equal(amount(h.pack.bag,'bandage'),1)
    }
  }
  if(kind==='hammer'){
    Object.assign(h,at(box.x,box.z+1))
    h.pack.gear.mainHand=h.pack.bag[0]
    h.pack.gear.offHand=h.pack.bag[3]
    h.pack.bag[0]=stack('hammer',1,'hammer',0)
    for(let i=1;i<10;i++)h.pack.bag[i]=stack(i===3?'tideleaf':'rush',1,'f'+i,s.t)
    assert(invariant(h))
  }
  if(kind==='forge'){
    const beacon=s.w.structures.find(q=>q.key==='light1')!
    Object.assign(h,at(beacon.x-.93,beacon.z))
    s.w.structures.push({kind:'bench',key:'bench-near-light',x:h.x-.87,z:h.z})
    h.pack.bag[5]=s.make('lensShard',2)
    h.pack.bag[6]=s.make('copper',2)
    h.pack.bag[7]=s.make('resin',1)
  }
  if(kind==='kitchen'){
    const pot=s.w.structures.find(q=>q.key==='camp-pot')!
    Object.assign(h,at(pot.x+.02,pot.z+.62))
    s.w.fuel=HZ*65
    h.pack.bag[5]=s.make('clam',1)
  }
  if(kind==='lure'||kind==='combat'){
    const bait=kind==='lure'
    for(const a of s.w.humans.slice(1,3)){
      Object.assign(a,east);a.home={...east};a.mindState=still(s.t+180*HZ,'在东堤歇脚')
    }
    s.w.tutorial=false
    const b=s.w.beasts.find(b=>b.kind===(bait?'ropeOtter':'saltCrab'))!
    for(const enemy of s.w.beasts)enemy.active=enemy===b
    b.active=true;b.hit=-1000
    if(bait){
      Object.assign(h,at(rope.x-1,rope.z));h.facing=at(1,0)
      Object.assign(b,at(rope.x+1,rope.z));b.nest=pos(b)
      b.target='rope';b.bites=1;s.w.ropeHits=1
      b.recovering=s.t+HZ*4;h.pack.bag[0]=s.make('lure',1)
    }else{
      Object.assign(h,at(-1,2));Object.assign(b,at(h.x+1.45,h.z));b.nest=pos(b)
      b.recovering=s.t+HZ*2
      assert(swapGear(h,'spear'))
    }
  }
  prepare?.(s)
  db.save(s)
  if(kind==='one'||kind==='both')advance(s,25)
  db.save(s)
  if(kind==='one'||kind==='both'){
    for(const name of kind==='one'?['b']:['a','b']){
      const live=path.join(files,id,name+'.json')
      copyFileSync(live,path.join(profile,name+'.original.json'))
      writeFileSync(live,'{"rev":')
    }
    const m=db.meta(id)
    assert(m.dawn)
    if(kind==='one')assert(m.ready&&m.recovered)
    else assert(!m.ready)
  }
  // Always reopen from disk so we cannot mistake cached data for a successful save.
  const snapshot=(branch?:string,dawn=false)=>{
    const reader=new Saves(disk(files))
    return reader.read(branch||reader.io.latest(),dawn)!.world
  }
  return {profile,id,snapshot,files}
}
