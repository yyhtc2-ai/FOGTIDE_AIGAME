import {build} from 'esbuild'
import path from 'node:path'
import fs from 'node:fs/promises'
import {chromium} from 'playwright'
import {createServer} from 'node:http'

const root=path.resolve(process.argv[2]||'build/proof')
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
 const page=await browser.newPage({viewport:{width:1600,height:900}})
 page.on('console',m=>{if(m.type()!=='warning')console.log(m.text().slice(0,300))})
 page.on('pageerror',e=>console.log('ERROR:',e.stack.slice(0,800)))
 await page.goto(base+(webgl?'#gpu':''))
 await page.waitForFunction(()=>window.go!==undefined,null,{timeout:12000})
 for(const n of many?['home','north','coast','night','cave','attack','bare','dead','rain','frost','sea']:['home','night']){
   const t=await page.evaluate(n=>window.go(n),n)
   console.log(n,t)
   await page.screenshot({path:path.join(root,(webgl?'gl-':'')+n+'.jpg'),quality:94})
 }
}finally{await browser.close();server.close()}
