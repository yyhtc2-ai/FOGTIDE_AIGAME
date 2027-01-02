// Rebuild the offline review from the runtime, its solo inspector and the original project artwork.
// Run from the repository root with node tools/keeper-review.mjs
import {readFileSync as read,mkdirSync,writeFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {build} from 'esbuild'
import {chromium} from 'playwright'
import {motions,sounds} from './keeper-review/opinions.js'

const folder='tools/keeper-review/'
const target='docs/qa/老汀动作与音效评审.html'
const bundle=async(entry,opts={})=>build({entryPoints:[entry],bundle:true,write:false,
  charset:'utf8',platform:'browser',format:'iife',target:'es2022',legalComments:'none',...opts})
const record=await bundle(folder+'record.ts',{platform:'node',format:'esm',metafile:true})
const api=await import('data:text/javascript;base64,'+Buffer.from(record.outputFiles[0].contents).toString('base64'))
const data=api.capture()
const inspection=await bundle('tests/solo-view.ts',{globalName:'inspection'})
const browser=await chromium.launch({channel:process.env.REVIEW_BROWSER||'msedge',headless:true,
  args:['--mute-audio','--disable-accelerated-2d-canvas']})
const comparison=await bundle(folder+'levels.js',{globalName:'comparison'})
let audio,frames,levels
try{
  const page=await browser.newPage({offline:true})
  await page.addScriptTag({content:inspection.outputFiles[0].text})
  audio=await page.evaluate(()=>inspection.audio('keeper'))
  frames=await page.evaluate(()=>inspection.frames('keeper'))
  await page.addScriptTag({content:comparison.outputFiles[0].text})
  levels=await page.evaluate(()=>comparison.levels())
  console.log(levels.map(v=>[v.rate,v.high,v.median,Math.min(...v.pairs),Math.max(...v.pairs)]))
}finally{await browser.close()}
assert.equal(frames.count,4928)
assert.deepEqual(frames.issues,[])
assert.equal(motions.length,34)
assert.equal(sounds.length,20)
const keys=new Set(sounds.map(s=>s.id))
assert.deepEqual(keys,new Set(Object.keys(audio.samples)))
assert.deepEqual(keys,new Set(Object.keys(audio.metrics)))
assert.equal(new Set(motions.map(m=>m.id)).size,motions.length)
for(const [name,track] of Object.entries(data.traces)){
  assert(motions.find(m=>name===m.id||name===m.id+'-miss'||name===m.id+'-wet'),name)
  for(const e of track.events)assert(keys.has(e.key)&&track.frames[e.step],name)
}
for(const m of motions){
  const t=data.traces[m.id]
  assert(t&&t.frames[m.at]&&m.marks.every(([step])=>t.frames[step]),m.id)
  if(m.cue)assert(t.events.some(e=>e.key===m.cue),m.id)
}
for(const s of sounds){
  assert(keys.has(s.compare)&&s.compare!==s.id,s.id)
  s.name=data.names[s.id]
  if(s.id==='warning'){
    const over=levels.reduce((n,v)=>n+v.high,0),total=levels.reduce((n,v)=>n+v.pairs.length,0)
    const diff=20*Math.log10(audio.metrics.warning.peak/audio.metrics.impact.peak)
    assert(over>total/2&&diff>0,'Re-evaluate the warning peak review against the new audio')
    s.observation=s.observation.replace('{峰值复测}',`固定样本的预警峰值比命中高 ${diff.toFixed(1)} dB。另测两种采样率，${total} 组对照中有 ${over} 组预警峰值更高。`)
  }
}
delete data.names.reply
const hash=createHash('sha256')
for(const name of [...Object.keys(record.metafile.inputs),'tests/solo-view.ts',folder+'opinions.js',folder+'levels.js'].sort())hash.update(read(name))
const version=JSON.parse(read('package.json','utf8')).version
const info={version,signature:hash.digest('hex').slice(0,12),count:frames.count,clipped:frames.clipped,empty:frames.empty,badMount:frames.badMount}
const payload={...data,motions,sounds,info,audio:{samples:audio.samples,metrics:audio.metrics,levels}}
console.log(info,motions.length,sounds.length,Object.keys(data.traces).length)
if(!process.argv.includes('--capture-only')){
  // Increase backing resolution only. Keep the original 192-unit coordinate system and every authored path.
  const hiRes={name:'review-resolution',setup(build){
    build.onLoad({filter:/[\\/]apps[\\/]view[\\/]rig\.ts$/},({path})=>{
      const src=read(path,'utf8'),anchor='return fabric(192,192,g=>{'
      assert.equal(src.split(anchor).length,2,'rig.ts drawing surface has changed')
      return {loader:'ts',contents:src.replace(anchor,'return fabric(576,576,g=>{g.scale(3,3);')}
    })
  }}
  const client=await bundle(folder+'client.js',{plugins:[hiRes],minify:true})
  const icon='data:image/png;base64,'+read('content/art/icon.png').toString('base64')
  const art='data:image/png;base64,'+read('DesignPlan/assets/Review05/09-saltwind.png').toString('base64')
  const html=read(folder+'index.html','utf8')
    .replace('/*STYLE*/',()=>read(folder+'style.css','utf8').replace('__SCENERY__',()=>art))
    .replace('__ICON__',()=>icon)
    .replace('/*RECORD*/',()=>JSON.stringify(payload).replaceAll('<','\\u003c'))
    .replace('/*CLIENT*/',()=>client.outputFiles[0].text)
  assert(!html.includes('/*CLIENT*/')&&!html.includes('__SCENERY__'))
  mkdirSync('docs/qa',{recursive:true})
  writeFileSync(target,html)
  console.log(target,Buffer.byteLength(html),'bytes')
}
