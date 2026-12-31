// Identify the portable release that actually ran, not just the npm version.
// Nothing here is loaded by the game.
import {extractFile} from '@electron/asar'
import {createReadStream} from 'node:fs'
import {readFile} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import path from 'node:path'
import assert from 'node:assert/strict'

export const sha=async file=>{
  const h=createHash('sha256')
  for await(const bytes of createReadStream(file))h.update(bytes)
  return h.digest('hex')
}
export async function identify(exe){
  assert.equal(path.basename(exe).toLowerCase(),'fogtide.exe')
  const base=path.dirname(path.resolve(exe))
  const asar=path.join(base,'resources','app.asar')
  const unpack=name=>extractFile(asar,path.normalize(name))
  const pkg=JSON.parse(await readFile('package.json','utf8'))
  const embedded=JSON.parse(unpack('package.json').toString())
  assert.equal(pkg.name,embedded.name)
  assert.equal(pkg.version,embedded.version,'Test the same release as the source')
  const catalog='content/catalog.json'
  const {fingerprint}=JSON.parse(await readFile(catalog,'utf8'))
  const simulator=unpack('simulation.cjs')
  assert.match(fingerprint,/^[a-f0-9]{64}$/)
  assert(simulator.includes(fingerprint),'Packaged rules use another catalog')
  const hash=bytes=>createHash('sha256').update(bytes).digest('hex')
  return {
    exe:await sha(exe),asar:await sha(asar),catalog:await sha(catalog),fingerprint,
    guide:await sha(path.join(base,'守灯手册.pdf')),
    main:hash(unpack('main.cjs')),preload:hash(unpack('preload.cjs')),
    simulation:hash(simulator),renderer:hash(unpack('view/game.js'))
  }
}
