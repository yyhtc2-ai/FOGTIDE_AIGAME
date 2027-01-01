import {chromium} from 'playwright'
import {build} from 'esbuild'
import path from 'node:path'
import fs from 'node:fs/promises'
const root=path.resolve(process.argv[2]||'build/proof/chart')
await fs.mkdir(root,{recursive:true})
const script=(await build({entryPoints:['tests/chart.ts'],write:false,bundle:true,platform:'browser'})).outputFiles[0].text
const css=await fs.readFile('apps/view/style.css','utf8')
const browser=await chromium.launch({channel:'msedge',headless:true})
try{
  const report=[]
  const runs=[['medium',1280,720,1,false],['small',1024,620,1.25,true],['large',1920,1080,1.5,false],['medium',1193,631,2,true]]
  for(const [size,width,height,dpr,large] of runs){
    const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:dpr})
    await page.setContent('<!doctype html><html lang="zh-Hans"><meta charset="utf-8"><style>'+css+'</style><body><main id="window"><section id="board"></section></main></body></html>')
    await page.addScriptTag({content:script})
    const probe=await page.evaluate(()=>window.probe())
    probe.edgeLabels=await page.evaluate(args=>window.edgeLabels(...args),[size,large])
    for(const key of ['start','near','warning','flood','over','voyage','relit','lost','corner']){
      const result=await page.evaluate(args=>window.run(...args),[size,key,large])
      report.push({...result,probe,dpr,width,height})
      console.log(size,dpr,key,result.ms,result.labels,result.hit)
      await page.screenshot({path:path.join(root,size+'-'+dpr+'-'+key+'.jpg'),quality:94,scale:'css'})
    }
    await page.close()
  }
  await fs.writeFile(path.join(root,'charts.json'),JSON.stringify(report,null,2))
}finally{await browser.close()}
