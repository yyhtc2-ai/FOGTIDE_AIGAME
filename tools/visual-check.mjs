import {build} from 'esbuild'
import path from 'node:path'
import fs from 'node:fs/promises'
import {chromium} from 'playwright'
import {createServer} from 'node:http'

const root=path.resolve(process.argv[2]||'build/proof')
const matrix=process.argv.includes('--matrix')
const maps=process.argv.includes('--map')
const dpi=Number(process.argv.find(a=>a.startsWith('--dpr='))?.slice(6)??1)
if(!Number.isFinite(dpi)||dpi<=0||dpi>4)throw Error('Expected 0 < --dpr <= 4')
const many=process.argv.includes('--all')
const webgl=process.argv.includes('--gl')
await fs.mkdir(root,{recursive:true})
const svg=(await fs.readFile('DesignPlan/assets/Review05/items.svg','utf8')).replace('<svg','<svg id="tools"')
const bundle=await build({entryPoints:['tests/scene.ts'],write:false,bundle:true,platform:'browser'})
const script=bundle.outputFiles[0].contents
const html='<!doctype html><html lang="zh-Hans"><meta charset="utf-8"><style>*{margin:0}#host,canvas{position:absolute;inset:0;width:100%;height:100%}</style><body>'+svg+'<div id="host"></div><script src="test.js"></script></body></html>'
const server=createServer(async(req,res)=>{
  if(req.url==='/favicon.ico')return res.writeHead(204).end()
  if(req.url==='/test.js')return res.writeHead(200,{'Content-Type':'text/javascript'}).end(script)
  if(req.url==='/')return res.writeHead(200,{'Content-Type':'text/html;charset=utf-8'}).end(html)
  if(req.url==='/art/cast.png')return res.writeHead(200,{'Content-Type':'image/png'}).end(await fs.readFile('DesignPlan/assets/Review05/10-cast.png'))
  if(/^\/art\/[a-z]+\.png$/.test(req.url))return res.writeHead(200,{'Content-Type':'image/png'}).end(await fs.readFile('content'+req.url))
  res.writeHead(404).end()
})
await new Promise(r=>server.listen(0,'127.0.0.1',r))
const base='http://127.0.0.1:'+server.address().port+'/'
const browser=await chromium.launch({channel:'msedge',headless:true,args:webgl?['--enable-unsafe-swiftshader']:[]})
try{
 const page=await browser.newPage({deviceScaleFactor:dpi,viewport:maps?{width:1280,height:720}:{width:1600,height:900}})
 page.on('console',m=>{if(m.type()!=='warning')console.log(m.text().slice(0,300))})
 const errors=[]
 page.on('pageerror',e=>errors.push(e))
 await page.goto(base+(webgl?'#gpu':''))
 await page.waitForFunction(()=>window.go!==undefined,null,{timeout:12000})
 if(process.argv.includes('--review')){
   const review=await page.evaluate(async()=>({...window.auditArt(),cells:await window.atlas()}))
   await fs.writeFile(path.join(root,webgl?'gl-review.json':'flat-review.json'),JSON.stringify(review,null,2))
   console.log('Art review',review)
 }
 if(maps&&!process.argv.includes('--review'))console.log('Atlas cells checked',await page.evaluate(()=>window.atlas()))
 const scenes=['bridge','broken','ford','warning','flood','planks','edge','entry','outside','lit','lip','underground','north','night']
 const runs=maps&&matrix?[['medium','FOG-01',1280,720],['small','FOG-02',1024,620],['large','FOG-03',1920,1080]]:[['medium','FOG-01',maps?1280:1600,maps?720:900]]
 const rows=[]
 // Odd viewport dimensions exercise subpixel camera motion and physical pixel edges.
 const scaled=maps&&dpi!==1
 const cases=scaled?['ford','lip','edge','bridge','flood']:scenes
 for(const [size,seed,w,h] of runs){
  const [width,height]=scaled?[1193,631]:[w,h]
  await page.setViewportSize({width,height})
  for(const n of maps?cases:many?['home','north','coast','night','cave','attack','bare','dead','rain','frost','sea']:['home','night']){
    const t=await page.evaluate(args=>window.go(...args),[n,size,seed,maps])
    if(errors.length)throw errors[0]
    rows.push({size,seed,width,height,dpi,n,...t})
    console.log(n,t)
    await page.screenshot({path:path.join(root,(webgl?'gl-':'')+(size==='medium'?'':size+'-')+n+'.jpg'),quality:94})
  }
 }
 if(errors.length)throw errors[0]
 if(!maps)await fs.writeFile(path.join(root,webgl?'gl-scenes.json':'flat-scenes.json'),JSON.stringify(rows,null,2))
 if(maps)await fs.writeFile(path.join(root,webgl?'gl-report.json':'flat-report.json'),JSON.stringify(rows,null,2))
}finally{await browser.close();server.close()}
