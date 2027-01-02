// Only Playwright observes the public Worker boundary. No simulation state or input is injected.
import assert from 'node:assert/strict'
import {writeFile} from 'node:fs/promises'
import {offlineWindow} from './offline-window.mjs'
const {browser,page,out,asar,assets,errors,external}=await offlineWindow('controls')
const reports=[]
const button=k=>page.locator('button[data-act="'+k+'"]:visible').first()
const click=(k,opts)=>button(k).click(opts)
const wait=ms=>page.waitForTimeout(ms)
const key=k=>page.keyboard.press(k),down=k=>page.keyboard.down(k),up=k=>page.keyboard.up(k)
const state=()=>page.evaluate(()=>window.trace.state)
const until=async fn=>{const p=await page.waitForFunction(fn,null,{timeout:5000});await p.dispose()}
const screen=name=>page.locator(name?'#board.show-'+name+':visible':'#board[hidden]').waitFor({state:'attached'})
const mouse=page.mouse
const clear=async()=>page.evaluate(()=>window.trace.inputs=[])
const read=()=>page.evaluate(()=>window.trace.inputs)
const shot=async name=>page.screenshot({path:out+'/'+name+'.jpg',type:'jpeg',quality:89})
async function report(id,data={}){
  const {id:name,t,x,z}=await state()
  reports.push({id,name,t,x,z,...data})
  console.log('PASS',id,JSON.stringify(data).slice(0,144))
  await clear()
}
const aim=async()=>{
  await down('Control')
  try{
    for(const [x,y] of [[940,434],[972,363],[488,402],[838,300],[415,520],[665,266]]){
      await mouse.move(x,y)
      if(await page.waitForFunction(()=>document.querySelector('#gestureHint:not([hidden])')?.textContent.includes('向这里挥击')||document.querySelector('#gestureHint:not([hidden])')?.textContent.includes('需要潮叉'),null,{timeout:230}).then(()=>true,()=>false))return [x,y]
    }
  }finally{await up('Control')}
  throw Error('empty ground not found')
}
const NoWorld=async(label,allowed=[])=>{
  const inputs=await read()
  assert.deepEqual(inputs.filter(a=>!allowed.includes(a.k)&&!['mode','viewport','stop','hold'].includes(a.k)),[],label)
}
async function at(control){
  const r=await control.boundingBox()
  assert(r)
  return [r.x+r.width/2,r.y+r.height/2]
}
async function open(id){
  await click('new')
  assert.deepEqual(await page.locator('#soloCast option').allTextContents().then(names=>names.map(n=>n.match(/老汀|阿岑|禾青|陆栖|砚九/)?.[0])),['老汀','阿岑','禾青','陆栖','砚九'])
  await page.selectOption('#soloCast',id)
  await click('size:medium');await click('tutorial:yes')
  await page.fill('#seed','FOG-01');await click('embark')
  await page.waitForSelector('.soloWatch[data-actor="'+id+'"]')
  await page.waitForSelector('#wait[hidden]',{state:'attached'})
  await wait(210)
  const s=await state();assert.equal(s.id,id);assert.equal(s.humans,1)
  await clear()
}
try{
  await page.addInitScript(()=>{
    const real=window.Worker
    const trace=window.trace={inputs:[],state:{},samples:[],frames:0}
    window.Worker=class extends real{
      constructor(...args){
        super(...args)
        this.addEventListener('message',({data})=>{
          const f=data.frame
          if(!f)return
          const {t,me:h}=f,p=h.pack
          trace.frames++
          trace.state={id:h.id,humans:f.actors.length,t,x:h.x,z:h.z,moving:h.moving,action:h.action?.kind,food:h.food,
            main:p.gear.mainHand?.id,rev:p.rev,cursor:p.cursor,bag:p.bag.map(q=>q&&[q.id,q.n]),preview:f.preview?.id}
          if(!trace.samples.length||trace.samples.at(-1).action!==h.action?.kind)trace.samples.push(trace.state)
        })
      }
      postMessage(m,...args){
        const r=m.k==='input'?m.data:m
        if(['input','viewport','mode'].includes(m.k))trace.inputs.push({...r,time:performance.now()})
        return super.postMessage(m,...args)
      }
    }
  })
  await page.goto('http://127.0.0.1:32101/?solo-debug')
  await page.waitForSelector('#harbour [data-act=new]')
  assert.match(await page.locator('#dialect').innerText(),/本地模型关闭/)
  await open('keeper')

  // Cursor and drag must not interfere with HUD buttons or right clicks.
  await mouse.move(...await at(button('pocket:0')))
  await page.waitForSelector('#gestureHint:not([hidden])')
  await click('pocket:0',{modifiers:['Alt']})
  assert(!(await state()).cursor);await NoWorld('inspect')
  await click('pocket:0');await until(()=>window.trace.state.cursor?.id==='hatchet')
  await page.waitForSelector('#cursorItem:not([hidden])')
  await shot('cursor')
  await clear();await click('bag');await screen('bag')
  assert.equal((await state()).cursor?.id,'hatchet')
  await NoWorld('HUD while carrying')
  await click('gear:mainHand')
  await until(()=>window.trace.state.main==='hatchet'&&!window.trace.state.cursor)
  await click('gear:mainHand',{button:'right'})
  await until(()=>!window.trace.state.main&&window.trace.state.bag[0]?.[0]==='hatchet')
  await click('bag:4',{modifiers:['Control']})
  await until(()=>window.trace.state.cursor?.n===1&&window.trace.state.bag[4]?.[1]===1)
  await click('bag:7',{modifiers:['Control']})
  await until(()=>!window.trace.state.cursor&&window.trace.state.bag[7]?.[1]===1)
  await shot('bag');await key('Tab');await screen('')
  const tiles=(await read()).filter(q=>q.k==='tile')
  assert.equal(tiles.length,4);await NoWorld('tile dedup',['tile'])
  await report('01 cursor, HUD, split and gear',{ops:tiles.map(q=>q.op)})

  const food=(await state()).food
  await key('Tab');await screen('bag')
  await click('bag:7',{button:'right'})
  await screen('')
  await until(()=>!window.trace.state.action&&!window.trace.state.bag[7])
  assert((await state()).food>food+5)
  await report('01b eat from bag resumes the action and consumes one portion')
  await wait(300)
  const p=await aim()
  await clear();await mouse.down();await wait(95);await mouse.up()
  await wait(145)
  const quick=await read()
  assert.equal(quick.filter(q=>q.k==='walkTo').length,1)
  assert(!quick.some(q=>q.k==='move'||q.k==='stop'))
  await wait(220)
  const before=await state()
  await wait(180)
  const after=await state()
  assert(Math.hypot(before.x-after.x,before.z-after.z)>.1)
  await report('02 short click keeps walking',{p})
  await mouse.move(...await aim());await clear()
  await mouse.down()
  await until(()=>window.trace.inputs.some(q=>q.k==='move'))
  await mouse.move(460,469);await wait(102)
  await mouse.up();await wait(160)
  const held=await read(),walk=held.find(q=>q.k==='walkTo'),first=held.find(q=>q.k==='move')
  assert(walk&&first&&held.at(-1)?.k==='stop')
  assert(first.time-walk.time>=260)
  const rest=await state();await wait(180)
  assert.equal(rest.x,(await state()).x);assert.equal(rest.z,(await state()).z)
  await report('03 drag and release',{elapsed:Math.round(first.time-walk.time)})
  await down('w');await down('d');await wait(140);await up('d')
  await down('s');await wait(90);await up('s');await up('w')
  const moves=(await read()).filter(q=>q.k==='move')
  assert(moves.some(q=>Math.abs(q.x-.70711)<.001&&Math.abs(q.z+.70711)<.001))
  assert(!moves[3].x&&!moves[3].z)
  await report('04 movement and opposing directions',{count:moves.length})

  // Camera checks include eight headings on the live GL surface and the software path.
  const survey=async renderer=>{
    await mouse.move(807,332)
    const images=new Set()
    for(let i=0;i<8;i++){
      await key('c');await wait(75)
      images.add((await page.screenshot({clip:{x:380,y:135,width:190,height:145}})).toString('base64'))
      if(i===0||i===3)await shot(renderer+'-'+(i+1))
    }
    assert.equal(images.size,8)
    assert.deepEqual((await read()).filter(q=>q.k==='viewport').map(q=>q.heading),[1,2,3,4,5,6,7,0])
    await mouse.wheel(0,-115);await wait(175)
    assert.equal((await read()).at(-1)?.distance,26)
    await mouse.wheel(0,135);await wait(175)
    assert.equal((await read()).at(-1)?.distance,30)
    await report('05 camera '+renderer,{headings:images.size})
  }
  await survey('default')
  await down('m');await wait(90);await screen('');await up('m');await screen('map')
  const chart=page.locator('#chart')
  await wait(180)
  const fixed=await state(),mapShot=()=>chart.screenshot({type:'png'})
  const firstMap=await mapShot()
  await clear();await down('w');await wait(170);await up('w')
  const panned=await mapShot();assert(!firstMap.equals(panned))
  const [x,y]=await at(chart)
  await mouse.move(x,y);await mouse.down();await mouse.move(x-105,y+64,{steps:6});await mouse.up()
  const dragged=await mapShot();assert(!panned.equals(dragged))
  await mouse.wheel(0,-130);await wait(90);assert(!dragged.equals(await mapShot()))
  assert(!(await read()).some(q=>q.k==='viewport'))
  await key('e');await wait(100)
  assert.equal((await read()).find(q=>q.k==='viewport')?.heading,1)
  await shot('map');await key('q')
  await NoWorld('map');assert.equal((await state()).t,fixed.t)
  await key('Escape');await screen('')
  await report('06 map on key-up, pan, drag, zoom, rotate, paused time',{t:fixed.t})

  await key('b');await screen('make')
  const recipe=()=>page.locator('.recipes button.on').first().getAttribute('data-act')
  await clear();await mouse.move(...await at(page.locator('.categories')))
  await mouse.wheel(0,170);await wait(160)
  assert.equal(await page.locator('.categories .on').getAttribute('data-act'),'filter:1')
  assert(!(await read()).some(q=>q.k==='viewport'))
  await key('w');assert.equal(await page.locator('.categories .on').getAttribute('data-act'),'filter:0')
  const old=await recipe();await key('d');assert.notEqual(await recipe(),old)
  await NoWorld('craft');await shot('make');await key('Escape');await screen('')
  await down('b');await screen('make');await wait(1060);await up('b');await screen('')
  await report('07 crafting keys, wheel focus and long-release close')

  await down('w');await wait(90)
  await down('Escape');await screen('');await up('Escape');await screen('pause')
  await up('w');await click('settings')
  await click('opt:classic');await click('opt:soft');await shot('settings')
  await key('Escape');await screen('pause');await key('Escape');await screen('')
  await clear()
  await survey('software')
  await key('q');await key('e');await wait(120)
  assert.deepEqual((await read()).filter(q=>q.k==='viewport').map(q=>q.heading),[7,0])
  await key('Tab');await screen('map');await key('Tab');await screen('')
  await key('i');await screen('bag');await key('i');await screen('')
  await NoWorld('alternate bindings')
  await report('08 alternate bindings, release across pause')
  await down('a');await wait(110)
  await page.evaluate(()=>window.dispatchEvent(new Event('blur')))
  await screen('pause');await up('a');await key('Escape');await screen('')
  await wait(160)
  const resume=await state();await wait(210)
  assert.equal((await state()).x,resume.x)
  await report('09 blur clears held controls')

  await key('Escape');await screen('pause');await click('settings')
  await click('opt:classic');await click('opt:soft')
  await key('Escape');await screen('pause')
  for(const id of ['cen','he','lu','yan']){
    await click('menu');await open(id)
    await key('F3');await screen('specimen')
    await key('F3');await screen('')
    await key('c');await key('z');await key('Tab');await screen('bag')
    await key('Tab');await screen('')
    await down('d');await wait(160);await up('d')
    await until(()=>window.trace.inputs.some(q=>q.k==='move'&&q.x>0))
    await key('F2');assert(!await page.locator('.soloWatch').isVisible())
    await key('F2');await page.waitForSelector('.soloWatch')
    await shot('actor-'+id)
    assert.equal((await state()).id,id)
    assert.equal((await state()).humans,1)
    await report('10 roles '+id)
    await key('Escape');await screen('pause')
  }
  assert.deepEqual(errors,[]);assert.deepEqual(external,[])
  console.log('CONTROL WINDOW',reports.length,'passed, 0 errors or external requests')
  await writeFile(out+'/result.json',JSON.stringify({asar,seed:'FOG-01',reports,assets:Object.fromEntries(assets),errors,external},null,2))
}catch(e){
  await shot('failure').catch(()=>{})
  console.error('STATE',JSON.stringify(await state()).slice(-492))
  console.error('INPUT',JSON.stringify((await read()).slice(-6)).slice(-530))
  console.error('UI', (await page.locator('body').innerText()).slice(-238))
  throw e
}finally{await browser.close()}
