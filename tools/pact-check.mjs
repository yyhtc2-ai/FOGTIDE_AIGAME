// FOG_PACT=1 npm run test:voyage, then --source=sailing-XXXXXX from the pilot log.
import {openGame,flag,opt} from './play.mjs'
import {signalSample} from './fixtures.mjs'
import assert from 'node:assert/strict'
assert(!flag('web'))
const trial=signalSample(opt('run','pact'),opt('source'),true)
const w=trial.snapshot()
console.log(w.region.size,w.region.seed,'family pilot archive, t =',w.t)
const g=await openGame(trial.profile)
let ok=false
try{
  const {page,key,wait,shot,click}=g
  await g.resize(1600,900);await click('resume');await wait('.goal')
  await key('Enter');await wait('#say')
  const send=async text=>{await page.locator('#say').fill(text);await key('Enter')}
  const received=t=>page.locator('#messages .npc').filter({hasText:t}).last()
  await send('砚九，带同伴来营地养伤吧。')
  const note=received('今后一起过夜')
  await note.waitFor({timeout:6000})
  const phrase=(await note.innerText()).match(/确认 C\d+/)?.[0]
  assert(phrase)
  await shot('offer')
  await send(phrase)
  await received('砚宁从风井出发').waitFor({timeout:4400})
  await shot('promise')
  await send(phrase);await page.getByText('确认已经失效').filter({visible:true}).first().waitFor({timeout:4100})
  await key('Escape');await key('t')
  await page.locator('.controller').filter({hasText:'托管 · '}).waitFor()
  // Walk the whole return via the game's guard controller. No tool sets a position or time.
  await g.pauseBriefly(32700)
  await key('t');await page.locator('.controller').filter({hasText:'手动'}).waitFor()
  await shot('home')
  await key('Enter');await wait('#say')
  await send('砚宁，汇报进度。')
  await page.locator('#messages .self').filter({hasText:'砚宁，汇报进度'}).waitFor({timeout:5300})
  await page.locator('#messages .self:has-text("砚宁，汇报进度") ~ .npc').filter({hasText:'砚宁'}).first().waitFor({timeout:5300})
  await shot('responded')
  await key('Escape');await key('Escape');await wait('.pause.panel')
  await click('menu');await g.title()
  const after=trial.snapshot()
  assert.equal(after.humans.length,w.humans.length+1)
  assert.equal(after.diary.filter(q=>q.type==='recruit').length,1)
  assert.equal(after.diary.filter(q=>q.type==='join').length,1)
  for(const id of ['yan','yan-family']){
    assert.equal(after.diary.filter(q=>q.type==='arrived'&&q.who===id).length,1)
    const h=after.humans.find(q=>q.id===id)
    assert(h&&h.side==='camp'&&!h.dead)
    assert.equal(h.pack.bag.length,10)
    assert.equal(after.structures.filter(q=>q.kind==='bed'&&q.owner===id).length,1)
  }
  assert(after.chat.some(q=>q.speaker==='yan-family'&&q.tick>w.t))
  assert(after.chat.some(q=>q.speaker==='yan-family'&&q.tick>after.chat.findLast(v=>v.kind==='self').tick))
  console.log('PASS one agreement, two walks, two beds, unique resident answered from the same screen at',after.t)
  g.verify();ok=true
}catch(e){
  console.error(await g.text())
  await g.shot('failed')
  throw e
}finally{await g.close(ok)}
