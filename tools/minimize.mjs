/** Real wall-clock suspension test; QA profile only. Never advances the clock or edits a save. */
import {identify} from './binary-id.mjs'
import {openGame,opt} from './play.mjs'
import {readFile,readdir,writeFile} from 'node:fs/promises'
import path from 'node:path'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
const duration=Number(opt('seconds','7200'))*1000
assert(Number.isFinite(duration)&&duration>0&&duration<=28800000)
const identity=()=>opt('exe')?identify(opt('exe')):null
const inputs=await identity()
const game=await openGame()
const {page,web,profile,out,launched,shot,wait,click,key,title,text,close,verify,pauseBriefly:delay}=game
const saved=async()=>{
  const base=path.join(profile,'Voyages'),id=(await readFile(path.join(base,'latest'),'utf8')).trim()
  assert.match(id,/^[a-z0-9-]+$/)
  const pages=await Promise.all(['a','b'].map(async slot=>JSON.parse(await readFile(path.join(base,id,slot+'.json'),'utf8'))))
  const p=pages.sort((a,b)=>b.rev-a.rev)[0]
  assert.equal(p.checksum,createHash('sha256').update(p.rev+':'+p.json).digest('hex'))
  return JSON.parse(p.json)
}
const metrics=()=>launched.evaluate(({app,BrowserWindow})=>{
  const w=BrowserWindow.getAllWindows()[0]
  return {minimized:w.isMinimized(),packaged:app.isPackaged,version:app.getVersion(),
    processes:app.getAppMetrics().map(q=>[q.type,Math.round(q.memory.workingSetSize/1024)])}
})
const sample=[]
const record=async start=>{
  const q={ms:Math.round(performance.now()-start),at:new Date().toISOString(),...await metrics()}
  sample.push(q)
  console.log(q.at,q.ms,'ms',q.minimized?'minimized':'shown',JSON.stringify(q.processes))
  await writeFile(path.join(out,'intervals.json'),JSON.stringify(sample,null,2))
  return q
}
let ok=false
try{
  assert(!web)
  await click('new');await click('embark');await wait('.goal')
  await delay(800);await shot('running')
  await launched.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].minimize())
  await delay(1100)
  const start=performance.now(),a=await record(start)
  assert(a.minimized);if(opt('exe'))assert(a.packaged)
  const first=(await text())
  console.log('before',first)
  assert.match(first,/暂停|保存旅程|继续游戏|回到标题/)
  while(performance.now()-start<duration){
    const t=Math.ceil(duration-(performance.now()-start))
    await new Promise(resolve=>setTimeout(resolve,Math.min(180000,Math.max(1,t))))
    assert((await record(start)).minimized,'window was unexpectedly restored')
  }
  const total=performance.now()-start
  assert(total>=duration)
  await launched.evaluate(({BrowserWindow})=>{const w=BrowserWindow.getAllWindows()[0];w.restore();w.focus()})
  await wait('.pause.panel');await delay(400);await shot('restored')
  const after=await text()
  console.log('restored',after)
  assert.equal(after,first,'paused UI has changed')
  await click('save');await page.locator('#notice').filter({hasText:'已保存'}).waitFor()
  const world=await saved()
  assert(world.t>=6000&&world.t<6150,'world advanced while minimized')
  await key('Escape');await wait('.goal')
  await page.keyboard.down('d');await delay(520);await page.keyboard.up('d')
  await key('Escape');await click('menu');await title()
  const next=await saved()
  assert(next.t>world.t&&next.t-world.t<90)
  assert(next.humans[0].x>world.humans[0].x)
  await click('resume');await wait('.goal');await shot('after-input')
  await key('Escape');await click('menu');await title()
  verify()
  assert.deepEqual(await identity(),inputs)
  await writeFile(path.join(out,'restored.json'),JSON.stringify({inputs,ms:Math.floor(total),samples:sample.length,
    pausedTick:world.t,resumedTick:next.t,travelX:next.humans[0].x-world.humans[0].x},null,2)+'\n')
  ok=true
  console.log('PASS AT-12 actual minimum ms',Math.floor(total),'paused tick',world.t,'resumed',next.t)
} catch(e){
  console.error('Observation',await text().catch(()=>''));throw e
} finally{
  await close(ok)
}
