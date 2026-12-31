import {packager} from '@electron/packager'
import {createHash} from 'node:crypto'
import {readdir,readFile,writeFile,access,stat,mkdir} from 'node:fs/promises'
import {createReadStream} from 'node:fs'
import {fileURLToPath} from 'node:url'
import path from 'node:path'
import assert from 'node:assert/strict'

process.chdir(fileURLToPath(new URL('../',import.meta.url)))
const get=async file=>JSON.parse(await readFile(file,'utf8'))
const pkg=await get('package.json'),electronVersion=pkg.devDependencies.electron
const label=process.argv.find(a=>a.startsWith('--candidate='))?.slice(12)
if(label&&!/^[a-z0-9_-]{1,32}$/i.test(label))throw Error('Use a simple build label')
const root=label?'build/packages/'+label:'dist'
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
const paths=await packager({
  dir,out,name,platform:'win32',arch:'x64',electronVersion,electronZipDir:await zipDir(),
  appVersion:pkg.version,buildVersion:pkg.version,appBundleId:'fogtide.keepersonshore.game',
  executableName:name,icon:path.resolve('build/FOGTIDE.ico'),asar:true,prune:false,overwrite:false,
  win32metadata:{ProductName:'雾潮守灯人 · FOGTIDE',FileDescription:'雾潮守灯人',CompanyName:'FOGTIDE',InternalName:name,OriginalFilename:'FOGTIDE.exe'}
})
assert.equal(paths.length,1)
const target=path.resolve(paths[0])
assert.equal(target,path.join(out,folder))
const text=async(name,data)=>writeFile(path.join(target,name),'\ufeff'+data.replace(/\r?\n/g,'\r\n'),'utf8')
const notes=(await readFile('docs/windows.txt','utf8')).replaceAll('%VERSION%',pkg.version)
await text('开始游戏.txt',notes)
const three=await readFile('node_modules/three/LICENSE','utf8')
const notice='FOGTIDE v'+pkg.version+'\n\nRuntime: Electron '+electronVersion+' (see LICENSE, LICENSES.chromium.html).\nThe engine and browser components remain under their respective notices.\n\nThree.js r'+pkg.devDependencies.three.split('.')[1]+'\n'+three
await text('THIRD-PARTY.txt',notice)
for(const name of ['FOGTIDE.exe','resources/app.asar','LICENSE','LICENSES.chromium.html','THIRD-PARTY.txt','开始游戏.txt','locales/zh-CN.pak']){
  const filename=path.join(target,name)
  console.log(name,(await stat(filename)).size,await hash(filename))
}
console.log('Windows x64 · not code signed ·',target)
