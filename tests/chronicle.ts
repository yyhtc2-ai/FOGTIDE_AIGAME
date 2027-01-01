/**
 * Natural history, not an immortality test. No position, food, or clock edits.
 * The experiment ends at the requested dawn OR actual player death. It does not
 * restart a dead character. Output is a time series with bounded sampling costs.
 */
import {mkdirSync,mkdtempSync,appendFileSync} from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {newWorld} from '../packages/core/world'
import {project} from '../packages/core/project'
import {tick,latchInput} from '../packages/core/simulation'
import {Saves,validateSave,recover} from '../packages/core/saves'
import {amount,valid} from '../packages/core/items'
import {DAY,HZ,C,isKey,type Input} from '../packages/contracts'
import {disk} from '../apps/desktop/storage'

const size=process.env.FOG_SIZE||'medium'
assert(isKey(C.sizes,size))
const seed=process.env.FOG_SEED||'FOG-01',days=Number(process.env.FOG_DAYS||56)
assert(Number.isSafeInteger(days)&&days>0&&days<=10000)
const output=path.resolve('build','tests')
mkdirSync(output,{recursive:true})
const dir=mkdtempSync(path.join(output,'chronicle-'))
const io=disk(path.join(dir,'Voyages'))
const db=new Saves(io)
const s=newWorld({size,seed,tutorial:true},'chronicler'),w=s.w
const start=s.t
const terminal=DAY*days
const t0=performance.now()
const tidy=process.env.FOG_TIDY==='1'
const rearm=process.env.FOG_REARM==='1'
const tidyAfter=Number(process.env.FOG_TIDY_AFTER||0)
assert(Number.isSafeInteger(tidyAfter)&&tidyAfter>=0&&tidyAfter<30)
assert(!(tidy&&rearm),'Use just one intervention per run')
let discarded=0,controls=0
function press(data:Input){
  const seq=s.acknowledged+1
  latchInput(s,seq,data)
  assert.equal(s.acknowledged,seq)
  appendFileSync(path.join(dir,'controls.ndjson'),JSON.stringify({t:s.t,seq,data})+'\n')
  if(data.k==='control')controls++
}
// Two separate intervention arms, both limited to the keeper's condition and pack.
// REARM only restores guard after rescue. TIDY also spends expired units as bait
// in the first 30 seconds each day. Check once per second, including after R.
function pilot(){
  if(!(tidy||rearm)||s.t<=start||s.t%HZ||s.player.down!==null)return false
  const h=s.player
  if(!w.auto){press({k:'control',enabled:true,policy:'guard'});return false}
  if(!tidy||s.clock.local<tidyAfter*HZ||s.clock.local>=30*HZ||h.action||h.dashLeft||s.t<h.recovery)return false
  const p=h.pack,idx=p.bag.findIndex(g=>g?.fresh&&g.n>valid(g,s.t))
  if(idx<0)return false
  const cell=p.bag[idx]!
  assert(cell.fresh&&cell.fresh[0]<=s.t)
  press({k:'use',verb:'bait',key:'keeper',idx,selfRev:p.rev,uid:cell.uid})
  return true
}
let checks=0,peakPage=0,peakLoot=0,peakOrders=0,kept=0,lastHash=''
const ended=new Set<string>()
function checkpoint(){
  const page=db.save(s)
  const snapshot=new Saves(io).read(w.branch)!
  const json=JSON.stringify(snapshot.world)
  assert.equal(json,JSON.stringify(w))
  lastHash=createHash('sha256').update(json).digest('hex')
  const returned=recover(snapshot.world)
  assert.equal(returned.clock.day,s.clock.day)
  assert.equal(returned.player.dead,s.player.dead)
  assert(returned.paused&&!returned.w.auto)
  peakPage=Math.max(peakPage,page.bytes);checks++
  const row={day:s.clock.day,t:s.t,cycle:s.clock.seq,season:s.clock.season.name,seconds:+((performance.now()-t0)/1000).toFixed(2),
    kept:w.goodNights,health:s.player.hp,food:+s.player.food.toFixed(1),campWood:amount(s.camp.bag,'bundle'),
    controls,discarded,living:w.humans.length-ended.size,loot:w.ground.length,page:page.bytes,diary:w.diary.length,
    rssMiB:Math.round(process.memoryUsage.rss()/1048576),hash:lastHash,death:w.diedAt}
  appendFileSync(path.join(dir,'history.ndjson'),JSON.stringify(row)+'\n')
  console.log('CHECK',JSON.stringify(row))
}
console.log(tidy?'Active T/R pilot, no world edits:':rearm?'Rearm T, no world edits:':'Natural guard, no world edits:',size,seed,days,'nights',dir)
validateSave(w,w.branch);checkpoint()
press({k:'control',enabled:true,policy:'guard'})
assert.equal(s.acknowledged,1)
let steps=0
while(s.t<terminal&&w.diedAt===null){
  const before=s.t,bait=pilot()
  tick(s);steps++
  if(bait&&w.bait.some(q=>q.until===before+120))discarded++
  if(s.t!==before+1&&!(w.diedAt!==null&&s.t===before))throw new Error('Time discontinuity at '+before)
  if(s.t%10===0)project(s)
  if(s.t%HZ===0||w.diedAt!==null){
    peakLoot=Math.max(peakLoot,w.ground.length)
    peakOrders=Math.max(peakOrders,w.orders.length)
  }
  if(s.t%DAY===0||w.diedAt!==null){
    const day=s.clock.day
    assert.equal(day,1+Math.floor(s.t/DAY))
    assert.equal(s.clock.seq,(day-1)%28+1)
    assert(w.goodNights>=kept&&w.goodNights<=day-1)
    kept=w.goodNights
    validateSave(w,w.branch)
    for(const a of w.humans){
      if(a.dead)ended.add(a.id)
      else assert(!ended.has(a.id),'Dead actor returned: '+a.id)
      assert(a.memories.length<=24)
    }
    assert(w.chat.length<=42&&w.diary.length<=160)
    if(w.diedAt!==null||day<=3||day%28<=1||day%1000===0||s.t===terminal)checkpoint()
  }
}
if(s.player.dead){
  assert(w.diedAt!==null)
  const end=s.t
  tick(s);assert.equal(s.t,end)
}else{
  assert.equal(s.t,terminal)
  assert.equal(s.clock.day,days+1)
  assert.equal(s.t-start,steps)
  assert.equal(w.diedAt,null)
}
console.log('PASS history',JSON.stringify({size,seed,requestedNights:days,lastDay:s.clock.day,kept,tidy,tidyAfter,rearm,controls,discarded,
  reason:s.player.dead?'death: '+s.player.harm:'target dawn',steps,checks,peakPage,peakOrders,peakLoot,lastHash,
  seconds:+((performance.now()-t0)/1000).toFixed(3)}))
