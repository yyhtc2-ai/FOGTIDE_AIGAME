import {preview} from './preview.mjs'
import path from 'node:path'
import {mkdir,writeFile,mkdtemp} from 'node:fs/promises'
import {chromium,_electron as electron} from 'playwright'
import assert from 'node:assert/strict'
export const opt=(key,def='')=>process.argv.find(t=>t.startsWith('--'+key+'='))?.split('=').slice(1).join('=')||def
export const flag=k=>process.argv.includes('--'+k)
export async function openGame(profile,appDir,displayScale){
 if(displayScale!==undefined)assert([1,1.25,1.5,2].includes(displayScale))
 const exe=opt('exe'),web=flag('web'),errors=[],log=[],external=[],name=opt('run','qa'),out=path.resolve('build','proof',name)
 if(!/^[\w-]+$/.test(name))throw Error('invalid output name')
 await mkdir(out,{recursive:true})
 let launched,server,page
 if(web){
   server=await preview()
   launched=await chromium.launch({headless:true,channel:process.platform==='win32'?'msedge':undefined,args:['--enable-unsafe-swiftshader','--autoplay-policy=no-user-gesture-required']})
   page=await launched.newPage({viewport:{width:1600,height:900},deviceScaleFactor:displayScale})
 }else{
   profile??=await mkdtemp(path.join(out,'profile-'))
   console.log('User data',profile)
   const args=['--user-data-dir='+profile,'--no-first-run','--no-default-browser-check']
   if(displayScale!==undefined)args.push('--force-device-scale-factor='+displayScale)
   else if(flag('scale'))args.push('--force-device-scale-factor=1')
   if(flag('mute-audio'))args.push('--mute-audio')
   if(flag('solo-debug'))args.push('--solo-debug')
   const language=opt('language')
   if(language){
     assert(['2B','4B'].includes(language))
     args.push('--language='+language)
   }
   if(!exe)args.push(appDir||'.')
   launched=await electron.launch({executablePath:exe?path.resolve(exe):undefined,args,timeout:30000})
   launched.process().stderr?.on('data',s=>{log.push(s.toString())})
   page=await launched.firstWindow({timeout:16000})
 }
 page.setDefaultTimeout(6500)
 page.on('pageerror',e=>{errors.push(String(e));console.log('JS error',e.stack?.slice(0,450))})
 page.on('console',m=>{
   if(m.type()==='error'){errors.push(m.text().slice(0,340));console.log('console error',m.text().slice(0,400))}
   else if(m.type()==='warning')log.push(m.text().slice(0,700))
 })
 page.on('request',r=>{
   const u=new URL(r.url())
   if(['http:','https:','ws:','wss:'].includes(u.protocol)&&(!web||u.hostname!=='127.0.0.1'))external.push(r.url().split('?')[0])
 })
 const click=async (act,options={})=>page.locator('[data-act="'+act+'"]:visible').first().click({timeout:5000,...options})
 const key=k=>page.keyboard.press(k)
 const shot=async key=>page.screenshot({path:path.join(out,key+'.jpg'),quality:94,scale:'css',timeout:6500})
 const wait=async selector=>page.locator(selector).first().waitFor({state:'visible'})
 const title=async()=>{await wait('#harbour button[data-act=new]')}
 async function resize(width,height){
   if(web)await page.setViewportSize({width,height})
   else await launched.evaluate(({BrowserWindow,screen},[w,h])=>{
     const win=BrowserWindow.getAllWindows()[0]
     const display=screen.getDisplayMatching(win.getBounds())
     // The window border and taskbar consume part of a native 1080p display.
     if(display.size.width===w&&display.size.height===h){
       win.setFullScreen(true)
       return
     }
     if(win.isFullScreen())win.setFullScreen(false)
     win.setContentSize(w,h)
     win.center()
   },[width,height])
   await page.waitForFunction(([w,h])=>Math.abs(innerWidth-w)<=6&&Math.abs(innerHeight-h)<=6,[width,height])
   if(!web){
     const [a,b]=await page.evaluate(()=>[innerWidth,innerHeight])
     if(a!==width||b!==height){
       await launched.evaluate(({BrowserWindow},[w,h])=>{const win=BrowserWindow.getAllWindows()[0];win.setContentSize(w,h);win.center()},[2*width-a,2*height-b])
     }
   }
   await page.waitForFunction(([w,h])=>Math.abs(innerWidth-w)<=2&&Math.abs(innerHeight-h)<=2,[width,height])
   await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))))
 }
 const pauseBriefly=ms=>page.waitForTimeout(ms)
 const close=async(useUI=false)=>{
   if(!web&&useUI&&!page.isClosed()){
     const closed=page.waitForEvent('close',{timeout:8000})
     await click('exit').catch(()=>{})
     await closed
   }
   await launched.close().catch(()=>{})
   server?.close()
   await writeFile(path.join(out,'console.txt'),log.join('\n'))
   console.log('Client errors',errors.length,'External requests',external.length)
 }
 const verify=()=>{assert.deepEqual(errors,[]);assert.deepEqual(external,[])}
 const text=()=>page.evaluate(()=>document.body.innerText.split('\n').filter(x=>x.trim().length).join(' / ').slice(-660))
 const check=async label=>{
   const audit=await page.evaluate(()=>{
     const r=Array.from(document.querySelectorAll('.panel,.cell,.word,.name,.bust,.callout,.dial,.righthead,.lefthead,.quick,.goal,.worn,button,#chat .messages,#chat .phrases,.verbs,.selection,.explain,.reading,.panel>footer,.entry'))
       .filter(e=>e.getBoundingClientRect().width>0)
     const errs=[]
     for(const el of r){
       const s=el.getBoundingClientRect(),name=el.id||el.dataset.act||el.className
       if(el.clientWidth+3<el.scrollWidth&&el.offsetWidth>5)errs.push([name,'x',el.scrollWidth-el.clientWidth])
       if(el.clientHeight+3<el.scrollHeight&&!['auto','scroll'].includes(getComputedStyle(el).overflowY)&&el.offsetHeight>5)errs.push([name,'y',el.scrollHeight-el.clientHeight])
       if(el.matches('button:not(.recipe):not(.sample)')&&(!el.closest('.scroller'))&&(s.top<0||s.bottom>innerHeight+2||s.left<0||s.right>innerWidth+3))errs.push([name,'outside',s.bottom-innerHeight])
     }
     const box=document.querySelector('#board:not([hidden]) .panel')
     if(box&&box.scrollHeight>box.clientHeight+4)errs.push(['scrollPanel',box.scrollHeight-box.clientHeight])
     const boxOf=s=>document.querySelector(s)?.getBoundingClientRect()
     for(const [a,b] of [['.observatory','.goal'],['#hud .pockets','.talkkey'],['#hud .pockets','.righthead'],['.dial','.righthead'],['.quick','.goal'],['.goal','.callout'],['.goal','.speaking']]){
       const x=boxOf(a),y=boxOf(b)
       if(x?.width&&y?.width&&x.left<y.right&&x.right>y.left&&x.top<y.bottom&&x.bottom>y.top)errs.push(['overlap',a,b])
     }
     return {size:[innerWidth,innerHeight],errors:errs}
   })
   console.log(label,audit.size.join('x'),JSON.stringify(audit.errors).slice(0,390))
   return audit.errors
 }
 try{
   if(web)await page.goto(server.url+(flag('solo-debug')?'?solo-debug':''))
   if(flag('offline')){
     assert(!web,'Only disconnect the isolated desktop renderer, never the host network')
     // Unattended input suites may keep the native test window out of the
     // keyboard focus chain. Do this on the title screen before offline reload.
     if(process.env.FOG_QA_PASSIVE==='1'&&flag('mute-audio')){
       await title()
       await launched.evaluate(({BrowserWindow})=>{
         const win=BrowserWindow.getAllWindows()[0]
         win.setFocusable(false)
       })
       console.log('Unfocused QA window')
     }
     await page.context().setOffline(true)
     await page.reload({waitUntil:'load',timeout:20000})
     assert.equal(await page.evaluate(()=>navigator.onLine),false)
     assert.equal(new URL(page.url()).protocol,'file:')
     console.log('Offline file reload; renderer reports navigator.onLine=false')
   }
   await page.locator('#wait[hidden]').waitFor({state:'attached',timeout:23000})
   await title()
   console.log((await page.title()),await page.evaluate(()=>[innerWidth,innerHeight,devicePixelRatio,!!window.fogtide,!!document.querySelector('#sea')?.getContext('webgl2')]))
   return {page,launched,profile,web,errors,log,external,out,click,key,shot,wait,title,resize,pauseBriefly,close,verify,text,check}
 }catch(e){
   console.log('startup:',await text())
   await shot('startup-failure').catch(()=>{})
   await close()
   throw e
 }
}
