/** Exercise Canvas 2D at two presentation sizes and a return to WebGL.
 * The process-level audible indicator is not an acoustic measurement. Never
 * changes the computer's mixer, speaker mute or the player's profile. */
import assert from 'node:assert/strict'
import path from 'node:path'
import {writeFile} from 'node:fs/promises'
import {openGame,opt} from './play.mjs'
import {identify} from './binary-id.mjs'

const exe=opt('exe')
assert(exe)
const inputs=await identify(exe)
const game=await openGame()
const {page,out,profile,resize,click,key,shot,pauseBriefly:delay,wait}=game
const option=k=>page.locator('[data-act="opt:'+k+'"]')
async function audioState(desired){
  const start=Date.now()
  while(Date.now()-start<6000){
    const audible=await game.launched.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].webContents.isCurrentlyAudible())
    if(audible===desired)return audible
    await delay(150)
  }
  return !desired
}
const audio={},performance=[]
async function measure(width,height){
  await resize(width,height)
  await delay(1100)
  // Count rAFs which actually painted paper sprites, not the panel refresh rate.
  // Intercept only the presentation canvas. No frame, world or input data is changed.
  const info=await page.evaluate(async()=>{
    const canvas=document.querySelector('#sea'),ctx=canvas.getContext('2d')
    if(!ctx)throw Error('Canvas fallback was not active')
    const old=ctx.drawImage,stamps=[]
    let drew=false
    try{
      ctx.drawImage=function(...args){drew=true;return Reflect.apply(old,this,args)}
      await new Promise(resolve=>{
        const start=window.performance.now()
        requestAnimationFrame(function sample(t){
          if(drew){stamps.push(t);drew=false}
          if(t-start>=20000)resolve()
          else requestAnimationFrame(sample)
        })
      })
    }finally{delete ctx.drawImage}
    const changes=stamps.slice(1).map((t,i)=>t-stamps[i]).sort((a,b)=>a-b)
    const p=n=>+changes[Math.ceil(n*changes.length)-1].toFixed(2)
    const seconds=(stamps.at(-1)-stamps[0])/1000
    return {view:[innerWidth,innerHeight],buffer:[canvas.width,canvas.height],duration:+seconds.toFixed(3),
      samples:changes.length,drawHz:+(changes.length/seconds).toFixed(2),p95:p(.95),p99:p(.99),max:p(1)}
  })
  console.log('2D',JSON.stringify(info))
  assert(info.samples>0&&info.duration>19.5&&info.buffer[1]<=960)
  assert.deepEqual(await game.check('compat-'+height),[])
  await shot('compat-'+height)
  performance.push(info)
}
let ok=false
try{
  await resize(1280,720)
  await click('settings')
  audio.before=await audioState(true)
  await click('opt:soft');await option('soft').filter({hasText:'开'}).waitFor()
  await click('opt:large');await click('opt:reduced')
  await click('opt:mute')
  audio.muted=await audioState(false)
  assert(!audio.muted,'Muted game still producing a signal')
  await shot('choices')
  await key('Escape')
  await click('new');await click('embark');await wait('.goal')
  await measure(1280,720)
  await key('Tab');await wait('#fitting');await click('bag:0');await click('item:equip')
  await page.locator('[data-act="gear:mainHand"]').filter({hasText:'片石斧'}).waitFor()
  await shot('equipped');await key('Escape')
  await measure(1920,1080)
  audio.stillMuted=await audioState(false)
  assert(!audio.stillMuted)
  await key('Escape');await click('menu');await game.title()
  game.verify();ok=true
}catch(e){
  console.error(await game.text().catch(()=>''))
  await shot('problem').catch(()=>{})
  throw e
}finally{await game.close(ok)}
const again=await openGame(profile)
let done=false
try{
  await again.click('settings')
  for(const k of ['soft','mute','large','reduced'])await again.wait('[data-act="opt:'+k+'"].on')
  await again.key('Escape');await again.click('resume');await again.wait('.goal')
  assert(await again.page.evaluate(()=>!!document.querySelector('#sea').getContext('2d')))
  await again.shot('continued')
  await again.key('Escape');await again.click('settings')
  await again.click('opt:soft');await again.click('opt:mute')
  await again.key('Escape');await again.key('Escape');await again.wait('.goal')
  audio.restored=await again.launched.evaluate(({BrowserWindow})=>
    new Promise(resolve=>{
      const tab=BrowserWindow.getAllWindows()[0].webContents,began=Date.now()
      const timer=setInterval(()=>{
        if(tab.isCurrentlyAudible()||Date.now()-began>=6000){clearInterval(timer);resolve(tab.isCurrentlyAudible())}
      },150)
    }))
  assert(await again.page.evaluate(()=>!!document.querySelector('#sea').getContext('webgl2')))
  await again.shot('back-to-gl')
  await again.key('Escape');await again.click('menu');await again.title()
  again.verify();done=true
}finally{await again.close(done)}
assert.deepEqual(await identify(exe),inputs)
await writeFile(path.join(out,'compat.json'),JSON.stringify({inputs,performance,audio},null,2)+'\n')
console.log('Audio signal (not a listening test):',audio)
console.log('PASS Canvas 2D, persisted options and inventory, restart and switch back to GL')
