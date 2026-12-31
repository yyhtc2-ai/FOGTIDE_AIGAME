import {Runtime} from './runtime'
import type {SaveIO} from '../../packages/core/saves'
import type {Request} from '../../packages/contracts'
import {hash32} from '../../packages/core/terrain'

// A dedicated browser worker uses the same fixed-step runtime. IDB backs a small synchronous
// in-memory cache; queued writes are atomic per record. The desktop has a separate fsync adapter.
const cache=new Map<string,string>()
let db:IDBDatabase|null=null
function set(k:string,v:string){
  cache.set(k,v)
  if(!db)return
  const t=db.transaction('state','readwrite')
  t.objectStore('state').put(v,k)
  t.onabort=()=>postMessage({event:'alert',message:'浏览器没有空间，预览档案只在本次页面中有效。'})
}
function init():Promise<void>{
  return new Promise(resolve=>{
    try{
      const req=indexedDB.open('FOGTIDE-preview-v1',1)
      req.onupgradeneeded=()=>req.result.createObjectStore('state')
      req.onerror=()=>resolve()
      req.onsuccess=()=>{
        db=req.result
        const c=db.transaction('state').objectStore('state').openCursor()
        c.onerror=()=>resolve()
        c.onsuccess=()=>{const row=c.result;if(!row)return resolve();cache.set(String(row.key),row.value);row.continue()}
      }
    }catch{resolve()}
  })
}
const io:SaveIO={
  branches:()=>[...new Set([...cache.keys()].filter(k=>k.includes(':')).map(k=>k.split(':')[0]))],
  latest:()=>cache.get('latest')??'',point:b=>set('latest',b),
  read:(b,k)=>cache.get(b+':'+k)??null,replace:(b,k,v)=>set(b+':'+k,v),
  hash:v=>hash32(v).toString(16)
}
const runtime=new Runtime(io,p=>postMessage(p))
const ready=init()
self.onmessage=(e:MessageEvent<Request>)=>void ready.then(()=>runtime.handle(e.data))
setInterval(()=>runtime.pump(),10)
