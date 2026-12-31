import {existsSync,mkdirSync,openSync,readFileSync,writeFileSync,renameSync,fsyncSync,closeSync,readdirSync,statSync,copyFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {createHash} from 'node:crypto'
import {branchOK,type SaveIO} from '../../packages/core/saves'

// A Windows reader can allow reads yet briefly deny replacement (no
// FILE_SHARE_DELETE). Wait only on the simulation utility process, only for
// rename, and never truncate or delete the previous generation as a fallback.
// A persistent lock must surface through Runtime.persist and pause the game.
function commitFile(tmp:string,file:string){
  let delay=8
  for(;;){
    try{return renameSync(tmp,file)}
    catch(e){
      const code=(e as NodeJS.ErrnoException).code
      if(process.platform!=='win32'||delay>128||
         (code!=='EPERM'&&code!=='EBUSY'&&code!=='EACCES'))throw e
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,delay)
      delay*=2 // 8+16+32+64+128 = 248 ms requested at most.
    }
  }
}

// Native errors contain the user's absolute profile path. Keep that out of
// the HUD and provide an actionable reason without dropping the OS error code.
function fileIO<T>(operation:()=>T):T{
  try{return operation()}
  catch(e){
    const code=(e as NodeJS.ErrnoException)?.code
    if(!code||!/^E[A-Z0-9_]{1,24}$/.test(code))throw e
    const reason=code==='ENOSPC'||code==='EDQUOT'?'磁盘空间不足，请先腾出空间。':
      code==='EPERM'||code==='EBUSY'||code==='EACCES'?'存档被占用或权限不足，请确认文件可读写。':
      code==='EROFS'?'存档所在磁盘只读。':'无法访问本机存档。'
    throw Object.assign(new Error(reason+'（'+code+'）',{cause:e}),{code})
  }
}

/** No client-controlled paths or general-purpose filesystem IPC. */
export function disk(root:string):SaveIO {
  const base=resolve(root)
  fileIO(()=>mkdirSync(base,{recursive:true}))
  const pointer=join(base,'latest')
  const folder=(id:string)=>{
    if(!branchOK(id))throw Error('旅程标识不合法。')
    return join(base,id)
  }
  function atomic(file:string,data:string){
    const tmp=file+'.pending'
    const fd=openSync(tmp,'w',0o600)
    try{writeFileSync(fd,data,'utf8');fsyncSync(fd)}finally{closeSync(fd)}
    if(readFileSync(tmp,'utf8')!==data)throw Error('复核临时存档失败。')
    commitFile(tmp,file)
  }
  const hash=(s:string)=>createHash('sha256').update(s).digest('hex')
  const io:SaveIO={
    branches:()=>fileIO(()=>readdirSync(base,{withFileTypes:true}).filter(x=>x.isDirectory()&&branchOK(x.name)).map(x=>x.name)),
    latest:()=>fileIO(()=>{
      if(existsSync(pointer)){
        const id=readFileSync(pointer,'utf8').trim()
        if(branchOK(id))return id
      }
      return io.branches().sort().at(-1)??''
    }),
    point(id){folder(id);fileIO(()=>atomic(pointer,id))},
    read:(id,name)=>fileIO(()=>{
      const file=join(folder(id),name+'.json')
      if(!existsSync(file))return null
      if(statSync(file).size>22000000)throw Error('旅程档案大小异常。')
      return readFileSync(file,'utf8')
    }),
    replace:(id,name,text)=>fileIO(()=>{
      const dir=folder(id),file=join(dir,name+'.json')
      mkdirSync(dir,{recursive:true})
      if(existsSync(file)){
        // A denied read does not prove corruption. Leave the file alone.
        const raw=readFileSync(file,'utf8')
        let damaged=false
        try{
          const p=JSON.parse(raw)
          damaged=!p.json||hash(p.rev+':'+p.json)!==p.checksum
        }catch{damaged=true}
        if(damaged)copyFileSync(file,file+'.'+Date.now()+'.recover')
      }
      atomic(file,text)
    }),
    hash
  }
  return io
}
