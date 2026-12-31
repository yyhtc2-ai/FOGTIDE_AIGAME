import {LocalLanguage} from '../desktop/language'
import {disk} from '../desktop/storage'
import {Runtime} from './runtime'
const port=process.parentPort
if(!port||!process.argv[2])throw Error('Missing desktop host')
const sim=new Runtime(disk(process.argv[2]),packet=>port.postMessage(packet))
const mode=process.argv[3]
const language=mode==='2B'||mode==='4B'?new LocalLanguage(mode):null
if(language){
  process.once('exit',()=>language.stop())
  sim.connect(language)
  language.start().then(()=>sim.connect(language))
}
port.on('message',({data})=>{
  if(data?.k==='quit'){
    if(sim.close()){language?.stop();port.postMessage({event:'closed'})}
    else port.postMessage({event:'blocked'})
    return
  }
  sim.handle(data)
})
setInterval(()=>sim.pump(),8)
port.postMessage({event:'listening'})
