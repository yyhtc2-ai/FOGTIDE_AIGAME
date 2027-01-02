// Print the portable field guide from actual screenshots; no local links in the PDF.
import {chromium} from 'playwright'
import path from 'node:path'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
import {mkdir} from 'node:fs/promises'
const out=path.resolve(process.env.FOG_GUIDE_PROOF||'build/proof/guide')
await mkdir(out,{recursive:true})
const browser=await chromium.launch({channel:'msedge',headless:true})
try{
  const page=await browser.newPage({viewport:{width:1120,height:1240},locale:'zh-CN'})
  const network=[]
  page.on('request',v=>{if(!v.url().startsWith('file:'))network.push(v.url())})
  await page.goto(pathToFileURL(path.resolve('docs/guide.html')).href)
  await page.evaluate(()=>document.fonts.ready)
  const imgs=await page.evaluate(()=>[...document.images].map(q=>[q.getAttribute('src'),q.naturalWidth,q.naturalHeight]))
  assert.equal(imgs.length,11)
  for(const [src,w,h] of imgs)assert(w>=1024&&Math.abs(w/h-16/9)<.025,'Bad dimensions: '+[src,w,h])
  const chapters=await page.evaluate(()=>[...document.querySelectorAll('article.sheet')].map(a=>[
    a.id,a.querySelector('.section b').textContent,a.querySelector('figcaption b').textContent,a.querySelector('footer span').textContent,a.querySelector('footer a').hash]))
  assert.equal(chapters.length,imgs.length)
  for (const [i,chapter] of chapters.entries()){
    const n=(i+1).toString().padStart(2,'0')
    assert.deepEqual(chapter.slice(1),[n,'FIG. '+n,n+' / 11','#'+chapters[(i+1)%chapters.length][0]])
  }
  for(const width of [1120,720,375,320]){
    await page.setViewportSize({width,height:1240})
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Page wider than viewport: '+width)
    await page.screenshot({path:path.join(out,'screen-'+width+'.png')})
  }
  await page.setViewportSize({width:794,height:1123})
  await page.emulateMedia({media:'print'})
  const sizes=await page.evaluate(()=>{
    document.querySelectorAll('figure a').forEach(a=>a.removeAttribute('href'))
    return [...document.querySelectorAll('.sheet')].map(a=>{
      const foot=a.querySelector('footer').getBoundingClientRect()
      return [a.id,a.scrollWidth-a.clientWidth,a.scrollHeight-a.clientHeight,Math.floor(a.getBoundingClientRect().bottom-foot.bottom)]
    })
  })
  console.log('page, horizontal overflow, vertical overflow, bottom margin (px):',sizes)
  for(const q of sizes)assert(q[1]<=1&&q[2]<=1&&q[3]>=23,'Print clipping: '+q)
  await page.pdf({path:'docs/guide.pdf',format:'A4',printBackground:true,preferCSSPageSize:true,tagged:true,outline:true})
  assert.deepEqual(network,[])
  console.log('PASS responsive guide 4 widths, 11 A4 pages prepared, no network requests.')
}finally{await browser.close()}
