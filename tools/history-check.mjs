// From an existing natural-history test to the shipped Windows client.
// Only copy the two committed pages byte-for-byte. No time edits, healing,
// generation changes or touching another user profile. Dead branches are refused.
import {readFile,writeFile,mkdir,mkdtemp,copyFile,lstat} from 'node:fs/promises'
import {constants} from 'node:fs'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import path from 'node:path'
import {identify,sha} from './binary-id.mjs'
import {openGame,opt,flag} from './play.mjs'

const exe=opt('exe'),run=opt('run'),source=opt('source')
assert(process.platform==='win32'&&exe&&flag('offline')&&!flag('web'))
assert(/^[a-zA-Z0-9_-]{1,36}$/.test(run)&&/^chronicle-[a-zA-Z0-9_-]{6}$/.test(source))
const inputs=await identify(exe)
const test=path.resolve('build','tests',source)
const evidence=path.resolve('build','proof',run)
await mkdir(path.dirname(evidence),{recursive:true})
await mkdir(evidence)
const profile=await mkdtemp(path.join(evidence,'profile-'))
const from=path.join(test,'Voyages','chronicler')
const dest=path.join(profile,'Voyages','chronicler')
await mkdir(dest,{recursive:true})
const pages=['a.json','b.json'],original=[]
const digest=data=>createHash('sha256').update(data).digest('hex')
const read=async dir=>{
  const q=await Promise.all(pages.map(async file=>{
    const p=JSON.parse(await readFile(path.join(dir,file),'utf8'))
    assert(p.branch==='chronicler'&&Number.isSafeInteger(p.rev))
    assert.equal(digest(p.rev+':'+p.json),p.checksum)
    const world=JSON.parse(p.json)
    assert.equal(world.t,p.tick)
    assert.equal(world.config,inputs.fingerprint)
    assert(world.humans.every(h=>h.pack.bag.length===10&&Object.keys(h.pack.gear).length===7))
    return {step:p.tick,day:1+Math.floor(p.tick/9600),rev:p.rev,dead:world.diedAt!==null,
      size:world.region.size,kept:world.goodNights,alive:world.humans.filter(h=>!h.dead).map(h=>h.id),
      hash:digest(p.json)}
  }))
  return q.sort((a,b)=>b.rev-a.rev)[0]
}
const last=JSON.parse((await readFile(path.join(test,'history.ndjson'),'utf8')).trim().split('\n').at(-1))
for(const f of pages){
  const p=path.join(from,f),to=path.join(dest,f)
  assert((await lstat(p)).isFile())
  const h=await sha(p)
  original.push(h);await copyFile(p,to,constants.COPYFILE_EXCL)
  assert.equal(await sha(to),h)
}
const initial=await read(dest)
assert.equal(initial.hash,last.hash,'Use an idle, completed history')
assert(!initial.dead&&initial.day>1)
const label='第 '+initial.day+' 日'
const report={inputs,original,initial,legs:[]}
for(let i=0;i<2;i++){
  const g=await openGame(profile)
  const {page,key,click,wait,pauseBriefly:delay}=g
  const prefix=i?'again':'first',size=i?[1920,1080]:[1280,720]
  let ok=false
  try{
    await g.resize(...size)
    const screen=async step=>{
      assert.deepEqual(await g.check(prefix+'-'+step),[])
      await g.shot(prefix+'-'+step)
    }
    await screen('title')
    await click('resume');await wait('.goal')
    const manual=page.locator('.controller').filter({hasText:'手动'})
    await manual.waitFor()
    await page.locator('#hud .phase').filter({hasText:label}).waitFor()
    await screen('hud')
    if(i===0){
      await key('Tab');await wait('#fitting')
      await screen('pack')
      await key('Tab');await wait('.goal')
      await key('t');await page.locator('.controller').filter({hasText:'托管 · '}).waitFor()
      await page.keyboard.down('w');await manual.waitFor()
      await delay(400);await page.keyboard.up('w')
    }
    await delay(700)
    await key('Escape');await wait('.pause.panel')
    await page.locator('.pause.panel').filter({hasText:label}).waitFor()
    await screen('pause')
    await click('save');await page.locator('#notice').filter({hasText:'已保存'}).waitFor()
    await click('menu');await g.title()
    const q=await read(dest),prev=i?report.legs[0]:initial
    assert(q.day===initial.day&&q.rev>prev.rev&&q.step>prev.step&&!q.dead)
    assert(q.kept===initial.kept&&q.alive.every(id=>prev.alive.includes(id)))
    report.legs.push({...q,display:size})
    g.verify();ok=true
  }catch(err){console.error(await g.text().catch(()=>''));await g.shot('failure').catch(()=>{});throw err}
  finally{await g.close(ok)}
}
assert.deepEqual(await Promise.all(pages.map(f=>sha(path.join(from,f)))),original)
assert.deepEqual(await identify(exe),inputs)
await writeFile(path.join(evidence,'history.json'),JSON.stringify(report,null,2)+'\n',{flag:'wx'})
console.log('PASS natural history restart',initial.size,label,'original',initial.step,'later',report.legs.map(q=>q.step))
