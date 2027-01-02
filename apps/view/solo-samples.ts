import {C,at,keys,slots,type Gear,type Slot,type PublicActor,type Job} from '../../packages/contracts'
import type {Identity} from '../../packages/contracts/roster'
import {spawnResident} from '../../packages/core/world'
import {lights} from '../../packages/core/items'
import {poses,paint,type Pose,type Side} from './rig'

export const sides={E:'向右',W:'向左'} as const
type Action=Exclude<Job['kind'],'carry'>|'fell'|'idle'|'walk'|'run'|'mine'|'fit'|'throw'|'pour'|'hurt'|'down'|'rise'
export const actions={
  idle:['待机','idle'],walk:['行走','walk'],run:['奔跑','run'],
  take:['拾取','gather'],harvest:['采集','gather'],fell:['砍树','fell'],mine:['采矿','mine'],dig:['挖掘','dig'],
  craft:['制作','work'],repair:['修补','work'],salvage:['锤拆','mine'],unload:['卸货','gather'],
  fit:['整理装备','fit'],pour:['倾倒','pour'],throw:['投饵','throw'],
  eat:['进食','eat'],heal:['包扎','wrap'],rescue:['施救','work'],
  strike:['持械攻击','strike'],hurt:['受击','hurt'],down:['倒地','down'],rise:['起身','down']
} as const satisfies Record<Action,readonly [string,Pose]>
export type Motion=keyof typeof actions
export type Outfit='current'|'bare'|'water'|'wet'|Gear
const gearNames=Object.fromEntries(keys(C.wear).map(k=>[k,C.items[k].name+(k==='bucket'?' · 空':'')])) as Record<Gear,string>
export const outfits:Record<Outfit,string>={
  current:'当前装备',bare:'无装备',...gearNames,water:C.items.bucket.name+' · 满',wet:'背架 · 湿柴'
}

/** Only the selected cast member is constructed. No Session or world is created for this preview. */
export function startingActor(who:Identity):PublicActor{
  const h=spawnResident(who,at(0,0),0)
  const gear:PublicActor['gear']={}
  for(const slot of slots){
    const item=h.pack.gear[slot]
    if(item)gear[slot]=item.id
  }
  return {id:h.id,base:h.base,name:h.name,role:h.role,side:'camp',x:0,z:0,
    moving:false,running:false,down:false,hostile:false,surrendered:false,hit:-1000,
    ...lights(h.pack),gear,carries:0,wet:false,full:false,pose:'idle',progress:0,facing:at(0,1)}
}
export function lengthOf(motion:Motion){return poses[actions[motion][1]]}

/** Isolate preview props from the live actor. The pose painter is the gameplay painter. */
export function sampleFrame(actor:PublicActor,motion:Motion,side:Side,frame:number,outfit:Outfit){
  const a={...actor,gear:{...actor.gear},pose:motion}
  if(outfit!=='current'){
    a.gear={};a.carries=0;a.full=a.torch=a.oil=a.wet=false
    if(outfit==='wet'){a.gear.back='frame';a.carries=4;a.wet=true}
    else if(outfit!=='bare'){
      const k=outfit==='water'?'bucket':outfit
      a.gear[C.wear[k].slot as Slot]=k
      a.full=outfit==='water';a.torch=k==='tinder';a.oil=k==='lantern'
    }
  }
  if(motion==='unload'){
    a.gear.back='frame'
    a.carries=a.carries||3
  }
  if(motion==='strike'&&a.gear.mainHand!=='hatchet'&&a.gear.mainHand!=='spear'&&a.gear.mainHand!=='hammer')a.gear.mainHand='spear'
  const pose=actions[motion][1],i=frame%poses[pose]
  if(motion==='fell'){
    a.gear.mainHand='hatchet'
    return paint(a,side==='W'?'W':'E','fell',i)
  }
  return paint(a,side,pose,motion==='rise'?poses.down-i-1:i)
}
