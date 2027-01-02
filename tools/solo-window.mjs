import assert from 'node:assert/strict'
import {build} from 'esbuild'
import {identify,sha} from './binary-id.mjs'
import path from 'node:path'
import {writeFile,readdir,readFile} from 'node:fs/promises'
import {flag,opt,openGame} from './play.mjs'

const direct=flag('solo-debug')
// Never start a model in QA, even if an old installed copy is available on the machine.
if(opt('language'))assert.ok(direct&&!flag('web'))
process.env.FOGTIDE_LANGUAGE_HOME=path.resolve('build','solo-disabled-language')
const bundle=await build({entryPoints:['packages/contracts/roster.ts'],bundle:true,platform:'node',format:'esm',write:false})
const {soloCast}=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
const binary=opt('exe')?await identify(opt('exe')):null
const hashes={}
for(const [k,file] of Object.entries({main:'main.cjs',preload:'preload.cjs',simulation:'simulation.cjs',renderer:'view/game.js'})){
  hashes[k]=await sha(path.join('build/runtime',file))
  if(binary)assert.equal(binary[k],hashes[k],k+' differs from build/runtime')
}
const g=await openGame()
const {page,web,click,wait,key,verify,shot,text,check,resize,out,title,profile}=g
const jump=async id=>page.selectOption('#soloCast',id)
async function resumeTrial(){
  if(web||!await page.locator('.pause.panel').isVisible())return
  console.log('Resume isolated desktop after blur')
  await page.bringToFront()
  await page.waitForFunction(()=>document.hasFocus(),null,{timeout:6500})
  await click('back')
  await page.locator('.pause.panel').waitFor({state:'hidden'})
}
const watch='.soloWatch'
const data=key=>page.locator(watch).getAttribute('data-'+key)
const results=[]
const layout=async label=>{
  assert.deepEqual(await check(label),[],label)
  const overlaps=await page.evaluate(()=>{
    const box=s=>document.querySelector(s)?.getBoundingClientRect()
    const errors=[]
    for(const k of ['.soloWatch','.soloKeys','.castCard','.posePaper','.specimenFields','#soloCast','#poseFrame']){
      const a=box(k)
      if(!a?.width)continue
      if(a.top<0||a.bottom>innerHeight+1||a.left<0||a.right>innerWidth+1)errors.push(k+' outside')
      if(k!=='.soloWatch')continue
      for(const b of ['.righthead','.quick','.callout','.soloKeys','.pockets','.goal','.heard','.manifest']){
        const v=box(b)
        if(v?.width&&a.left<v.right&&a.right>v.left&&a.top<v.bottom&&a.bottom>v.top)errors.push(k+' / '+b)
      }
    }
    return errors
  })
  assert.deepEqual(overlaps,[],label)
}
const selector=k=>`[data-act="${k}"]`
const exists=async k=>page.locator(selector(k)).isVisible()
const leave=async()=>{await key('Escape');await click('menu');await title()}
async function setup(){
  await wait('#soloCast')
  const ids=await page.locator('#soloCast option').evaluateAll(els=>els.map(el=>el.value))
  assert.deepEqual(ids,soloCast.map(c=>c.id))
  const original=await page.inputValue('#soloCast')
  await page.fill('#seed','FOG-01')
  await click('cast:prev')
  assert.notEqual(await page.inputValue('#soloCast'),original)
  await click('cast:next')
  assert.equal(await page.inputValue('#soloCast'),original)
  assert.equal(await page.inputValue('#seed'),'FOG-01')
}
async function inspect(who,index){
  const {name,id,hp}=who
  if(index)await click('new')
  await wait('#soloCast')
  await jump(id)
  const small=index===1,large=index===2
  await click('size:'+(large?'large':index===0?'medium':'small'))
  await click('tutorial:'+(index%2?'no':'yes'))
  await page.fill('#seed','FOG-01')
  assert.equal(await page.inputValue('#soloCast'),id)
  assert.equal(await page.locator('#soloPortrait').getAttribute('aria-label'),name+'的开局外观')
  assert.match(await page.locator('.castValues').innerText(),new RegExp('生命\\s*'+hp))
  {
    await layout('select-'+id)
    await shot(small?'small-picker':large?'large-picker':'picker')
  }
  await click('embark')
  await wait(watch)
  assert.equal(await data('actor'),id)
  assert.equal(await exists('chat'),false)
  assert.equal(await exists('mayday'),false)
  assert.equal(await page.locator('.soloWatch header b').innerText(),name)
  assert.match(await page.locator(watch).innerText(),new RegExp('生命\\s*'+hp+'\\.00'))
  const initial=Number(await data('step'))
  assert.ok(index%2?initial<6000:initial>=6000)
  {
    await layout('field-'+id)
    await shot(small?'small-field':large?'large-field':'field')
    await resumeTrial()
    await key('F2');assert.ok(!await page.locator(watch).isVisible())
    await resumeTrial()
    await key('F2');await wait(watch)
    await key('Enter');assert.equal(await page.locator('#say').isVisible(),false)
    assert.ok(!(await text()).includes('没有同伴'))
  }
  await resumeTrial()
    await page.keyboard.down('d')
  try{await wait('.soloWatch[data-state="walk"]')}
  finally{await page.keyboard.up('d')}
  await wait('.soloWatch[data-state="idle"]')
  assert.ok(Number(await data('step'))>initial)
  await key('F3');await wait('.specimen')
  assert.match(await page.locator('.specimen h2').innerText(),new RegExp(name))
  const commands=await page.locator('#soloMotion option').count()
  const clothes=await page.locator('#soloOutfit option').count()
  const cues=await page.locator('#soloCue option').count()
  assert.ok(commands>=16&&clothes>=14&&cues>=40)
  assert.equal(await page.locator('#soloCue option[value="reply"]').count(),0)
  await page.selectOption('#soloMotion','strike')
  assert.equal(await page.inputValue('#soloCue'),'strike')
  await page.selectOption('#soloOutfit',small?'spear':'hammer')
  assert.equal(await page.inputValue('#soloCue'),small?'strike':'sweep')
  await click('view:next')
  const counter=page.locator('#poseCounter')
  const first=await counter.innerText()
  assert.match(first,/攻击\s*\d+ \/ 6/)
  assert.equal(await page.locator(selector('view:play')).innerText(),'播放')
  await click('view:prev')
  assert.notEqual(await counter.innerText(),first)
  {
    await key('ArrowRight');assert.equal(await counter.innerText(),first)
    await key('ArrowLeft');assert.notEqual(await counter.innerText(),first)
    await key('Space');assert.equal(await page.locator(selector('view:play')).innerText(),'暂停')
    await key('Space');assert.equal(await page.locator(selector('view:play')).innerText(),'播放')
    for(const side of ['W','E']){
      await click('view:'+side)
      assert.ok(await page.locator(selector('view:'+side)+'.on').isVisible())
    }
    await layout('motion-'+id)
    await shot(small?'small-motion':large?'large-motion':'motion')
    await click('view:play')
    const start=await counter.innerText()
    await page.waitForFunction(t=>document.querySelector('#poseCounter').innerText!==t,start)
  }
  await page.selectOption('#soloMotion','fell')
  assert.equal(await page.inputValue('#soloCue'),'chop')
  assert.equal(await page.locator('.specimenSides button').count(),2)
  await click('view:W');await click('view:next')
  assert.match(await counter.innerText(),/砍树\s*\d+ \/ 8/)
  await click('audition')
  await page.selectOption('#soloCue','timber')
  await click('audition')
  await click('view:E')
  if(index===0)await shot('felling')
  await page.selectOption('#soloCue','impact')
  await click('audition')
  assert.ok(!(await text()).includes('设备未就绪'))
  await key('F3');await wait(watch)
  assert.equal(await data('actor'),id)
  assert.ok(!(await page.locator(watch).innerText()).includes('碎岩锤'))
  {
    const beforeSpace=await data('step')
    await key('Space')
    await page.waitForFunction(t=>document.querySelector('.soloWatch').dataset.step!==t,beforeSpace)
    assert.match(await page.locator(watch).innerText(),/耐力\s*100.00/)
    await key('m');await wait('#chart')
    assert.match(await text(),/发现 \d+ \/ \d+/)
    await key('Escape')
    await key('i');await wait('#fitting')
    assert.ok((await page.locator('#board').innerText()).includes(name))
    if(!index)await shot('bag')
    await key('Escape')
    await key('b');await wait('.formula');await key('Escape')
    await key('F1');await wait('.handbook')
    for(let i=0;i<7;i++){
      await click('page:'+i)
      assert.doesNotMatch(await page.locator('#chapter').innerText(),/阿岑|砚九|禾青|只托管老汀|向同屏求救/)
    }
    await key('Escape')
  }
  await leave()
  assert.ok((await page.locator('.recent').innerText()).includes(name))
  assert.ok(await exists('workspace:normal'))
  results.push({id,name,commands,clothes,cues})
  console.log('OK',id,name)
}
async function desktopFiles(){
  const root=path.join(profile,'Tidebound-4','Debug')
  const files=await readdir(root,{withFileTypes:true})
  const branches=files.filter(f=>f.isDirectory()).map(f=>f.name)
  assert.equal(branches.length,results.length)
  const ids=[]
  for(const branch of branches){
    const read=async name=>JSON.parse(await readFile(path.join(root,branch,name+'.json'),'utf8'))
    const [a,b]=await Promise.all([read('a'),read('b')])
    const world=JSON.parse((b.rev>a.rev?b:a).json)
    assert.equal(world.solo,true)
    assert.equal(world.humans.length,1)
    assert.deepEqual(world.orders,[])
    assert.deepEqual(world.offers,[])
    assert.ok(world.chat.every(q=>q.kind!=='npc'))
    ids.push(world.humans[0].id)
  }
  assert.deepEqual(ids.sort(),results.map(q=>q.id).sort())
  assert.deepEqual(await readdir(path.join(profile,'Tidebound-4','Runs')).catch(e=>{if(e.code==='ENOENT')return [];throw e}),[])
}
try{
  page.setDefaultTimeout(14000)
  await resize(1440,810)
  await shot('title')
  if(direct){
    assert.ok(await exists('workspace:normal'))
    assert.match(await page.locator('#dialect').textContent(),/单人 Debug/)
    await click('new')
  }else{
    assert.ok(await exists('workspace:solo'))
    await click('workspace:solo')
  }
  await setup()
  for(const [i,who] of soloCast.entries()){
    if(i===1||i===2){
      await resize(i===1?1024:1440,i===1?620:810)
      await click('settings');await click('opt:large');await key('Escape');await title()
    }
    await inspect(who,i)
  }
  await click('resume');await wait(watch);assert.equal(await data('actor'),soloCast.at(-1).id)
  await leave()
  await click('log');await wait('.logbook')
  const first=page.locator('.logbook .record').filter({hasText:soloCast[0].name}).first()
  await first.click();await wait(watch);assert.equal(await data('actor'),soloCast[0].id)
  await leave()
  await click('workspace:normal');await wait(selector('workspace:solo'))
  assert.equal(await exists('resume'),false)
  if(!web)await desktopFiles()
  await click('workspace:solo');await wait(selector('workspace:normal'))
  assert.ok(await exists('resume'))
  await shot('solo-return')
  verify()
  await writeFile(path.join(out,'window.json'),JSON.stringify({direct,web,offline:flag('offline'),binary,hashes,errors:g.errors,external:g.external,results},null,2)+'\n')
  console.log('PASS',results.length,'select, start, move, inspect, audition, return, load and profile separation')
}catch(e){console.log(await text().catch(()=>''));await shot('error').catch(()=>{});throw e}
finally{await g.close()}
