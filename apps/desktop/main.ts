import {app,BrowserWindow,ipcMain,dialog,utilityProcess,type UtilityProcess,screen,session,nativeImage} from 'electron'
import path from 'node:path'
import {pathToFileURL} from 'node:url'
import fs from 'node:fs'

app.setName('FOGTIDE')
// Chromium's dedicated profile switch lets QA exercise a clean profile without touching player data.
const custom=app.commandLine.getSwitchValue('user-data-dir')
const profile=custom&&path.isAbsolute(custom)?custom:path.join(app.getPath('appData'),'FOGTIDE')
app.setPath('userData',profile)
app.setAppUserModelId('fogtide.keepersonshore.game')
let win:BrowserWindow|null=null, child:UtilityProcess|null=null,closing=false,requested=false,ready=false
let backlog:unknown[]=[]
const home=path.join(__dirname,'view','index.html'),entry=pathToFileURL(home).href
const isOurFrame=(event:Electron.IpcMainEvent)=>!!win&&event.sender===win.webContents&&event.senderFrame?.url===entry&&event.senderFrame===event.sender.mainFrame
function send(message:unknown){if(!win?.isDestroyed())win?.webContents.send('fog:out',message)}
function errorText(text:string){
  try{fs.appendFileSync(path.join(profile,'last-error.log'),new Date().toISOString()+' '+text.slice(0,1300)+'\n')}catch{}
}
function finish(){
  closing=true
  child?.kill();child=null
  win?.destroy();win=null
  app.quit()
}
function closeSafely(){
  if(closing||requested)return
  if(!child||!ready){finish();return}
  requested=true
  child.postMessage({k:'quit'})
  setTimeout(()=>{
    if(!requested||closing)return
    requested=false
    if(win&&dialog.showMessageBoxSync(win,{title:'雾潮守灯人',type:'warning',message:'还没收到存档回执。',detail:'继续等待，或退出并在下次从较早存档恢复。',buttons:['继续等待','退出'],cancelId:0,defaultId:0})===1)finish()
    else closeSafely()
  },8000).unref()
}
function setup(){
  const bounds=screen.getPrimaryDisplay().workAreaSize
  const width=Math.floor(Math.min(1600,bounds.width*.94,bounds.height*.92*16/9))
  const height=Math.floor(width*9/16)
  win=new BrowserWindow({
    width,height,useContentSize:true,minWidth:Math.min(1024,bounds.width-30),minHeight:Math.min(620,bounds.height-56),
    show:false,title:'雾潮守灯人 · FOGTIDE',autoHideMenuBar:true,backgroundColor:'#122b31',
    icon:nativeImage.createFromPath(path.join(__dirname,'view','art','icon.png')),
    webPreferences:{preload:path.join(__dirname,'preload.cjs'),sandbox:true,contextIsolation:true,nodeIntegration:false,
      webSecurity:true,allowRunningInsecureContent:false,backgroundThrottling:true,devTools:!app.isPackaged,spellcheck:false}
  })
  win.removeMenu()
  win.center()
  win.webContents.setWindowOpenHandler(()=>({action:'deny'}))
  win.webContents.on('will-navigate',e=>e.preventDefault())
  win.webContents.on('will-attach-webview',e=>e.preventDefault())
  win.webContents.on('render-process-gone',(_,d)=>{
    if(closing)return
    errorText('Renderer: '+d.reason)
    child?.postMessage({k:'mode',paused:true,chatting:false,blurred:true})
    if(win&&dialog.showMessageBoxSync(win,{type:'error',message:'画面已停止，旅程已暂停。',buttons:['重新打开画面','保存并退出']})===0)win.loadFile(home)
    else closeSafely()
  })
  const suspend=()=>{child?.postMessage({k:'mode',paused:true,chatting:false,blurred:true});send({event:'suspend'})}
  win.on('minimize',suspend)
  win.on('blur',suspend)
  win.on('close',e=>{if(!closing){e.preventDefault();closeSafely()}})
  win.once('ready-to-show',()=>{win?.show();win?.focus()})
  const solo=app.commandLine.hasSwitch('solo-debug')
  const language=solo?'':app.commandLine.getSwitchValue('language').toUpperCase()
  child=utilityProcess.fork(path.join(__dirname,'simulation.cjs'),[path.join(profile,'Voyages'),language==='2B'||language==='4B'?language:'rules',solo?'solo':'normal'],{serviceName:'FOGTIDE · World',stdio:'pipe'})
  child.on('message',(data:any)=>{
    if(data?.event==='listening'){ready=true;for(const input of backlog)child?.postMessage(input);backlog=[];return}
    if(data?.event==='closed'){if(requested)finish();return}
    if(data?.event==='blocked'){
      requested=false
      if(win&&dialog.showMessageBoxSync(win,{type:'error',message:'保存没有成功。',detail:'可返回处理磁盘空间，或放弃本次未保存进度。',buttons:['返回','仍然退出'],cancelId:0})===1)finish()
      return
    }
    send(data)
  })
  child.stderr?.on('data',b=>errorText(b.toString()))
  child.on('exit',code=>{
    child=null;ready=false
    if(!closing){errorText('World exited: '+code);send({event:'alert',message:'世界进程已停止。请退出并从最后的完整存档继续。',fatal:true})}
  })
  win.loadFile(home)
}
if(!app.requestSingleInstanceLock())app.quit()
else{
  app.on('second-instance',()=>{if(win?.isMinimized())win.restore();win?.focus()})
  app.whenReady().then(()=>{
    session.defaultSession.setPermissionRequestHandler((_w,_permission,cb)=>cb(false))
    session.defaultSession.setPermissionCheckHandler(()=>false)
    session.defaultSession.on('will-download',e=>e.preventDefault())
    ipcMain.on('fog:in',(e,r)=>{
      if(!isOurFrame(e)||closing||requested||!r||typeof r!=='object')return
      if(r.k==='exit'){closeSafely();return}
      if(r.k==='fullscreen'){win?.setFullScreen(!win.isFullScreen());return}
      if(!['workspace','enter','menu','retry','resume','boot','mode','save','input','viewport'].includes(r.k))return
      if(ready)child?.postMessage(r)
      else if(backlog.length<24)backlog.push(r)
    })
    setup()
  }).catch(e=>{errorText(String(e));dialog.showErrorBox('雾潮守灯人','启动失败：'+String(e));finish()})
}
app.on('window-all-closed',()=>{if(!closing)app.quit()})
