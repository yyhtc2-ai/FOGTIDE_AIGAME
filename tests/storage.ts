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
test('disk: at order #17, close at each side of the delivery boundary, resume twice',io=>{
  const s=sample()
  assert(enqueue(s,1,{k:'chat',text:'阿岑，天黑前去北林砍6捆干柴，送回营地木箱。'}))
  advance(s,7140-s.t)
  assert.equal(s.w.humans[1].pack.dry,6)
  assert.equal(amount(s.camp.bag,'bundle'),0)
  const db=new Saves(io)
  db.save(s)
  for(let i=0;i<2;i++){
    const cur=recover(new Saves(io).read(id)!.world)
    assert(cur.paused)
    cur.paused=false;tick(cur)
    assert.equal(amount(cur.camp.bag,'bundle'),6)
    assert.equal(cur.w.humans[1].pack.dry,0)
    assert.equal(cur.w.receipts.length,1)
    assert.equal(cur.w.orders.length,0)
    if(i===1)db.save(cur)
  }
  const loaded=recover(new Saves(io).read(id)!.world)
  loaded.paused=false;advance(loaded,80)
  assert.equal(amount(loaded.camp.bag,'bundle'),6);assert.equal(loaded.w.receipts.length,1)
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
  s.w.auto=true;tick(s)
  assert(s.dawn);const db=new Saves(io)
  db.save(s,true);db.save(s,true)
  damage(s,s.player,100,'试验受创')
  for(const h of s.w.humans.slice(1))h.home.x=h.x=34
  advance(s,HZ*45+1);assert.equal(s.w.diedAt,DAY+900)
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
test('runtime: no old ticket injection, fixed/quarter time, blur, sleep detection, no offline catch-up',io=>{
  let ms=500
  const out:Packet[]=[]
  const rt=new Runtime(io,e=>out.push(e),()=>ms)
  rt.handle({k:'enter',init})
  const s=rt.s!;assert(s.paused)
  const mode=(paused=false,chatting=false,blurred=false)=>rt.handle({k:'mode',paused,chatting,blurred})
  mode()
  rt.handle({k:'input',session:'stale',seq:1,data:{k:'control'}})
  ms+=200;rt.pump();assert.equal(s.t,6004);assert(!s.w.auto)
  mode(false,true);ms+=400;rt.pump();assert.equal(s.t,6006)
  mode(false,false,true);ms+=7200000;rt.pump();assert.equal(s.t,6006)
  mode();ms+=50;rt.pump();assert.equal(s.t,6007)
  ms+=8000;rt.pump();assert.equal(s.t,6007);assert(s.paused)
  assert(out.some(q=>q.event==='alert'&&q.message.includes('挂起')))
  rt.handle({k:'menu'});ms+=86400000;rt.handle({k:'resume'})
  assert.equal(rt.s!.t,6007);assert(rt.s!.paused)
})
test('AT-02/12 runtime acknowledges handover immediately, without advancing world time or consuming a move twice',io=>{
  let ms=0
  const out:Packet[]=[]
  const rt=new Runtime(io,e=>out.push(e),()=>ms)
  rt.handle({k:'enter',init})
  const s=rt.s!,session=s.ticket
  rt.handle({k:'mode',paused:false,chatting:false,blurred:false})
  rt.handle({k:'input',session,seq:1,data:{k:'control',enabled:true}})
  ms+=50;rt.pump();assert.equal(s.w.auto,true)
  const before=s.t,x=s.player.x,n=out.length
  const input={k:'input',session,seq:2,data:{k:'move',x:1,z:0,sprint:false}} as const
  rt.handle(input)
  const p=out.at(-1)
  assert(p?.event==='frame'&&p.frame.seq===2&&!p.frame.auto)
  assert.equal(p.frame.t,before);assert.equal(p.frame.me.x,x)
  rt.handle(input);assert.equal(out.length,n+1)
  ms+=49;rt.pump();assert.equal(s.t,before)
  ms+=1;rt.pump();assert.equal(s.t,before+1)
  assert(s.player.x>x);assert(!s.w.auto)
  assert.equal(s.w.diary.filter(q=>q.type==='manual').length,1)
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
test('AT-13/14 G32 save in transit: one bucket UID across two generations and one receipt; reject duplicate physical items',io=>{
  const s=sample(),cen=s.w.humans[1]
  const bucket=s.make('bucket')
  cen.pack.bag[6]=bucket
  assert(enqueue(s,1,{k:'chat',text:'阿岑，去风井打1桶淡水，送到石臼锅。'}))
  for(let j=0;j<HZ*17&&!cen.pack.gear.mainHand?.water;j++)tick(s)
  assert(cen.pack.gear.mainHand?.water)
  assert.equal(s.w.orders[0].cargo,1)
  const db=new Saves(io)
  db.save(s)
  const snapshot=()=>recover(new Saves(io).read(id)!.world)
  const restored=snapshot()
  restored.paused=false
  const eta=restored.w.orders[0].eta
  advance(restored,eta-restored.t+1)
  assert(restored.w.structures.find(p=>p.key==='camp-pot')!.water)
  db.save(restored)
  const w=snapshot().w
  assert.equal(w.receipts.length,1)
  assert.equal(w.humans[1].pack.gear.mainHand!.uid,bucket.uid)
  assert.equal(w.humans[1].pack.gear.mainHand!.water,false)
  assert(w.structures.find(p=>p.key==='camp-pot')!.water)
  assert.equal(w.orders.length,0)
  w.humans[0].pack.bag[8]={...bucket,water:false}
  assert.throws(()=>validateSave(w,w.branch),/实例/)
  assert.equal(snapshot().w.receipts.length,1)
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
  assert.throws(()=>new Saves(io,true).read(id),/单人测试角色/)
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
