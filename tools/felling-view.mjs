// Exercises the production solo projection, rig, sound routing, tree geometry and both render paths.
import {build} from 'esbuild'
import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {mkdir,readFile,writeFile} from 'node:fs/promises'
import path from 'node:path'

const root=path.resolve(process.env.FOG_FELLING_PROOF||'build/proof/felling')
const svg=(await readFile('DesignPlan/assets/Review05/items.svg','utf8')).replace('<svg','<svg id="tools"')
await mkdir(root,{recursive:true})
const script=(await build({entryPoints:['tests/felling-view.ts'],globalName:'test',format:'iife',bundle:true,platform:'browser',write:false})).outputFiles[0].text
const browser=await chromium.launch({channel:'msedge',headless:true,args:['--enable-unsafe-swiftshader','--mute-audio']})
const info=[]
try{
  for(const gl of [false,true]){
    const view=gl?'gl':'flat',errors=[]
    const page=await browser.newPage({viewport:{width:1280,height:800},deviceScaleFactor:1.25})
    page.on('pageerror',e=>errors.push(e.message))
    await page.route('**/*',async r=>{
      const url=new URL(r.request().url())
      if(url.origin!=='http://forest.test')throw Error('Unexpected network request')
      if(url.pathname==='/')return r.fulfill({contentType:'text/html;charset=utf-8',body:'<!doctype html><meta charset=utf-8><style>*{margin:0}#host,canvas{position:absolute;inset:0;width:100%;height:100%}</style>'+svg+'<div id="host"></div>'})
      if(!/^\/art\/[a-z]+\.png$/.test(url.pathname))return r.fulfill({status:204})
      await r.fulfill({path:url.pathname==='/art/cast.png'?'DesignPlan/assets/Review05/10-cast.png':'content'+url.pathname})
    })
    await page.goto('http://forest.test/')
    await page.addScriptTag({content:script})
    assert.deepEqual(errors,[])
    assert.equal(await page.evaluate(v=>test.load(v),gl),gl)
    if(!gl){
      const checks=await page.evaluate(()=>test.checkAudio())
      const steps=await page.evaluate(()=>test.lowFrameRate())
      await writeFile(path.join(root,'sound-lifecycle.json'),JSON.stringify({checks,steps},null,2))
      for(const q of checks){
        assert.deepEqual(q.history,[1,1,1,0,1,0,1,0,0],q.kind)
        assert(q.ended&&q.active>.046&&q.tail===0,JSON.stringify(q))
      }
      assert.deepEqual(steps,Array.from({length:5},()=>['step','kit']).flat())
      console.log('PASS · Web Audio playback, duplicate frames, mute/resume, interruption and silent tail')
    }
    const snap=async(name,whole=false)=>page.screenshot({path:path.join(root,view+'-'+name+'.png'),
      ...(whole?{}:{clip:{x:345,y:175,width:590,height:398}})})
    const begin=(key,side,reduce=false)=>page.evaluate(args=>test.begin(...args),[key,side,reduce])
    const sample=(step,cancel=false)=>page.evaluate(args=>test.sample(...args),[step,cancel])
    for(const [id,key,side] of [['home','brush-home',1],['wild','terrain',-1],['west','woodlot-3',1],['north','brush-north',1]]){
      const start=await begin(key,side)
      assert.equal(start.ticks,120)
      const list=[]
      assert.deepEqual(start.hits.slice(0,2),[11,21])
      assert.equal(start.hits.at(-1),121)
      for(const t of Array.from(new Set([0,7,10,11,12,13,17,20,21,119,120,121,126,131,132,140,...start.hits])).sort((a,b)=>a-b)){
        const f=await sample(t)
        if([7,11,13,121,126,132,140].includes(t))await snap(id+'-'+t)
        if(id==='home'&&t===0)await snap('coast',true)
        list.push(f)
        assert.equal(f.actors,1)
        assert.equal(f.hero,'keeper')
        if(t<=120){
          assert(f.f2)
          assert.equal(f.remaining,start.initial)
          assert.equal(f.phase.side,side<0?'W':'E')
          assert.equal(f.wood,0);assert.equal(f.uses,24)
        }else{
          assert.equal(f.remaining,start.initial-1)
          assert.equal(f.wood,1);assert.equal(f.uses,23)
        }
        if(start.hits.includes(t)){
          assert.equal(f.phase.pose,'fell')
          assert.equal(f.phase.f,4)
          assert.equal(f.phase.side,side<0?'W':'E')
          if(t<=120)assert.equal(Math.sign(f.top.angle),side)
          assert.equal(f.audible.filter(k=>k==='chop').length,1)
          assert.equal(f.audible.filter(k=>k==='needles').length,1)
        }
        if(t===0)assert.equal(f.target,start.key,id+' tree must be clickable')
        if(t===10)assert.equal(Math.abs(f.top.angle),0)
        if(t===11)assert(f.events.some(e=>e.kind==='attempt'&&e.frame===15))
        if(t===17)assert(f.events.some(e=>e.kind==='repeat'&&e.frame===24))
        if(t===21)assert(f.events.some(e=>e.kind==='attempt'&&e.frame===29))
        if(t===121)assert.deepEqual(f.audible,['chop','needles','timber'])
        if(t===126)assert(Math.abs(f.top.angle)>.25)
        if(t===132)assert.deepEqual(f.audible,['land'])
        if(t===140){assert(f.stump);assert(!f.top);if(id==='wild')assert(f.cleared)}
      }
      const all=list.flatMap(a=>a.audible)
      assert.deepEqual(all,[...start.hits.flatMap(()=>['axe','chop','needles']),'timber','land'])
      info.push({view,start,id,side,list})
    }
    await begin('terrain',1)
    await sample(0)
    const skipped=await sample(22)
    assert.deepEqual(skipped.audible,['axe','chop','needles','axe','chop','needles'])
    const stop=await sample(25,true),after=await sample(137)
    assert(stop.top.angle===0&&after.top.angle===0&&after.wood===0&&after.uses===24&&!after.cleared)
    assert.deepEqual(after.audible,[])
    await begin('terrain',1,true)
    const reduced=await sample(12)
    assert(reduced.top.angle>0&&reduced.top.angle<.03)
    assert.deepEqual(errors,[])
    console.log('PASS',view,'4 stands, both directions, F2, hit/commit audio, cancellation, reduced motion')
    await page.close()
  }
  await writeFile(path.join(root,'tree-frames.json'),JSON.stringify(info,null,2))
}finally{await browser.close()}
