/**
 * Long-path acceptance pilot. The pilot knows the geography of the seed and
 * looks at the game state to choose inputs; it never edits it or skips a tick.
 * It is a reachability check, not blind play, a timing benchmark or a tutorial.
 */
import {mkdirSync,mkdtempSync,writeFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import path from 'node:path'
import assert from 'node:assert/strict'
import {DAY,HZ,C,at,dist,dist2,pos,lamp,well,mmss,origin,type Item,type Input,type Position,type Recipe,type Size} from '../packages/contracts'
import {newWorld} from '../packages/core/world'
import {latchInput,tick} from '../packages/core/simulation'
import {amount,weight,cap} from '../packages/core/items'
import {craftCheck,listTargets} from '../packages/core/work'
import {Saves,recover,validateSave} from '../packages/core/saves'
import {disk} from '../apps/desktop/storage'

const size=(process.env.FOG_SIZE||'medium') as Size,seed=process.env.FOG_SEED||'FOG-01'
const init={size,seed,tutorial:true},branch='lanterns'
const root=path.resolve('build','tests')
mkdirSync(root,{recursive:true})
const profile=mkdtempSync(path.join(root,'sailing-'))
const s=newWorld(init,branch),w=s.w,h=s.player
const db=new Saves(disk(path.join(profile,'Voyages')))
const actions:{at:number;data:Input}[]=[]
const history:unknown[]=[]
const when=()=>['D'+s.clock.day,mmss(s.clock.local/HZ),s.t].join(' ')
const places=()=>[+h.x.toFixed(2),+h.z.toFixed(2)]
const here=(label:string)=>{
  const row={label,time:when(),pos:places(),hp:h.hp,food:Math.ceil(h.food),kg:weight(h.pack)/1000}
  history.push(row)
  console.log(JSON.stringify(row))
}
const explain=()=>JSON.stringify({at:when(),xy:places(),last:w.chat.slice(-3).map(v=>v.text),
  pack:h.pack.bag.map(v=>v?.id+' '+v?.n).filter(x=>!x.includes('undefined')),kg:weight(h.pack),cap:cap(h),
  health:[h.hp,h.down,h.cold,h.mist],near:w.beasts.filter(b=>b.active&&dist2(b,h)<100).map(b=>b.kind)})
function step(){
  tick(s)
  if(h.dead||h.down!==null)throw Error('Keeper fell: '+explain())
  if(s.t>DAY*33)throw Error('Route took over 33 days')
}
function issue(data:Input){
  const seq=actions.length+1
  actions.push({at:s.t,data})
  latchInput(s,seq,data)
  assert.equal(s.acknowledged,seq,'Rejected: '+JSON.stringify(data))
  step()
}
function later(t:number){while(s.t<t)step()}
const held=(id:Item)=>amount(h.pack.bag,id,s.t)
function go(q:Position,r=.68){
  for(let segments=0;segments<120;segments++){
    if(dist(h,q)<=r&&s.sight(h,q))return
    const shape=s.land.highPath(h,q)
    if(!shape)throw Error('No land route '+JSON.stringify(pos(q))+' '+explain())
    const first=shape.find(p=>dist(h,p)>.02)??q,d=dist(first,h)
    const ratio=Math.min(1,7.5/d)
    const dest=at(h.x+(first.x-h.x)*ratio,h.z+(first.z-h.z)*ratio)
    assert(s.canSee(dest))
    const before=pos(h)
    issue({k:'walkTo',...dest})
    const limit=s.t+20*HZ
    while(s.walk.length&&s.t<limit)step()
    if(dist(before,h)<.01)throw Error('Stuck heading for '+JSON.stringify(pos(q))+' '+explain())
  }
  throw Error('Too many waypoints '+explain())
}
function complete(){
  const job=h.action
  assert(job,'No timed job: '+explain())
  later(job.end+1)
}
function collect(id:Item,target:number){
  for(let attempts=0;held(id)<target;attempts++){
    const node=w.nodes.filter(q=>q.item===id&&s.available(q.key,h.id,q.count)>0).sort((a,b)=>dist2(h,a)-dist2(h,b))[0]
    if(!node||attempts>28)throw Error('No harvest: '+id+' '+explain())
    go(node)
    if(!s.available(node.key,h.id,node.count))continue
    assert(listTargets(s).some(v=>v.key===node.key),'Interaction not visible '+explain())
    const before=held(id)
    issue({k:'use',key:node.key,verb:'pluck'})
    complete()
    assert.equal(held(id),before+1,'No harvest: '+id+' '+explain())
  }
  here(id+' ×'+target)
}
function make(id:Recipe){
  const r=C.recipes[id],expected=held(id)+r.amount
  const preview=craftCheck(s,h,id,s.t+r.seconds*HZ)
  assert(!preview.info.reason,preview.info.reason+' '+explain())
  issue({k:'craft',id});complete()
  if(!preview.place)assert.equal(held(id),expected,explain())
  else assert(w.structures.some(q=>q.kind===id&&dist(q,preview.place!)<.1))
  here('made '+id)
}
function equip(id:Item){
  const idx=h.pack.bag.findIndex(v=>v?.id===id)
  assert(idx>=0);issue({k:'use',key:'keeper',verb:'equip',idx})
  assert(Object.values(h.pack.gear).some(q=>q?.id===id))
}
function save(){
  validateSave(w,branch)
  db.save(s)
  const page=new Saves(disk(path.join(profile,'Voyages'))).read(branch)!
  assert.equal(page.world.t,w.t)
}
function night(){
  go(origin)
  const dawn=s.clock.day*DAY
  if(!w.auto)issue({k:'control',enabled:true,policy:'guard'})
  later(dawn+1)
  issue({k:'control',enabled:false})
  here('morning '+w.goodNights)
}
function pact(){
  const yan=s.byId.get('yan')!
  const greet=()=>{
    go(yan,3.8)
    assert(s.hears(yan),'Out of screen')
    issue({k:'chat',text:C.intents.recruit.sample})
  }
  greet();assert(w.outpost.guest,explain())
  collect('moss',2);collect('rush',1);make('bandage')
  go(well)
  assert.equal(held('bandage'),2)
  issue({k:'use',key:'guest',verb:'aid'})
  assert(w.outpost.guestSafe);assert.equal(held('bandage'),1);here('medicine')
  for(let i=0;i<2;i++){
    collect('rush',6);make('cord')
    go(at(i?2:-3,3));make('bed')
  }
  assert.equal(w.structures.filter(q=>q.kind==='bed'&&!q.owner&&dist(q,origin)<=9).length,2)
  go(yan,3.5);save();here('invitation')
  greet()
  const offer=w.offers.find(v=>v.by===yan.id)
  assert(offer?.code,explain())
  const offeredPack=yan.pack.rev
  later(s.t+10)
  issue({k:'chat',text:'确认 '+offer.code})
  // An autonomous inventory change can invalidate the terms while we type.
  // Follow the on-screen prompt once, and verify the rejected code did not reserve a bed.
  if(!w.outpost.hired&&yan.pack.rev!==offeredPack){
    assert(w.chat.at(-1)?.text.includes('条款或物资已变'),explain())
    assert(!w.offers.some(q=>q.code===offer.code))
    assert(!w.structures.some(q=>q.kind==='bed'&&q.owner===yan.id))
    here('supplies changed, no reservation')
    greet()
    const next=w.offers.find(q=>q.by===yan.id)
    assert(next?.code&&next.code!==offer.code,explain())
    later(s.t+10)
    issue({k:'chat',text:'确认 '+next.code})
  }
  assert(w.outpost.hired,explain())
  assert.equal(w.diary.filter(q=>q.type==='recruit'&&q.who===yan.id).length,1)
  assert.equal(s.byId.size,5)
  assert.equal(w.structures.filter(q=>q.kind==='bed'&&q.owner===yan.id).length,2)
  here('two beds reserved')
  go(origin)
  const deadline=s.t+32*HZ
  while(s.t<deadline&&!yan.settling)step()
  later(s.t+HZ)
  for(const npc of [yan]){
    assert(npc.side==='camp'&&npc.hp>0&&!npc.dead)
    assert(w.structures.some(q=>q.kind==='bed'&&q.owner===npc.id))
    assert.equal(w.diary.filter(q=>q.type==='arrived'&&q.who===npc.id).length,1,
      JSON.stringify([npc.name,npc.settling,npc.home,pos(npc),npc.mindState,s.clock.rain]))
    assert(dist(npc,origin)<9,'Traveller stayed away: '+npc.name+' '+JSON.stringify(npc.mindState))
  }
  here('mechanic reached camp')
}
function run(){
  console.log('No world edits:',size,seed,profile);here('landed')
  issue({k:'chat',text:C.intents.gather.sample})
  assert.equal(w.orders[0]?.wanted,6)
  if(!process.env.FOG_PACT){
    collect('rush',4);make('cord');make('cord')
    collect('twig',6);collect('flake',4)
    go(origin);make('bench')
  }
  go(lamp)
  assert(s.t<386*HZ)
  later(384*HZ)
  assert.equal(amount(s.camp.bag,'bundle'),6)
  issue({k:'use',key:'lamp',verb:'fuel',n:5,source:'box'})
  assert(w.fuel>98*HZ)
  later(DAY+1);assert.equal(w.goodNights,1);here('first dawn');save()
  if(process.env.FOG_PACT)pact()
  else lamps()
  verify()
}
function lamps(){
  const bench=w.structures.find(q=>q.kind==='bench'&&q.built==='camp')!
  equip('spear')
  for(let day=0;day<3;day++){
    const light=w.structures.filter(v=>v.kind==='beacon'&&!v.fixed).sort((a,b)=>dist2(a,h)-dist2(b,h))[0]
    collect('copper',2);collect('resin',1);collect('lensShard',2)
    go(bench);make('lens')
    go(light)
    assert(listTargets(s).some(v=>v.key===light.key))
    for(let attempt=0;attempt<3&&!light.fixed;attempt++){
      issue({k:'use',key:light.key,verb:'repair'})
      while(h.action)step()
      if(!light.fixed){
        assert(held('lens')===1,'Lost material on interrupted repair')
        here('interrupted · retry in recovery')
        later(s.t+5)
      }
    }
    assert(light.fixed,explain());here('beacon '+light.key);save()
    night()
  }
  here('home with three beacons')
  assert.equal(w.structures.filter(q=>q.kind==='beacon'&&q.fixed).length,3)
  assert.equal(w.nodes.filter(q=>q.item==='lensShard').reduce((x,y)=>x+y.count,0),0)
  assert.equal(held('lensShard'),0);assert.equal(held('lens'),0)
  assert(!w.signal)
  if(!process.env.FOG_SHORT){
    issue({k:'control',enabled:true,policy:'guard'})
    later(28*DAY-8*HZ)
    here('pre-signal');save()
    const resume=recover(new Saves(disk(path.join(profile,'Voyages'))).read(branch)!.world)
    assert(!resume.w.auto)
    later(28*DAY+1)
    assert.equal(w.signal,28);assert.equal(w.diedAt,null)
    assert.equal(w.diary.filter(e=>e.type==='signal').length,1)
    later(28*DAY+HZ*5)
    assert.equal(s.clock.day,29)
    here('signal received; still playing')
  }
}
function verify(){
  validateSave(w,branch)
  const hash=createHash('sha256').update(JSON.stringify(w)).digest('hex')
  writeFileSync(path.join(profile,'pilot.json'),JSON.stringify({init,actions,history,hash,end:s.t}))
  if(process.env.FOG_REPLAY){
    const replay=newWorld(init,branch)
    let i=0
    while(replay.t<s.t){
      const at=replay.t
      if(actions[i]?.at===at){
        latchInput(replay,i+1,actions[i].data)
        i++
      }
      tick(replay)
      assert.equal(replay.t,at+1,'Replay stopped at '+at)
    }
    assert.equal(i,actions.length)
    assert.equal(hash,createHash('sha256').update(JSON.stringify(replay.w)).digest('hex'))
    console.log('Repeated inputs reproduced the complete world at step',replay.t)
  }
  console.log('PASS',size,'· commands',actions.length,'world',hash)
}
try{run()}catch(e){console.error('FAIL',explain());throw e}
