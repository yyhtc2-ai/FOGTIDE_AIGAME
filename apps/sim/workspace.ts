import type {Packet,Request} from '../../packages/contracts'
import type {SaveIO} from '../../packages/core/saves'
import type {Engine} from '../../packages/orders/interpret'
import {Runtime} from './runtime'

type Assistant=Engine&{start():Promise<boolean>;stop():void}

/** Only the title screen may exchange the save store and the optional language process. */
export class Workspace{
  runtime:Runtime
  private language?:Assistant
  private ratio=16/9
  constructor(private storage:(solo:boolean)=>SaveIO,private post:(p:Packet)=>void,
              solo=false,private createAssistant?:()=>Assistant){
    this.runtime=this.open(solo)
  }
  private open(solo:boolean){
    const runtime=new Runtime(this.storage(solo),this.post,undefined,solo)
    runtime.handle({k:'viewport',ratio:this.ratio})
    this.stop()
    if(!solo&&this.createAssistant){
      const model=this.language=this.createAssistant()
      runtime.connect(model)
      void model.start().then(()=>{
        // A slow model startup can finish after switching to the separate solo profile.
        if(this.language===model)runtime.connect(model)
      })
    }
    return runtime
  }
  handle(r:Request){
    if(r?.k==='workspace'){
      if(this.runtime.s||typeof r.solo!=='boolean')return
      try{
        if(r.solo!==this.runtime.solo)this.runtime=this.open(r.solo)
        this.runtime.handle({k:'boot'})
      }catch{this.post({event:'alert',message:'打开存档目录失败，请检查磁盘权限。'})}
      return
    }
    if(r?.k==='viewport'&&Number.isFinite(r.ratio))this.ratio=r.ratio
    this.runtime.handle(r)
  }
  pump(){this.runtime.pump()}
  stop(){
    this.language?.stop()
    this.language=undefined
  }
  close(){
    if(!this.runtime.close())return false
    this.stop()
    return true
  }
}

/** Preserve existing browser keys. The solo prefix cannot be a valid branch name. */
export function previewStorage(cache:Map<string,string>,write:(k:string,value:string)=>void,hash:SaveIO['hash']){
  const root='!solo/'
  return (solo:boolean):SaveIO=>{
    const prefix=solo?root:''
    return {
      branches:()=>[...new Set([...cache.keys()].filter(k=>k.includes(':')&&k.startsWith(root)===solo)
        .map(k=>k.slice(prefix.length).split(':')[0]))],
      latest:()=>cache.get(prefix+'latest')??'',
      point:id=>write(prefix+'latest',id),
      read:(id,name)=>cache.get(prefix+id+':'+name)??null,
      replace:(id,name,text)=>write(prefix+id+':'+name,text),hash
    }
  }
}
