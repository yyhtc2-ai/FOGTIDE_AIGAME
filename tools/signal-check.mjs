// First run npm run test:voyage, then pass --source=sailing-XXXXXX from its log.
import {openGame,flag,opt} from './play.mjs'
import {signalSample} from './fixtures.mjs'
import assert from 'node:assert/strict'
assert(!flag('web'))
const trial=signalSample(opt('run','signal'),opt('source'))
const w=trial.snapshot()
console.log(w.region.size,w.region.seed,'actual pilot archive, t =',w.t)
let time=0
for(const phase of ['dawn','persisted']){
  const g=await openGame(trial.profile)
  let ok=false
  try{
    const {page,key,wait,shot,click}=g
    await g.resize(1600,900);await click('resume');await wait('.goal')
    if(phase==='dawn'){
      await shot('awakening')
      await page.getByText('三座副灯应答了远航信号',{exact:false}).filter({visible:true}).first().waitFor({timeout:16000})
      await page.locator('.dawn.answered').filter({hasText:'第 29 日'}).waitFor()
      const room=await page.locator('.dawn.answered').evaluate(m=>{
        const me=m.getBoundingClientRect(),clock=document.querySelector('.almanac').getBoundingClientRect()
        return [me.top-clock.bottom,m.clientWidth-m.scrollWidth,innerHeight/2-me.bottom]
      })
      assert(room.every(n=>n>=0),'Signal banner overlaps clock, frame or action focus: '+room)
      await shot('answered')
    }
    await key('m');await wait('#chart');await click('survey')
    await page.getByText('已发信号').filter({visible:true}).first().waitFor({timeout:6500})
    await shot(phase)
    await key('Escape');await wait('.goal')
    await page.keyboard.down('s');await g.pauseBriefly(320);await page.keyboard.up('s')
    await key('Escape');await wait('.pause.panel')
    await click('menu');await g.title()
    const after=trial.snapshot()
    assert.equal(after.signal,28)
    assert.equal(after.diary.filter(q=>q.type==='signal').length,1)
    assert.equal(after.diedAt,null)
    assert(after.t>268800&&after.t>time)
    time=after.t
    console.log('PASS',phase,'day 29, step',time,'one signal, no game over')
    g.verify();ok=true
  }catch(e){
    console.error(await g.text())
    await g.shot('failed-'+phase)
    throw e
  }finally{await g.close(ok)}
}
