import {build} from 'esbuild'
import {mkdir,copyFile} from 'node:fs/promises'
import {spawnSync} from 'node:child_process'
import path from 'node:path'

function run(...args){
  const r=spawnSync(process.execPath,args,{stdio:'inherit'})
  if(r.error)throw r.error
  if(r.status!==0)throw Error('Solo check failed · '+args.join(' '))
}
const id=process.argv.find(a=>a.startsWith('--run='))?.slice(6)??'solo-'+Date.now()
if(!/^[a-z0-9_-]+$/i.test(id))throw Error('Provide a simple unique run name.')
const out=path.resolve('build','proof',id)
await mkdir(path.dirname(out),{recursive:true})
await mkdir(out)
const core='build/tests/solo.cjs'
await build({entryPoints:['tests/solo.ts'],bundle:true,platform:'node',target:'node22',outfile:core,sourcemap:'inline'})
run('--enable-source-maps',core,path.join(out,'core.json'))
run('tools/build.mjs')
run('tools/solo-window.mjs','--run='+id,'--web')
run('tools/solo-view.mjs',out)
run('tools/solo-report.mjs',out)
await copyFile(path.join(out,'index.html'),'build/proof/solo-latest.html')
console.log('Solo Debug ·',path.join(out,'index.html'))
