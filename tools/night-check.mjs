// Real-time primary path: no game APIs, clock patching or test data in the player package.
import {openGame,opt,flag} from './play.mjs'
import path from 'node:path'
import {writeFile} from 'node:fs/promises'
import assert from 'node:assert/strict'
const app=await openGame()
const {page,profile,click,key,wait,text,resize,shot,pauseBriefly:pause,out}=app
const log=[],start=Date.now()
const mark=async name=>{
 const message=(await text()).slice(-310)
 const event={real:+((Date.now()-start)/1000).toFixed(2),name,message}
 log.push(event)
 await writeFile(path.join(out,'actions.json'),JSON.stringify(log,null,2))
 console.log(event.real,name,message)
}
const to=async (clock,day=1,timeout=80000)=>{
 const begin=Date.now()
 while(Date.now()-begin<timeout){
   if(await page.locator('.pause.panel').isVisible()){
     console.log('Focus changed; resume isolated QA session')
     await page.bringToFront();await click('back')
   }
   if(await page.locator('.death.panel,[data-act=retry]').count())throw Error('Unexpected death')
   const state=await page.locator('.dial').first().textContent({timeout:1500})
   const m=state.match(/第 (\d+) 日.*?(\d{2}):(\d{2})/s)
   if(m&&(Number(m[1])>day||Number(m[1])===day&&Number(m[2])*60+Number(m[3])>=clock))return
   await pause(150)
 }
 throw Error('World did not reach '+day+'/'+clock)
}
const phrase=async s=>{
 await key('Enter');await wait('#say')
 await page.locator('#say').fill(s)
 await key('Enter')
}
const perf=async(action,name)=>{
 const info=await page.evaluate(act=>{
   if(act==='start'){
     const state=window.watcher={frames:[],count:0,began:performance.now()}
     requestAnimationFrame(function next(now){
       if(!state.done){
         if(state.last)state.frames.push(now-state.last)
         state.last=now;requestAnimationFrame(next)
       }
     })
     return
   }
   const p=window.watcher
   p.done=true
   const sorted=p.frames.sort((a,b)=>a-b)
   const cut=k=>+sorted[Math.floor(k*sorted.length)].toFixed(2)
   const duration=(performance.now()-p.began)/1000
   return {duration,frames:sorted.length,fps:+(sorted.length/duration).toFixed(2),p50:cut(.5),p95:cut(.95),p99:cut(.99),long:sorted.filter(t=>t>50).length}
 },action)
 if(info){console.log(name,info);await writeFile(path.join(out,'perf-'+name+'.json'),JSON.stringify(info))}
}
let done=false
try{
 await resize(1920,1080)
 await click('new');await click('embark');await wait('.goal')
 await mark('landing')
 await phrase('阿岑，天黑前去北林砍6捆干柴，送回营地木箱。')
 await wait('#messages .npc')
 assert.match(await text(),/干柴 ×6|6 捆/)
 await mark('order six');await key('Escape')
 await perf('start')
 await to(322)
 await perf('stop','day')
 await phrase('阿岑，改成一共4捆。')
 await pause(550)
 await mark('out of view')
 await shot('out-of-view')
 const answer=await page.locator('#messages>p').last().innerText()
 assert.match(answer,/不在|听不|听见|屏外|同屏|离开/)
 assert.equal(await page.locator('#messages .npc').count(),1)
 await key('Escape')
 await to(331);await mark('foam');await shot('foam')
 await to(355)
 await mark('back to camp')
 await to(359)
 await mark('crate checked')
 assert.ok((await text()).includes('6 捆'))
 await to(361)
 await mark('flood');await shot('closed')
 await to(379)
 await key('e')
 await wait('.lamp.panel')
 await pause(1330)
 const data=await text()
 assert.match(data,/营箱 6 捆/)
 assert.match(data,/投入 5 捆/)
 await mark('fuel preview')
 await shot('fuel-preview')
 await click('feed:box')
 await click('ignite')
 await page.locator('.lamp .hint').filter({hasText:'燃烧中'}).first().waitFor()
 await mark('fuel receipt');await shot('fire-lit')
 assert.match(await text(),/营箱 1 捆/)
 await key('Escape')
 await to(394)
 await mark('night')
 await shot('night')
 await perf('start')
 await to(424)
 await perf('stop','night')
 await mark('fuel ticking')
 await to(462);await mark('last seconds')
 await to(0,2);await mark('dawn')
 await shot('dawn')
 assert.match(await text(),/第 2 日/)
 await key('Escape');await click('save')
 await page.locator('#notice').filter({hasText:'已保存'}).waitFor()
 await click('menu');await app.title()
 await click('resume');await wait('.goal')
 assert.match(await text(),/第 2 日/)
 await mark('restore day 2')
 await key('Escape')
 app.verify();done=true
 console.log('PASS day 1 → 2 via UI in real time.')
}catch(e){console.error('OBSERVATION',await text());await shot('last').catch(()=>{});throw e}
finally{await app.close(done)}
