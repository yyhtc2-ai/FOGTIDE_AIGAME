/** Select all survivors using actual window input. Read only the game's own commits. */
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFile,readdir,writeFile} from 'node:fs/promises'
import path from 'node:path'
import {identify} from './binary-id.mjs'
import {openGame,opt,flag} from './play.mjs'

assert(flag('offline')&&!flag('web'))
if(!opt('run'))process.argv.push('--run=journeys-'+Date.now())
const {people,fingerprint}=JSON.parse(await readFile('content/catalog.json','utf8'))
const ids=Object.keys(people),exe=opt('exe')
const results={inputs:exe?await identify(exe):null,offline:true,layouts:[],actors:[]}
const game=await openGame(),{page,click,key,wait,shot,resize}=game
const dir=path.join(game.profile,'Voyages')
const menu=async()=>{await key('Escape');await wait('.pause.panel');await click('menu');await game.title()}
async function inspect(dawn=false){
  const branch=await readFile(path.join(dir,'latest'),'utf8').then(s=>s.trim()).catch(async e=>{
    if(e.code!=='ENOENT')throw e
    return (await readdir(dir,{withFileTypes:true})).filter(v=>v.isDirectory()).map(v=>v.name).sort().at(-1)
  })
  assert.match(branch,/^[a-zA-Z0-9-]+$/)
  const pages=await Promise.all(['a','b'].map(async slot=>{
    const file=path.join(dir,branch,(dawn?'dawn-':'')+slot+'.json')
    const p=JSON.parse(await readFile(file,'utf8'))
    assert.equal(p.branch,branch)
    assert.equal(p.checksum,createHash('sha256').update(p.rev+':'+p.json).digest('hex'))
    return p
  }))
  const newest=pages.sort((a,b)=>b.rev-a.rev)[0],world=JSON.parse(newest.json)
  assert.equal(world.t,newest.tick)
  assert.equal(world.solo,undefined)
  assert.equal(world.config,fingerprint)
  assert.deepEqual(world.humans.map(h=>h.id).sort(),[...ids].sort())
  return {world,rev:newest.rev}
}
const active=()=>page.locator('.survivor[aria-pressed=true]').getAttribute('data-act')
let done=false
try{
  for(const large of [false,true]){
    if(large){await click('settings');await click('opt:large');await key('Escape')}
    await click('new');await wait('.party')
    for(const [w,h] of [[1440,810],[1024,620],[1280,720],[1920,1080],[1280,960]]){
      await resize(w,h)
      const name='select-'+w+'x'+h+(large?'-125':'-100')
      assert.deepEqual(await game.check(name),[],name)
      assert.equal(await page.locator('.survivor').count(),ids.length)
      for(const id of ids){
        const card=page.locator('[data-act="survivor:'+id+'"]'),d=people[id],text=await card.innerText()
        for(const token of [d.name,d.role,d.traits,d.intro,d.fitness,d.mind])assert(text.includes(token),text)
        assert(await card.evaluate(el=>{
          const portrait=el.querySelector('canvas')
          const rgba=portrait.getContext('2d').getImageData(0,0,portrait.width,portrait.height).data
          return rgba.some((a,i)=>i%4===3&&a>0)&&el.querySelector('.bio').getBoundingClientRect().top>=portrait.getBoundingClientRect().bottom
        }))
      }
      await page.mouse.move(2,2)
      await shot(name)
      results.layouts.push({w,h,large,cards:ids.length})
    }
    await key('Escape')
    if(large){await click('settings');await click('opt:large');await key('Escape')}
  }
  await resize(1440,810)
  for(const [i,id] of ids.entries()){
    const d=people[id],seed='海岸-'+(i+10),size=['small','medium','large'][i%3],tutorial=i%2===0
    await click('new')
    assert.equal(await active(),'survivor:'+(ids[i-1]??'keeper'))
    await click('size:'+size);await click('tutorial:'+(tutorial?'yes':'no'))
    const input=page.locator('#seed')
    await input.fill('海岸-1')
    await key(String(i))
    assert.equal(await input.inputValue(),seed)
    await click('survivor:'+ids[(i+1)%ids.length])
    if(i===1){await key('ArrowLeft')}
    else if(i===3){await key('4')}
    else await click('survivor:'+id)
    assert.equal(await active(),'survivor:'+id)
    assert.equal(await input.inputValue(),seed)
    assert((await page.locator('.lead').innerText()).includes(d.name))
    await shot('card-'+id)
    if(i===3)await key('Enter')
    else await click('embark')
    await wait('.goal')
    await game.pauseBriefly(160)
    assert.equal(await page.locator('#hud [data-act^="pocket:"]').count(),15)
    assert.equal(await page.locator('#hud .pocket.anchor').count(),3)
    await shot('camp-'+id)
    const wood=id==='cen'?'老汀':'阿岑',watch=id==='he'?'老汀':'禾青',east=id==='yan'?'老汀':'砚九'
    if(tutorial){
      const guide=await page.locator('.goal').innerText()
      assert(guide.includes(wood)&&guide.includes(watch)&&!guide.includes(d.name),guide)
    }
    await key('Enter');await wait('#say')
    await page.locator('.phrase').filter({hasText:'备柴 5 捆'}).first().click()
    assert((await page.locator('#say').inputValue()).startsWith(wood+'，'))
    await click('more')
    const suggestions=await page.locator('.phrase').evaluateAll(buttons=>buttons.map(b=>b.dataset.act))
    assert(suggestions.some(t=>t.startsWith('write:'+east+'，来营地')))
    assert(!suggestions.some(t=>t.startsWith('write:'+d.name+'，')))
    await key('Escape')
    await key('F1');await wait('#chapter')
    const guide=await page.locator('#chapter').innerText()
    assert(guide.includes(wood+'，去砍树')&&guide.includes(watch+'，别让灯灭了'),guide)
    await key('Escape')
    await menu()
    const {world:w,rev}=await inspect(),dawn=(await inspect(true)).world
    for(const state of [w,dawn]){
      assert.equal(state.humans[0].id,id)
      assert.equal(state.humans[0].side,'camp')
      assert(state.humans.every((h,i)=>h.pack.bag.length===15&&h.slotCarry===(i===0?true:undefined)))
      assert.equal(state.region.size,size)
      assert.equal(state.region.seed,seed)
      assert.equal(state.tutorial,tutorial)
    }
    assert.equal(dawn.t,tutorial?6000:0)
    assert((await page.locator('.recent').innerText()).includes(d.name))
    await click('resume');await wait('.goal')
    await game.pauseBriefly(210)
    await menu()
    const resumed=await inspect()
    assert(resumed.rev>rev&&resumed.world.t>w.t)
    assert.equal(resumed.world.branch,w.branch)
    assert.equal(resumed.world.humans[0].id,id)
    results.actors.push({id,name:d.name,seed,size,tutorial,pockets:w.humans[0].pack.bag.length,party:w.humans.map(h=>h.id),dawn:dawn.t,save:w.t,resumed:resumed.world.t,wood,watch,east})
    console.log('PASS',d.name,size,seed,w.t,'->',resumed.world.t)
  }
  await click('log');await wait('.logbook')
  assert.equal(await page.locator('.record').count(),ids.length)
  for(const {name,seed} of results.actors)assert((await page.locator('.record').filter({hasText:seed}).innerText()).includes(name))
  await shot('logbook')
  await page.locator('.record').filter({hasText:people.cen.name}).click();await wait('.goal')
  await menu()
  assert.equal((await inspect()).world.humans[0].id,'cen')
  game.verify()
  await writeFile(path.join(game.out,'journeys.json'),JSON.stringify(results,null,2)+'\n')
  console.log('PASS offline selection, keyboard, mouse, saves, resume and logbook',results.layouts.length,results.actors.length)
  done=true
}catch(e){console.log(await game.text());await shot('failure').catch(()=>{});throw e}
finally{await game.close(done)}
