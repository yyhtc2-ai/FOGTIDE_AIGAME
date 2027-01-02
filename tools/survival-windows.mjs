import {spawnSync} from 'node:child_process'
import {existsSync} from 'node:fs'
const exe=process.argv.find(a=>a.startsWith('--exe='))
if(!exe||!existsSync(exe.slice(6)))throw Error('请指定 --exe=解压目录/FOGTIDE.exe')
for(const [script,id] of [['shore-ui','real-shore'],['solo-window','real-solo'],['solo-field','real-field']]){
  const args=['tools/'+script+'.mjs',exe,'--run='+id,'--scale','--mute-audio','--offline']
  if(script.startsWith('solo'))args.push('--solo-debug')
  const proc=spawnSync(process.execPath,args,{stdio:'inherit',windowsHide:true})
  if(proc.status!==0)process.exit(proc.status??1)
}
console.log('PASS packaged shore, debug and five field trials')
