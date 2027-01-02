/**
 * Drive only an isolated test profile. Nothing in apps/ imports this module.
 * The desktop executable has no test mode; all interactions go through normal input.
 */
import path from 'node:path'
import {cpSync,mkdirSync,mkdtempSync,copyFileSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {at,east,box,HZ,rope,pos,north,origin,type Size,type Gear} from '../packages/contracts'
import {soloCast} from '../packages/contracts/roster'
import {newWorld,still,Session} from '../packages/core/world'
import {stack,invariant,amount,swapGear,fillBucket} from '../packages/core/items'
import {project} from '../packages/core/project'
import {tick,advance} from '../packages/core/simulation'
import {damage} from '../packages/core/life'
import {disk} from '../apps/desktop/storage'
import {Saves} from '../packages/core/saves'

const seed='FOG-01'
export const fieldCast=soloCast.map(({id,name})=>({id,name}))
/** Equalize just the two tools for keyboard comparisons. Use each actor's own attributes and clothing. */
export function makeSoloField(run:string,actor:string){
  assert(/^[\w-]+$/.test(run)&&fieldCast.some(q=>q.id===actor))
  const root=path.resolve('build','proof',run)
  mkdirSync(root,{recursive:true})
  const profile=mkdtempSync(path.join(root,'solo-'+actor+'-')),files=path.join(profile,'SoloDebug')
  const id='field-'+actor,s=newWorld({size:'medium',seed,tutorial:true,soloActor:actor},id)
  const h=s.player,p=h.pack
  p.gear.mainHand=null
  p.bag=p.bag.map(q=>q?.id==='hatchet'||q?.id==='spear'?null:q)
  assert(!p.bag[8]&&!p.bag[9])
  p.bag[8]=s.make('hatchet')
  p.bag[9]=s.make('spear')
  assert.equal(s.w.humans.length,1)
  assert(invariant(h))
  const db=new Saves(disk(files),true)
  db.save(s,true);db.save(s)
  return {profile,id,seed,snapshot:()=>new Saves(disk(files),true).read(id)!.world}
}

export function signalSample(run:string,source:string,pact=false){
  assert(/^[\w-]+$/.test(run)&&/^sailing-[\w-]+$/.test(source))
  const root=path.resolve('build','proof',run)
  mkdirSync(root,{recursive:true})
  const profile=mkdtempSync(path.join(root,pact?'pact-':'signal-')),files=path.join(profile,'Voyages')
  cpSync(path.resolve('build','tests',source,'Voyages'),files,{recursive:true,errorOnExist:true})
  const snapshot=()=>{
    const db=new Saves(disk(files))
    assert.equal(db.io.latest(),'lanterns')
    return db.read('lanterns')!.world
  }
  const w=snapshot()
  if(pact){
    assert(w.outpost.guestSafe&&!w.outpost.hired)
    assert.equal(w.structures.filter(q=>q.kind==='bed'&&!q.owner).length,2)
  }else{
    assert.equal(w.signal,0);assert.equal(w.t,268640)
    assert.equal(w.structures.filter(q=>q.kind==='beacon'&&q.fixed).length,3)
  }
  return {profile,snapshot}
}
type Sample='rescue'|'death'|'hammer'|'one'|'both'|'bench'|'forge'|'combat'|'kitchen'|'lure'|'pour'|'water'|'salvage'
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
  if(kind==='salvage'){
    s.w.structures.push({kind:'rack',built:'camp',key:'my-rack',x:h.x-.85,z:h.z,dry:[]})
  }
  if(kind==='hammer'){
    Object.assign(h,at(box.x,box.z+1))
    h.pack.gear.mainHand=h.pack.bag[0]
    h.pack.gear.offHand=h.pack.bag[3]
    h.pack.bag[0]=stack('hammer',1,'hammer',0)
    for(let i=1;i<h.pack.bag.length;i++)h.pack.bag[i]=stack(i===3?'tideleaf':'rush',1,'f'+i,s.t)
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
  if(kind==='pour'||kind==='water'){
    const pot=s.w.structures.find(q=>q.key==='camp-pot')!
    Object.assign(h,at(pot.x+.05,pot.z+.45))
    Object.assign(cen,at(h.x-.78,h.z+.22))
    cen.mindState=still(s.t+HZ*60,'在锅旁等候')
    s.w.fuel=HZ*100
    h.pack.bag[5]=s.make('bucket')
    h.pack.bag[6]=s.make('clay')
    h.pack.bag[7]=s.make('clam')
    if(kind==='pour'){
      assert(swapGear(h,'bucket'))
      assert.equal(fillBucket(h),'')
    }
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

/** Preserve the actual terrain and population of the specified size. For the
 * concentrated contrast only, have everyone arrive together in mixed gear.
 * This does not run on the user's saves and does not patch the desktop app. */
export function makeMapCase(run:string,size:Size,site:'forest'|'camp'|'ford',arrival:boolean){
  const atSite=site==='camp'?origin:site==='forest'?north:at(0,-4.3)
  const tools:Gear[]=['hatchet','bucket','spear','hammer']
  let measured:Record<string,unknown>={}
  const files=makeFixture(run,'bench',size,s=>{
    const h=s.player
    if(site!=='camp')Object.assign(h,atSite)
    if(arrival){
      for(const [i,a] of s.w.humans.slice(1).entries()){
        const x=h.x+((i%6)-2.5)*(site==='ford'?.48:1.48),z=h.z+(Math.floor(i/6)-1.5)*1.72
        const p=s.land.nearest(at(x,z),false,5)!
        Object.assign(a,p)
        const tool=tools[i%4]
        if(a.pack.gear.mainHand?.id!==tool){
          a.pack.bag[9]=s.make(tool,1)
          assert(swapGear(a,tool))
        }
        if(tool!=='hammer'&&i%3){
          a.pack.bag[8]=s.make('tinder',1)
          assert(swapGear(a,'tinder'))
        }
        assert(invariant(a))
        const path=Array.from({length:46},(_,j)=>at(p.x+(j%2?.36:-.36),p.z))
        a.mindState={mode:'patrol',next:s.t+1,path,score:60,label:'列队巡岸'}
      }
    }
    const initial=project(s)
    if(arrival)assert.equal(initial.actors.length,s.w.humans.length)
    measured={people:s.w.humans.length,visible:initial.actors.length,t:s.t,x:h.x,z:h.z}
  })
  return {...files,measured}
}
export function profileMap(size:Size,site:'forest'|'camp'|'ford',arrival:boolean,run:string,horizon=30){
  const sheet=makeMapCase(run,size,site,arrival)
  const s=newWorld({size,seed,tutorial:true},'voyage-bench')
  const saved=sheet.snapshot()
  const q=new Session(saved,s.land)
  q.ratio=16/9
  const step:number[]=[],frame:number[]=[],seen:number[]=[]
  for(let i=0;i<horizon*HZ;i++){
    const a=performance.now()
    tick(q)
    const b=performance.now()
    const f=project(q)
    const c=performance.now()
    step.push(b-a);frame.push(c-b);seen.push(f.actors.length)
  }
  const metrics=(a:number[])=>{
    const series=a.sort((x,y)=>x-y)
    const p=(v:number)=>+series[Math.ceil(v*series.length)-1].toFixed(4)
    return {p50:p(.5),p95:p(.95),p99:p(.99),max:p(1)}
  }
  assert.equal(q.t,saved.t) // Session is the sole writer of this snapshot.
  assert.equal(q.t,(sheet.measured.t as number)+horizon*HZ)
  return {size,site,arrival,steps:step.length,...sheet.measured,tick:metrics(step),projection:metrics(frame),minShown:Math.min(...seen),maxShown:Math.max(...seen)}
}
