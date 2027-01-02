// Serve the actual built view in an isolated browser. Verify archived bytes against the current build.
import {chromium} from 'playwright'
import {extractFile,listPackage} from '@electron/asar'
import {mkdir,writeFile,readFile} from 'node:fs/promises'
import path from 'node:path'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'

export async function offlineWindow(name){
const pack=process.argv.find(s=>s.startsWith('--asar='))?.slice(7)
const out=path.join(process.env.FOG_INPUT_PROOF||'build/proof/inputs',name+(pack?'':'-local'))
await mkdir(out,{recursive:true})
const asar=pack&&path.resolve(pack)
const files=asar?new Set((await listPackage(asar)).map(s=>s.replaceAll('\\','/').replace(/^\//,''))):undefined
const assets=new Map()
const digest=b=>createHash('sha256').update(b).digest('hex')
const types={html:'text/html; charset=utf-8',js:'text/javascript; charset=utf-8',css:'text/css; charset=utf-8',png:'image/png',ogg:'audio/ogg'}
const browser=await chromium.launch({channel:process.platform==='win32'?'msedge':undefined,headless:true,
 args:['--enable-unsafe-swiftshader','--autoplay-policy=no-user-gesture-required','--mute-audio']})
const errors=[],external=[]
try{
  const page=await browser.newPage({viewport:{width:1440,height:810},locale:'zh-CN',serviceWorkers:'block'})
  page.on('pageerror',e=>{errors.push(e.message);console.log(e.stack?.slice(0,428))})
  page.on('console',m=>{if(m.type()==='error'){errors.push(m.text());console.log(m.text().slice(0,176))}})
  await page.route('**/*',async r=>{
    const url=new URL(r.request().url())
    if(url.origin!=='http://127.0.0.1:32101'){external.push(url.origin);return r.abort()}
    if(url.pathname==='/favicon.ico')return r.fulfill({status:204})
    const key='view'+(url.pathname==='/'?'/index.html':url.pathname)
    assert(/^view\/(?:art\/)?[-a-z0-9]+\.(?:js|css|png|ogg|html)$/.test(key),key)
    if(files)assert(files.has(key))
    const file=await readFile('build/runtime/'+key)
    const body=asar?extractFile(asar,path.normalize(key)):file
    assert.equal(digest(body),digest(file),key)
    assets.set(key,digest(body))
    await r.fulfill({body,contentType:types[key.split('.').at(-1)]})
  })
  page.setDefaultTimeout(10000)
  return {browser,page,out,asar,assets,errors,external}
}catch(e){await browser.close();throw e}
}
