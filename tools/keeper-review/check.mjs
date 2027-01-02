// Exercise the generated document through file:// and an offline, isolated browser profile.
// Run node tools/keeper-review.mjs first, then node tools/keeper-review/check.mjs
import assert from 'node:assert/strict'
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {chromium} from 'playwright'
import {motions,sounds} from './opinions.js'

const src=resolve('docs/qa/老汀动作与音效评审.html')
const html=readFileSync(src,'utf8')
const db=JSON.parse(html.match(/<script id="data" type="application\/json">(.+?)<\/script>/s)[1])
const out='build/proof/keeper/'
mkdirSync(out,{recursive:true})
const b=await chromium.launch({channel:process.env.REVIEW_BROWSER||'msedge',headless:true,args:['--mute-audio']})
const errors=[],external=[]
const results={signature:db.info.signature,actions:0,sounds:0,conditions:0,markers:0,keys:0,scheduled:0,views:[],flags:[]}
try{
  const page=await b.newPage({offline:true,viewport:{width:1440,height:900},acceptDownloads:true})
  page.setDefaultTimeout(5000)
  page.on('request',r=>{if(/^https?:/.test(r.url()))external.push(r.url())})
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,240))})
  // Capture samples that actually reach the Web Audio API, independently of the labels in the page.
  await page.addInitScript(()=>{
    window.calls=[]
    window.meters=[]
    const start=AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start=function(...args){
      const {buffer}=this
      const data=buffer.getChannelData(0)
      let peak=0
      for(const sample of data)peak=Math.max(peak,Math.abs(sample))
      window.calls.push({seconds:buffer.duration,when:args[0],offset:args[1],channels:buffer.numberOfChannels,rate:buffer.sampleRate,speed:this.playbackRate.value,peak})
      return start.apply(this,args)
    }
    const connect=AudioNode.prototype.connect
    AudioNode.prototype.connect=function(target,...args){
      if(this instanceof GainNode&&target===this.context.destination){
        const analyzer=this.context.createAnalyser()
        connect.call(this,analyzer)
        window.meters.push({analyzer,bus:this})
      }
      return connect.call(this,target,...args)
    }
  })
  await page.goto(pathToFileURL(src).href)
  const click=s=>page.locator(s).first().click()
  const txt=s=>page.locator(s).first().innerText()
  const val=(s,k)=>page.locator(s).first().getAttribute(k)
  const jump=code=>click('[data-item="'+code+'"]')
  const n=async s=>page.locator(s).count()
  const calls=()=>page.evaluate(()=>window.calls.splice(0))
  const snap=async name=>page.screenshot({path:out+name+'.jpg',quality:90})
  function audioOK(arr){
    assert(arr.every(v=>v.channels===2&&v.rate===24000&&v.peak>.0001&&v.peak<1))
    results.scheduled+=arr.length
  }
  assert.deepEqual(errors,[])
  assert.equal(await n('.entry'),34)
  assert.equal(await txt('#now'),'0.75 s')
  assert.match(await txt('.trackLabel'),/落斧 4\s*木击 6/)
  assert.equal((await calls()).length,0)
  await snap('review')
  await click('#play')
  let events=await calls()
  audioOK(events)
  assert.equal(events.length,8)
  assert.deepEqual(events.map(e=>Math.round(1000*(e.when-events[0].when))),[0,1000,2000,3000,4000,5000,5550,5550])
  await page.waitForFunction(()=>{
    const a=window.meters[0]?.analyzer
    if(!a)return false
    const buf=new Float32Array(a.fftSize);a.getFloatTimeDomainData(buf)
    return buf.some(x=>Math.abs(x)>.002)
  })
  await click('#play')
  const stamp=await txt('#now')
  await page.waitForTimeout(80)
  assert.equal(await txt('#now'),stamp)
  await click('#mute')
  assert.equal(await page.evaluate(()=>window.meters[0].bus.gain.value),0)
  await click('#play')
  await page.waitForTimeout(180)
  await page.waitForFunction(()=>window.meters[0].bus.gain.value<.001)
  await click('#mute')
  await page.waitForFunction(()=>window.meters[0].bus.gain.value>.72)
  await click('#mute')
  await page.waitForFunction(()=>window.meters[0].bus.gain.value<.001)
  await click('#mute')
  await click('#play');await calls()
  await click('#align')
  events=await calls();audioOK(events)
  assert.equal(events.length,6)
  assert.deepEqual(events.slice(0,4).map(e=>Math.round(1000*(e.when-events[0].when))),[0,1500,3000,4500])
  assert.match(await txt('.trackLabel'),/木击 4/)
  await click('#align')
  assert.equal((await calls()).length,8)
  await click('#play')
  assert.match(await txt('.trackLabel'),/木击 6/)
  await click('#marks [data-step="10"]')
  assert.equal(await txt('#now'),'0.50 s')
  await click('#forward')
  assert.equal(await txt('#now'),'0.55 s')
  await click('#back')
  await page.selectOption('#speed','.5')
  await click('#play')
  events=await calls()
  assert(events.every(e=>e.speed===.5))
  assert.equal(Math.round((events[1].when-events[0].when)*1000),2000)
  await click('#play')
  const bounds=await page.locator('#scrub').boundingBox()
  await page.mouse.move(bounds.x+bounds.width*.25,bounds.y+25)
  await page.mouse.down()
  await page.mouse.move(bounds.x+bounds.width*.67,bounds.y+27,{steps:3})
  await page.mouse.up()
  assert(Math.abs(parseFloat(await txt('#now'))-6.45*.67)<.051)
  await click('#quad')
  assert.match(await val('#actor','aria-label'),/四向/)
  await click('#expand')
  assert(await page.locator('#deck').evaluate(el=>el.classList.contains('enlarged')))
  await page.keyboard.press('Escape')
  assert.equal(await n('.enlarged'),0)
  await click('#quad')
  for(const scene of ['paper','ink','coast'])await page.selectOption('#scene',scene)
  for(const look of ['none','hatchet','spear','hammer','bucket','tinder','lantern','dry','wet','base','auto']){
    await page.selectOption('#look',look)
    assert.equal((await txt('#state')).includes('外观对照'),look!=='auto')
  }
  await jump('A02')
  assert.match(await txt('.trackLabel'),/落斧 2\s*木击 4/)
  await click('#align')
  assert.match(await txt('.trackLabel'),/落斧 2\s*木击 2/)
  await click('#play')
  assert.equal((await calls()).length,4)
  results.flags.push('original vs re-timed wood hits','audio samples, output and mute','speed','drag','step','quad','zoom','backgrounds','gear')
  console.log('timeline and output passed')

  const verifyMotion=async(a,variant)=>{
    const trace=db.traces[a.id+variant]
    const r=await page.evaluate(({name,at,hit})=>{
      const $=s=>document.querySelector(s),many=s=>[...document.querySelectorAll(s)]
      const check=(ok,what)=>{if(!ok)throw Error(name+' '+what)}
      check($('h1').textContent.startsWith(name),'title')
      check($('.judgement h2').textContent.length>3,'review missing')
      check($('#now').textContent===at,'start')
      const marks=many('#marks button'),keys=many('#cells button')
      for(const el of [...marks,...keys]){
        el.click()
        check(Math.abs(parseFloat($('#now').textContent)*20-Number(el.dataset.step||el.dataset.key))<.01,'wrong step')
      }
      for(const d of ['N','S','W','E']){
        $('[data-face="'+d+'"]').click()
        check($('[data-face="'+d+'"]').getAttribute('aria-pressed')==='true','orientation')
      }
      const canvas=$('#actor')
      check(canvas.height>200&&canvas.width>200,'no actor')
      const image=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data
      let ink=0
      for(let j=3;j<image.length;j+=64)if(image[j]>180)ink++
      check(ink>100,'empty pixels')
      if($('#feedback')){
        $('#feedback').click()
        check($('#feedback').getAttribute('aria-pressed')==='false','effect toggle')
        $('#feedback').click()
      }
      const audio=many('[data-hear]').map(el=>el.dataset.hear)
      check(!hit||!audio.includes('impact'),'miss emitted impact')
      $('#reset').click()
      return {marks:marks.length,keys:keys.length,audio}
    },{name:a.name,at:(a.at/20).toFixed(2)+' s',hit:variant==='-miss'})
    assert.deepEqual(r.audio,[...new Set(trace.events.map(e=>e.key))],a.name)
    const arr=await calls()
    audioOK(arr)
    assert.equal(arr.length,trace.events.length,a.name)
    for(const [j,entry] of arr.entries()){
      const e=trace.events[j]
      assert(Math.abs(entry.seconds-db.audio.metrics[e.key].duration-.06)<.001,e.key)
      assert(Math.abs((entry.when-arr[0].when)-(e.step-trace.events[0].step)/20)<.0001,e.key)
    }
    results.markers+=r.marks
    results.keys+=r.keys
    await page.evaluate(()=>document.querySelector('#play').click())
  }
  for(const [i,a] of motions.entries()){
    const code='A'+String(i+1).padStart(2,'0')
    await page.evaluate(code=>document.querySelector('[data-item="'+code+'"]').click(),code)
    await verifyMotion(a,'')
    results.actions++
    for(const variant of ['-miss','-wet']){
      if(!db.traces[a.id+variant])continue
      await page.selectOption('#variant',variant)
      await verifyMotion(a,variant)
      results.conditions++
    }
  }
  assert.deepEqual(errors,[])
  await jump('A15')
  assert.match(await val('#actor','aria-label'),/正面/)
  await snap('spear-direction')
  await click('#quad');await snap('four-views')
  await click('#quad')
  await page.selectOption('#variant','-miss')
  assert.equal(await n('.mixRow'),1)
  assert.match(await txt('#listen'),/挥击/)
  await click('#loop')
  await page.selectOption('#speed','1.5')
  await click('#play')
  await page.waitForFunction(()=>window.calls.length>=2)
  await click('#loop')
  await click('#play')
  await calls()
  await page.fill('#query','潮叉突刺')
  assert.equal(await n('.entry'),1)
  await page.fill('#query','')
  await page.selectOption('#filter','2')
  assert.equal(await n('.entry'),motions.filter(a=>a.level===2).length)
  await page.selectOption('#filter','all')
  await click('#jump')
  assert.match(await txt('h1'),/挥击/)
  assert.equal(await n('.entry'),20)
  for(const [i,s] of sounds.entries()){
    const code='S'+String(i+1).padStart(2,'0')
    await page.evaluate(code=>document.querySelector('[data-item="'+code+'"]').click(),code)
    assert.equal(await page.inputValue('#compare'),s.compare)
    assert.match(await txt('h1'),new RegExp(db.names[s.id]))
    await page.evaluate(()=>document.querySelector('#hearA').click())
    const a=await calls()
    audioOK(a)
    assert.equal(a.length,1)
    assert(Math.abs(a[0].seconds-db.audio.metrics[s.id].duration-.06)<.001)
    await page.evaluate(()=>document.querySelector('#pair').click())
    const pair=await calls()
    audioOK(pair)
    assert.equal(pair.length,2)
    assert(pair[1].when>pair[0].when+pair[0].seconds+.19)
    await page.evaluate(()=>document.querySelector('#mix').click())
    const mix=await calls()
    assert.equal(mix.length,2)
    audioOK(mix)
    assert.equal(mix[1].when,mix[0].when)
    results.sounds++
  }
  await jump('S11')
  assert.match(await txt('#diff'),/8.1 dB/)
  await snap('warning-vs-hit')
  assert.equal(await n('[data-seed]'),64)
  assert(db.audio.levels.every(v=>v.pairs.length===32&&v.high===32&&v.median>0))
  await click('[data-seed="15"]')
  assert.match(await txt('#levelRead'),/第 16 组/)
  assert.match(await txt('.judgement'),/64 组/)
  results.flags.push('32 noise seeds at 24 and 48 kHz')
  await snap('peak-variation')
  await page.selectOption('#compare','chime')
  await click('#selfScale')
  assert.match(await txt('#diff'),/各自放大/)
  const wave=await page.locator('.sample.A .seekWave').boundingBox()
  await page.mouse.click(wave.x+wave.width*.4,wave.y+12)
  await click('#hearA')
  const seek=await calls()
  assert(Math.abs(seek[0].offset-(db.audio.metrics.warning.duration+.06)*.4)<.01)
  await click('#toB')
  assert.match(await txt('h1'),/风信铃/)
  await jump('S03')
  await click('[data-link]')
  assert.equal(await page.inputValue('#variant'),'-wet')
  assert.match(await txt('#listen'),/淋湿/)
  await click('#jump')
  assert.match(await txt('h1'),/淋湿/)
  results.flags.push('all items, conditions and keyframes','audio pairing, timing, overlay, seeking','loop','crosslinks','search','filter')
  console.log('action and sound catalogue passed')
  const note='需要加强第一步的重音 <试音> & "A/B"\n   保留时长'
  await click('[data-vote="1"]')
  await page.fill('#note',note)
  assert.match(await txt('#progress'),/1 \/ 54/)
  await page.reload()
  await click('#mute')
  await click('#play')
  assert.equal(await page.evaluate(()=>window.meters[0].bus.gain.value),0)
  await page.waitForTimeout(640)
  assert.equal(await page.evaluate(()=>{
    const a=window.meters[0].analyzer,buf=new Float32Array(a.fftSize)
    a.getFloatTimeDomainData(buf)
    return buf.some(x=>x!==0)
  }),false)
  await click('#play');await click('#mute')
  await click('[data-tab="audio"]')
  await jump('S03')
  assert.equal(await page.inputValue('#note'),note)
  assert.equal(await val('[data-vote="1"]','aria-pressed'),'true')
  await click('#nextItem')
  assert.match(await txt('h1'),/闪步/)
  await page.fill('#note','只写了备注')
  await click('#export')
  const download=async(s,name)=>{
    const p=page.waitForEvent('download')
    await click(s)
    const d=await p
    await d.saveAs(out+name)
    return readFileSync(out+name,'utf8')
  }
  const md=await download('#report','report.md')
  assert.equal(md.match(/^### [AS]\d\d/gm).length,54)
  assert(md.includes('需要加强第一步的重音 <试音>')&&md.includes('只写了备注'))
  const save=JSON.parse(await download('#backup','decisions.json'))
  assert.equal(Object.keys(save.entries).length,2)
  assert.equal(save.entries['audio/wet'].vote,1)
  assert.equal(save.entries['audio/dash'].vote,null)
  await click('#close')
  await jump('S03')
  await click('[data-vote="1"]')
  await page.fill('#note','')
  assert.match(await txt('#progress'),/0 \/ 54/)
  await click('#export')
  await page.setInputFiles('#import',{name:'other.json',mimeType:'application/json',buffer:Buffer.from('{}')})
  await page.waitForSelector('#modalTitle:text("无法导入")')
  await click('#close')
  await click('#export')
  await page.setInputFiles('#import',out+'decisions.json')
  await click('#confirm')
  assert.equal(await page.inputValue('#note'),note)
  await click('[data-tab="overview"]')
  assert.equal(await n('[data-row]'),54)
  await click('[data-stat="2"]')
  assert.equal(await n('[data-row]'),15)
  await click('[data-stat="2"]')
  await page.fill('#findAll','加强第一步')
  assert.equal(await n('[data-row]'),1)
  assert((await txt('[data-row]')).includes('<试音>'))
  await click('[data-row]')
  assert.equal(await page.inputValue('#note'),note)
  await click('#help')
  await page.keyboard.press('Escape')
  assert.equal(await n('dialog[open]'),0)
  await click('[data-tab="motion"]')
  await jump('A01')
  await page.keyboard.press('ArrowRight')
  assert.equal(await txt('#now'),'0.80 s')
  await page.keyboard.press('ArrowDown')
  assert.match(await txt('h1'),/中断砍柴/)
  results.flags.push('fresh page muted before first cue','notes, reload, deselection','report and backup downloads','import and invalid input','review summary','keyboard')
  console.log('storage, exports and navigation passed')
  await page.evaluate(()=>localStorage.removeItem('fogtide.keeper-review.v1'))
  await page.reload()
  for(const [w,h] of [[1920,1080],[1440,900],[1280,720],[1121,740],[1024,620],[860,660],[768,1024],[600,860],[390,844],[360,780],[320,640]]){
    await page.setViewportSize({width:w,height:h})
    await page.waitForTimeout(50)
    const layout=async name=>{
      const broken=await page.evaluate(()=>{
        const bad=[...document.querySelectorAll('body,.mast,#workspace,.stageTools,.titleRow,.transport,.directions,.sample,.sampleTop,.tableBlock,.opinion,.judgement,.controls,#cells,#marks,.markerLine,.abTransport')].filter(el=>el.clientWidth&&el.scrollWidth>el.clientWidth+2)
        // The backdrop intentionally bleeds under the stage crop. Its controls must remain within the crop.
        const stage=document.querySelector('#stage')
        if(stage&&stage.offsetWidth){
          const r=stage.getBoundingClientRect()
          for(const el of stage.querySelectorAll('button,select,#state,#pose,#actor')){
            const box=el.getBoundingClientRect()
            if(box.width&&(box.left<r.left-1||box.right>r.right+1||box.top<r.top-1||box.bottom>r.bottom+1))bad.push(el)
          }
        }
        const dupes=[...document.querySelectorAll('[id]')].filter(el=>document.getElementById(el.id)!==el)
        return [...bad,...dupes].map(el=>[el.id,el.className,el.clientWidth,el.scrollWidth])
      })
      assert.deepEqual(broken,[],w+' '+name+': '+JSON.stringify(broken))
    }
    await layout('action')
    if(w===390||w===1280||w===1024)await snap('motion-'+w)
    if(w<=1120){
      await click('.showList')
      await page.waitForSelector('#library:visible')
      await click('[data-item="A15"]')
      await page.waitForSelector('#library',{state:'hidden'})
      await layout('spear')
      await click('.showList')
      await click('[data-item="A01"]')
      await page.waitForSelector('#library',{state:'hidden'})
    }
    await click('[data-tab="audio"]')
    await layout('audio')
    if(w===390)await snap('sound-'+w)
    await click('[data-tab="overview"]')
    await layout('overview')
    await click('[data-row="A01"]')
    results.views.push(w+'x'+h)
  }
  results.flags.push('offline file, independent of storage, network and game')
  await page.addInitScript(()=>Object.defineProperty(window,'localStorage',{get(){throw new Error('storage disabled')}}))
  await page.reload()
  await click('[data-vote="2"]')
  assert.match(await txt('#saveHint'),/仅限本页/)
  assert.match(await txt('#progress'),/1 \/ 54/)
  await click('#export')
  const tmp=JSON.parse(await download('#backup','temporary.json'))
  assert.equal(tmp.entries['motion/chop'].vote,2)
  await click('#close')
  await page.setViewportSize({width:390,height:844})
  await click('.toReview')
  const vr=await page.locator('#verdict').boundingBox()
  assert(vr.y>=95&&vr.y<146)
  await click('#stamp')
  assert.match(await page.inputValue('#note'),/0.75 s.*作业.*向右/)
  await click('#returnToTop')
  assert.equal(await page.evaluate(()=>window.scrollY),0)
  await click('[data-tab="audio"]')
  await click('#stamp')
  assert.match(await page.inputValue('#note'),/A 砍柴 \/ B 命中/)
  results.flags.push('frame notes','A/B notes','mobile review shortcut')
  assert.deepEqual(external,[])
  assert.deepEqual(errors,[])
  writeFileSync(out+'review-check.json',JSON.stringify(results,null,2))
  console.log('Passed',results)
}finally{await b.close()}
