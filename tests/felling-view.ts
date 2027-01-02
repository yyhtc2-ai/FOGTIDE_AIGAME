// A solo fixture. Only actor placement and clock stepping are controlled by the test.
import {treeBlows,treeContact} from '../packages/contracts/felling'
import {rope,at,type Frame,type Deposit} from '../packages/contracts'
import {newWorld,type Session} from '../packages/core/world'
import {manual,advance} from '../packages/core/simulation'
import {project} from '../packages/core/project'
import {equip,insert} from '../packages/core/items'
import {Tile} from '../packages/core/terrain'
import {Papers} from '../apps/view/papers'
import {Coast} from '../apps/view/scene'
import {Soundscape} from '../apps/view/sounds'
import {phase} from '../apps/view/rig'
import {monitor} from '../apps/view/solo'
import type {Effect} from '../apps/view/foley'

class Listener extends Soundscape{
  heard:string[]=[]
  override cue(k:Effect){this.heard.push(k);this.lastEffect=k;return true}
}
const papers=new Papers()
let coast:Coast,s:Session,n:Deposit,f:Frame,started=0
const audio=new Listener({mute:false,music:0,fx:100})
export async function load(gl:boolean){
  await papers.load()
  coast=new Coast(document.getElementById('host')!,papers,{soft:!gl,reduced:false,names:false})
  audio.ctx=new OfflineAudioContext(1,1,24000) as unknown as AudioContext
  return coast.v.gl
}
export function begin(key:string,side:number,reduced=false){
  s=newWorld({size:'medium',seed:'FOG-01',tutorial:true,soloActor:'keeper'},'forest-demo')
  const h=s.player
  n=key==='terrain'?s.w.nodes.find(q=>q.trunk!==undefined&&q.x===-7&&q.z===6)!:s.nodes.get(key)!
  if(!n)throw Error('Tree missing '+key)
  Object.assign(h,at(n.x-side*1.03,n.z+.06))
  if(!s.land.ok(h.x,h.z,false))throw Error('Standing on solid')
  s.visit() // Discover any new landmarks before listening to this action.
  if(equip(h,0))throw Error('Axe unavailable')
  audio.reset()
  f=structuredClone(project(s));coast.options.reduced=reduced
  coast.open(s.w.region,f)
  const tool=f.targets.find(q=>q.key===n.key)
  if(!tool||tool.label!=='砍树')throw Error('Not a felling target '+JSON.stringify(tool))
  started=s.t
  manual(s,{k:'use',verb:tool.verb,key:n.key,idx:0})
  if(!h.action)throw Error('Failed to start')
  audio.heard=[]
  return {actor:h.name,key:n.key,seed:s.w.region.seed,initial:n.count,ticks:h.action.end-h.action.start,
    hits:Array.from({length:treeBlows(h.action)},(_,i)=>treeContact(h.action!,i)-started+1)}
}
export function sample(step:number,cancel=false){
  if(s.t>started+step)throw Error('Clock cannot go backwards')
  if(cancel)manual(s,{k:'cancel'})
  advance(s,started+step-s.t)
  const current=structuredClone(project(s))
  audio.heard=[]
  audio.transition(current,f)
  f=current
  coast.accept({...f,paused:true})
  coast.draw(coast.clock+50)
  const v=coast.v,a=f.actors[0]
  const pivot=v.cuts.find(c=>c.height>1&&Math.abs(c.x-n.x)<.01&&Math.abs(c.order-(n.z-.015))<.0001)
  const foot=coast.targetAt(v.X(n.x),v.Y(n.z)-v.pp*.47)
  const readout=monitor(f,audio.lastEffect,true,false,false)
  return {step,tree:n.key,remaining:n.count,wood:f.me.pack.dry,uses:f.me.pack.gear.mainHand?.uses,phase:phase(a,f.t-1,false),
    events:f.actions.filter(e=>e.at===f.t-1&&e.actor===a.id).map(e=>({frame:e.frame,kind:e.kind,cue:e.cue,result:e.result})),
    top:pivot&&{angle:pivot.angle,alpha:pivot.alpha,width:pivot.width},audible:audio.heard.slice(),target:foot?.id,
    stump:v.cuts.some(c=>c.p===papers.get('stump')&&Math.abs(c.x-n.x)<.01),
    cleared:n.trunk!==undefined&&coast.island!.land.ok(n.x,n.z,true),
    f2:readout.includes('砍树')&&readout.includes('片石斧'),actors:f.actors.length,hero:a.id}
}


// Use an actual Web Audio graph rather than counting calls to a mock.
// The caller checks both life-cycle transitions and the rendered tail after an interruption.
export async function checkAudio(){
  const rate=24000
  const checks=[]
  for(const kind of ['craft','repair','meal','bite','bandage'] as const){
    const world=newWorld({size:'medium',seed:'FOG-01',tutorial:true,soloActor:'keeper'},'audio-test')
    const me=world.player
    me.food=40;me.hp=74
    for(const b of world.w.beasts)b.active=false
    world.w.fauna=[]
    if(kind==='repair'){Object.assign(me,rope);world.w.ropeHits=1}
    if(kind==='craft'||kind==='meal'||kind==='repair'){
      const stack=kind==='craft'?world.make('rush',2):world.make(kind==='meal'?'stew':'cord')
      if(!insert(me.pack.bag,stack))throw Error('Fixture '+kind)
    }
    world.visit()
    const frame=()=>structuredClone(project(world))
    const audioContext=new OfflineAudioContext(2,rate,rate)
    const engine=new Soundscape({mute:false,music:0,fx:100})
    engine.ctx=audioContext as unknown as AudioContext
    engine.output=audioContext.createGain()
    engine.output.connect(audioContext.destination)
    const before=frame()
    engine.transition(before)
    if(kind==='craft')manual(world,{k:'craft',id:'cord'})
    else if(kind==='repair')manual(world,{k:'use',verb:'repair',key:'rope'})
    else if(kind==='bandage')manual(world,{k:'use',verb:'heal',key:me.id})
    else manual(world,{k:'use',verb:'eat',key:'',idx:me.pack.bag.findIndex(g=>g?.id===(kind==='meal'?'stew':'tideleaf'))})
    advance(world,1)
    if(!me.action)throw Error(kind+' did not start')
    const start=frame()
    const history:number[]=[]
    const push=(next:Frame,old:Frame)=>{
      engine.transition(next,old)
      history.push(engine.loopCount)
    }
    push(start,before)
    push(start,before)
    push(start,start)
    const muted={...start,paused:true}
    push(muted,start)
    push(start,muted)
    engine.level.fx=0;engine.refresh()
    history.push(engine.loopCount)
    engine.level.fx=100;engine.refresh()
    advance(world,2)
    const resumed=frame()
    push(resumed,start)
    const stop=audioContext.suspend(.256)
    const rendered=audioContext.startRendering()
    await stop
    manual(world,{k:'cancel'})
    advance(world,2)
    const after=frame()
    push(after,resumed)
    push(after,after)
    await audioContext.resume()
    const signal=await rendered
    const peak=(a:number,b:number)=>{
      let v=0
      for(let ch=0;ch<signal.numberOfChannels;ch++){
        const data=signal.getChannelData(ch)
        for(let i=Math.round(a*rate);i<Math.round(b*rate);i++)v=Math.max(v,Math.abs(data[i]))
      }
      return v
    }
    checks.push({kind,history,active:peak(.055,.256),tail:peak(.62,.999),ended:!me.action})
  }
  return checks
}
export function lowFrameRate(){
  const world=newWorld({size:'medium',seed:'FOG-01',tutorial:true,soloActor:'keeper'},'motion-test')
  Object.assign(world.player,at(0,0))
  for(let i=0;i<15;i++)world.land.data[world.land.index(i,0)]=Tile.Trail
  const ear=new Listener({mute:false,music:0,fx:100})
  ear.ctx=new OfflineAudioContext(2,24000,24000) as unknown as AudioContext
  const old=structuredClone(project(world))
  ear.transition(old)
  manual(world,{k:'move',x:1,z:0,sprint:true})
  advance(world,25)
  const next=structuredClone(project(world))
  ear.transition(next,old);ear.transition(next,old);ear.transition(next,next)
  return ear.heard.filter(k=>['step','kit'].includes(k))
}
