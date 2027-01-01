// Use the real M panel and hit the text painted by the client. The observer only
// records the drawing coordinates. Each run opens an isolated test profile.
import {openGame,flag,opt} from './play.mjs'
import {identify,sha} from './binary-id.mjs'
import {mkdir,writeFile} from 'node:fs/promises'
import path from 'node:path'
import assert from 'node:assert/strict'

const run=opt('run'),exe=opt('exe'),web=flag('web')
assert(/^[\w-]+$/.test(run))
assert(web?!exe:exe&&flag('offline'))
const root=path.resolve('build','proof',run)
await mkdir(path.dirname(root),{recursive:true})
await mkdir(root)
const identity=()=>web?sha('build/runtime/view/game.js'):identify(exe)
const inputs=await identity()
// Electron snaps fractional Windows bounds to whole device pixels. Keep the
// fractional CSS cases in the browser, and request aligned desktop rectangles.
const wide=web?[1193,631]:[1192,632],small=web?[1061,620]:[1064,624]
const cases=[]
for(const dpr of web?[1,1.25,1.5,2]:[1,1.25,1.5]){
  const game=await openGame(undefined,undefined,dpr)
  const {key,click,page,resize,wait,check}=game
  let done=false
  try{
    await resize(...wide)
    assert.equal(await page.evaluate(()=>devicePixelRatio),dpr)
    const layouts=[]
    await page.evaluate(()=>{
      const proto=CanvasRenderingContext2D.prototype
      const draw=proto.fillText
      const positions=new WeakMap()
      proto.fillText=function(text,x,y,...rest){
        const value=draw.call(this,text,x,y,...rest)
        if(this.canvas.id==='chart'&&(text==='盐脊营地'||text==='北林')){
          const p=new DOMPoint(x,y).matrixTransform(this.getTransform())
          if(!positions.has(this.canvas))positions.set(this.canvas,new Map())
          positions.get(this.canvas).set(text,[p.x,p.y])
        }
        return value
      }
      window.readPlace=name=>positions.get(document.getElementById('chart'))?.get(name)
      window.resetPlaces=()=>positions.delete(document.getElementById('chart'))
    })
    for(const soft of [false,true]){
      if(soft){
        await click('settings');await click('opt:soft')
        await click('opt:large');await key('Escape')
        await click('resume')
      }else{
        await click('new');await click('size:medium');await click('embark')
      }
      await wait('.goal')
      const context=await page.evaluate(()=>!!document.getElementById('sea').getContext('2d'))
      assert.equal(context,soft)
      await key('m');await wait('#chart');await click('near')
      if(soft)await resize(...small)
      const inspect=async panel=>{
        const label=[100*dpr,soft?'compat-large':'normal',panel].join('-')
        await page.waitForFunction(()=>{
          const im=document.getElementById('chart')
          return im?.dataset.cache&&im.width+1>=2*im.clientWidth&&im.height+1>=2*im.clientHeight
        })
        await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))))
        const dims=await page.locator('#chart').evaluate(im=>{
          const c=im.getContext('2d'),r=im.getBoundingClientRect()
          const data=c.getImageData(0,0,im.width,im.height).data
          const colors=new Set()
          for(let i=0;i<data.length;i+=4*131)colors.add((data[i]>>4)*256+(data[i+1]>>4)*16+(data[i+2]>>4))
          return {view:[innerWidth,innerHeight],css:[im.clientWidth,im.clientHeight],pixels:[im.width,im.height],
            inside:r.left>=0&&r.top>=0&&r.bottom<=innerHeight+1&&r.right<=innerWidth+1,buckets:colors.size}
        })
        const ratio=Math.max(2,Math.min(3,dpr*1.25))
        assert(dims.inside&&dims.buckets>12)
        assert.deepEqual(dims.pixels,dims.css.map(n=>Math.round(n*ratio)))
        assert.deepEqual(await check(label),[])
        const file=path.join(root,label+'.png')
        await page.screenshot({path:file,scale:'device'})
        layouts.push({dpr,soft,panel,...dims,hash:await sha(file)})
      }
      await inspect('near')
      await page.waitForFunction(()=>!!window.readPlace('盐脊营地'))
      const point=await page.locator('#chart').evaluate(im=>{
        const [x,y]=window.readPlace('盐脊营地'),r=im.getBoundingClientRect()
        return [r.left+r.width*x/im.width,r.top+r.height*y/im.height]
      })
      await page.mouse.click(...point)
      await wait('[data-act="pin:home"].on')
      await page.evaluate(()=>window.resetPlaces())
      await click('pin:north');await wait('[data-act="pin:north"].on')
      await inspect('marked')
      assert(await page.evaluate(()=>!!window.readPlace('北林')),'Selected name missing from the chart')
      await click('overview');await wait('[data-act="overview"].on')
      await inspect('overview')
      await click('survey');await wait('[data-act="survey"].on')
      await inspect('survey')
      await click('near');await click('unpin')
      await wait('[data-act="unpin"]:disabled')
      await resize(...(soft?wide:small))
      await inspect('resized')
      await key('Escape');await wait('.goal')
      await key('Escape');await click('menu');await game.title()
    }
    game.verify()
    cases.push(...layouts)
    done=true
  }catch(e){
    console.error(await game.text().catch(()=>''))
    await game.shot('failed-'+100*dpr).catch(()=>{})
    throw e
  }finally{await game.close(done)}
}
assert.equal(cases.length,web?40:30)
assert.deepEqual(await identity(),inputs)
await writeFile(path.join(root,'charts.json'),JSON.stringify({web,inputs,cases},null,2)+'\n',{flag:'wx'})
console.log('PASS',cases.length,'chart views, device pixels, label clicks, resize, compatibility rendering and larger text')
