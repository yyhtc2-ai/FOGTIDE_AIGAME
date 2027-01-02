import {makeFixture} from './fixtures.mjs'
import {openGame,opt,flag} from './play.mjs'
import assert from 'node:assert/strict'
import path from 'node:path'
import {readFile,readdir} from 'node:fs/promises'

assert(!flag('web'),'The recovery scenarios require Windows saves.')
const name=opt('run','recover')
const list=opt('cases','one,both,death,rescue,hammer').split(',')
for(const variant of list){
  assert(['one','both','death','rescue','hammer'].includes(variant))
  const sample=makeFixture(name,variant)
  const g=await openGame(sample.profile)
  const {page,resize,click,key,wait,shot,check,verify,text,pauseBriefly:pause}=g
  const visible=async t=>page.getByText(t).filter({visible:true}).first().waitFor()
  const snap=async suffix=>{
    const issues=await check(variant+'-'+suffix)
    await shot(variant+'-'+suffix)
    return issues
  }
  const menu=async()=>{await key('Escape');await wait('.pause.panel');await click('menu');await g.title()}
  const pathOf=n=>path.join(sample.files,sample.id,n+'.json')
  let ok=false
  try{
    await resize(1280,720)
    await click('settings');await click('opt:large');await click('opt:mute');await key('Escape')
    if(variant==='one'||variant==='both'){
      await wait('.fault');await snap('warning')
      const warning=await page.locator('.fault').innerText()
      if(variant==='one')assert.match(warning,/较早一代/)
      else assert.match(warning,/已保留/)
      console.log(variant,'Warning: '+warning)
    }
    await click(variant==='both'?'retry':'resume')
    if(variant==='one'||variant==='both'){
      await wait('.goal');await snap('return');await menu()
      const w=sample.snapshot()
      if(variant==='one')assert.equal(w.branch,sample.id)
      else{
        assert.notEqual(w.branch,sample.id)
        for(const n of ['a','b'])assert.equal(await readFile(pathOf(n),'utf8'),'{"rev":')
      }
      assert.equal(w.region.seed,'FOG-01');assert(!w.humans[0].dead)
      console.log('PASS recovery',variant,'branch',w.branch,'tick',w.t)
    }
    if(variant==='death'){
      await wait('.critical')
      await key('Enter');await wait('#say')
      assert.match(await page.locator('#say').inputValue(),/救我/)
      const bounds=await page.evaluate(()=>{
        const box=q=>document.querySelector(q).getBoundingClientRect()
        const a=box('.critical'),b=box('#chat'),c=box('#say')
        return [a.bottom< b.top||a.right<b.left||a.left>b.right,a.bottom<c.top||a.right<c.left||a.left>c.right,a.top,a.bottom,b.top,c.top]
      })
      console.log('Countdown clear of chat and input',bounds)
      await snap('calling')
      assert.ok(bounds[1])
      await key('Enter');await pause(450)
      console.log('No listener',await text())
      await key('Escape')
      await page.locator('.death.panel').waitFor({timeout:22000})
      await snap('ended')
      const after=sample.snapshot()
      assert(after.humans[0].dead)
      assert.equal(after.t,after.humans[0].down+900)
      assert.equal(after.diedAt,after.t)
      await click('retry');await wait('.goal')
      await snap('new-branch')
      await menu();await click('log')
      await wait('.logbook')
      await snap('chronicle')
      assert.equal(await page.locator('.record').count(),2)
      const w=sample.snapshot()
      assert.notEqual(w.branch,sample.id);assert(w.t>=6000&&w.t<6250)
      assert(!w.humans[0].dead)
      assert.deepEqual(sample.snapshot(sample.id),after)
      await click('resume:'+sample.id)
      await wait('.death.panel')
      await click('menu');await g.title()
      assert(sample.snapshot().humans[0].dead)
      console.log('PASS final death at',after.t,'retry at',w.t,'old record still terminal')
    }
    if(variant==='rescue'){
      await wait('.goal');await visible('按住救起')
      const offer=async()=>{
        await key('e');await pause(390);await key('Enter');await wait('#say')
        const button=page.locator('[data-act^="write:确认 C"]').first()
        await button.waitFor()
        const prompt=await button.innerText()
        await button.click()
        assert.equal(await page.locator('#say').inputValue(),prompt)
        const accepted=page.locator('#messages .utterance').filter({hasText:'已确认向'})
        const n=await accepted.count()
        await key('Enter');await accepted.nth(n).waitFor()
        await button.waitFor({state:'hidden'})
        await key('Escape');await wait('.goal')
        return prompt
      }
      const first=await offer()
      await page.keyboard.down('e');await visible('施救')
      await pause(720);await snap('holding')
      await page.keyboard.up('e');await visible('中断')
      const second=await offer();assert.notEqual(first,second)
      await page.keyboard.down('e');await visible('已经醒来')
      await page.keyboard.up('e');await snap('safe')
      await menu()
      const w=sample.snapshot(),a=w.humans[1]
      assert.equal(a.down,null);assert.equal(a.hp,30);assert(!a.dead)
      assert(!w.humans[0].pack.bag.some(q=>q?.id==='bandage'))
      console.log('PASS held E interrupted then completed',first,second,'patient',a.name,'HP',a.hp)
    }
    if(variant==='hammer'){
      await wait('.goal');await key('Tab');await wait('#fitting')
      const equip=page.locator('[data-act="item:equip"]')
      await visible('还需一个空格')
      assert(await equip.isDisabled())
      await snap('blocked')
      await click('bag:3',{modifiers:['Alt']});await click('item:stow')
      await visible('目前是空的');await click('bag:0',{modifiers:['Alt']})
      await snap('allowed')
      await click('item:equip')
      await page.locator('[data-act="gear:mainHand"]').filter({hasText:'碎岩锤'}).waitFor()
      await snap('equipped')
      await key('Tab');await menu()
      const w=sample.snapshot(),p=w.humans[0].pack
      assert.equal(p.gear.mainHand.id,'hammer');assert.equal(p.gear.offHand,null)
      assert.equal(p.bag[0].id,'hatchet');assert.equal(p.bag[3].id,'tinder')
      assert(w.crates[0].bag.some(q=>q?.id==='tideleaf'))
      assert.equal(p.bag.length,15)
      console.log('PASS dual hands',p.gear.mainHand.id,p.gear.offHand,'01/04',p.bag[0].id,p.bag[3].id)
    }
    verify();ok=true
  }catch(e){
    console.error(variant,await text());await shot('failed-'+variant);throw e
  }finally{await g.close(ok)}
}
