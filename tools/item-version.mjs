// Isolated, checksummed fixtures. No dependency on any earlier build or real profile.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {mkdir,readFile,writeFile,readdir} from 'node:fs/promises'
import path from 'node:path'
import {makeFixture} from './fixtures.mjs'
import {identify,sha} from './binary-id.mjs'
import {opt,openGame,flag} from './play.mjs'

const run=opt('run'),exe=opt('exe')
assert(exe&&flag('offline')&&!flag('web')&&/^[\w-]+$/.test(run))
const root=path.resolve('build','proof'),out=path.join(root,run)
await mkdir(root,{recursive:true})
await mkdir(out)
const binary=await identify(exe),results=[]
const pages=['a.json','b.json','dawn-a.json','dawn-b.json']
for(const mismatch of ['schema','map','config']){
  const sample=makeFixture(run,'bench')
  const {files,id}=sample
  const file=n=>path.join(files,id,n)
  const hashes=()=>Promise.all(pages.map(n=>sha(file(n))))
  // With a single branch the save store may infer the latest ID from the directory.
  const initialFiles=(await readdir(files)).sort()
  const latest=async()=>{
    const names=await readdir(files,{withFileTypes:true})
    if(names.some(n=>n.name==='latest'))return (await readFile(path.join(files,'latest'),'utf8')).trim()
    return names.filter(n=>n.isDirectory()).map(n=>n.name).sort().at(-1)
  }
  for(const n of pages){
    const page=JSON.parse(await readFile(file(n),'utf8')),w=JSON.parse(page.json)
    assert.equal(w.config,binary.fingerprint)
    if(mismatch==='schema'){page.schema--;w.schema=page.schema}
    else if(mismatch==='map')w.region.ver--
    else w.config='unmatched-development-catalog'
    page.json=JSON.stringify(w)
    page.checksum=createHash('sha256').update(page.rev+':'+page.json).digest('hex')
    await writeFile(file(n),JSON.stringify(page))
  }
  const before=await hashes()
  const g=await openGame(sample.profile)
  let ok=false
  try{
    await g.resize(1280,720)
    await g.wait('.fault')
    const warning=await g.page.locator('.fault').innerText()
    assert.match(warning,/版本或配置.*新旅程/)
    assert.equal(await g.page.locator('[data-act=resume],[data-act=retry]').count(),0)
    assert.equal(await latest(),id)
    assert.deepEqual((await readdir(files)).sort(),initialFiles)
    assert.deepEqual(await hashes(),before)
    assert.deepEqual(await g.check(mismatch+' mismatch'),[])
    await g.shot(mismatch+'-notice')
    await g.click('new');await g.click('embark');await g.wait('.goal')
    const menu=async()=>{await g.key('Escape');await g.wait('.pause.panel');await g.click('menu');await g.title()}
    await menu()
    const current=sample.snapshot(),dawn=sample.snapshot(undefined,true)
    assert.notEqual(current.branch,id)
    assert.equal(current.config,binary.fingerprint)
    assert(current.humans.every(h=>h.pack.bag.length===15))
    assert.equal(dawn.branch,current.branch)
    assert.equal(dawn.config,binary.fingerprint)
    await g.click('resume');await g.wait('.goal')
    await g.shot(mismatch+'-resume')
    await menu()
    const loaded=sample.snapshot()
    assert.equal(loaded.branch,current.branch)
    assert(loaded.t>=current.t)
    assert.deepEqual(loaded.humans[0].pack,current.humans[0].pack)
    assert.deepEqual(await hashes(),before)
    assert.equal(await latest(),current.branch)
    assert.deepEqual((await readdir(files)).filter(n=>n!=='latest').sort(),[id,current.branch].sort())
    g.verify()
    results.push({mismatch,warning,unchanged:before,branch:current.branch,seed:current.region.seed,
      dawn:dawn.t,resumed:loaded.t,inventoryPreserved:true})
    console.log('PASS',mismatch,'rejected without conversion, four files intact, new game saved, resumed and dawn verified')
    ok=true
  }finally{await g.close(ok)}
}
assert.deepEqual(await identify(exe),binary)
await writeFile(path.join(out,'version.json'),JSON.stringify({binary,results},null,2))
