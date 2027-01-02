import {HZ,type Job,type Verb,type Item,type Position} from './index'

/** Authoring time is 30 fps. Simulation time and existing saves stay at HZ. */
export const FPS=30
export const toFrame=(ticks:number)=>Math.floor(ticks*FPS/HZ+1e-7)
export const atFrame=(frame:number)=>Math.ceil(frame*HZ/FPS-1e-7)
export const timing={
  fell:{pre:10,loop:26,contact:5,unlock:9,repeat:14},
  mine:{pre:9,loop:19,contact:9,unlock:9,repeat:14},
  hammer:{pre:9,loop:19,contact:9,unlock:9,repeat:14},
  dig:{pre:11,loop:36,contact:15,unlock:15,repeat:35},
  attack:{contact:8,busy:12,move:13,cooldown:15},
  hit:{unlock:3,end:22},
  run:{pre:4,loop:16,a:7,b:15},
  walk:{pre:6,loop:24,a:9,b:21},
  take:{contact:6,unlock:10,end:18},
  eat:{contact:12,unlock:12,end:25},
  meal:{contact:28,unlock:30,end:70},
  work:{pre:7,loop:16,post:4},
  toss:{release:7,flight:12}
} as const
export const cueNames={
  step:'脚步 · 土路',grass:'脚步 · 草叶',stone:'脚步 · 石地',boards:'脚步 · 木桥',wet:'脚步 · 浅水',kit:'随身装备',
  axe:'挥斧',chop:'落斧 · 木质',needles:'松针洒落',timber:'树干断裂',land:'倒木落地',
  mine:'采矿 · 凿击',breakRock:'矿石碎裂',hammer:'锤击',dig:'拨土',pluck:'采摘',pickup:'拾取',fill:'汲水',
  craft:'制作 · 持续',repair:'修补',eat:'进食 · 持续',wrap:'包扎',unload:'卸货',
  strike:'轻挥 · 破风',sweep:'碎岩锤 · 挥动',impact:'刺中',blunt:'钝击',shell:'硬壳受击',hurt:'角色受伤',
  pack:'行囊',ignite:'点灯',spark:'火星',warning:'黑潮预警',dark:'潮噬',dusk:'入暮',phase:'昼夜交替',
  chime:'风信铃',wounded:'敌兽受击',windup:'敌兽蓄力',bell:'沉钟兽蓄力',tap:'界面按键',message:'手札',reply:'同伴应答'
} as const
export type Effect=keyof typeof cueNames
export type Ground='step'|'grass'|'stone'|'boards'|'wet'
export type Gait={start:number;run:boolean;steps:number}
export const immediate={
  equip:['fit','pack'],unequip:['fit','kit'],swap:['fit','kit'],drop:['drop','unload'],stow:['unload','unload'],
  withdraw:['take','pickup'],pour:['pour','fill'],water:['pour','fill'],refuel:['pour','fill'],toggle:['fit','tap'],
  bait:['throw','strike'],give:['unload','pickup'],put:['drop','ignite'],hang:['unload','unload'],collect:['take','pickup'],
  study:['fit','kit'],cook:['pour','fill'],serve:['take','pickup'],sow:['dig','dig'],fuel:['unload','unload']
} as const satisfies Partial<Record<Verb,readonly [string,Effect]>>
export type Gesture=(typeof immediate)[keyof typeof immediate][0]
export type Clip=Gesture|Job['kind']|'fell'|'mine'|'dig'|'hammer'|'walk'|'run'|'hurt'|'rise'|'down'|'idle'|'meal'
export type ActionEvent=Position&{
  no:number; at:number; actor:string; instance:string; clip:Clip; target:string; frame:number
  kind:'enter'|'sound'|'attempt'|'unlock'|'repeat'|'exit'
  cue?:Effect; level?:number; variant?:number; result?:string; loop?:boolean
}
export const jobClip=(j:Job):Clip=>{
  if(j.kind==='salvage')return 'hammer'
  if(j.kind==='eat'&&j.item==='stew')return 'meal'
  if(j.kind!=='harvest')return j.kind
  if(j.item==='bundle')return 'fell'
  if(j.item==='clay'||j.item==='ironSand')return 'dig'
  if(j.item==='flake'||j.item==='copper'||j.item==='sulfur'||j.item==='lensShard')return 'mine'
  return 'harvest'
}
export function attackWindow(weapon:Item,windupTicks:number,recoveryTicks:number){
  // Each weapon keeps its own wind-up and cooldown.
  const q=timing.attack
  const move=Math.max(atFrame(q.move),windupTicks+atFrame(q.move-q.contact))
  const busy=Math.max(atFrame(q.busy),windupTicks+atFrame(q.busy-q.contact))
  return {weapon,tryAt:windupTicks,busy,move,cooldown:Math.max(move,atFrame(q.cooldown),windupTicks+recoveryTicks)}
}
export function footFrame(run:boolean,i:number){
  const t=run?timing.run:timing.walk
  if(!i)return t.pre
  return t.pre+Math.floor((i-1)/2)*t.loop+(i%2?t.a:t.b)
}
type Work=keyof Pick<typeof timing,'fell'|'mine'|'hammer'|'dig'>
export type Span=Pick<Job,'start'|'end'>
/** Reserve the last contact for the existing, authoritative work deadline.
 * Prefix and repeat use source frames, with no rounding drift between strokes. */
export function strokes(clip:Work,job:Span){
  const q=timing[clip],first=q.pre+q.contact
  const ticks=job.end-job.start
  // A one-stroke job (notably digging a stump) must keep its authored frame even
  // if that frame is between two simulation boundaries.
  const last=atFrame(first)===ticks?first:toFrame(ticks)
  const count=1+Math.max(0,Math.round((last-first)/q.repeat))
  return {count,first,last,repeat:q.repeat,contact:q.contact,unlock:q.unlock}
}
export function contactFrame(clip:Work,job:Span,i:number){
  const q=strokes(clip,job)
  return i>=q.count-1?q.last:q.first+i*q.repeat
}
export const isStroke=(clip:Clip):clip is Work=>clip==='fell'||clip==='mine'||clip==='hammer'||clip==='dig'
export function gaitPhase(g:Gait,t:number){
  const q=timing[g.run?'run':'walk']
  const u=(t-g.start)*FPS/HZ-q.pre
  if(u<0)return Math.max(0,Math.floor(4+u*4/q.pre))
  return Math.floor(8*(u%q.loop)/q.loop)%8
}
/** The item transfer is immediate. The thrown prop leaves the hand at the animation marker. */
export function tossMotion(ticks:number){
  const f=ticks*FPS/HZ
  const u=Math.min(1,Math.max(0,(f-timing.toss.release)/timing.toss.flight))
  return {released:f>=timing.toss.release,u,height:.96*(1-u)+.54*Math.sin(u*Math.PI),angle:Math.PI*2*u}
}
export const instanceOf=(h:{id:string},j:Job)=>j.instance??(h.id+'/'+j.start+'/'+j.kind+'/'+j.target)
