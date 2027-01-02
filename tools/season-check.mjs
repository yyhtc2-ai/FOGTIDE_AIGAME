/** Real-time desktop endurance, not a fast-forward simulation.
 * Fresh medium tutorial. One T, no game APIs, no clock overrides, no profile edits.
 * Observe the application's own rotating disk checkpoints. Always report an early death. */
import assert from 'node:assert/strict'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {createHash} from 'node:crypto'
import {appendFile,readFile,mkdir,writeFile} from 'node:fs/promises'
import {setTimeout as delay} from 'node:timers/promises'
import path from 'node:path'
import {openGame,opt,flag} from './play.mjs'
import {identify} from './binary-id.mjs'

const exe=opt('exe'),nights=Number(opt('nights','28')),name=opt('run')
assert(exe&&/^[\w-]+$/.test(name)&&Number.isInteger(nights)&&nights>=1&&nights<=56)
const DAY=9600,HZ=20,target=nights*DAY,inputs=await identify(exe)
const root=path.resolve('build','proof')
await mkdir(root,{recursive:true})
await mkdir(path.join(root,name))  // Never silently overwrite a long trial.
const sensor=promisify(execFile)
let thermometer=true
const celsius=async()=>{
  if(!thermometer)return null
  let result
  try{
    result=await sensor('nvidia-smi',['--query-gpu=temperature.gpu','--format=csv,noheader,nounits'],
      {windowsHide:true,timeout:5000})
  }catch{thermometer=false;return null}
  const temps=result.stdout.trim().split(/\r?\n/).map(Number).filter(Number.isFinite)
  if(!temps.length){thermometer=false;return null}
  const max=Math.max(...temps)
  assert(max<86,'Stopping due to GPU temperature')
  return max
}
const game=await openGame()
const {page,profile,out}=game
const dir=path.join(profile,'Voyages')
const file=leaf=>path.join(out,leaf)
const record={inputs,nights,started:new Date().toISOString(),days:[],peakMiB:0,peakSave:0,observations:0,maxCelsius:null}
const store=()=>writeFile(file('season.json'),JSON.stringify(record,null,2)+'\n')
let branch='',previousStep=0,previousRev=0,lastSaveMs=0
async function readLeg(prefix=''){
  const pages=await Promise.all(['a','b'].map(async which=>{
    const data=await readFile(path.join(dir,branch,prefix+which+'.json'))
    const p=JSON.parse(data.toString('utf8'))
    assert.equal(p.checksum,createHash('sha256').update(p.rev+':'+p.json).digest('hex'))
    assert.equal(p.branch,branch)
    return {...p,bytes:data.length}
  }))
  assert.notEqual(pages[0].rev,pages[1].rev)
  const latest=pages.sort((a,b)=>b.rev-a.rev)[0],w=JSON.parse(latest.json)
  assert.equal(latest.tick,w.t)
  return {w,rev:latest.rev,bytes:latest.bytes,hash:latest.checksum}
}
const lost=new Set()
const count=q=>q.filter(h=>!h.dead).length
const verifyPeople=w=>{
  assert.equal(w.humans.length,5)
  for(const h of w.humans){
    assert(h.pack.bag.length===15&&Object.keys(h.pack.gear).length===7)
    if(h.dead)lost.add(h.id)
    else assert(!lost.has(h.id),'Previously lost person returned')
  }
  assert.equal(w.humans[0].dead,w.diedAt!==null)
  assert(w.chat.length<=42&&w.diary.length<=160)
}
const snapshot=async()=>{
  const {w,bytes,hash,rev}=await readLeg()
  const day=Math.floor(w.t/DAY)+1,now=performance.now()
  verifyPeople(w)
  assert(w.t>=previousStep&&rev>=previousRev)
  if(w.t!==previousStep||rev!==previousRev)lastSaveMs=now
  assert(now-lastSaveMs<95000,'No new checkpoint for 95s')
  previousStep=w.t;previousRev=rev
  const v=await game.launched.evaluate(({app,BrowserWindow})=>({
    total:app.getAppMetrics().reduce((n,q)=>n+q.memory.workingSetSize,0),
    visible:BrowserWindow.getAllWindows()[0].isVisible(),packaged:app.isPackaged
  }))
  assert(v.packaged&&v.visible)
  const mb=Math.round(v.total/1024),temperature=await celsius()
  assert(mb<4096,'Stopping: summed working sets reached 4 GiB')
  const a=w.humans[0]
  const f={at:new Date().toISOString(),day,t:w.t,rev,bytes,mb,temperature,kept:w.goodNights,
    living:count(w.humans),hp:a.hp,food:+a.food.toFixed(1),auto:w.auto,death:w.diedAt,hash}
  record.observations++
  record.peakMiB=Math.max(record.peakMiB,mb)
  record.peakSave=Math.max(record.peakSave,bytes)
  if(temperature!==null)record.maxCelsius=Math.max(record.maxCelsius??0,temperature)
  await appendFile(file('observations.ndjson'),JSON.stringify(f)+'\n')
  if(record.days.at(-1)?.day!==day){
    assert.equal(day,record.days.length+1,'Skipped a dawn')
    const dawn=await readLeg('dawn-')
    assert.equal(dawn.w.t,day===1?6000:(day-1)*DAY)
    record.days.push({...f,dawnTick:dawn.w.t})
    console.log('DAY',JSON.stringify(f))
    await store()
    if([1,2,8,15,22,28,29,36,43,50,56,57].includes(day)||day===nights+1)await game.shot('day-'+day)
  }
  if(record.observations%10===0)console.log('OBS',f.at,'day',day,'tick',w.t,'living',f.living,'working set MiB',mb)
  return f
}
async function saveAndReturn(g){
  await g.key('Escape');await g.wait('.pause.panel')
  await g.click('save')
  await g.page.locator('#notice').filter({hasText:'已保存'}).waitFor()
  await g.click('menu');await g.title()
  const {w,rev,hash}=await readLeg()
  verifyPeople(w)
  return {t:w.t,kept:w.goodNights,living:count(w.humans),auto:w.auto,rev,hash}
}
let ok=false,final,pausedMs=0
try{
  await game.click('new');await game.click('size:medium');await game.click('tutorial:yes')
  await page.locator('#seed').fill('FOG-01')
  await game.click('embark');await game.wait('.goal')
  const start=performance.now()
  // Check a stationary chart before handing control to the moving keeper.
  if(flag('chart-focus')){
    const {probeChartFocus}=await import('./chart-focus.mjs')
    record.focusProbe=await probeChartFocus(game)
    pausedMs=record.focusProbe.reduce((sum,p)=>sum+p.ms,0)
    console.log('FOCUS',JSON.stringify(record.focusProbe))
  }
  await game.key('t')
  await page.locator('.controller').filter({hasText:'托管 · '}).waitFor()
  branch=(await readFile(path.join(dir,'latest'),'utf8')).trim()
  assert.match(branch,/^[a-zA-Z0-9-]+$/)
  record.display=await page.evaluate(()=>({width:innerWidth,height:innerHeight,dpr:devicePixelRatio}))
  for(;;){
    assert(!(await page.locator('.pause.panel').isVisible()),'Paused or interrupted: do not count idle time')
    game.verify()
    const f=await snapshot()
    if(f.death!==null||f.t>=target){
      record.wallSeconds=+((performance.now()-start)/1000).toFixed(3)
      record.activeSeconds=+(record.wallSeconds-pausedMs/1000).toFixed(3)
      record.outcome=f.death===null?'target dawn':'keeper died'
      if(f.death!==null){
        await game.shot('terminal')
        record.death=f
        console.log('END early natural death',JSON.stringify(f))
        break
      }
      assert(record.activeSeconds>=(target-6000)/HZ-2,'Not a real-time run')
      final=await saveAndReturn(game)
      assert(final.t>=target)
      record.saved=final
      ok=true
      break
    }
    assert(performance.now()-start<((target-6000)/HZ*1.15+120)*1000,'Trial exceeded time allowance')
    await delay(Math.min(20000,Math.max(2000,(target-f.t)*50)))
  }
  await store()
  game.verify()
}catch(e){
  console.error('Observation',await game.text().catch(()=>''))
  await game.shot('interrupted').catch(()=>{})
  throw e
}finally{await game.close(ok)}
if(ok){
  // Real process exit, not merely the in-app title screen.
  const reopened=await openGame(profile)
  let readback=false
  try{
    await reopened.click('resume');await reopened.wait('.goal')
    await reopened.page.locator('.controller').filter({hasText:'手动'}).waitFor()
    await reopened.shot('reopened')
    await delay(1200)
    const resumed=await saveAndReturn(reopened)
    assert(!resumed.auto&&resumed.t>final.t&&resumed.t<final.t+240)
    assert.equal(resumed.kept,final.kept)
    record.resumed=resumed
    reopened.verify();readback=true
  }finally{await reopened.close(readback)}
}
assert.deepEqual(await identify(exe),inputs)
record.finished=new Date().toISOString()
await store()
if(ok)console.log('PASS actual desktop nights',nights,'ms',record.wallSeconds*1000,'saved',final.t,'reopened',record.resumed.t)
else process.exitCode=2
