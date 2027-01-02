// Validate and join the measured Windows, regional and crowd runs without
// publishing profiles, screenshots of local paths or arbitrary console output.
import {readFile,writeFile} from 'node:fs/promises'
import path from 'node:path'
import assert from 'node:assert/strict'
import {identify,sha} from './binary-id.mjs'

const arg=(k,fallback)=>process.argv.find(q=>q.startsWith('--'+k+'='))?.slice(k.length+3)??fallback
const root=path.resolve('build','proof')
const desktop=arg('windows','w060'),cpu=arg('cpu','t20-cpu-final'),maps=arg('maps','t20-release')
const sleepRun=arg('restore','release-suspend'),batch=arg('batch','final')
const file=(name,leaf)=>{
  assert(/^[\w-]+$/.test(name)&&/^[\w-]+\.(json|jpg)$/.test(leaf))
  return path.join(root,name,leaf)
}
const read=async (name,leaf)=>JSON.parse(await readFile(file(name,leaf),'utf8'))
const {version}=JSON.parse(await readFile('package.json','utf8'))
const {people,sizes}=JSON.parse(await readFile('content/catalog.json','utf8'))
assert.deepEqual(Object.keys(people),['keeper','cen','he','lu','yan'])
const inputs=await identify(arg('exe','dist/FOGTIDE-win32-x64/FOGTIDE.exe'))
assert.equal(inputs.guide,await sha('docs/guide.pdf'))
const byRelease=x=>assert.deepEqual(x,inputs,'Not the tested Windows binary')
const positive=x=>assert(Number.isFinite(x)&&x>0)
const scopes=['flow','night','amend-small','amend-medium','amend-large','recovery','field','pilot-pact','pact','pilot-signal','signal','matrix']
const outside=[]

async function windows(){
  const q=await read(desktop,'windows.json')
  assert.equal(q.version,version);assert(q.offline&&!q.quick&&q.finished);byRelease(q.inputs)
  assert.deepEqual(q.results.map(v=>v.name),scopes)
  const cases=[]
  for(const v of q.results){
    const {name,seconds,pass,exit,images,checks}=v
    assert(pass&&exit===0,name)
    const run=desktop+'-'+name
    const detail={name,seconds,images:Object.keys(images).length}
    if(name.startsWith('pilot-')){
      const steps=checks.join('\n').match(/Repeated inputs reproduced the complete world at step (\d+)/)
      const h=checks.join('\n').match(/commands (\d+) world ([a-f0-9]{64})/)
      assert(steps&&h)
      Object.assign(detail,{replayedThrough:+steps[1],commands:+h[1],world:h[2]})
    }else{
      positive(detail.images)
      detail.clients=checks.filter(t=>t==='Client errors 0 External requests 0').length
      positive(detail.clients)
      for(const [img,hash] of Object.entries(images)){
        assert.equal(await sha(file(run,img)),hash,'Screenshot changed since the trial')
      }
    }
    if(name==='matrix'){
      const rows=await read(run,'matrix.json')
      assert.equal(rows.length,135)
      assert(rows.every(q=>!q.errs.length))
      detail.states=rows.length
    }
    if(name.startsWith('amend-')){
      const {size,npc,frames,deliveries}=await read(run,'amend.json')
      assert.equal(name,'amend-'+size);assert.equal(deliveries.length,1)
      assert(frames.every(q=>!q.qa.length))
      Object.assign(detail,{npc,display:frames[0].display,full:frames.find(q=>q.name==='full')?.display,
        deliveredAt:deliveries[0].tick})
    }
    cases.push(detail)
  }
  return {started:q.started,finished:q.finished,offline:q.offline,cases}
}

async function restore(){
  const {inputs:id,ms,samples,pausedTick,resumedTick,travelX}=await read(sleepRun,'restored.json')
  const rows=await read(sleepRun,'intervals.json')
  byRelease(id)
  assert(ms>=7200000&&samples===rows.length&&samples>=40)
  assert(rows.every(q=>q.packaged&&q.version===version&&q.minimized))
  assert(pausedTick>=6000&&pausedTick<6150&&resumedTick>pausedTick&&resumedTick-pausedTick<90&&travelX>0)
  return {ms,samples,pausedTick,resumedTick,travelX:+travelX.toFixed(3)}
}

async function regional(){
  const g=await read(maps,'identity.json'),s=await read(cpu,'identity.json')
  byRelease(g.inputs)
  assert(!g.cpu&&g.seconds>=21&&g.cases===18)
  assert(s.cpu&&s.seconds>=30&&s.cases===18)
  assert.equal(s.inputs,inputs.catalog)
  const results=[],video=await read(maps,'windows.json'),logic=await read(cpu,'cpu.json')
  assert.equal(video.length,18);assert.equal(logic.length,18)
  for(const size of ['small','medium','large'])for(const site of ['forest','camp','ford'])for(const arrival of [false,true]){
    const match=q=>q.size===size&&q.site===site&&q.arrival===arrival
    const x=video.find(match),y=logic.find(match)
    assert(x&&y)
    for(const k of ['people','visible','t','x','z'])assert.equal(x[k],y[k])
    assert.equal(x.people,sizes[size].npc+1)
    assert.equal(x.people,Object.keys(people).length)
    const {frame,takeover,alloc,loadMs,snapshotBytes,dimensions}=x
    assert(dimensions[4]===1&&Math.abs(dimensions[0]-1920)<=2&&Math.abs(dimensions[1]-1080)<=2)
    assert(takeover.n===Math.floor(g.seconds/5)&&x.end>x.t+g.seconds*17&&y.steps===s.seconds*20)
    for(const n of [frame.n,frame.p95,frame.fps,takeover.max,alloc.maxBytes,y.tick.p95,snapshotBytes])positive(n)
    if(frame.p95>20||takeover.max>100||y.tick.p95>10)outside.push([size,site,arrival])
    results.push({size,site,arrival,people:x.people,initialVisible:x.visible,loadMs,snapshotBytes,frame,takeover,
      glPeakBytes:alloc.maxBytes,steps:y.steps,tick:y.tick,projection:y.projection})
  }
  return {windowSeconds:g.seconds,simulationSeconds:s.seconds,results}
}

async function crowd(){
  const cases=[]
  let fixture=''
  for(const language of ['rules','2B','4B'])for(const near of [3,20]){
    const name=['at12',language.toLowerCase(),batch,near].join('-')
    const r=await read(name,'report.json'),sw=await read(name,'switches.json')
    assert.equal(r.version,version);assert.equal(r.near,near);assert.equal(r.language,language)
    assert.equal(r.renderer,inputs.renderer)
    assert.deepEqual(r.canvas,{dpr:1,canvas:[1920,1080],webgl2:true})
    fixture||=r.fixture
    assert.equal(r.fixture,fixture)
    // Only the simulation harness is substituted. The desktop shell and scene must match.
    const dir=path.join('build','crowd',name)
    for(const [f,hash] of [['simulation.cjs',fixture],['main.cjs',inputs.main],
      ['preload.cjs',inputs.preload],['view/game.js',inputs.renderer]]){
      assert.equal(await sha(path.join(dir,f)),hash,'Benchmark input differs: '+f)
    }
    const {frame,takeover,hardware,sim,requestedSeconds,realSeconds,interruptions,missing}=r
    assert.equal(requestedSeconds,1800)
    assert(realSeconds>=1799&&frame.seconds>=1780)
    assert.equal(missing,0);assert.equal(sw.length,180);assert.equal(takeover.count,180)
    assert(sw.every((v,i)=>v.n===i+1&&!v.dropped.length&&v.latencyMs.length===1))
    assert(Math.abs(takeover.max-Math.max(...sw.map(v=>v.latencyMs[0])))<.11)
    for(const n of [frame.p95,frame.fps,takeover.max,sim.cpu.p95])positive(n)
    assert(sim.visible.min>=near&&sim.steps>=19.7*requestedSeconds)
    assert.equal(sim.roster,near===3?3:100)
    if(language!=='rules')assert(sim.stats.requests>0&&sim.stats.failures===0)
    if(frame.p95>20||takeover.max>100||sim.cpu.p95>10)outside.push([language,near])
    cases.push({language,near,total:sim.roster,requestedSeconds,realSeconds,interruptions,
      missing,frame,takeover,hardware,steps:sim.steps,bursts:sim.bursts,blurred:sim.blurred,
      peakBytes:sim.peakBytes,cpu:sim.cpu,projection:sim.project,visible:sim.visible,
      inference:sim.inference,requests:sim.stats})
  }
  return {fixture,cases}
}

const report={version,inputs,windows:await windows(),restore:await restore(),regional:await regional(),
  crowd:await crowd(),outside}
const dst=file(desktop,'measurements.json')
await writeFile(dst,JSON.stringify(report,null,2)+'\n',{flag:'wx'})
console.log('Windows',report.windows.cases.length,'cases, restore ms',report.restore.ms)
console.log('Regional',report.regional.results.length,'cases; crowd',report.crowd.cases.length,'outside budget',outside)
console.log('Report:',dst)
if(outside.length)process.exitCode=1
