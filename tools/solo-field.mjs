// Native five-person acceptance. Only the starting inventory is staged, in isolated test saves.
// Inputs are real mouse / keyboard events. The read-only observer records the on-screen F2 monitor.
import assert from 'node:assert/strict'
import path from 'node:path'
import {writeFile} from 'node:fs/promises'
import {flag,opt,openGame} from './play.mjs'
import {fieldCast,makeSoloField} from './fixtures.mjs'
import {identify} from './binary-id.mjs'

assert(flag('solo-debug')&&flag('offline')&&!flag('web'),'Run with --solo-debug --offline')
process.env.FOGTIDE_LANGUAGE_HOME=path.resolve('build','solo-disabled-language')
const run=opt('run','solo-field-'+Date.now())
if(!opt('run'))process.argv.push('--run='+run)
const actors=fieldCast.map(q=>q.name)
assert.deepEqual(actors,['老汀','阿岑','禾青','陆栖','砚九'])
const result={binary:opt('exe')?await identify(opt('exe')):null,seed:'FOG-01',size:'medium',offline:true,
  muted:flag('mute-audio'),kit:{9:'hatchet',0:'spear'},rows:[]}

for(const {id,name} of fieldCast)for(let attempt=0;attempt<4;attempt++){
  const trial=makeSoloField(run,id),initial=trial.snapshot().humans[0],g=await openGame(trial.profile)
  const {page,resize,key,click,shot,wait,verify,out}=g
  const watch=page.locator('.soloWatch'),frames={}
  const read=async (text,timeout=9000)=>{
    const until=Date.now()+timeout
    while(Date.now()<until){
      const state=await page.waitForFunction(q=>{
        if(document.querySelector('.pause.panel'))return 'paused'
        return document.querySelector('.soloWatch')?.innerText.includes(q)?'seen':false
      },text,{timeout:Math.max(1,until-Date.now())})
      if(await state.jsonValue()==='seen')return
      console.log('Resuming paused solo trial',name,text)
      await page.bringToFront()
      await page.waitForFunction(()=>document.hasFocus(),null,{timeout:4500})
      await click('back');await page.locator('.pause.panel').waitFor({state:'hidden'})
    }
    throw Error('Solo field did not reach '+text)
  }
  const record=async label=>{
    frames[label]={tick:Number(await watch.getAttribute('data-step')),field:await watch.innerText()}
    await shot(id+'-'+label)
  }
  let done=false
  try{
    page.setDefaultTimeout(13500)
    await resize(1440,810)
    assert.match(await page.locator('#dialect').innerText(),/单人 Debug/)
    await page.bringToFront()
    await page.waitForFunction(()=>document.hasFocus())
    await page.evaluate(()=>{window.blurCount=0;window.addEventListener('blur',()=>window.blurCount++)})
    await click('resume');await wait('.soloWatch[data-actor="'+id+'"]')
    await page.waitForSelector('#wait[hidden]',{state:'attached'})
    await read('空手')
    assert.equal(await page.locator('.soloWatch header b').innerText(),name)
    await page.evaluate(()=>{
      const list=window.fieldSounds=[]
      const observe=()=>{
        const node=document.querySelector('.soloWatch')
        const sound=node?.innerText.match(/最近音效\s*([^\n]+)/)?.[1]?.trim()
        if(sound&&sound!==list.at(-1)?.sound)list.push({sound,tick:Number(node.dataset.step)})
      }
      new MutationObserver(observe).observe(document.body,{childList:true,subtree:true,characterData:true})
    })
    await page.keyboard.down('Control')
    try{await page.mouse.click(940,434)}finally{await page.keyboard.up('Control')}
    await page.getByText('攻击需要装备片石斧、潮叉或碎岩锤。',{exact:false}).first().waitFor()
    assert.equal(await watch.getAttribute('data-state'),'idle')
    const covered=await page.evaluate(()=>{
      const box=document.querySelector('#notice').getBoundingClientRect()
      return ['.pockets','.soloWatch','.callout','.manifest','.observatory','.goal'].filter(sel=>{
        const r=document.querySelector(sel)?.getBoundingClientRect()
        return r&&r.width&&r.left<box.right&&r.right>box.left&&r.top<box.bottom&&r.bottom>box.top
      })
    })
    assert.deepEqual(covered,[],'Warning overlaps HUD')
    await record('blocked')
    await read('空手');await key('9');await read('片石斧 × 24')
    await page.mouse.click(623,297)
    await wait('.soloWatch[data-state="fell"]')
    await read('15 f')
    await record('impact')
    assert.match(frames.impact.field,/砍树 · 向左/)
    for(let k=0;k<4;k++)await key('e')
    await read('砍树 · 向右',1800)
    await record('rotated')
    await key('F3');await wait('.specimen')
    assert.equal(await page.inputValue('#soloMotion'),'fell')
    assert.equal(await page.inputValue('#soloCue'),'chop')
    assert(await page.locator('.specimenSides [data-act="view:E"].on').isVisible())
    await click('audition');await shot(id+'-sample')
    await page.bringToFront()
    await page.waitForFunction(()=>document.hasFocus())
    await key('F3');await wait('.soloWatch')
    for(let k=0;k<4;k++)await key('e')
    await read('片石斧 × 23',18000)
    await page.waitForFunction(()=>window.fieldSounds.some(q=>q.sound==='倒木落地'),null,{timeout:6000})
    await record('land')
    await wait('.soloWatch[data-state="idle"]')
    await key('0');await read('潮叉 × 30')
    let aim=false
    await page.keyboard.down('Control')
    try{
      for(const [x,y] of [[1030,330],[370,450],[895,500],[885,280],[440,370]]){
        await page.mouse.move(x,y)
        if(await page.waitForFunction(()=>document.querySelector('#gestureHint:not([hidden])')?.textContent.includes('向这里挥击'),null,{timeout:450}).then(()=>true,()=>false)){
          await page.mouse.click(x,y);aim=true;break
        }
      }
    }finally{await page.keyboard.up('Control')}
    assert(aim)
    await read('落空')
    await record('miss')
    const sounds=await page.evaluate(()=>window.fieldSounds)
    for(const cue of ['挥斧','落斧 · 木质','松针洒落','树干断裂','倒木落地','轻挥 · 破风'])assert(sounds.some(q=>q.sound===cue),cue+JSON.stringify(sounds))
    await key('Escape');await click('menu');await g.title()
    const w=trial.snapshot(),h=w.humans[0],p=h.pack,n=w.nodes.find(q=>q.key==='brush-home')
    assert(w.solo&&w.humans.length===1&&h.id===id&&w.orders.length===0&&w.offers.length===0)
    assert.equal(h.impact,false);assert(Number.isInteger(h.contact))
    assert.equal(p.dry,initial.pack.dry+1)
    assert.equal(p.gear.mainHand.id,'spear');assert.equal(p.gear.mainHand.uses,30)
    assert.equal(p.bag[9].id,'hatchet');assert.equal(p.bag[9].uses,23)
    assert.equal(n.count,1)
    const hardwood=w.ground.filter(q=>q.stack.id==='hardwood')
    assert.equal(hardwood.length,1)
    assert.equal(hardwood[0].stack.n,3)
    assert.deepEqual(n.stems.filter(q=>q.fall).map(q=>q.fall.by),[id])
    verify()
    result.rows.push({id,name,fitness:h.fitness,frames,sounds,wood:p.dry,hardwood:hardwood[0].stack.n,hatchet:p.bag[9].uses,spear:p.gear.mainHand.uses,
      contact:h.contact,hit:h.impact,trees:n.count,errors:g.errors,external:g.external})
    await writeFile(path.join(out,'field.json'),JSON.stringify(result,null,2)+'\n')
    console.log('PASS',name,'solo, empty hand, left and right tree, F3, landing, miss, persistence',p.dry,p.bag[9].uses,p.gear.mainHand.uses)
    done=true;break
  }catch(e){
    if(attempt<3&&await page.evaluate(()=>window.blurCount>0)&&!g.errors.length&&
      (e.name==='TimeoutError'||await page.locator('.pause.panel').isVisible())){
      console.warn('Interrupted by blur, restarting isolated character trial',name,attempt+1)
      continue
    }
    console.log('Recorded',await page.evaluate(()=>window.fieldSounds))
    console.log('Failed',name,(await g.text().catch(()=>'')).slice(-530))
    await shot(id+'-failure').catch(()=>{})
    throw e
  }finally{await g.close(done)}
}
assert.equal(result.rows.length,5)
console.log('SOLO FIELD PASS',run,result.rows.length)
