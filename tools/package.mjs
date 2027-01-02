import {execFileSync} from 'node:child_process'
import {packager} from '@electron/packager'
import {listPackage,extractFile} from '@electron/asar'
import {createHash} from 'node:crypto'
import {readdir,readFile,writeFile,access,stat,mkdir} from 'node:fs/promises'
import {createReadStream} from 'node:fs'
import {fileURLToPath} from 'node:url'
import path from 'node:path'
import assert from 'node:assert/strict'

process.chdir(fileURLToPath(new URL('../',import.meta.url)))
const get=async file=>JSON.parse(await readFile(file,'utf8'))
const pkg=await get('package.json'),electronVersion=pkg.devDependencies.electron
const solo=process.argv.includes('--solo-debug')
const candidate=process.argv.find(a=>a.startsWith('--candidate='))?.slice(12)
const release=process.argv.includes('--dist')
if(candidate!==undefined&&!/^[a-z0-9_-]{1,32}$/i.test(candidate))throw Error('Use a simple build label')
if(release&&(solo||candidate))throw Error('Use --dist only for a release build')
const root=release?'dist':'build/packages/'+(candidate??'local-'+Date.now())
const localOut=path.resolve(process.env.FOGTIDE_OUT||(process.platform==='win32'?'D:/AIgame/out':'../out'))
const name='FOGTIDE',out=path.resolve(root),folder=name+'-win32-x64'
const exists=p=>access(p).then(()=>true,()=>false)
async function hash(filename){
  const h=createHash('sha256')
  for await(const chunk of createReadStream(filename))h.update(chunk)
  return h.digest('hex')
}
async function zipDir(){
  const cache=process.env.ELECTRON_CACHE||(process.env.LOCALAPPDATA&&path.join(process.env.LOCALAPPDATA,'electron','Cache'))
  if(!cache||!await exists(cache))return
  const file='electron-v'+electronVersion+'-win32-x64.zip'
  const checks=await get('node_modules/electron/checksums.json')
  for(const dir of await readdir(cache,{withFileTypes:true})){
    if(!dir.isDirectory())continue
    const filename=path.join(cache,dir.name,file)
    if(!await exists(filename))continue
    const digest=await hash(filename)
    assert.equal(digest,checks[file],'Electron zip verification failed')
    console.log('Verified Electron',file,digest)
    return path.dirname(filename)
  }
}
if(await exists(path.join(out,folder)))throw Error('Destination exists. Move the previous build or pass a new --candidate=LABEL.')
await mkdir(out,{recursive:true})
const dir=path.resolve('build/runtime')
const runtime=await get(path.join(dir,'package.json'))
assert.equal(runtime.version,pkg.version)
const baked=(await readdir(dir)).sort()
assert.deepEqual(baked,['main.cjs','package.json','preload.cjs','simulation.cjs','view'],'Unexpected file in the app root')
assert.deepEqual((await readdir(path.join(dir,'view'))).sort(),['art','between-tides.ogg','game.js','index.html','style.css','world.js'])
const art='cast foreshore goods grove harvest headland headlands icon ocean shore states stations terrain wild'.split(' ').map(n=>n+'.png')
assert.deepEqual((await readdir(path.join(dir,'view/art'))).sort(),art,'Unexpected artwork in build; use a clean workspace')
const paths=await packager({
  dir,out,name,platform:'win32',arch:'x64',electronVersion,electronZipDir:await zipDir(),
  appVersion:pkg.version,buildVersion:pkg.version,appBundleId:'fogtide.keepersonshore.game',
  executableName:name,icon:path.resolve('build/FOGTIDE.ico'),asar:true,prune:false,overwrite:false,
  win32metadata:{ProductName:'雾潮守灯人 · FOGTIDE',FileDescription:'雾潮守灯人',CompanyName:'FOGTIDE',InternalName:name,OriginalFilename:'FOGTIDE.exe'}
})
assert.equal(paths.length,1)
const target=path.resolve(paths[0])
assert.equal(target,path.join(out,folder))
const packed=path.join(target,'resources','app.asar')
const included=(await listPackage(packed)).map(s=>s.replaceAll('\\','/').replace(/^\/+/,'')).sort()
const expected=[...baked,'view/art','view/index.html','view/between-tides.ogg','view/game.js','view/world.js',
  'view/style.css',...art.map(p=>'view/art/'+p)].sort()
assert.deepEqual(included,expected,'Only the allowlisted runtime may enter app.asar')
for(const file of included.filter(f=>!['view','view/art'].includes(f))){
  const bytes=await extractFile(packed,path.normalize(file))
  if(file==='package.json')assert.equal(JSON.parse(bytes.toString()).version,pkg.version)
  else assert.equal(createHash('sha256').update(bytes).digest('hex'),await hash(path.join(dir,file)),'Archive differs: '+file)
  if(/\.(js|cjs)$/.test(file))assert(!bytes.includes('__omGame')&&!bytes.includes('FOG_CROWD'),'Test hook in release')
}
console.log('Verified ASAR file manifest and hashes',expected.length-2)
const text=async(name,data)=>writeFile(path.join(target,name),'\ufeff'+data.replace(/\r?\n/g,'\r\n'),'utf8')
const notes=await readFile(solo?'docs/windows-solo.txt':'docs/windows.txt','utf8')
if(!solo)assert(notes.includes('v'+pkg.version),'Version mismatch in the start guide')
await text('开始游戏.txt',notes)
const guide=await readFile('docs/guide.pdf')
assert.equal(guide.subarray(0,5).toString(),'%PDF-')
await writeFile(path.join(target,'守灯手册.pdf'),guide)
const opt='可选语意辅助/'
const extras=solo?['启动单人Debug.cmd']:[opt+'Install-Language.ps1',opt+'language-pack.json',opt+'说明.txt',opt+'2B.cmd',opt+'4B.cmd']
if(solo){
  await writeFile(path.join(target,extras[0]),'@echo off\r\nstart "" "%~dp0FOGTIDE.exe" --solo-debug\r\n','ascii')
}else{
  await mkdir(path.join(target,opt))
  await text(opt+'说明.txt',await readFile('docs/language.txt','utf8'))
  await text(opt+'Install-Language.ps1',await readFile('tools/Install-Language.ps1','utf8'))
  await writeFile(path.join(target,opt+'language-pack.json'),await readFile('apps/desktop/language-pack.json'))
  for(const variant of ['2B','4B']){
    const cli=['@echo off','setlocal','cd /d "%~dp0.."',
      'if exist "..\\Language\\Qwen3.5-'+variant+'-Q4_K_M.gguf" for %%i in ("..\\Language") do set "FOGTIDE_LANGUAGE_HOME=%%~fi"',
      'start "" "%CD%\\FOGTIDE.exe" --language='+variant,'endlocal','']
    await writeFile(path.join(target,opt+variant+'.cmd'),cli.join('\r\n'),'ascii')
  }
}
const three=await readFile('node_modules/three/LICENSE','utf8')
const notice='FOGTIDE v'+pkg.version+'\n\nRuntime: Electron '+electronVersion+' (see LICENSE, LICENSES.chromium.html).\nThe engine and browser components remain under their respective notices.\n\nThree.js r'+pkg.devDependencies.three.split('.')[1]+'\n'+three
await text('THIRD-PARTY.txt',notice)
for(const name of ['FOGTIDE.exe','resources/app.asar','LICENSE','LICENSES.chromium.html','THIRD-PARTY.txt','开始游戏.txt','守灯手册.pdf','locales/zh-CN.pak',...extras]){
  const filename=path.join(target,name)
  console.log(name,(await stat(filename)).size,await hash(filename))
}
console.log('Windows x64 · not code signed ·',target)

if(!release&&!candidate){
  const pad=n=>String(n).padStart(2,'0'),now=new Date()
  const date=now.getFullYear()+pad(now.getMonth()+1)+pad(now.getDate())
  const time=pad(now.getHours())+pad(now.getMinutes())+pad(now.getSeconds())
  const stem=name+(solo?'-SoloDebug':'')+'-v'+pkg.version+'-win-x64-'+date+'-'+time
  execFileSync('python',['tools/local_bundle.py',target,localOut,stem],{stdio:'inherit',windowsHide:true})
}
