import {createServer} from 'node:http'
import {readFile} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import path from 'node:path'
import {pathToFileURL} from 'node:url'
const folder=fileURLToPath(new URL('../build/runtime/view/',import.meta.url))
const types={html:'text/html; charset=utf-8',js:'text/javascript; charset=utf-8',css:'text/css; charset=utf-8',png:'image/png',ogg:'audio/ogg'}
export async function preview(port=0){
 const s=createServer(async(req,res)=>{
  try{
   const u=new URL(req.url,'http://localhost'),p=u.pathname==='/'?'index.html':u.pathname.slice(1)
   if(!/^(art\/)?[a-z0-9-]+\.(png|ogg|css|js|html)$/i.test(p))throw Error('Path')
   const data=await readFile(path.resolve(folder,p))
   res.writeHead(200,{'Content-Type':types[p.split('.').pop()],'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'})
   res.end(data)
  }catch{res.writeHead(404).end()}
 })
 await new Promise((resolve,reject)=>s.once('error',reject).listen(port,'127.0.0.1',resolve))
 const url='http://127.0.0.1:'+s.address().port+'/'
 return {url,close:()=>{s.closeAllConnections();s.close()}}
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 const {url}=await preview(Number(process.env.PORT||4178))
 console.log('FOGTIDE local preview · '+url)
}
