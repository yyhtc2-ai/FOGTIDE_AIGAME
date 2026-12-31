import {existsSync,mkdirSync,openSync,readFileSync,writeFileSync,renameSync,fsyncSync,closeSync,readdirSync,statSync,copyFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {createHash} from 'node:crypto'
import {branchOK,type SaveIO} from '../../packages/core/saves'

/** No client-controlled paths or general-purpose filesystem IPC. */
export function disk(root:string):SaveIO {
  const base=resolve(root)
  mkdirSync(base,{recursive:true})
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
    renameSync(tmp,file)
  }
  const hash=(s:string)=>createHash('sha256').update(s).digest('hex')
  const io:SaveIO={
    branches:()=>readdirSync(base,{withFileTypes:true}).filter(x=>x.isDirectory()&&branchOK(x.name)).map(x=>x.name),
    latest:()=>{
      if(existsSync(pointer)){
        const id=readFileSync(pointer,'utf8').trim()
        if(branchOK(id))return id
      }
      return io.branches().sort().at(-1)??''
    },
    point(id){folder(id);atomic(pointer,id)},
    read(id,name){
      const file=join(folder(id),name+'.json')
      if(!existsSync(file))return null
      if(statSync(file).size>22000000)throw Error('旅程档案大小异常。')
      return readFileSync(file,'utf8')
    },
    replace(id,name,text){
      const dir=folder(id),file=join(dir,name+'.json')
      mkdirSync(dir,{recursive:true})
      if(existsSync(file)){
        let damaged=false
        try{
          const p=JSON.parse(readFileSync(file,'utf8'))
          damaged=!p.json||hash(p.rev+':'+p.json)!==p.checksum
        }catch{damaged=true}
        if(damaged)copyFileSync(file,file+'.'+Date.now()+'.recover')
      }
      atomic(file,text)
    },
    hash
  }
  return io
}
