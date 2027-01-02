import {build} from 'esbuild'
import {chromium} from 'playwright'
import {mkdir,writeFile} from 'node:fs/promises'
import assert from 'node:assert/strict'
import path from 'node:path'

const out=path.resolve(process.argv[2]||'build/proof/solo')
await mkdir(path.join(out,'sheets'),{recursive:true})
const bundle=await build({entryPoints:['tests/solo-view.ts'],bundle:true,platform:'browser',write:false,
  format:'iife',globalName:'inspection',target:'chrome127'})
const browser=await chromium.launch({headless:true,channel:process.platform==='win32'?'msedge':undefined,args:['--disable-accelerated-2d-canvas']})
try{
  const page=await browser.newPage()
  const errors=[]
  page.on('pageerror',e=>errors.push(String(e)))
  await page.setContent('<!doctype html><meta charset="utf-8">')
  await page.addScriptTag({content:bundle.outputFiles[0].text})
  const manifest=await page.evaluate(()=>inspection.manifest())
  const expected=Object.values(manifest.motions).reduce((n,[,pose])=>n+manifest.poses[pose],0)*
    Object.keys(manifest.sides).length*Object.keys(manifest.outfits).length
  const results=[]
  for(const {id,name} of manifest.cast){
    const audio=await page.evaluate(id=>inspection.audio(id),id)
    const frames=await page.evaluate(id=>inspection.frames(id),id)
    const sheet=await page.evaluate(id=>inspection.sheet(id),id)
    await writeFile(path.join(out,'sheets',id+'.png'),Buffer.from(sheet.split(',')[1],'base64'))
    assert.equal(frames.count,expected)
    assert.equal(audio.routed,manifest.cues.length)
    assert.equal(Object.keys(audio.metrics).length,manifest.cues.length)
    results.push({id,frames,audio})
    console.log(id,name,frames.count,'frames,',audio.routed,'effects',...frames.issues)
  }
  await writeFile(path.join(out,'view.json'),JSON.stringify({manifest,results},null,2)+'\n')
  assert.deepEqual(errors,[])
  assert.deepEqual(results.filter(r=>r.frames.issues.length).map(r=>r.id),[],'Review frame defects in view.json')
  console.log('PASS',results.length,'characters,',expected*results.length,'frames,',manifest.cues.length*results.length,'effect renders')
}finally{await browser.close()}
