/** Positive counterpart to night-check. Use desktop DPI, in-game clock and the released UI.
 * No save is used to construct input. Read the two real generations only after quitting to title. */
import {openGame,opt} from './play.mjs'
import {readFile,writeFile} from 'node:fs/promises'
import path from 'node:path'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'

const size=opt('size','medium'),{people,sizes}=JSON.parse(await readFile('content/catalog.json','utf8'))
const npc=sizes[size]?.npc
assert.equal(npc,4)
assert(['small','medium','large'].includes(size))
const g=await openGame()
const {page,profile,shot,pauseBriefly:delay,wait,click,key,check,out}=g
const clock=()=>page.locator('.dial').first().innerText()
const to=async second=>{
  const end=Date.now()+55000
  while(Date.now()<end){
    const t=(await clock()).match(/(\d{2}):(\d{2})/)
    if(t&&Number(t[1])*60+Number(t[2])>=second)return
    if(await page.locator('.pause.panel').isVisible()){
      // As in the first-night trial, resume an isolated QA session through its visible menu.
      console.log('Focus changed; resuming the QA voyage at',t?.[0])
      await click('back')
      await page.locator('.pause.panel').waitFor({state:'hidden'})
    }
    await delay(115)
  }
  throw Error('World clock did not reach '+second)
}
// Optional longer approach to see the northern plot below the clock as well.
const approach=Number(opt('approach','1460'))
assert(Number.isInteger(approach)&&approach>=1200&&approach<=3600)
const walk=async k=>{
  await page.keyboard.down(k)
  try{await delay(approach)}finally{await page.keyboard.up(k)}
}
const frames=[]
const capture=async(name,inGame=true)=>{
  const qa=await check(name)
  const display=await page.evaluate(()=>({width:innerWidth,height:innerHeight,dpr:devicePixelRatio}))
  const t=inGame?await clock():null
  await shot(name)
  frames.push({name,display,t,qa})
  console.log(name,display,t?.replace(/\n/g,' '))
  assert.deepEqual(qa,[])
}
const say=async(text,pattern)=>{
  await key('Enter');await wait('#say')
  await page.keyboard.insertText(text)
  assert.equal(await page.locator('#say').inputValue(),text)
  await key('Enter')
  const line=page.locator('#messages > p').last()
  await line.filter({hasText:pattern}).waitFor({timeout:4000})
  assert.match(await line.innerText(),pattern)
  console.log('At',await clock(),text,await line.innerText())
}
const full=()=>g.launched.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].isFullScreen())
let ok=false
try{
  assert(!g.web)
  const native=await g.launched.evaluate(({app})=>app.isPackaged)
  assert(native,'Point --exe at an unmodified portable build')
  await capture('start',false)
  if(size==='large'){
    await key('F11');await delay(1050)
    assert(await full());await capture('full',false)
  }
  await click('new');await click('size:'+size);await click('tutorial:yes')
  await page.locator('#seed').fill('FOG-01')
  await capture('island',false)
  await click('embark');await wait('.goal')
  await say('阿岑，天黑前去北林砍6捆干柴，送回营地木箱。',/#17.*6/)
  await key('Escape')
  // The foot moves only a few metres. At the original camera centre the
  // northern plot is just outside the viewport; stepping closer reveals it.
  await walk('w')
  await to(325)
  await say('阿岑，改成一共4捆。',/#17 改成共 4。身上有 2，再取 2 份/)
  await capture('heard')
  await key('Escape')
  await walk('s')
  await say('阿岑，改成一共6捆。',/不在屏幕内，没能听到/)
  await capture('missed')
  await key('Escape')
  await to(351)
  await page.locator('.goal').filter({hasText:'营箱 4 捆'}).waitFor()
  await capture('delivered')
  await key('Escape');await wait('.pause.panel')
  await click('save');await page.locator('#notice').filter({hasText:'已保存'}).waitFor()
  await click('menu');await g.title()
  if(size==='large'){
    await key('F11');await delay(750);assert(!await full())
  }
  const root=path.join(profile,'Voyages')
  const branch=(await readFile(path.join(root,'latest'),'utf8')).trim()
  assert.match(branch,/^[a-z0-9-]+$/)
  const pages=await Promise.all(['a','b'].map(async k=>JSON.parse(await readFile(path.join(root,branch,k+'.json'),'utf8'))))
  for(const p of pages)assert.equal(p.checksum,createHash('sha256').update(p.rev+':'+p.json).digest('hex'))
  const w=JSON.parse(pages.sort((a,b)=>b.rev-a.rev)[0].json)
  assert.equal(w.region.size,size);assert.equal(w.humans.length,npc+1)
  assert.deepEqual(w.humans.map(h=>h.id),Object.keys(people))
  assert(w.humans.every(h=>h.pack.bag.length===15&&Object.keys(h.pack.gear).length===7))
  assert.equal(w.fuel,0);assert.equal(w.receipts.length,1)
  const deliveries=w.diary.filter(q=>q.type==='deliver'&&q.who==='cen')
  assert.equal(deliveries.length,1);assert.match(deliveries[0].info,/ bundle 4$/)
  assert.equal(w.chat.filter(q=>q.kind==='npc'&&q.text.includes('改成共')).length,1)
  assert.equal(w.diedAt,null)
  await writeFile(path.join(out,'amend.json'),JSON.stringify({size,npc,approach,frames,deliveries,t:w.t},null,2)+'\n')
  g.verify();ok=true
  console.log('PASS',size,'DPI',frames[0].display.dpr,'native order 6 -> 4 heard, 4 -> 6 out of view, one 4-log receipt at',deliveries[0].tick)
}catch(e){
  console.error(await g.text().catch(()=>''))
  await shot('failed').catch(()=>{})
  throw e
}finally{await g.close(ok)}
