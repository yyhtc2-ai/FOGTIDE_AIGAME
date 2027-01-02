// Isolated, already stocked test profile. The game receives only desktop key and pointer events.
import {openGame,opt} from './play.mjs'
import {makeFixture} from './fixtures.mjs'
import {identify} from './binary-id.mjs'
import assert from 'node:assert/strict'
import {writeFile} from 'node:fs/promises'
import path from 'node:path'

const binary=opt('exe')?await identify(opt('exe')):null
const trial=makeFixture(opt('run','craft-window'),'bench','medium',s=>{
  const h=s.player
  h.pack.bag[5]=s.make('rush',10)
  h.pack.bag[6]=s.make('cord',1)
  h.pack.bag[7]=s.make('twig',7)
  h.pack.dry=2
  for(const a of s.w.humans.slice(1))a.mindState.next=s.t+1200
})
const game=await openGame(trial.profile)
const {page,click,shot,key}=game
const button=k=>page.locator('[data-act="'+k+'"]:visible').first()
const pause=ms=>page.waitForTimeout(ms)
const enter=async k=>{await key(k);await page.waitForSelector('#board.show-make')}
const bag=async()=>{await key('Tab');await page.waitForSelector('#board.show-bag')}
const world=()=>page.waitForSelector('#board[hidden]',{state:'attached'})
const select=async id=>{
  const b=button('recipe:'+id)
  await b.scrollIntoViewIfNeeded();await b.hover()
  await button('makeBatch:'+id).waitFor()
}
const cursor=async n=>page.waitForFunction(n=>document.querySelector('#cursorItem:not([hidden]) b')?.textContent===String(n),n)
const count=async(i,n)=>page.waitForFunction(([i,n])=>document.querySelector('[data-act="pocket:'+i+'"] b')?.textContent===String(n),[i,n],{timeout:8600})
const mark=async name=>{await shot(name);console.log('PASS',name)}
let ok=false
try{
  await game.resize(1440,810)
  await click('resume');await page.waitForSelector('.goal')
  await bag()
  await button('bag:7').click({modifiers:['Control']});await cursor(3)
  await button('bag:8').click({modifiers:['Control']});await cursor(2)
  assert.equal(await button('bag:7').locator('.quantity').innerText(),'4')
  assert.match(await button('bag:8').innerText(),/枝条/)
  await mark('split-4-1-2')
  await button('bag:8').click();await page.waitForSelector('#cursorItem[hidden]',{state:'attached'})
  await key('Escape');await world()
  await enter('b');await select('bed')
  await page.keyboard.down('Space');await pause(130)
  await page.waitForSelector('#board.show-make')
  await page.keyboard.up('Space');await world()
  await page.getByText('右键收起',{exact:false}).first().waitFor()
  await count(5,6)
  await page.mouse.click(815,360,{button:'right'})
  await page.getByText('右键收起',{exact:false}).first().waitFor({state:'hidden'})
  await enter('b');await select('bed')
  assert.match(await button('makeBatch:bed').innerText(),/继续放置/)
  await mark('prepared')
  await click('makeBatch:bed');await world()
  await page.getByText('右键收起',{exact:false}).first().waitFor()
  await key('r');await key('r')
  let site
  for(const [x,y] of [[658,512],[650,474],[690,495],[717,506],[788,440],[795,483],[656,437],[759,526],[655,537],[692,421]]){
    await page.mouse.move(x,y)
    if(await page.waitForFunction(()=>document.querySelector('#siteStatus:not(.coral)')?.textContent.includes('放置 草铺'),null,{timeout:220}).then(()=>true,()=>false)){
      site={x,y};break
    }
  }
  assert(site,'no building site found')
  assert(!await page.locator('#gestureHint').isVisible())
  // The HUD is patched by simulation updates and annotated by the next render.
  await page.locator('#siteStatus:not(.coral)').filter({hasText:/放置 草铺\s+90°/}).waitFor()
  await mark('valid-site')
  await key('Space')
  await page.waitForSelector('.working')
  await page.waitForSelector('.working',{state:'hidden',timeout:6300})
  await count(5,6)
  await mark('placed')
  await enter('CapsLock');await select('cord')
  // First mouse press is not a repeating job.
  const make=button('makeBatch:cord')
  await make.hover();await page.mouse.down();await pause(1150)
  await page.waitForSelector('#board.show-make')
  await page.mouse.up()
  await world();await count(5,4);await mark('one-batch')
  await enter('b');await select('cord')
  await make.click()
  await page.waitForFunction(()=>document.querySelector('button[data-act="makeBatch:cord"]')?.textContent.includes('按住连做'))
  await make.hover();await page.mouse.down()
  await pause(2560)
  await page.mouse.up()
  await world();await page.waitForSelector('.working',{state:'hidden',timeout:5800})
  await mark('held-batch')
  await key('Escape');await click('menu');await game.title()
  const w=trial.snapshot(),p=w.humans[0].pack
  const stock=k=>p.bag.filter(q=>q?.id===k).reduce((n,q)=>n+q.n,0)
  const beds=w.structures.filter(q=>q.kind==='bed')
  const facts={binary,size:w.region.size,seed:w.region.seed,humans:w.humans.map(q=>q.name),t:w.t,site,beds,
    stock:{twig:stock('twig'),rush:stock('rush'),cord:stock('cord')},prepared:w.prepared}
  console.log(JSON.stringify(facts))
  assert.deepEqual(facts.stock,{twig:7,rush:0,cord:3})
  assert.equal(beds.length,1);assert.equal(beds[0].rotation,2)
  assert(!w.prepared?.length);assert.equal(w.humans.length,5)
  game.verify()
  await writeFile(path.join(game.out,'craft-results.json'),JSON.stringify(facts,null,2))
  ok=true
}catch(e){console.error((await game.text()).slice(-545));await shot('failed');throw e}
finally{await game.close(ok)}
