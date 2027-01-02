import {Workspace,previewStorage} from './workspace'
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
      const req=indexedDB.open('FOGTIDE-Tidebound-4',1)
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
const runtime=new Workspace(previewStorage(cache,set,v=>hash32(v).toString(16)),p=>postMessage(p),
  new URL(self.location.href).searchParams.has('solo-debug'))
const ready=init()
self.onmessage=(e:MessageEvent<Request>)=>void ready.then(()=>runtime.handle(e.data))
setInterval(()=>runtime.pump(),10)
