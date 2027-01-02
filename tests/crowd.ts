/**
 * Instrumented synthetic host. This is never part of the Windows release.
 * Uses the release renderer, real input and world functions. Scripted positions
 * keep the stress composition stable; this is not a save or a survival run.
 */
import path from 'node:path'
import {writeFileSync} from 'node:fs'
import {LocalLanguage} from '../apps/desktop/language'
import {Interpreter} from '../packages/orders/interpret'
import {newWorld,human,Session,still} from '../packages/core/world'
import {project} from '../packages/core/project'
import {tick,latchInput} from '../packages/core/simulation'
import {HZ,DAY,at,pos,calendar,clamp,type Packet,type Request} from '../packages/contracts'
import {swapGear} from '../packages/core/items'

const port=process.parentPort!
const mode=process.argv[3]
const model=mode==='2B'||mode==='4B'?new LocalLanguage(mode):null
const assistant=model?new Interpreter(model):null
const send=(q:Packet)=>port.postMessage(q)
const update=()=>{if(model)send({event:'language',info:{name:model.language,status:model.state}})}
const output=path.join(path.dirname(process.argv[2]),'samples.json')
const crowded=process.env.FOG_CROWD==='20'
const near=crowded?20:3
const roster=crowded?100:3
const phrases=['阿岑，肚子饿吗','阿岑，几时涨潮','阿岑，去北林备五捆柴火','阿岑，你是谁呀','阿岑，盐洞在哪儿','阿岑，活干得如何了','阿岑，随我一道走','阿岑，记得咱俩的往事吗']
const section=120*HZ
let s:Session,steps=0,last=0,acc=0,seq=0,ratio=16/9,blurred=0
let cpu:number[]=[],projection:number[]=[],counts:number[]=[],moving:number[]=[],stage:number[]=[],bursts=0
let pending=0,lag:number[]=[],peakBytes=0
const summary=(data:number[])=>{
  if(!data.length)return {n:0,min:0,med:0,p95:0,p99:0,max:0}
  const a=[...data].sort((x,y)=>x-y)
  const q=(p:number)=>+a[Math.ceil(a.length*p)-1].toFixed(3)
  return {n:a.length,min:+a[0].toFixed(3),med:q(.5),p95:q(.95),p99:q(.99),max:q(1)}
}
function write(){
  writeFileSync(output,JSON.stringify({mode,near,roster,steps,bursts,blurred,peakBytes,cpu:summary(cpu),project:summary(projection),
    visible:summary(counts),moving:summary(moving),resets:summary(stage),inference:summary(lag),stats:model?.stats},null,2))
}
function create(i:number){
  const q=newWorld({size:'medium',seed:'FOG-01',tutorial:true},'crowd')
  const w=q.w
  w.t=Math.floor(i/3)*28*DAY+[310,16*480+40,22*480+345][i%3]*HZ
  w.tutorial=false;q.clock=calendar(w.t)
  w.fuel=160*HZ;w.beasts=[]
  w.humans=w.humans.slice(0,near)
  // Repeat the four current NPC rigs only in this isolated stress scene.
  const templates=w.humans.slice(1)
  for(let k=w.humans.length;k<roster;k++){
    const sample=templates[k%templates.length]
    const p=k<near?at(0,0):q.land.nearest(at((k%10)*8+42,Math.floor(k/10)*7+33),true,40)!
    const h=human('load-'+k,sample.base,p,'traveller',q.t)
    h.name='巡员'+k
    w.humans.push(h)
  }
  for(const [n,h] of w.humans.entries()){
    h.food=100
    if(!n)continue
    if(n<near){
      const x=(n-1)%5*2-5,z=Math.floor((n-1)/5)*2-3
      Object.assign(h,at(x,z))
      h.home=pos(h);h.side='camp'
      const line=Array.from({length:260},(_,j)=>at(x+((j%2)?-.78:.78),z+(n%2?.34:-.34)))
      h.mindState={mode:'patrol',next:q.t+1,path:line,score:60,label:'近岸巡逻'}
      if(n%4===0){h.pack.bag[9]=q.make('spear');swapGear(h,'spear')}
    }else{
      h.mindState=still(q.t+n%HZ,'远处安顿')
    }
  }
  for(const h of w.humans)if(h.id==='cen'){h.x=0;h.z=0;h.mindState.path=h.mindState.path.map((_,k)=>at(k%2?-.8:.8,0))}
  const scene=new Session(w,q.land)
  scene.ticket='bench';scene.ratio=ratio;scene.acknowledged=seq
  if(assistant)scene.onPhrase=d=>assistant.submit(scene,d)
  scene.paused=false
  return scene
}
function pump(){
  const now=performance.now(),d=now-last
  last=now
  if(!s||s.paused||d>2000)return
  acc+=d
  let cycles=0
  while(acc>=50&&cycles<5){
    acc-=50;cycles++
    if(steps>0&&steps%section===0){
      const a=performance.now(),prev=s
      seq=prev.acknowledged;assistant?.clear();s=create(steps/section)
      s.input=prev.input;s.steer=prev.steer;s.w.auto=prev.w.auto
      stage.push(performance.now()-a)
    }
    if(steps%(15*HZ)===3){
      const i=Math.floor(steps/(15*HZ))%phrases.length
      s.input.push({k:'chat',text:phrases[i]})
    }
    const before=performance.now()
    tick(s)
    assistant?.poll(s)
    const nowBusy=assistant?.view(s).busy
    if(nowBusy&&!pending)pending=before
    if(!nowBusy&&pending){lag.push(performance.now()-pending);pending=0}
    cpu.push(performance.now()-before)
    steps++
  }
  if(!cycles)return
  if(cycles>1)bursts++
  const stamp=performance.now(),f=project(s)
  if(assistant)f.assistant=assistant.view(s)
  send({event:'frame',frame:f})
  projection.push(performance.now()-stamp)
  counts.push(f.actors.length)
  moving.push(f.actors.filter(a=>a.moving).length)
  if(steps%100===0){
    peakBytes=Math.max(peakBytes,process.memoryUsage.rss())
    write()
  }
}
if(model){
  update()
  process.once('exit',()=>model.stop())
  model.start().then(update)
}
port.on('message',({data})=>{
  const q=data as Request|{k:'quit'}
  if(q.k==='quit'){write();assistant?.clear();model?.stop();port.postMessage({event:'closed'});return}
  if(q.k==='viewport'){ratio=clamp(q.ratio,.65,2.45);if(s)s.ratio=ratio}
  if(q.k==='boot'){send({event:'welcome',save:{ready:false,dawn:false}});update()}
  if(q.k==='enter'){
    s=create(0);last=performance.now();s.paused=true
    send({event:'start',region:s.w.region,frame:project(s)})
  }
  if(!s)return
  if(q.k==='mode'){
    if(q.blurred&&!s.paused)blurred++
    if(s.paused!==(q.paused||!!q.blurred)){s.paused=q.paused||!!q.blurred;acc=0;last=performance.now()}
    if(s.paused){s.clearInputs();assistant?.clear()}
    send({event:'frame',frame:project(s)})
  }
  if(q.k==='input'&&q.session===s.ticket&&latchInput(s,q.seq,q.data))send({event:'frame',frame:project(s)})
})
port.postMessage({event:'listening'})
setInterval(pump,8)
