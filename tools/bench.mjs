import {build} from 'esbuild'
import {openGame,opt} from './play.mjs'
import path from 'node:path'
import {readFile,writeFile,cp,mkdir} from 'node:fs/promises'
import {promisify} from 'node:util'
import {execFile} from 'node:child_process'
import {createHash} from 'node:crypto'
import {setTimeout as delay} from 'node:timers/promises'
import assert from 'node:assert/strict'

const run=opt('run','bench'),duration=Number(opt('seconds','1800')),near=Number(opt('actors','3')),language=opt('language')
assert(/^[a-zA-Z0-9-]+$/.test(run))
assert([3,20].includes(near)&&duration>=5&&duration<=3600)
const dir=path.resolve('build','crowd',run)
// Reuse one already compiled synthetic host when comparing optional modes.
const reference=opt('reference')
assert(!reference||(/^[a-zA-Z0-9-]+$/.test(reference)&&reference.toLowerCase()!==run.toLowerCase()))
const source=reference?path.resolve('build','crowd',reference):'build/runtime'
await mkdir(dir,{recursive:true})
process.env.FOG_CROWD=String(near)
await cp(source,dir,{recursive:true})
if(!reference)await build({entryPoints:['tests/crowd.ts'],bundle:true,platform:'node',target:'node22',external:['electron'],format:'cjs',outfile:path.join(dir,'simulation.cjs')})
const checksum=async p=>createHash('sha256').update(await readFile(p)).digest('hex')
const renderer=await checksum(path.join(dir,'view/game.js'))
const fixture=await checksum(path.join(dir,'simulation.cjs'))
assert.equal(renderer,await checksum(path.join(source,'view/game.js')))
if(reference)assert.equal(fixture,await checksum(path.join(source,'simulation.cjs')))
const g=await openGame(undefined,dir)
const {launched,page,wait,resize,click,key,shot,out,profile,verify}=g
const gpu=async()=>{
  const res=await promisify(execFile)('nvidia-smi.exe',[
    '--query-gpu=memory.used,utilization.gpu,temperature.gpu','--format=csv,noheader,nounits'
  ],{windowsHide:true,timeout:4600}).catch(()=>null)
  return res?.stdout.trim().split('\n')[0].split(',').map(Number)
}
const system=async()=>{
  const tasks=await launched.evaluate(({app})=>app.getAppMetrics().map(q=>({
    type:q.type,mb:Math.round(q.memory.workingSetSize/1024),cpu:+q.cpu.percentCPUUsage.toFixed(2)
  })))
  const device=await gpu()
  return {at:new Date().toISOString(),tasks,gpuMiB:device?.[0],gpuBusy:device?.[1],celsius:device?.[2]}
}
function roll(latencies){
  const arr=latencies.slice().sort((a,b)=>a-b)
  if(!arr.length)return {count:0}
  const pct=q=>+arr[Math.ceil(q*arr.length)-1].toFixed(2)
  return {count:arr.length,median:pct(.5),p95:pct(.95),p99:pct(.99),max:pct(1)}
}
const frames=ds=>{
  const ms=ds.reduce((a,b)=>a+b,0)
  return {...roll(ds),seconds:+(ms/1000).toFixed(2),fps:+(ds.length*1000/ms).toFixed(2),over20:ds.filter(v=>v>20).length,over50:ds.filter(v=>v>50).length}
}
const stat=[],sessions=[],lengths=[],latency=[],missed=[],attempts=[]
const store=async(file,data)=>writeFile(path.join(out,file+'.json'),JSON.stringify(data,null,2))
let interrupted=0
try{
  await resize(1920,1080)
  if(language)await page.locator('#dialect').filter({hasText:'本机 '+language+' 语意辅助'}).waitFor({state:'attached',timeout:110000})
  await click('new');await click('embark');await wait('.goal')
  const canvas=await page.evaluate(()=>{
    const c=document.getElementById('sea'),ctx=c.getContext('webgl2')
    return {dpr:devicePixelRatio,canvas:[c.width,c.height],webgl2:!!ctx}
  })
  console.log('Synthetic, real-time',near,'near',near===20?80:0,'far',language||'rules',duration,'seconds',JSON.stringify(canvas),renderer)
  assert(canvas.webgl2)
  await delay(900);await shot('initial')
  stat.push(await system())
  await page.evaluate(()=>{
    let last=0,started=0
    const sample=window.__sample={times:[],flip:[],bad:[],paused:false}
    addEventListener('keydown',ev=>{
      if((ev.code==='KeyW'||ev.code==='KeyS')&&!ev.repeat&&document.querySelector('.controller')?.innerText.includes('托管 · '))started=performance.now()
    },true)
    function onFrame(stamp){
      if(!sample.paused&&last&&stamp>last)sample.times.push(stamp-last)
      if(started){
        const q=document.querySelector('.controller')?.innerText
        if(q?.includes('手动')){
          sample.flip.push(+(performance.now()-started).toFixed(2))
          started=0
        }else if(performance.now()-started>1000){sample.bad.push(performance.now()-started);started=0}
      }
      last=sample.paused?0:stamp
      requestAnimationFrame(onFrame)
    }
    requestAnimationFrame(onFrame)
  })
  const read=()=>page.evaluate(()=>{
    const p=window.__sample
    return {dt:p.times.splice(0),delay:p.flip.splice(0),bad:p.bad.splice(0)}
  })
  const wall=Date.now()
  let done=0,trial=0
  while(done<duration){
    const section=Math.min(60,duration-done),start=performance.now(),ds=[],dt=[]
    let paused=0
    const awake=async()=>{
      if(await page.locator('.pause.panel').isVisible()){
        interrupted++
        const beginning=performance.now()
        await page.evaluate(()=>{window.__sample.paused=true})
        await launched.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].focus())
        await key('Escape')
        await wait('.controller')
        await page.evaluate(()=>{window.__sample.paused=false})
        paused+=performance.now()-beginning
      }
    }
    for(let t=0;t<section;t+=10){
      await awake()
      const ctl=page.locator('.controller')
      if(!await ctl.innerText().then(a=>a.includes('托管 · ')))await key('t')
      await ctl.filter({hasText:'托管 · '}).waitFor()
      await delay(190)
      const k=trial++%2?'s':'w'
      await page.keyboard.down(k);await delay(66);await page.keyboard.up(k)
      await ctl.filter({hasText:'手动'}).waitFor()
      const end=start+Math.min(t+10,section)*1000
      await delay(Math.max(0,end+paused-performance.now()-250))
      await awake()
      const sample=await system()
      stat.push(sample)
      if(sample.celsius>=86)throw Error('stopped on high GPU temperature')
      await delay(Math.max(0,end+paused-performance.now()))
      const data=await read()
      attempts.push({n:trial,key:k,wallMs:Date.now()-wall,latencyMs:data.delay,dropped:data.bad,worstFrameMs:roll(data.dt).max})
      ds.push(...data.dt);dt.push(...data.delay);missed.push(...data.bad)
    }
    done+=section
    lengths.push(...ds);latency.push(...dt)
    const row={done,frames:frames(ds),takeover:roll(dt),last:stat.at(-1),blurEvents:interrupted}
    console.log('SAMPLE',JSON.stringify(row))
    sessions.push(row)
    await store('intervals',sessions)
    await store('switches',attempts)
  }
  const age=(Date.now()-wall)/1000
  verify()
  await shot('finish')
  const closed=page.waitForEvent('close')
  await launched.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].close())
  await closed
  const sim=JSON.parse(await readFile(path.join(profile,'samples.json'),'utf8'))
  const data={language:language||'rules',near,version:JSON.parse(await readFile('package.json','utf8')).version,reference,fixture,renderer,canvas,requestedSeconds:duration,realSeconds:age,
    frame:frames(lengths),takeover:roll(latency),missing:missed.length,controlled:trial,interruptions:interrupted,
    worst:sessions.slice().sort((a,b)=>a.frames.fps-b.frames.fps)[0].done,
    hardware:{deviceUsed:roll(stat.map(p=>p.gpuMiB).filter(Boolean)),gpuBusy:roll(stat.map(p=>p.gpuBusy).filter(v=>v!=null)),
      clients:roll(stat.map(p=>p.tasks.reduce((n,q)=>n+q.mb,0))),temp:roll(stat.map(p=>p.celsius).filter(Boolean))},sim}
  await store('report',data)
  await store('device',stat)
  console.log('BENCH',JSON.stringify(data))
  assert(!missed.length&&latency.length===trial&&attempts.every(t=>t.latencyMs.length===1))
  assert(sim.visible.min>=near&&sim.steps>=duration*19.7)
  if(language)assert(sim.stats.requests>0&&sim.stats.failures===0)
  assert(data.frame.p95<=20&&data.takeover.max<=100&&sim.cpu.p95<=10)
}finally{await g.close()}
