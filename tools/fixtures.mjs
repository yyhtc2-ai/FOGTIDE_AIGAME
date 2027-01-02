import path from 'node:path'
import {createRequire} from 'node:module'
import {build} from 'esbuild'
const outfile=path.resolve('build/tests','fixtures-'+process.pid+'.cjs')
await build({entryPoints:['tests/fixtures.ts'],bundle:true,platform:'node',target:'node22',outfile})
export const {fieldCast,makeSoloField,signalSample,makeFixture,makeMapCase,profileMap}=createRequire(import.meta.url)(outfile)
