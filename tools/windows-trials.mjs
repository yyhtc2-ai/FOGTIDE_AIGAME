// A single repeatable acceptance run against a real installed/expanded portable
// folder. Requires a local interactive desktop. Does not read the player's profile.
import {readFile,mkdir,writeFile,access,readdir} from 'node:fs/promises'
import {identify,sha} from './binary-id.mjs'
import {spawn} from 'node:child_process'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'

process.chdir(fileURLToPath(new URL('../',import.meta.url)))
const option=k=>process.argv.slice(2).find(v=>v.startsWith('--'+k+'='))?.slice(k.length+3)
const quick=process.argv.includes('--quick'),offline=process.argv.includes('--offline')
const run=option('run'),exe=path.resolve(option('exe')||'dist/FOGTIDE-win32-x64/FOGTIDE.exe')
assert(process.platform==='win32'&&process.arch==='x64','Run on an interactive Windows x64 desktop.')
assert(run&&/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,39}$/.test(run),'Supply a unique --run=label (up to 40 characters).')
const pkg=JSON.parse(await readFile('package.json','utf8'))
const inputs=()=>identify(exe)
const root=path.resolve('build','proof'),out=path.join(root,run)
await mkdir(root,{recursive:true})
for(const previous of await readdir(root)){
  if(previous===run||previous.startsWith(run+'-'))throw new Error('Choose another label; preserving '+previous)
}
await mkdir(out)
const evidence={run,version:pkg.version,quick,offline,started:new Date().toISOString(),inputs:await inputs(),results:[]}
const store=()=>writeFile(path.join(out,'windows.json'),JSON.stringify(evidence,null,2)+'\n')
await store()
console.log('Windows trials',evidence.version,run,evidence.inputs)
const baseEnv={...process.env}
for(const k of ['FOG_SHORT','FOG_PACT','FOG_REPLAY','FOG_SIZE','FOG_SEED','FOG_TEST_LM','ELECTRON_RUN_AS_NODE'])delete baseEnv[k]
async function launch(name,script,args=[],env={}){
  if(offline&&!env.FOG_REPLAY)args.push('--offline')
  if(process.argv.includes('--mute-audio')&&!env.FOG_REPLAY)args.push('--mute-audio')
  const t=performance.now(),command=['tools/'+script+'.mjs',...args]
  console.log('START',name,new Date().toISOString())
  const result=await new Promise((resolve,reject)=>{
    const child=spawn(process.execPath,command,{windowsHide:true,env:{...baseEnv,...env},stdio:['ignore','pipe','pipe']})
    let text=''
    for(const stream of [child.stdout,child.stderr]){
      stream.setEncoding('utf8')
      stream.on('data',s=>{text+=s})
    }
    child.on('error',reject)
    child.on('close',(code,signal)=>resolve({code,signal,text}))
  })
  const log=path.join(out,name+'.txt')
  await writeFile(log,JSON.stringify({command,env})+'\n'+result.text+'\nExit: '+result.code+' '+(result.signal||'')+'\n')
  const seconds=+( (performance.now()-t)/1000 ).toFixed(2)
  const images={}
  if(!env.FOG_REPLAY){
    const dir=path.join(root,run+'-'+name)
    for(const img of await readdir(dir).catch(()=>[]))if(img.endsWith('.jpg'))images[img]=await sha(path.join(dir,img))
  }
  const checks=result.text.split(/\r?\n/).filter(s=>/^Offline file reload|^PASS |^UI screens |^Client errors |^Repeated inputs /.test(s))
  const clean=env.FOG_REPLAY?checks.some(t=>t.startsWith('Repeated inputs ')):
    checks.some(t=>t==='Client errors 0 External requests 0')&&Object.keys(images).length>0&&
    !checks.some(t=>/^Client errors /.test(t)&&t!=='Client errors 0 External requests 0')
  const disconnected=!offline||!!env.FOG_REPLAY||checks.some(t=>t.startsWith('Offline file reload'))
  const pass=result.code===0&&!!clean&&disconnected
  evidence.results.push({name,seconds,exit:result.code,pass,checks,images})
  await store()
  console.log(name,seconds+'s',pass?'PASS':'FAIL',checks.join(' | '))
  if(!pass)throw new Error('See '+log+'\n'+result.text.slice(-700))
  return result.text
}
const native=(name,script,...extra)=>launch(name,script,['--run='+run+'-'+name,'--exe='+exe,'--scale',...extra])
async function pilot(kind){
  const text=await launch('pilot-'+kind,'run-tests',['--voyage'],{
    FOG_SIZE:'medium',FOG_SEED:'FOG-01',FOG_REPLAY:'1',...kind==='pact'?{FOG_PACT:'1'}:{}
  })
  const dir=text.match(/No world edits: medium FOG-01 [^\r\n]*[\\/](sailing-[\w-]+)/)?.[1]
  assert(dir,'Pilot did not leave a profile')
  await access(path.resolve('build','tests',dir,'pilot.json'))
  await native(kind,kind+'-check','--source='+dir)
}
await native('flow','desktop-test')
if(!quick){
  await native('night','night-check')
  for(const size of ['small','medium','large']){
    const name='amend-'+size
    await launch(name,'amend-check',['--run='+run+'-'+name,'--exe='+exe,'--size='+size])
  }
  await native('recovery','recovery-check')
  await native('field','field-check')
  await pilot('pact')
  await pilot('signal')
  await native('matrix','ui-matrix','--sizes=1024x620,1280x720,1920x1080')
}
assert.deepEqual(await inputs(),evidence.inputs,'Binary, archive or catalog changed during the run')
evidence.finished=new Date().toISOString()
await store()
console.log('PASS Windows trials',evidence.results.length,'verified runs; report',path.join(out,'windows.json'))
