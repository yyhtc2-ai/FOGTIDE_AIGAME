/** Operate the shipping Electron UI. Only isolated starting profiles are seeded with test items. */
import assert from 'node:assert/strict'
import {writeFile} from 'node:fs/promises'
import path from 'node:path'
import {openGame,opt} from './play.mjs'
import {makeFixture} from './fixtures.mjs'
import {identify} from './binary-id.mjs'

const run=opt('run','item-window-'+Date.now())
if(!opt('run'))process.argv.push('--run='+run)
const binary=opt('exe')?await identify(opt('exe')):null
const report=[]
const trial=makeFixture(run,'bench','medium',s=>{
  const h=s.player,p=h.pack
  for(const b of s.w.beasts)b.active=false
  for(const a of s.w.humans.slice(1)){
    a.mindState.next=s.t+6000;a.x=10;a.z=0
  }
  h.x=2;h.z=-.2
  s.w.structures.push({kind:'bench',key:'item-bench',x:3.8,z:1.3})
  const ice={x:1.8,z:-1.55}
  s.w.structures.push({...ice,kind:'cooler',key:'item-cooler',built:'camp'})
  s.w.crates.push({...ice,id:'item-cooler',name:'冰盐柜',storage:'cooler',faction:'camp',rev:0,bag:Array(9).fill(null)})
  s.w.fuel=3000
  p.bag=p.bag.map(()=>null)
  p.bag[0]=s.make('satchel')
  p.bag[1]=s.make('clam',3)
  p.bag[2]=s.make('salt',2)
  p.bag[3]=s.make('tideleaf',3)
  p.bag[4]=s.make('drawing')
  p.bag[5]=s.make('hardwood',2)
  p.bag[6]=s.make('plank',2)
  s.camp.bag[0]=s.make('hardwood',2)
})
const g=await openGame(trial.profile)
const {page,click,shot,key,wait,resize}=g
const act=k=>page.locator('[data-act="'+k+'"]:visible').first()
const world=()=>page.locator('#board[hidden]').waitFor({state:'attached'})
const mark=async label=>{
  await page.waitForTimeout(130)
  const errors=await g.check(label)
  await shot(label)
  report.push({label,errors})
}
const recipe=async id=>{
  await act('recipe:'+id).scrollIntoViewIfNeeded()
  await act('recipe:'+id).hover()
  await act('makeBatch:'+id).waitFor()
}
const select=async id=>{
  for(let i=0;i<10&&!await act('use:'+id).isVisible();i++){
    await act('switch').click()
    await page.waitForTimeout(150)
  }
  await click('use:'+id)
}
let done=false
try{
  await resize(1440,810)
  await click('resume');await wait('.goal')
  await key('Tab');await wait('#board.show-bag')
  await click('bag:0',{button:'right'})
  await act('overflow:7').waitFor()
  assert.match(await act('gear:body').innerText(),/苇编挎包/)
  await click('bag:3',{modifiers:['Control']})
  await click('overflow:7')
  await act('overflow:7').filter({hasText:'潮菜'}).waitFor()
  await click('bag:4',{button:'right'})
  await act('bag:4').filter({hasText:'空位'}).waitFor()
  await mark('01-satchel')
  await resize(1024,620);await mark('02-small-bag')
  await key('Escape');await world()
  const toggleLarge=async()=>{
    await key('Escape');await click('settings');await click('opt:large')
    await key('Escape');await key('Escape');await wait('.goal')
  }
  await toggleLarge()
  await key('Tab');await wait('#board.show-bag')
  await click('bag:1',{modifiers:['Alt']})
  await mark('02a-large-satchel')
  await key('Escape');await world()
  await select('camp');await wait('#board.show-box')
  await mark('02b-large-chest')
  await resize(1280,960);await mark('02c-tall-chest')
  await key('Escape');await world()
  await resize(1440,810)
  await toggleLarge()
  await key('b');await recipe('plank')
  assert.equal(await act('makeBatch:plank').isDisabled(),true)
  assert.match(await page.locator('.formula').innerText(),/2 \/ 4/)
  await key('Escape');await world()
  await select('camp');await wait('#board.show-box')
  await mark('03-open-box')
  await key('b');await recipe('plank')
  assert.match(await page.locator('.formula').innerText(),/营地木箱优先/)
  assert.equal(await act('makeBatch:plank').isEnabled(),true)
  await mark('04-cost')
  await click('makeBatch:plank')
  // A one-second recipe can finish as the drawer closes.
  await wait('.working')
  await world();await page.waitForSelector('.working',{state:'hidden'})
  assert.equal(await act('pocket:6').locator('b').innerText(),'3')
  await key('b');await recipe('locker')
  assert.match(await page.locator('.formula').innerText(),/3 \/ 3/)
  await click('makeBatch:locker');await world()
  await page.getByText('右键收起',{exact:false}).first().waitFor()
  await page.mouse.click(710,450,{button:'right'})
  await page.getByText('右键收起',{exact:false}).first().waitFor({state:'hidden'})
  await select('camp-pot');await wait('#board.show-stand')
  await click('box:kettle-camp-pot');await wait('.kettle')
  for(const [index,slot] of [1,2,3,3].entries()){
    await click('bag:'+slot,{modifiers:['Shift']})
    await act('box:'+index).locator('.glyph').waitFor()
  }
  await mark('05-kettle')
  assert(await act('cook').isEnabled())
  await click('cook');await wait('#board.show-stand')
  await wait('[data-act="serve"]')
  await mark('06-simmer')
  await key('Escape');await world();await key('Escape');await click('menu');await g.title()
  const w=trial.snapshot(),pot=w.structures.find(q=>q.key==='camp-pot')
  assert.equal(pot.batch.product,'chowder');assert(pot.batch.ready>w.t)
  assert.equal(w.prepared[0].id,'locker')
  assert.equal(w.crates[0].bag[0],null)
  assert.equal(w.humans[0].pack.gear.body.contents[7].id,'tideleaf')
  assert.deepEqual(w.humans[0].learned,['locker','plank'])
  await click('resume');await wait('.goal')
  await select('camp-pot')
  await page.locator('[data-act="serve"]:enabled').waitFor({timeout:13500})
  await click('serve');await wait('[data-act="box:kettle-camp-pot"]')
  await key('Escape');await world()
  await key('b');await recipe('locker')
  assert.match(await act('makeBatch:locker').innerText(),/继续放置/)
  await mark('07-resumed')
  await click('makeBatch:locker');await world()
  await page.getByText('右键收起',{exact:false}).first().waitFor()
  await key('r');await key('r')
  let validSite=false
  for(const [x,y] of [[745,491],[745,509],[770,491],[720,509],[695,428],[720,416],[770,435]]){
    await page.mouse.move(x,y)
    validSite=await page.waitForFunction(()=>document.querySelector('#siteStatus:not(.coral)')?.textContent.includes('放置 榫木箱'),null,{timeout:330}).then(()=>true,()=>false)
    if(validSite)break
  }
  assert(validSite,'a valid building preview must be reachable from the test camp')
  assert.match(await page.locator('#siteStatus').innerText(),/90°/)
  await mark('08-valid-site')
  await key('Space');await wait('.working')
  await page.waitForSelector('.working',{state:'hidden',timeout:8500})
  const chest='locker-'+w.prepared[0].tx
  await select(chest);await wait('#board.show-stand')
  await click('box:'+chest);await wait('#board.show-box')
  await act('box:8').waitFor()
  await click('overflow:7',{modifiers:['Shift']})
  await act('box:0').filter({hasText:'潮菜'}).waitFor()
  await mark('09-stored')
  await click('box:0',{modifiers:['Shift']})
  await act('box:0').locator('.glyph').waitFor({state:'hidden'})
  await key('Escape');await world()
  await select('item-cooler');await wait('#board.show-stand')
  await click('box:item-cooler');await wait('.cooler')
  await click('bag:2',{modifiers:['Shift']})
  await page.getByText('这件东西不符合容器要求。',{exact:false}).first().waitFor()
  await click('bag:1',{modifiers:['Shift']})
  await act('box:0').filter({hasText:'贝肉'}).waitFor()
  await mark('10-cooler')
  await key('Escape');await world()
  await key('Escape');await click('menu');await g.title()
  const final=trial.snapshot(),slots=final.humans[0].pack.bag
  const chilled=final.crates.find(q=>q.id==='item-cooler').bag.filter(Boolean)
  assert.equal(chilled.length,1);assert.equal(chilled[0].id,'clam');assert.equal(chilled[0].n,2)
  assert.equal(slots.find(q=>q?.id==='salt').n,1)
  assert.equal(slots.filter(a=>a?.id==='chowder').length,1)
  assert.equal(final.structures.find(q=>q.key==='camp-pot').batch,undefined)
  assert(!final.prepared?.length)
  assert.equal(final.completed.filter(q=>q.tx===w.prepared[0].tx&&q.key===chest).length,1)
  assert.equal(final.structures.filter(q=>q.key===chest&&q.rotation===2).length,1)
  assert(!final.crates.find(q=>q.id===chest).bag.some(Boolean))
  assert.equal(final.humans[0].pack.gear.body.contents[7],null)
  assert.equal(slots.find(q=>q?.id==='tideleaf').n,1)
  assert.equal(final.diary.filter(e=>e.type==='prepare').length,1)
  g.verify()
  await writeFile(path.join(g.out,'item-window.json'),JSON.stringify({binary,report,learned:final.humans[0].learned,paid:w.prepared,completed:final.completed,chilled,food:slots.find(a=>a?.id==='chowder')},null,2))
  assert(!report.some(r=>r.errors.length),'layout report contains errors')
  done=true
  console.log('PASS inventory, open-only crafting, first learning, four-slot pot, save, serve, place one prepaid locker and transfer via satchel, cooler filter')
}catch(e){console.log(await g.text());await shot('failure');throw e}
finally{await g.close(done)}
