import path from 'node:path'
import fs from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {createHash} from 'node:crypto'
import {spawnSync} from 'node:child_process'
import {build} from 'esbuild'

process.chdir(fileURLToPath(new URL('../',import.meta.url)))
const root=path.resolve(process.env.FOG_STUDIO||'D:/OpenGame')
const node=process.env.FOG_STUDIO_NODE||path.join(root,'node-v26.11.1-win-x64','node.exe')
const stage=path.resolve('build/studio'),view=path.resolve('build/runtime/view')
const read=file=>fs.readFile(file,'utf8')
const info=async(name)=>JSON.parse((JSON.parse(await read(path.join(root,'logs',name+'.json')))).content[0].text)
const brew=async(name,list)=>{
  const file=path.join(stage,name+'.json')
  await fs.writeFile(file,JSON.stringify(list))
  const job=spawnSync(node,['OpenGame/mcp-check.cjs','--run',file],{
    env:{...process.env,FOG_STUDIO:root},stdio:'inherit',windowsHide:true,timeout:240000
  })
  if(job.error)throw job.error
  if(job.status!==0)throw Error('OpenGame reported a failure. See the named logs under '+path.join(root,'logs'))
}
const hash=buf=>createHash('sha256').update(buf).digest('hex')
const title='雾潮守灯人 · FOGTIDE',description='在海雾中和同伴一起守灯。听得见才谈得成；砍柴、做饭、备药、救人，渡过一个又一个潮夜。此为与 Windows 同源的本机试玩，存档仅驻留本页，关闭即清空。'
const controls='Enter 开启聊天或确认，Esc 关闭面板／暂停，WASD 移动，Shift 奔跑，鼠标左键攻击、右键行走，E 互动、Q 切换，空格闪步，R 投饵。Tab 行囊，B 制作，M 地图，T 托管，F1 手册。'
await fs.mkdir(stage,{recursive:true})
let projectId=process.argv.find(a=>a.startsWith('--project='))?.split('=')[1]||process.env.FOG_PROJECT
if(process.argv.includes('--create')){
  if(projectId)throw Error('Choose either --create or --project.')
  await brew('create',[{name:'opendesign_project_write',args:{studio:'game',action:'create',title,description,controls,
    genre:'strategy',style:'3d',orientation:'landscape',prompt:'在海岸上参与无尽生存，和同屏的同伴协作守灯。'},save:'fog-studio-created'}])
  projectId=(await info('fog-studio-created')).game.id
  console.log('Created --project='+projectId)
}
if(!projectId||!/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(projectId))throw Error('Set FOG_PROJECT or pass --project=<local game UUID>.')
const gameDir=path.join(root,'data','games',projectId)
const local=JSON.parse(await read(path.join(gameDir,'game.json')))
if(local.id!==projectId||!local.title?.includes('雾潮守灯人'))throw Error('Refusing to modify an unrelated project.')
const cmd=(tool,save,args)=>({name:'opendesign_'+tool,save:'fog-studio-'+save,args:{studio:'game',projectId,...args}})
const mode=process.argv.slice(2)
async function validateReport(){
  const v=await info('fog-studio-validate')
  if(!v.passed||v.id!==projectId)throw Error('Invalid game preview: '+JSON.stringify(v.diagnostics))
  console.log('Validation warnings:',v.warnings.length)
  const result=await info('fog-studio-playtest')
  if(result.visualVerification!=='verified'||result.clients?.length!==1)throw Error('Preview missing')
  const c=result.clients[0],checks=Object.entries(c.selfTests||{})
  const failed=[...checks.filter(([,t])=>!t.pass).map(([name])=>name),...c.assertions.filter(a=>!a.passed).map(a=>a.name)]
  if(c.consoleErrors.length||c.failedRequests.length||checks.length<8||c.assertions.length<7||failed.length)
    throw Error('Preview failed; see OpenGame/logs/fog-studio-playtest.json · '+failed.join(', '))
  console.log('Studio assertions:',c.assertions.length,'· logic checks:',checks.length,'· screenshot:',result.contactSheetPath)
}
const verify=()=>{
  const scripts=[
    {type:'wait',ms:400},{type:'key',event:'down',key:'d'},{type:'wait',ms:600},
    {type:'key',event:'up',key:'d'},{type:'screenshot',label:'shore'},
    {type:'key',event:'press',key:'Tab'},{type:'wait',ms:400},
    {type:'screenshot',label:'inventory'},{type:'key',event:'press',key:'Escape'},
    {type:'key',event:'press',key:'Enter'},{type:'wait',ms:350},
    {type:'screenshot',label:'chat'},{type:'key',event:'press',key:'Escape'}
  ]
  return [
    cmd('verify','validate',{verifier:'validate'}),
    cmd('verify','playtest',{verifier:'playtest',durationMs:4600,requireSelfTests:true,waitForReadyMs:15000,scripts})
  ]
}
if(mode.includes('--ready')){
  await brew('cover',[cmd('studio_action','cover',{action:'capture_cover'}),...verify()])
  await validateReport()
  await brew('ready',[
    cmd('project_write','meta',{action:'update_meta',title,description,controls,params:{i18n:{'zh-CN':{title,description,controls}}}}),
    cmd('project_write','ready',{action:'set_status',status:'ready'}),
    cmd('project_read','project',{action:'get'}),
    cmd('file_read','inventory',{})
  ])
}else if(mode.includes('--verify-only')){await brew('verify',verify());await validateReport()}
else{
  await build({entryPoints:['OpenGame/bridge.ts'],bundle:true,platform:'browser',target:'chrome127',format:'iife',charset:'utf8',
    outfile:path.join(stage,'studio.js'),minify:true,legalComments:'inline'})
  // Studio itself supplies a strict, origin-aware sandbox policy (including worker-src 'none').
  const html=(await read(path.join(view,'index.html')))
    .replace(/<meta http-equiv="Content-Security-Policy"[^>]+>/,'')
    .replace('<script src="game.js">','<script src="studio.js"></script>\n  <script src="game.js">')
    .replace('FOGTIDE　/　v','本机试玩 · 关闭后清档　/　v')
  const files=[{path:'index.html',content:html},{path:'studio.js',content:await read(path.join(stage,'studio.js'))}]
  const browser=await build({entryPoints:['apps/view/game.ts'],bundle:true,platform:'browser',target:'chrome127',
    format:'iife',charset:'utf8',write:false,minify:true,legalComments:'inline',define:{__PAGE_SESSION__:'true'}})
  files.push({path:'style.css',content:await read(path.join(view,'style.css'))},{path:'game.js',content:browser.outputFiles[0].text})
  for(const f of ['plan.md','style.md','assets.csv','verification.md'])
    files.push({path:'design/'+f,content:await read(path.join('OpenGame','design',f))})
  const assets=['between-tides.ogg',...(await fs.readdir(path.join(view,'art'))).filter(k=>/^[a-z]+\.png$/.test(k)).map(f=>'art/'+f)]
  const catalog=(files.find(f=>f.path==='design/assets.csv').content).trim().split(/\r?\n/).slice(1).map(l=>l.split(',')[0])
  if(assets.some(name=>!catalog.includes(name)))throw Error('Missing artwork in OpenGame manifest.')
  const backup=path.join(stage,'previous-'+Date.now())
  const manifest={}
  await fs.mkdir(backup,{recursive:true})
  for(const p of ['game.json',...files.map(a=>a.path),...assets]){
    const orig=path.join(gameDir,p)
    try{
      await fs.mkdir(path.dirname(path.join(backup,p)),{recursive:true})
      await fs.copyFile(orig,path.join(backup,p))
      manifest[p]=hash(await fs.readFile(orig))
    }catch(e){if(e.code!=='ENOENT')throw e}
  }
  await fs.writeFile(path.join(backup,'sha256.json'),JSON.stringify(manifest,null,2))
  console.log('Local backup:',backup,'·',Object.keys(manifest).length,'files')
  // OpenGame Game does not offer the Design Studio import_asset handler.
  // Copy local binaries as directed by the Game adapter. Text goes through MCP.
  await fs.mkdir(path.join(gameDir,'art'),{recursive:true})
  for(const p of assets){
    const src=path.join(view,p),dst=path.join(gameDir,p)
    await fs.copyFile(src,dst)
    if(hash(await fs.readFile(src))!==hash(await fs.readFile(dst)))throw Error('Asset differs: '+p)
  }
  await brew('update',[
    cmd('project_write','building',{action:'set_status',status:'building'}),
    cmd('file_write','write',{action:'write',files,summary:'雾潮守灯人 0.6：本机预览，与 Windows 共用视图、输入、规则与内容。'}),
    cmd('project_write','meta',{action:'update_meta',title,description,controls}),
    cmd('file_read','inventory',{}),
    ...mode.includes('--no-verify')?[]:verify()
  ])
  if(!mode.includes('--no-verify'))await validateReport()
  for(const p of files)if(hash(p.content)!==hash(await fs.readFile(path.join(gameDir,p.path))))throw Error('Text differs: '+p.path)
}
console.log('Local OpenGame:',projectId)
