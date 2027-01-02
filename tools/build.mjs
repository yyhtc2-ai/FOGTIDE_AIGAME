import {build} from 'esbuild'
import assert from 'node:assert/strict'
import {mkdir,cp,readFile,writeFile,stat} from 'node:fs/promises'
import path from 'node:path'
import {createHash} from 'node:crypto'
import {fileURLToPath} from 'node:url'
import pngToIco from 'png-to-ico'

const root=fileURLToPath(new URL('../',import.meta.url))
process.chdir(root)
const target=path.resolve('build/runtime'),view=path.join(target,'view')
const meta=JSON.parse(await readFile('package.json'))
const version=JSON.stringify(meta.version)
await mkdir(path.join(view,'art'),{recursive:true})
const desktop={bundle:true,platform:'node',target:'node22',external:['electron'],format:'cjs',outdir:target,
  outExtension:{'.js':'.cjs'},minify:false,legalComments:'inline',logLevel:'info'}
const web={bundle:true,platform:'browser',external:['art/*'],target:'chrome127',outdir:view,format:'iife',charset:'utf8',
  minify:true,legalComments:'inline',logLevel:'info',define:{__VERSION__:version,__PAGE_SESSION__:'false'}}
await Promise.all([
  build({...desktop,entryPoints:{main:'apps/desktop/main.ts',preload:'apps/desktop/preload.ts',simulation:'apps/sim/utility.ts'}}),
  build({...web,metafile:true,entryPoints:{game:'apps/view/game.ts',style:'apps/view/style.css',world:'apps/sim/worker.ts'}}).then(({metafile})=>{
    const files=Object.keys(metafile.inputs)
    const bank=files.filter(f=>f.includes('/audio/')||/\.(?:ogg|wav|mp3|flac|aac|m4a)$/i.test(f))
    assert.deepEqual(bank,['content/audio/action-materials.json'],'Unexpected sound bank in the runtime')
    assert(!files.some(f=>/keeper-draft|keeper-review|motion-review|^docs\//.test(f)))
    console.log('Action audio input',bank[0])
  }),
  cp('content/art',path.join(view,'art'),{recursive:true}),
  cp('content/audio/between-tides.ogg',path.join(view,'between-tides.ogg')),
  cp('DesignPlan/assets/FOGTIDE_盐脊营地概念图.png',path.join(view,'art','headland.png')),
  cp('DesignPlan/assets/Review05/10-cast.png',path.join(view,'art','cast.png')),
  pngToIco('content/art/icon.png').then(data=>writeFile('build/FOGTIDE.ico',data))
])
const svg=(await readFile('DesignPlan/assets/Review05/items.svg','utf8')).replace('<svg','<svg id="tools"')
const html=(await readFile('apps/view/index.html','utf8')).replace('<!--atlas-->',svg).replaceAll('%VERSION%',meta.version)
await writeFile(path.join(view,'index.html'),html)
await writeFile(path.join(target,'package.json'),JSON.stringify({
  name:meta.name,version:meta.version,description:meta.description,author:meta.author,productName:meta.productName,
  private:true,license:'UNLICENSED',main:'main.cjs'
},null,2))
const list=['main.cjs','simulation.cjs','preload.cjs','view/index.html','view/game.js','view/style.css','view/world.js','view/between-tides.ogg']
for(const file of list){
 const bytes=await readFile(path.join(target,file))
 console.log(createHash('sha256').update(bytes).digest('hex').slice(0,12),bytes.length,file)
}
console.log('FOGTIDE '+meta.version+' · '+view)
