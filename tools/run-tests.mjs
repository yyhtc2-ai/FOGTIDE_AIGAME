import {build} from 'esbuild'
import {spawnSync} from 'node:child_process'
const test=process.argv.includes("--survival")?"survival":process.argv.includes("--journeys")?"journeys":process.argv.includes("--items")?"items":process.argv.includes('--controls')?'controls':process.argv.includes("--motion")?"motion":process.argv.includes("--firstlight")?"firstlight":process.argv.includes('--chronicle')?'chronicle':process.argv.includes('--voyage')?'voyage':process.argv.includes('--language')?'language':process.argv.includes('--storage')?'storage':process.argv.includes('--maps')?'maps':process.argv.includes('--soak')?'soak':process.argv.includes('--speech')?'speech':'rules'
const bundle='build/tests/'+test+'.cjs'
await build({entryPoints:['tests/'+test+'.ts'],bundle:true,platform:'node',target:'node22',outfile:bundle,sourcemap:'inline'})
const p=spawnSync(process.execPath,['--enable-source-maps',bundle],{stdio:'inherit'})
process.exitCode=p.status??1
