import assert from 'node:assert/strict'
import {mkdtempSync,readFileSync,writeFileSync,readdirSync,mkdirSync} from 'node:fs'
import path from 'node:path'
import {disk} from '../apps/desktop/storage'
import {Runtime} from '../apps/sim/runtime'
import {Saves,recover,validateSave,type FileName,type SaveIO} from '../packages/core/saves'
import {newWorld} from '../packages/core/world'
import {amount} from '../packages/core/items'
import {advance,enqueue,tick} from '../packages/core/simulation'
import {damage} from '../packages/core/life'
import {DAY,HZ,FORMAT,calendar,type Packet,type World} from '../packages/contracts'

const id='saved-voyage'
const init={size:'medium',seed:'FOG-01',tutorial:true} as const
const sample=()=>newWorld(init,id)
const base=path.resolve('build/tests')
mkdirSync(base,{recursive:true})
const root=mkdtempSync(path.join(base,'archive-'))
let passed=0
function test(name:string,run:(io:SaveIO,folder:string)=>void){
  const dir=path.join(root,String(passed+1))
  run(disk(dir),dir);console.log('PASS AT-10',name);passed++
}
const pageAt=(dir:string,slot:FileName)=>path.join(dir,id,slot+'.json')
const branchCopy=(dir:string,branch=id)=>readdirSync(path.join(dir,branch)).map(k=>readFileSync(path.join(dir,branch,k),'utf8'))
test('disk: save immediately before contact, resume twice without duplicating an item',io=>{
  const s=sample(),h=s.player
  h.pack.bag[8]=s.make('twig');h.pack.bag[9]=s.make('flake')
  assert(enqueue(s,1,{k:'craft',id:'hatchet'}));tick(s)
  advance(s,h.action!.end-s.t)
  const db=new Saves(io);db.save(s)
  for(let i=0;i<2;i++){
    const cur=recover(db.read(id)!.world)
    assert(cur.paused);cur.paused=false;tick(cur)
    assert.equal(cur.player.pack.gear.mainHand?.id,'hatchet')
    assert.equal(amount(cur.player.pack.bag,'hatchet'),1)
    assert.equal(amount(cur.player.pack.bag,'twig'),0)
    db.save(cur)
  }
})
test('truncated newest generation falls back, then damaged bytes archived verbatim',(io,dir)=>{
  const s=sample(),db=new Saves(io)
  assert.equal(db.save(s).slot,'a');advance(s,10);assert.equal(db.save(s).slot,'b')
  writeFileSync(pageAt(dir,'b'),'{"t":99,"cut"','utf8')
  writeFileSync(pageAt(dir,'a')+'.pending','orphan')
  const next=new Saves(io),old=next.read(id)!
  assert.equal(old.rev,1);assert(old.recovered)
  const back=recover(old.world);assert.equal(back.t,6000)
  assert.equal(next.save(back).slot,'b')
  const archive=readdirSync(path.join(dir,id)).find(k=>k.endsWith('.recover'))
  assert(archive);assert.equal(readFileSync(path.join(dir,id,archive),'utf8'),'{"t":99,"cut"')
  assert.equal(new Saves(io).read(id)?.rev,2)
})
test('both live files corrupt: boot does not overwrite; dawn retry changes branch and leaves originals',(io,dir)=>{
  const s=sample(),db=new Saves(io)
  db.save(s,true);db.save(s)
  advance(s,80);db.save(s)
  writeFileSync(pageAt(dir,'a'),'partial a');writeFileSync(pageAt(dir,'b'),'partial b')
  const snapshot=branchCopy(dir),events:Packet[]=[]
  const rt=new Runtime(io,p=>events.push(p))
  rt.handle({k:'boot'});rt.handle({k:'resume'})
  assert.equal(rt.s,null)
  const e=events[0];assert(e.event==='welcome'&&!e.save.ready&&e.save.dawn&&e.save.problem)
  assert.equal(events.at(-1)?.event,'alert')
  assert.deepEqual(snapshot,branchCopy(dir))
  rt.handle({k:'retry'})
  const active=io.latest()
  assert(active!==id);assert.equal(new Saves(io).read(active)?.world.t,6000)
  assert.deepEqual(snapshot,branchCopy(dir))
})
test('death and dawn: keep terminal branch, twin dawn rollback, clear input and offers',(io,dir)=>{
  const s=sample()
  s.w.t=DAY-1;s.clock=calendar(s.t)
  tick(s)
  assert(s.dawn);const db=new Saves(io)
  db.save(s,true);db.save(s,true)
  damage(s,s.player,100,'试验受创')
  advance(s,HZ*2+1);assert.equal(s.w.diedAt,DAY+40)
  db.save(s);assert.throws(()=>db.save(s,true))
  writeFileSync(pageAt(dir,'dawn-b'),'interrupted')
  const record=branchCopy(dir)
  const rt=new Runtime(io,()=>{})
  rt.handle({k:'resume'})
  assert(rt.s?.player.dead)
  rt.handle({k:'retry'})
  assert(rt.s?.w.branch!==id);assert(!rt.s!.player.dead);assert.equal(rt.s!.t,DAY)
  assert(!rt.s!.w.auto&&!rt.s!.w.offers.length&&!rt.s!.input.length)
  assert.deepEqual(record,branchCopy(dir))
})
test('a newer format is not silently replaced by this build',(io,dir)=>{
  const db=new Saves(io),s=sample()
  db.save(s);db.save(s)
  const old=JSON.parse(io.read(id,'b')!)
  old.schema=FORMAT+1
  writeFileSync(pageAt(dir,'b'),JSON.stringify(old))
  const record=branchCopy(dir)
  const previous=new Saves(io)
  assert.throws(()=>previous.read(id),/版本/)
  assert.throws(()=>previous.save(s),/版本/)
  assert.deepEqual(record,branchCopy(dir))
  const invalid=structuredClone(s.w);invalid.humans[0].pack.bag.pop()
  assert.throws(()=>validateSave(invalid,id))
  assert.throws(()=>io.read('../elsewhere','a'))
})
test('write error on quit leaves previous generation intact and a working retry button',(io,dir)=>{
  const s=sample(),events:Packet[]=[]
  let full=false
  const rt=new Runtime({...io,replace:(...a)=>{if(full)throw Error('test: no space');io.replace(...a)}},e=>events.push(e))
  rt.start(s,true)
  const record=branchCopy(dir)
  s.w.fuel=431;full=true
  assert.equal(rt.close(),false);assert(s.paused);assert.equal(events.at(-1)?.event,'alert')
  assert.deepEqual(record,branchCopy(dir))
  full=false;rt.handle({k:'save'})
  assert.equal(events.at(-1)?.event,'saved')
  assert.equal(new Saves(io).read(id)?.world.fuel,431)
  assert(rt.close())
})
test('runtime: no old ticket injection, real time, blur, sleep detection, no offline catch-up',io=>{
  let ms=500
  const out:Packet[]=[]
  const rt=new Runtime(io,e=>out.push(e),()=>ms)
  rt.handle({k:'enter',init})
  const s=rt.s!;assert(s.paused)
  const mode=(paused=false,chatting=false,blurred=false)=>rt.handle({k:'mode',paused,chatting,blurred})
  mode()
  rt.handle({k:'input',session:'stale',seq:1,data:{k:'control'}})
  ms+=200;rt.pump();assert.equal(s.t,6004);assert(!s.w.auto)
  mode(false,true);ms+=200;rt.pump();ms+=200;rt.pump();assert.equal(s.t,6012)
  mode(false,false,true);ms+=7200000;rt.pump();assert.equal(s.t,6012)
  mode();ms+=50;rt.pump();assert.equal(s.t,6013)
  ms+=8000;rt.pump();assert.equal(s.t,6013);assert(s.paused)
  assert(out.some(q=>q.event==='alert'&&q.message.includes('挂起')))
  rt.handle({k:'menu'});ms+=86400000;rt.handle({k:'resume'})
  assert.equal(rt.s!.t,6013);assert(rt.s!.paused)
})
test('normal runtime rejects chat and delegated control even after load',io=>{
  const rt=new Runtime(io,()=>{});rt.handle({k:'enter',init})
  rt.handle({k:'menu'});rt.handle({k:'resume'})
  const s=rt.s!;s.paused=false
  assert(!enqueue(s,1,{k:'control'}));assert(!enqueue(s,1,{k:'chat',text:'x'}))
  assert.equal(s.input.length,0)
})
test('date and identity retained for a random new island; launch does not reuse edited state',io=>{
  const rt=new Runtime(io,()=>{})
  rt.handle({k:'enter',init:{...init,seed:'',tutorial:false}})
  const first=rt.s!.w.region.seed,branch=rt.s!.w.branch
  rt.handle({k:'menu'})
  rt.handle({k:'enter',init:{...init,seed:'',tutorial:false}})
  assert(first!==rt.s!.w.region.seed)
  rt.handle({k:'menu'})
  rt.handle({k:'resume',branch})
  assert.equal(rt.s!.w.region.seed,first)
})
test('water remains attached to the same bucket across two save generations',io=>{
  const s=sample(),db=new Saves(io),bucket=s.make('bucket')
  bucket.water=true;s.player.pack.gear.mainHand=bucket
  db.save(s);db.save(s)
  for(const name of ['a','b'] as const){
    const data=JSON.parse(JSON.parse(io.read(id,name)!).json)
    validateSave(data,id);assert.equal(data.humans[0].pack.gear.mainHand.uid,bucket.uid)
    assert(data.humans[0].pack.gear.mainHand.water)
  }
})
test('pending path blocked: no skipped generation, no absolute profile path in the alert',(io,dir)=>{
  const s=sample(),db=new Saves(io)
  const a=db.save(s),b=db.save(s)
  const pages=()=>[a,b].map(p=>readFileSync(pageAt(dir,p.slot)))
  const before=pages()
  // A real filesystem failure on this test's temporary file, not a mocked save.
  mkdirSync(pageAt(dir,a.slot)+'.pending')
  advance(s,9)
  assert.throws(()=>db.save(s),e=>{
    assert(e instanceof Error)
    assert(!e.message.includes(dir)&&!e.message.includes('.pending'))
    assert.match(e.message,/（E[A-Z0-9_]+）/)
    return true
  })
  assert.deepEqual(pages(),before)
  assert.equal(new Saves(io).read(id)!.rev,b.rev)
  assert.equal(db.read(id)!.world.t,s.t-9)
})
function editPage(io:SaveIO,slot:FileName,amend:(w:World)=>void){
  const page=JSON.parse(io.read(id,slot)!)
  const w:World=JSON.parse(page.json)
  amend(w)
  page.json=JSON.stringify(w);page.checksum=io.hash(page.rev+':'+page.json)
  io.replace(id,slot,JSON.stringify(page))
}
test('a different catalog cannot be resumed, retried or silently rewritten',(io,dir)=>{
  const s=sample(),db=new Saves(io)
  db.save(s,true);advance(s,10);db.save(s)
  for(const slot of ['a','dawn-a'] as const)editPage(io,slot,w=>{w.config='obsolete'})
  const original=branchCopy(dir),rt=new Runtime(io,()=>{})
  assert(!rt.s)
  const meta=new Saves(io).meta()
  assert(!meta.ready&&!meta.dawn);assert.match(meta.problem!,/新旅程/)
  for(const k of ['resume','retry'] as const){
    rt.handle({k});assert(!rt.s)
    assert.equal(io.latest(),id);assert.deepEqual(io.branches(),[id])
    assert.deepEqual(branchCopy(dir),original)
  }
  rt.handle({k:'enter',init})
  assert(rt.s)
  assert.notEqual(io.latest(),id)
  assert(new Saves(io).meta().ready)
  assert.deepEqual(branchCopy(dir),original)
})
test('an unknown role cannot be rebound to a different survivor',(io,dir)=>{
  const s=newWorld({...init,soloActor:'lu'},id)
  new Saves(io,true).save(s)
  editPage(io,'a',w=>{w.humans[0].id='retired-actor'})
  const original=branchCopy(dir)
  assert.throws(()=>new Saves(io,true).read(id),/独行旅程/)
  assert.deepEqual(branchCopy(dir),original)
})
test('mismatched format, map or catalog blocks fallback to a different ruleset',(io,dir)=>{
  const s=newWorld({...init,soloActor:'he'},id)
  const db=new Saves(io,true);db.save(s);db.save(s)
  const read=()=>new Saves(io,true).read(id)
  assert.deepEqual(read()?.world.humans[0].pack,JSON.parse(JSON.stringify(s.player.pack)))
  const current=io.read(id,'b')!
  const cases:((w:World)=>void)[]=[w=>w.schema=FORMAT-1,w=>w.region.ver--,w=>w.config='different']
  for(const change of cases){
    io.replace(id,'b',current);editPage(io,'b',change)
    const original=branchCopy(dir)
    assert.throws(read,/版本或配置/)
    assert.throws(()=>new Saves(io,true).save(s),/版本或配置/)
    assert.deepEqual(branchCopy(dir),original)
  }
})

console.log('STORAGE',passed,'passed ·',path.relative(process.cwd(),root))
