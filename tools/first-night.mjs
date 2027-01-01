// Follow the written quick-start exactly. Independent of the six-log timing
// test: click the five-log shortcut, no typed commands, default map seed,
// no movement, no input after ignition until dawn. Work with real save pages.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFile,mkdir,writeFile} from 'node:fs/promises'
import path from 'node:path'
import {openGame,opt,flag} from './play.mjs'
import {identify} from './binary-id.mjs'

const exe=opt('exe'),run=opt('run')
assert(exe&&flag('offline')&&!flag('web')&&/^[a-z0-9-]+$/.test(run))
const inputs=await identify(exe)
const out=path.resolve('build','proof',run)
await mkdir(path.dirname(out),{recursive:true})
await mkdir(out)
const g=await openGame()
const {key,page,wait,click}=g
const start=performance.now(),frames=[]
const note=async name=>{
  g.verify()
  assert.deepEqual(await g.check(name),[])
  const elapsed=+((performance.now()-start)/1000).toFixed(3)
  frames.push({name,elapsed,display:await g.text()})
  await g.shot(name)
  console.log(elapsed,name)
}
const until=async(seconds,day=1)=>{
  const started=performance.now()
  for(;;){
    assert(performance.now()-started<110000,'Clock stopped')
    assert(!(await page.locator('.pause.panel,.death.panel').first().isVisible()))
    const time=await page.locator('.almanac').innerText()
    const r=time.match(/第 (\d+) 日.*?(\d\d):(\d\d)/s)
    assert(r,time)
    if(+r[1]===day&&Number(r[2])*60+Number(r[3])>=seconds)return
    await g.pauseBriefly(150)
  }
}
async function saved(dawn=false){
  const dir=path.join(g.profile,'Voyages')
  const id=(await readFile(path.join(dir,'latest'),'utf8')).trim()
  assert(/^[a-z0-9-]+$/.test(id))
  const pages=await Promise.all(['a','b'].map(async k=>{
    const file=path.join(dir,id,(dawn?'dawn-':'')+k+'.json')
    const p=JSON.parse(await readFile(file,'utf8'))
    assert.equal(p.branch,id)
    assert.equal(p.checksum,createHash('sha256').update(p.rev+':'+p.json).digest('hex'))
    assert.equal(p.tick,JSON.parse(p.json).t)
    return p
  }))
  return JSON.parse(pages.sort((a,b)=>b.rev-a.rev)[0].json)
}
let ok=false
try{
  assert(await g.launched.evaluate(({app})=>app.isPackaged))
  await click('new');await click('size:medium');await click('tutorial:yes')
  const seed=page.locator('#seed')
  assert.equal(await seed.inputValue()||await seed.getAttribute('placeholder'),'FOG-01')
  await click('embark');await wait('.goal')
  await key('Enter');await wait('#say')
  await page.getByRole('button',{name:'备柴 5 捆',exact:true}).click()
  const draft=await page.locator('#say').inputValue()
  assert.match(draft,/阿岑.*北林.*5捆干柴.*营地木箱/)
  assert.equal(await page.locator('#messages .npc').count(),0)
  await note('draft')
  await key('Enter')
  await page.locator('#messages .npc').filter({hasText:/#17.*5/}).waitFor()
  await note('accepted');await key('Escape')
  await until(364)
  await page.locator('.goal').filter({hasText:'营箱 5 捆'}).waitFor()
  await note('supplied')
  await until(381)
  await key('e');await wait('.lamp.panel');await click('feed:box')
  const preview=await page.locator('.lamp.panel').innerText()
  assert.match(preview,/营箱 5 捆/)
  assert.match(preview,/投入 5 捆/)
  assert.match(preview,/足够守到天亮/)
  await note('count')
  await click('ignite')
  await page.locator('.lamp .hint').filter({hasText:'燃烧中'}).first().waitFor()
  assert.match(await page.locator('.lamp.panel').innerText(),/营箱 0 捆/)
  await note('lit')
  await key('Escape')
  await until(426);await note('night')
  await until(0,2);await note('dawn')
  await key('Escape');await wait('.pause.panel');await click('save')
  await page.locator('#notice').filter({hasText:'已保存'}).waitFor()
  await click('menu');await g.title()
  const w=await saved(true)
  assert.equal(w.t,9600)
  assert.equal(w.region.seed,'FOG-01')
  assert.equal(w.region.size,'medium')
  assert.equal(w.goodNights,1)
  assert.equal(w.lastNight,'第 1 夜，灯火未断。')
  assert.equal(w.diedAt,null)
  assert.equal(w.receipts.length,1)
  const events=w.diary.filter(v=>['deliver','feed','dawn'].includes(v.type))
  assert.deepEqual(events.map(v=>v.type),['deliver','feed','dawn'])
  assert.equal(events[0].who,'cen');assert.match(events[0].info,/ bundle 5$/)
  assert.equal(events[1].who,'keeper');assert.equal(events[1].info,'5 @ 2000')
  assert(events[1].tick>=380*20&&events[1].tick<390*20)
  assert(w.fuel>0&&w.fuel<200)
  await click('resume');await wait('.goal')
  await page.locator('.almanac').filter({hasText:'第 2 日'}).waitFor()
  await note('continued')
  await key('Escape');await wait('.pause.panel')
  await click('menu');await g.title()
  const latest=await saved()
  assert(latest.t>w.t&&latest.goodNights===1)
  assert.equal(latest.receipts.length,1)
  assert.deepEqual(await identify(exe),inputs)
  g.verify()
  const result={inputs,draft,frames,events,kept:w.goodNights,remainingTicks:w.fuel,continued:latest.t}
  await writeFile(path.join(out,'first-night.json'),JSON.stringify(result,null,2)+'\n')
  console.log('PASS five-log tutorial. One delivery, five burned, light uninterrupted, continued on day 2.',JSON.stringify(events),w.fuel,latest.t)
  ok=true
}catch(e){console.error(await g.text().catch(()=>''));await g.shot('failure').catch(()=>{});throw e}
finally{await g.close(ok)}
