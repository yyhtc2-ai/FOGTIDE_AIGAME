import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {writeFileSync} from 'node:fs'
import {C,HZ,DAY,P,at,calendar,keys,people,pos,type Packet,type Create} from '../packages/contracts'
import {identity,soloCast,type Identity} from '../packages/contracts/roster'
import {newWorld,type Session} from '../packages/core/world'
import {project} from '../packages/core/project'
import {cap,carryLimit,invariant,weight} from '../packages/core/items'
import {advance,tick} from '../packages/core/simulation'
import {validateSave,Saves} from '../packages/core/saves'
import {damage} from '../packages/core/life'
import {Workspace,previewStorage} from '../apps/sim/workspace'
import {exercise} from './solo-actions'
import {checkParty} from './party-motion'

const hash=(s:string)=>createHash('sha256').update(s).digest('hex')
const setup:Create={size:'small',tutorial:false,seed:'FOG-01'}
function alone(s:Session,who:Identity){
  validateSave(s.w,s.w.branch,true)
  const f=project(s)
  assert.equal(f.solo,true);assert.equal(f.me.id,who.id);assert.equal(f.me.role,who.role)
  assert.deepEqual(f.actors.map(q=>q.id),[who.id])
  assert.equal(s.byId.size,1);assert.equal(s.byId.get(who.id),s.player)
  assert.deepEqual(f.visible,[]);assert.equal(f.assistant,undefined)
  assert.ok(!f.targets.some(q=>q.type==='npc'||q.type==='rescue'))
  assert.ok(!f.chat.some(m=>m.kind==='npc'))
  assert.equal(f.incoming,0);assert.equal(f.confirmation,undefined)
  assert.ok(invariant(s.player))
}
function sharedWorld(s:Session){
  const {region,beasts,nodes,crates,structures,fauna,fuel,known}=s.w
  return {region,beasts,nodes,crates,structures,fauna,fuel,known}
}
function checkWorlds(){
  assert.deepEqual(soloCast.map(q=>q.name),['老汀','阿岑','禾青','陆栖','砚九'])
  assert.deepEqual(people,['keeper','cen','he','lu','yan'])
  assert.equal(new Set(soloCast.map(q=>q.id)).size,soloCast.length)
  assert.equal(new Set(soloCast.map(q=>q.name)).size,soloCast.length)
  for(const base of people)assert.equal(identity(base)?.base,base)
  const comparisons=[]
  for(const size of keys(C.sizes))for(const tutorial of [true,false]){
    const init={size,tutorial,seed:'FOG-01'}
    const base=newWorld(init,'normal-1')
    validateSave(base.w,base.w.branch)
    assert.equal(base.w.humans.length,1+C.sizes[size].npc)
    assert.equal(base.w.solo,undefined)
    assert.equal(base.player.id,'keeper')
    for(const h of base.w.humans)assert.ok(identity(h.id),'missing solo candidate '+h.id)
    assert.throws(()=>validateSave(base.w,base.w.branch,true))
    for(const who of soloCast){
      const s=newWorld({...init,soloActor:who.id},'only-one')
      const h=s.player,d=C.people[who.base]
      alone(s,who)
      assert.throws(()=>validateSave(s.w,s.w.branch))
      assert.deepEqual(sharedWorld(s),sharedWorld(base),'world changed for '+who.id)
      assert.deepEqual(pos(h),pos(base.player))
      assert.equal(s.t,tutorial?300*HZ:0)
      assert.equal(h.hp,100)
      assert.deepEqual([h.name,h.base,h.fitness,h.mind,h.stamina,h.food,h.cold,h.mist],
        [who.name,who.base,d.fitness,d.mind,100,P.startFood,0,0])
      assert.equal(cap(h),(10+Math.floor(d.fitness/10))*1000)
      assert.equal(carryLimit(h),Infinity)
   const original=base.byId.get(h.id)
      if(original)assert.deepEqual(h,{...original,slotCarry:true,side:'camp',...pos(base.player),home:pos(base.player)},'initial actor '+h.id)
    }
    comparisons.push({size,tutorial,cast:soloCast.length,normal:base.byId.size,terrain:base.w.region.hash})
  }
  return comparisons
}
function memory(){
  const cache=new Map<string,string>()
  return {cache,storage:previewStorage(cache,(k,v)=>{cache.set(k,v)},hash)}
}
async function isolation(){
  const {storage,cache}=memory()
  let created=0,started=0,stopped=0,calls=0,finish!:(v:boolean)=>void
  const create=()=>{
    created++
    return {language:'4B' as const,state:'starting' as const,
      start:()=>{started++;return new Promise<boolean>(resolve=>{finish=resolve})},
      stop:()=>{stopped++},infer:async()=>{calls++;return 'unsure' as const}}
  }
  const packets:Packet[]=[]
  const host=new Workspace(storage,p=>packets.push(p),true,create)
  const open=(soloActor?:string)=>host.handle({k:'enter',init:{...setup,soloActor}})
  const change=(solo:boolean)=>host.handle({k:'workspace',solo})
  const session=()=>host.runtime.s
  host.handle({k:'boot'})
  assert.equal(created,0)
  for(const id of [undefined,'unknown','__proto__','extra0','extra1','yan-family','shao','shi','bai','jiao','du','pu','chi','wen','']){
    open(id)
    assert.equal(session(),null);assert.equal(packets.at(-1)?.event,'alert')
  }
  assert.equal(cache.size,0)
  host.handle({k:'viewport',ratio:1.37})
  change(false);open('cen')
  assert.equal(session(),null);assert.equal(packets.at(-1)?.event,'alert')
  open()
  assert.equal(created,1);assert.equal(started,1)
  const original=session()!
  assert.equal(original.ratio,1.37)
  assert.equal(original.player.id,'keeper')
  change(true);assert.equal(session(),original)
  const normalId=original.w.branch
  host.handle({k:'menu'})
  const normalFiles=[...cache]
  assert.ok(normalFiles.length>=5)
  packets.length=0
  change(true);finish(true)
  await Promise.resolve()
  assert.equal(stopped,1)
  assert.equal(host.runtime.solo,true)
  host.handle({k:'resume',branch:normalId})
  assert.equal(session(),null);assert.equal(packets.at(-1)?.event,'alert')
  open('lu')
  const s=session()!
  assert.equal(s.ratio,1.37)
  assert.equal(s.onPhrase,undefined)
  assert.throws(()=>host.runtime.start(original,false))
  host.runtime.connect({state:'ready',language:'4B',infer:async()=>{calls++;return 'unsure' as const}})
  assert.equal(s.onPhrase,undefined)
  change(false);assert.equal(session(),s)
  host.handle({k:'mode',paused:false,blurred:false,chatting:false})
  host.handle({k:'input',seq:1,session:s.ticket,data:{k:'chat',text:'阿岑，跟我走'}})
  assert.equal(s.input.length,0)
  host.handle({k:'input',seq:2,session:s.ticket,data:{k:'move',...at(1,0),sprint:false}})
  tick(s)
  const moved=pos(s.player)
  assert.ok(moved.x>original.player.x)
  host.handle({k:'mode',paused:true,blurred:false,chatting:false})
  const frozen=JSON.stringify(s.w)
  advance(s,200)
  assert.equal(JSON.stringify(s.w),frozen)
  host.handle({k:'save'});host.handle({k:'menu'})
  host.handle({k:'resume'})
  assert.deepEqual(pos(session()!.player),moved)
  assert.equal(session()!.player.id,'lu')
  host.handle({k:'menu'})
  assert.ok([...cache.keys()].some(k=>k.startsWith('!solo/')))
  assert.deepEqual([...cache].filter(([k])=>!k.startsWith('!solo/')),normalFiles)
  assert.equal(created,1);assert.equal(calls,0)
  assert.ok(packets.every(p=>p.event!=='language'&&(!('frame'in p)||!p.frame.assistant)))
  assert.deepEqual(storage(false).branches(),[normalId])
  assert.deepEqual(storage(true).branches(),[s.w.branch])
  change(false)
  host.handle({k:'resume',branch:s.w.branch});assert.equal(session(),null)
  host.handle({k:'resume'});assert.equal(session()!.w.branch,normalId)
  assert.equal(created,2);assert.equal(started,2)
  assert.ok(host.close())
  assert.equal(stopped,2);assert.equal(calls,0)
  // A copied or edited page must fail even if a same-named branch exists.
  const wrong=storage(false)
  wrong.replace(s.w.branch,'a',storage(true).read(s.w.branch,'a')!)
  assert.throws(()=>new Saves(wrong).read(s.w.branch))
  const bad=structuredClone(s.w)
  bad.humans.push(structuredClone(bad.humans[0]))
  assert.throws(()=>validateSave(bad,bad.branch,true))
  const hired=structuredClone(s.w)
  hired.outpost.hired=true
  assert.throws(()=>validateSave(hired,hired.branch,true))
}
function saveCycle(who:Identity){
  const {storage}=memory()
  const host=new Workspace(storage,p=>{if(p.event==='alert')throw Error(p.message)},true,()=>{throw Error('Solo started the language engine')})
  host.handle({k:'enter',init:{...setup,soloActor:who.id}})
  const s=host.runtime.s!
  alone(s,who)
  const {branch}=s.w
  assert.equal(host.runtime.saves.meta().soloActor,who.id)
  // Jump the test clock to the last lit interval. The real dawn rule and save rotation still run.
  s.paused=false;s.w.t=DAY-1;s.clock=calendar(s.t);s.w.fuel=1
  tick(s);assert.ok(s.dawn);assert.equal(s.t,DAY)
  host.handle({k:'save'});host.handle({k:'menu'});host.handle({k:'resume'})
  const restored=host.runtime.s!
  assert.equal(restored.t,DAY);alone(restored,who)
  restored.paused=false
  damage(restored,restored.player,100,'受伤')
  assert.equal(restored.player.down,DAY);assert.equal(restored.w.auto,false)
  assert.match(project(restored).guide,/无人施救/)
  advance(restored,P.down*HZ)
  assert.equal(restored.w.diedAt,null)
  tick(restored)
  assert.equal(restored.w.diedAt,DAY+P.down*HZ)
  host.handle({k:'save'})
  assert.ok(host.runtime.saves.meta().dead)
  host.handle({k:'retry'})
  const retried=host.runtime.s!
  assert.notEqual(retried.w.branch,branch)
  assert.equal(retried.t,DAY)
  assert.equal(retried.player.hp,who.hp)
  assert.equal(retried.w.diedAt,null)
  assert.deepEqual(host.runtime.saves.history().map(r=>[r.branch,r.dead,r.soloActor]),[[branch,true,who.id]])
  alone(retried,who);assert.ok(host.close())
  return {dawn:retried.t,downSeconds:P.down,retry:true}
}

async function main(){
  const comparisons=checkWorlds()
  await isolation()
  console.log('Solo · normal world parity, title switching and model isolation passed')
  const rows=[]
  for(const who of soloCast){
    const h=newWorld({...setup,soloActor:who.id},'character').player
    console.log('Checking',h.id,h.name)
    rows.push({id:h.id,name:h.name,role:h.role,hp:h.hp,fitness:h.fitness,mind:h.mind,grams:weight(h.pack),
      limit:cap(h),save:saveCycle(who),party:checkParty(who),...exercise(who)})
  }
  if(process.argv[2])writeFileSync(process.argv[2],JSON.stringify({comparisons,rows},null,2)+'\n')
  console.log('PASS',rows.length,'solo characters',comparisons.length,'world settings')
}
main().catch(e=>{console.error(e);process.exitCode=1})
