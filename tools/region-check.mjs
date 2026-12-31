// T20 · measure actual maps separately from the synthetic 20+80 stress host.
import {identify,sha} from './binary-id.mjs'
import {makeMapCase,profileMap} from './fixtures.mjs'
import {openGame,opt,flag} from './play.mjs'
import {mkdir,writeFile,stat,readdir} from 'node:fs/promises'
import {setTimeout as delay} from 'node:timers/promises'
import assert from 'node:assert/strict'
import path from 'node:path'
const run=opt('run','regions'),cpu=flag('cpu')
const out=path.resolve('build','proof',run)
assert(/^[\w-]+$/.test(run))
const duration=Number(opt('seconds',cpu?'30':'21'))
assert(duration>=5&&duration<=240)
const sizes=opt('sizes','small,medium,large').split(',')
const sites=opt('sites','forest,camp,ford').split(',')
assert(sites.every(x=>['forest','camp','ford'].includes(x))&&sizes.every(x=>['small','medium','large'].includes(x)))
const trials=opt('mode','both')
const modes=trials==='both'?[false,true]:[trials==='arrival']
const scenes=[],failures=[]
const stats=v=>{
  if(!v.length)return {n:0}
  const a=v.slice().sort((a,b)=>a-b)
  const p=f=>+a[Math.ceil(a.length*f)-1].toFixed(2)
  return {n:a.length,p50:p(.5),p95:p(.95),p99:p(.99),max:p(1)}
}
await mkdir(out,{recursive:true})
const inputs=()=>!cpu&&opt('exe')?identify(opt('exe')):sha('content/catalog.json')
const before=await inputs()
async function render(size,site,arrival){
  const id=[size,site,arrival?'arrive':'spread'].join('-')
  const t=makeMapCase(run,size,site,arrival)
  const g=await openGame(t.profile)
  const {resize,page,key,click,wait,shot,title,verify}=g
  let ok=false
  try{
    await resize(1920,1080)
    // WebGL 2 immutable allocation requests, not a claim about physical GPU memory.
    // Install just before loading the world; no product hooks or altered motion.
    const dimensions=await page.evaluate(()=>{
      const sea=document.querySelector('#sea'),gl=sea.getContext('webgl2')
      if(!gl)throw Error('Expected WebGL2')
      const p=window.__regionTest={live:0,peak:0,bytes:0,maxBytes:0,ground:0,maxGround:0,rest:0,unmeasured:0}
      const textures=new WeakMap(),units=[]
      const active=gl.activeTexture,bind=gl.bindTexture,free=gl.deleteTexture,alloc=gl.texStorage2D
      let unit=gl.getParameter(gl.ACTIVE_TEXTURE)
      gl.activeTexture=function(slot){unit=slot;return active.call(this,slot)}
      gl.bindTexture=function(target,texture){
        if(target===gl.TEXTURE_2D)units[unit]=texture
        return bind.call(this,target,texture)
      }
      gl.deleteTexture=function(tex){
        const item=textures.get(tex)
        if(item){
          p.live--;p.bytes-=item.bytes;p.ground-=item.floor;textures.delete(tex)
        }
        return free.call(this,tex)
      }
      gl.texStorage2D=function(target,levels,format,w,h){
        const result=alloc.call(this,target,levels,format,w,h)
        const current=units[unit]
        if(target===gl.TEXTURE_2D&&current&&!textures.has(current)){
          if(format!==gl.SRGB8_ALPHA8&&format!==gl.RGBA8){p.unmeasured++;return result}
          let bytes=0
          for(let level=0;level<levels;level++)bytes+=Math.max(1,w>>level)*Math.max(1,h>>level)*4
          const floor=w===288&&h===288?1:0 // 8m ground squares at 36 px/m; includes cached sheets
          textures.set(current,{bytes,floor})
          p.live++;p.bytes+=bytes;p.ground+=floor
          p.peak=Math.max(p.peak,p.live);p.maxBytes=Math.max(p.maxBytes,p.bytes)
          p.maxGround=Math.max(p.maxGround,p.ground)
        }
        return result
      }
      return [innerWidth,innerHeight,sea.width,sea.height,devicePixelRatio]
    })
    const start=performance.now()
    await click('resume');await wait('.goal')
    const loadMs=Math.round(performance.now()-start)
    await delay(670)
    await shot(id+'-arrival')
    await page.evaluate(()=>{
      const v=window.__regionTest
      v.frames=[];v.times=[];v.failed=0
      let prev=0,time=0
      addEventListener('keydown',e=>{
        if((e.code==='KeyS'||e.code==='KeyW')&&!e.repeat&&document.querySelector('.controller')?.innerText.includes('托管 · '))time=performance.now()
      },true)
      requestAnimationFrame(function record(at){
        if(v.done)return
        if(prev&&at>prev)v.frames.push(at-prev)
        prev=at
        if(time){
          if(document.querySelector('.controller')?.innerText.includes('手动')){v.times.push(performance.now()-time);time=0}
          else if(performance.now()-time>1000){v.failed++;time=0}
        }
        requestAnimationFrame(record)
      })
    })
    const tests=Math.floor(duration/5)
    const begin=performance.now()
    for(let i=0;i<tests;i++){
      const controller=page.locator('.controller')
      await key('t');await controller.filter({hasText:'托管 · '}).waitFor()
      await delay(205)
      const k=i%2?'s':'w'
      await page.keyboard.down(k);await delay(370);await page.keyboard.up(k)
      await controller.filter({hasText:'手动'}).waitFor()
      if(i===1||i===2){
        await key('Tab');await wait('[data-act="bag:0"]')
        // Guard AI may already have put on the axe to prepare wood. Select a
        // real item by the label, and exercise both directions on every map.
        const hand=page.locator('[data-act="gear:mainHand"]')
        const swap=async label=>{
          const cell=page.locator('.pockets .cell').filter({hasText:label}).first()
          await cell.click({timeout:4000});await click('item:equip')
          await hand.filter({hasText:label}).waitFor({timeout:4000})
        }
        const wanted=i===1?'潮叉':'片石斧'
        if((await hand.innerText()).includes(wanted))await swap(i===1?'片石斧':'潮叉')
        await swap(wanted)
        await key('Escape')
      }
      await delay(Math.max(0,begin+((i+1===tests)?duration:(i+1)*5)*1000-performance.now()))
    }
    const {frames,times,failed,...alloc}=await page.evaluate(()=>{
      const v=window.__regionTest
      v.done=true
      return v
    })
    await shot(id+'-after')
    const total=frames.reduce((x,y)=>x+y,0)
    const frame={...stats(frames),fps:+(1000*frames.length/total).toFixed(2),ms:Math.round(total),over50:frames.filter(x=>x>50).length}
    const takeover=stats(times)
    const active=await g.launched.evaluate(({app})=>app.getAppMetrics().map(q=>({kind:q.type,workingSetMiB:+(q.memory.workingSetSize/1024).toFixed(1)})))
    await key('Escape');await wait('.pause.panel')
    await click('menu');await title()
    const w=t.snapshot(),files=path.join(t.files,t.id)
    const sizes=await Promise.all((await readdir(files)).filter(n=>['a.json','b.json'].includes(n)).map(async n=>(await stat(path.join(files,n))).size))
    assert(sizes.length&&w.diedAt===null&&w.humans.length===t.measured.people&&w.t>t.measured.t+duration*17)
    assert.equal(failed,0);assert.equal(times.length,tests)
    verify();ok=true
    return {size,site,arrival,...t.measured,loadMs,dimensions,frame,takeover,alloc,active,snapshotBytes:Math.max(...sizes),end:w.t}
  }catch(e){
    console.error(id,await g.text().catch(()=>''))
    await shot(id+'-failed').catch(()=>{})
    throw e
  }finally{await g.close(ok)}
}
for(const size of sizes)for(const site of sites)for(const arrival of modes){
  const row=cpu?profileMap(size,site,arrival,run,duration):await render(size,site,arrival)
  scenes.push(row)
  console.log(JSON.stringify(row))
  await writeFile(path.join(out,cpu?'cpu.json':'windows.json'),JSON.stringify(scenes,null,2))
  if(cpu?row.tick.p95>10:row.frame.p95>20||row.takeover.max>100||!row.alloc.peak)failures.push([size,site,arrival])
}
console.log('T20',scenes.length,'cases · outside budget',JSON.stringify(failures))
assert.equal(failures.length,0)
assert.deepEqual(await inputs(),before)
await writeFile(path.join(out,'identity.json'),JSON.stringify({cpu,seconds:duration,inputs:before,cases:scenes.length},null,2)+'\n')
