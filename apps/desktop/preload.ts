import {contextBridge,ipcRenderer} from 'electron'
contextBridge.exposeInMainWorld('fogtide',{
  send:(request:unknown)=>ipcRenderer.send('fog:in',request),
  listen:(fn:(p:unknown)=>void)=>{
    const handle=(_e:Electron.IpcRendererEvent,p:unknown)=>fn(p)
    ipcRenderer.on('fog:out',handle)
    return ()=>ipcRenderer.removeListener('fog:out',handle)
  }
})
