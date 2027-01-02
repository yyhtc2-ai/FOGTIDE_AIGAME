import {openGame,flag,opt} from './play.mjs'
import {writeFile} from 'node:fs/promises'
import path from 'node:path'
import assert from 'node:assert/strict'
const g=await openGame()
const {page,click,title,wait,check,text,shot,key,close,verify,resize,out}=g
const dims=opt('sizes','1280x720,1920x1080').split(',')
const data=[]
let done=false
const paint=async(label,capture=true)=>{
  await page.evaluate(()=>new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(ok))))
  const errs=await check(label)
  data.push({label,errs})
  if(errs.length||capture)await shot(label)
}
try{
 await click('new');await click('embark');await wait('.goal')
 for(const dim of dims){
   const [w,h]=dim.split('x').map(Number)
   await resize(w,h)
   for(const large of [false,true]){
     const code=dim+(large?'-125':'-100')
     const probe=(k,p=true)=>paint(code+'-'+k,p)
     if(large){
       await key('Escape');await click('settings')
       for(const setting of ['large','mute','reduced'])await click('opt:'+setting)
       await probe('settings')
       await key('Escape');await key('Escape')
     }
     await wait('.goal')
     await page.mouse.move(3,3)
     await probe('shore')
     await key('Enter');await wait('#say')
     await click('more')
     await page.locator('#say').fill('阿岑，能帮我去北林砍五捆干柴，送回营地木箱吗？')
     await probe('phrases')
     await key('Escape')
     await key('Tab');await wait('#fitting')
     await probe('pockets')
     await click('bag:2',{modifiers:['Alt']});await probe('medicine',false)
     await click('gear:head',{modifiers:['Alt']});await probe('hat',false)
     await key('b');await wait('#recipes')
     await click('recipe:soup');await probe('soup')
     await click('recipe:coat');await probe('coat',false)
     await key('m');await wait('#chart')
     await probe('near',false);await click('overview');await probe('island')
     await click('survey');await click('clue:cave1');await probe('route')
     await click('unpin');await click('near')
     await key('Escape');await key('e');await wait('.lamp.panel')
     await probe('lamp');await key('Escape')
     await click('duty');await probe('duty',false);await key('Escape')
     await key('F1');await wait('#chapter')
     await probe('guide',false)
     for(let i=1;i<=6;i++){
       await click('page:'+i);await probe('chapter'+i,i===2)
     }
     await key('Escape');await key('Escape');await wait('.pause.panel')
     await probe('paused',false)
     if(large){
       await click('settings')
       for(const setting of ['large','mute','reduced'])await click('opt:'+setting)
       await key('Escape')
     }
     await key('Escape')
   }
 }
 await key('Escape');await click('menu');await title()
 for(const dim of dims){
   const [w,h]=dim.split('x').map(Number)
   await resize(w,h)
   for(const large of [false,true]){
     if(large){await click('settings');await click('opt:large');await key('Escape')}
     const code=dim+(large?'-125':'-100')
     await paint(code+'-title')
     await click('new');await paint(code+'-size')
     await key('Escape')
     if(large){await click('settings');await click('opt:large');await key('Escape')}
   }
 }
 await writeFile(path.join(out,'matrix.json'),JSON.stringify(data,null,2))
 verify()
 const issues=data.filter(a=>a.errs.length)
 console.log('UI screens',data.length,'issues',issues.length,JSON.stringify(issues).slice(0,1500))
 assert.deepEqual(issues,[])
 done=true
} catch(e){console.log('Last screen',await text());await shot('error').catch(()=>{});throw e}
finally{await close(done)}
