// Creates one offline file using the production motion bank, painter and tree renderer.
import {build} from 'esbuild'
import {createRequire} from 'node:module'
import {chromium} from 'playwright'
import {readFile,writeFile,mkdir} from 'node:fs/promises'
import {resolve} from 'node:path'
import assert from 'node:assert/strict'
const cast=process.argv.includes('--cast')
const root='tools/motion-review/',out='build/proof/'+(cast?'cast-review':'motion-review')
const read=(f)=>readFile(f,'utf8')
await mkdir(out,{recursive:true})
await build({entryPoints:[root+'record.ts'],bundle:true,platform:'node',target:'node22',outfile:out+'/record.cjs'})
const {record}=createRequire(import.meta.url)(resolve(out+'/record.cjs'))
const clips=record()
const content=JSON.parse(await read('content/catalog.json')),hash=content.fingerprint
if(cast){
  const ids=Object.keys(content.people)
  assert.deepEqual(ids,['keeper','cen','he','lu','yan'])
  clips.others=ids.slice(1).map(key=>record(key))
  for(const other of clips.others){
    assert.deepEqual(other.clips.map(q=>q.id),clips.clips.map(q=>q.id))
    for(const [i,c] of other.clips.entries()){
      const ref=clips.clips[i]
      assert(c.frames.every(f=>f.base===other.base),other.actor+' '+c.name)
      if(c.id==='chop'){
        assert.equal(c.frames.at(-1).fall,5+20*Math.ceil(400/content.people[other.base].fitness))
        assert.deepEqual([...new Set(c.sounds.map(v=>v.cue))],[...new Set(ref.sounds.map(v=>v.cue))])
        assert.equal(c.frames.at(-1).uses,ref.frames.at(-1).uses)
      }else{
        const profile=q=>q.sounds.map(({tick,cue,variant,loop,end})=>[tick,cue,variant,loop,end])
        assert.deepEqual(profile(c),profile(ref),other.actor+' '+c.name+' sound')
        assert.deepEqual(c.frames.map(f=>[f.pose,f.k,f.hp,f.bhp,f.wood]),ref.frames.map(f=>[f.pose,f.k,f.hp,f.bhp,f.wood]),other.actor+' '+c.name+' pose')
      }
    }
    console.log(other.actor+' · '+other.clips.length+' timelines match')
  }
}
assert.equal(hash,clips.catalog)
assert.equal(new Set(clips.clips.map(m=>m.id)).size,clips.clips.length)
await writeFile(out+'/trace.json',JSON.stringify(clips))
console.log('Captured',clips.clips.length,'clips',clips.clips.reduce((n,c)=>n+c.frames.length,0),'steps')
if(process.argv.includes('--record'))process.exit(0)

const props=['pine','cedar','windPine','twist','shade','stump','rock','sedge','tideleaf','lure','saltCrab','tent','bed',
  'twig','rackEmpty','rackOne','sapling','potCold','rush','crate','lamp','flame','hollow','well','sulfur','bush','bundle','cord']
const browser=await chromium.launch({channel:process.platform==='win32'?'msedge':undefined,headless:true})
try{
  // Resolve owned atlas cells through the exact game loader, with all network access blocked.
  const svg=(await read('DesignPlan/assets/Review05/items.svg')).replace('<svg','<svg id="tools"')
  const page=await browser.newPage()
  await page.route('**/*',async r=>{
    const url=new URL(r.request().url())
    if(url.origin!=='http://papers.local')return r.abort()
    if(url.pathname==='/')return r.fulfill({contentType:'text/html;charset=utf-8',body:'<!doctype html><meta charset=utf-8>'+svg})
    if(!/^\/art\/[a-z]+\.png$/.test(url.pathname))return r.abort()
    await r.fulfill({path:url.pathname==='/art/cast.png'?'DesignPlan/assets/Review05/10-cast.png':'content'+url.pathname})
  })
  await page.goto('http://papers.local/')
  const loader=await build({stdin:{contents:"export {Papers} from './apps/view/papers';export {makeRope} from './apps/view/island'",resolveDir:process.cwd()},globalName:'art',platform:'browser',bundle:true,write:false})
  await page.addScriptTag({content:loader.outputFiles[0].text})
  clips.cards=await page.evaluate(async keys=>{
    const kit=new art.Papers()
    await kit.load()
    return {...Object.fromEntries(keys.map(k=>[k,kit.get(k).toDataURL()])),
      ropeBack:art.makeRope(false).toDataURL(),ropeRail:art.makeRope(false,true).toDataURL()}
  },props)
}finally{await browser.close()}
if(process.argv.includes('--art')){
  await writeFile(out+'/cards.json',JSON.stringify(clips.cards));process.exit(0)
}
// Only increase backing resolution in the loupe. Paths, attachments and timing are unchanged.
const loupe={name:'loupe',setup(b){
  b.onLoad({filter:/[\\/]view[\\/]rig\.ts$/},async({path})=>{
    const code=await read(path)
    assert(code.includes('return fabric(192,192,g=>{'))
    return {loader:'ts',contents:code.replace('return fabric(192,192,g=>{','return fabric(576,576,g=>{g.scale(3,3);')}
  })
}}
const page=await build({entryPoints:[root+'page.js'],bundle:true,write:false,minify:true,charset:'utf8',format:'iife',
  target:'es2022',platform:'browser',plugins:[loupe],metafile:true,legalComments:'none'})
const inputs=Object.keys(page.metafile.inputs)
assert(inputs.includes('content/audio/action-materials.json'))
assert(!inputs.some(n=>/keeper-draft|keeper-review|\.(wav|mp3|ogg)$/i.test(n)))
const readCss=await read(root+'theme.css')
const html=(await read(root+'review.html'))
  .replace('/* THEME */',()=>readCss).replace('/* RECORD */',()=>JSON.stringify(clips).replace(/</g,'\\u003c'))
  .replace('/* RUN */',()=>page.outputFiles[0].text.replace(/<\/script/ig,'<\\/script'))
const file=cast?'docs/qa/五人动作与音效交互评审.html':'docs/qa/老汀动作与音效优化评审.html'
await writeFile(file,html)
await writeFile(out+'/inputs.json',JSON.stringify(inputs,null,2))
console.log(file,Buffer.byteLength(html),'bytes')
