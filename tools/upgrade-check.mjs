// Open copies of QA saves using a newer client. The reference is the archived
// results for the prior release. Do not point this test at a player profile.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {constants} from 'node:fs'
import {readFile,writeFile,copyFile,mkdir,mkdtemp,readdir,lstat} from 'node:fs/promises'
import path from 'node:path'
import {identify,sha} from './binary-id.mjs'
import {openGame,opt,flag} from './play.mjs'

const exe=opt('exe'),run=opt('run'),prior=opt('from'),season=opt('season'),history=opt('history')
assert(exe&&flag('offline')&&!flag('web')&&/^\d+\.\d+\.\d+$/.test(prior))
for(const value of [run,season,history])assert(/^[a-zA-Z0-9_-]{1,36}$/.test(value))
const inputs=await identify(exe)
const archive=path.resolve('docs','qa',prior),root=path.resolve('build','proof')
const json=async file=>JSON.parse(await readFile(file,'utf8'))
const old=await json(path.join(archive,'scenarios.json'))
const month=await json(path.join(archive,'season.json'))
assert.equal(old.version,prior)
assert.deepEqual(old.inputs,month.inputs)
assert.equal(old.inputs.fingerprint,inputs.fingerprint)
const sources=old.fromRealHistory.map(entry=>({
  source:history+'-'+entry.initial.size,reference:entry.legs.at(-1).hash,mode:'world'
}))
assert.equal(sources.length,3)
sources.push({source:season,reference:month.resumed.hash,mode:'page'})
const output=path.join(root,run)
await mkdir(output)
const results=[]
const digest=data=>createHash('sha256').update(data).digest('hex')
for(const {source,reference,mode} of sources){
  const home=path.join(root,source)
  const profiles=(await readdir(home,{withFileTypes:true})).filter(entry=>entry.isDirectory()&&/^profile-[\w-]+$/.test(entry.name))
  assert.equal(profiles.length,1)
  const src=path.join(home,profiles[0].name,'Voyages')
  const profile=await mkdtemp(path.join(output,'copy-')),dest=path.join(profile,'Voyages')
  const id=(await readFile(path.join(src,'latest'),'utf8')).trim()
  assert(/^[a-z0-9-]+$/.test(id))
  await mkdir(path.join(dest,id),{recursive:true})
  const files=['latest',...(await readdir(path.join(src,id))).filter(f=>/^(dawn-)?[ab]\.json$/.test(f)).map(f=>path.join(id,f))]
  const hashes=[]
  for(const file of files){
    const from=path.join(src,file),to=path.join(dest,file)
    assert((await lstat(from)).isFile())
    const hash=await sha(from)
    await copyFile(from,to,constants.COPYFILE_EXCL)
    assert.equal(await sha(to),hash)
    hashes.push(hash)
  }
  async function current(){
    const pages=await Promise.all(['a.json','b.json'].map(file=>json(path.join(dest,id,file))))
    for(const p of pages){
      assert.equal(p.checksum,digest(p.rev+':'+p.json))
      assert.equal(p.branch,id)
    }
    const p=pages.sort((a,b)=>b.rev-a.rev)[0],w=JSON.parse(p.json)
    assert.equal(w.t,p.tick)
    assert.equal(w.config,inputs.fingerprint)
    assert.equal(w.diedAt,null)
    assert(w.humans.every(h=>h.pack.bag.length===10&&Object.keys(h.pack.gear).length===7))
    return {step:w.t,rev:p.rev,size:w.region.size,seed:w.region.seed,day:1+Math.floor(w.t/9600),
      kept:w.goodNights,hash:mode==='page'?p.checksum:digest(p.json)}
  }
  const initial=await current()
  assert.equal(initial.hash,reference)
  const legs=[]
  for(let n=0;n<2;n++){
    const g=await openGame(profile)
    let ok=false
    try{
      await g.resize(1280,720)
      await g.click('resume');await g.wait('.goal')
      await g.page.locator('.dial').filter({hasText:'第 '+initial.day+' 日'}).waitFor()
      await g.key('m');await g.wait('#chart')
      await g.click('pin:north');await g.wait('[data-act="pin:north"].on')
      const chart=await g.page.locator('#chart').evaluate(c=>[c.clientWidth,c.clientHeight,c.width,c.height])
      assert(chart[2]>=2*chart[0]&&chart[3]>=2*chart[1])
      const key=source+'-'+(n?'again':'first')
      assert.deepEqual(await g.check(key),[])
      await g.shot(key)
      await g.key('Escape');await g.wait('.goal')
      await g.pauseBriefly(650)
      await g.key('Escape');await g.wait('.pause.panel')
      await g.click('save');await g.page.locator('#notice').filter({hasText:'已保存'}).waitFor()
      await g.click('menu');await g.title()
      const next=await current(),last=legs.at(-1)??initial
      for(const field of ['day','size','seed','kept'])assert.equal(next[field],initial[field])
      assert(next.step>last.step&&next.rev>last.rev)
      legs.push({...next,chart})
      g.verify();ok=true
    }finally{await g.close(ok)}
  }
  for(const [i,name] of files.entries())assert.equal(await sha(path.join(src,name)),hashes[i])
  results.push({initial,mode,legs,originalsUnchanged:true})
  console.log('PASS',prior,initial.size,'day',initial.day,initial.step,...legs.map(q=>q.step))
}
assert.deepEqual(await identify(exe),inputs)
await writeFile(path.join(output,'upgrade.json'),JSON.stringify({inputs,prior,results},null,2)+'\n',{flag:'wx'})
