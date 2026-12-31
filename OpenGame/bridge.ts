/**
 * Local OpenGame Studio does not permit a Worker. Only the preview uses this
 * in-page transport. The Windows app has neither this hook nor this adapter.
 */
import {Runtime} from '../apps/sim/runtime'
import {newWorld} from '../packages/core/world'
import {hash32} from '../packages/core/terrain'
import {amount} from '../packages/core/items'
import {advance,enqueue} from '../packages/core/simulation'
import {feed} from '../packages/core/work'
import {damage} from '../packages/core/life'
import {DAY,HZ,type Packet,type Frame,type Request} from '../packages/contracts'

const mem=new Map<string,string>()
let deliver:(e:Packet)=>void=()=>{}
let last:Frame|undefined,ready=false
const rt=new Runtime({
  branches:()=>[...new Set([...mem.keys()].filter(k=>k.includes(':')).map(k=>k.split(':')[0]))],
  latest:()=>mem.get('latest')??'',
  point:id=>mem.set('latest',id),
  read:(id,name)=>mem.get(id+':'+name)??null,
  replace:(id,name,text)=>mem.set(id+':'+name,text),
  hash:text=>hash32(text).toString(16)
},msg=>{
  const value=structuredClone(msg)
  queueMicrotask(()=>{
    if(value.event==='frame'||value.event==='start')last=value.frame
    if(value.event==='welcome'){ready=true;last=undefined;starting=false}
    deliver(value)
  })
})
window.foamPreview={
  send:q=>{if(q.k!=='exit'&&q.k!=='fullscreen')rt.handle(structuredClone(q) as Request)},
  listen:fn=>{deliver=fn}
}
setInterval(()=>rt.pump(),12)
let starting=false
const getState=()=>{
  const f=last
  if(!f&&starting)return null
  if(!f)return {phase:ready?'title':'loading',score:0,tick:0}
  return {phase:f.diedAt!==null?'gameover':f.paused?'paused':'playing',tick:f.t,score:f.nights,
    selfId:f.me.id,players:{[f.me.id]:{x:f.me.x,z:f.me.z,hp:f.me.hp,connected:true}},lantern:f.fuel/HZ,beacons:f.beacons,
    day:1+Math.floor(f.t/DAY),auto:f.auto}
}
const click=(cmd:string)=>document.querySelector<HTMLButtonElement>('button[data-act="'+cmd+'"]')?.click()
function start(){
  starting=true
  if(!ready){setTimeout(start,100);return}
  if(last)return
  click('new')
  click('embark')
}
function runSelfTests(){
  // Tests use independent sessions and exercise the actual production ledger and clock.
  const s=newWorld({size:'small',seed:'FOG-01',tutorial:true},'studio-check')
  const checks:Record<string,{pass:boolean;detail:string}>={}
  const test=(name:string,pass:boolean,detail:string)=>checks[name]={pass,detail}
  test('sameInventory',s.w.humans.every(h=>h.pack.bag.length===10&&Object.keys(h.pack.gear).length===7),'10 cells and 7 slots per human')
  enqueue(s,1,{k:'chat',text:'阿岑，天黑前去北林砍6捆干柴，送回营地木箱。'})
  advance(s,440)
  test('offscreen',!s.hears(s.w.humans[1])&&s.w.orders[0]?.wanted===6,'Cen went into the north woods')
  enqueue(s,2,{k:'chat',text:'阿岑，改成4捆。'})
  advance(s,7141-s.t)
  test('delivery',s.w.receipts.length===1&&amount(s.camp.bag,'bundle')===6&&s.w.fuel===0,'one receipt for six; remote amendment ignored')
  advance(s,380*HZ-s.t)
  const err=feed(s,s.player,'box',5)
  test('manualFuel',!err&&s.w.fuel===100*HZ&&amount(s.camp.bag,'bundle')===1,'five logs, 100 seconds')
  advance(s,DAY-s.t)
  test('progression',s.clock.day===2&&s.w.goodNights===1&&s.w.diedAt===null,'the first dawn is not a win screen')
  for(const h of s.w.humans.slice(1)){
    h.home.x=h.x=35;damage(s,h,100,'fixture')
  }
  advance(s,901)
  test('npcDeath',s.w.humans[1].dead&&s.w.diedAt===null,'losing a companion does not end a journey')
  damage(s,s.player,100,'fixture')
  advance(s,900)
  test('rescueWindow',s.w.diedAt===null&&s.player.down!==null,'downed but still in the world')
  advance(s,1)
  const terminal=s.t;advance(s,HZ)
  test('loss',s.w.diedAt!==null&&s.t===terminal,'time stops only after the keeper dies')
  return checks
}
Object.defineProperty(window,'__omGame',{value:Object.freeze({getState,start,runSelfTests})})
