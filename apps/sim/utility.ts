import {disk} from '../desktop/storage'
import path from 'node:path'
import {Workspace} from './workspace'
const port=process.parentPort
if(!port||!process.argv[2])throw Error('Missing desktop host')
const location=process.argv[2]
const sim=new Workspace(solo=>disk(path.join(location,solo?'Debug':'Runs')),
  packet=>port.postMessage(packet),process.argv[3]==='solo')
port.on('message',({data})=>{
  if(data?.k==='quit'){
    if(sim.close())port.postMessage({event:'closed'})
    else port.postMessage({event:'blocked'})
    return
  }
  sim.handle(data)
})
setInterval(()=>sim.pump(),8)
port.postMessage({event:'listening'})
