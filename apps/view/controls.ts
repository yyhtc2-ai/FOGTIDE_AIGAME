import {DRY_CARGO} from '../../packages/contracts'
import {C,HZ,dist2,type Frame,type Input,type Position,type Slot,type Stack,slots} from '../../packages/contracts'
import {controls,snap,clearForTorch,type Point,type PointVerb,type TileAction} from '../../packages/contracts/interaction'
import {canEat,wearSlot} from '../../packages/core/items'
import type {Hover} from './scene'
import type {UI} from './layout'

/** Queue acceptance alone is not a result. A new tick must have consumed the input. */
export function processedInput(before:Frame,current:Frame,seq:number){
  return current.t>before.t&&current.seq>=seq
}

export type Modifiers={ctrlKey:boolean;altKey:boolean;shiftKey:boolean}
type Local={k:'info'|'warning'|'recall'|'salvage'|'commit'|'cancelPlan';key?:string}
type Mode='work'|'rescue'|'repeat'|'attack'|'drag'
type Action=Point|Extract<Input,{k:'attack'|'walkTo'}>|Local
export type Choice={label:string;action:Action;mode?:Mode}
export type Choices={left?:Choice;right?:Choice}
const local=(label:string,k:Local['k'],key?:string):Choice=>({label,action:{k,key}})
const same=(a?:Choice,b?:Choice)=>!!a&&!!b&&a.action.k===b.action.k&&
  (a.action.k!=='point'||b.action.k!=='point'||a.action.verb===b.action.verb)
const pair=(left?:Choice,right?:Choice):Choices=>({left,right:same(left,right)?undefined:right})
const carried=(item:Stack)=>C.items[item.id].name+(item.n>1?' ×'+item.n:'')
export function pick(f:Frame,p:Position,hit:Hover|undefined,mods:Modifiers,validGround:boolean,validSite:boolean):Choices{
  const h=f.me,item=h.pack.cursor,tool=h.pack.gear.mainHand
  const weapon=!!tool?.uses&&(tool.id==='spear'||tool.id==='hammer')
  const id=hit?.id||'',n=hit?.kind==='resource'?f.resources.find(q=>q.key===id):undefined
  const actor=hit?.kind==='actor'?f.actors.find(q=>q.id===id):undefined
  const station=hit?.kind==='station'?f.stations.find(q=>q.key===id):undefined
  const point=(label:string,verb:PointVerb,mode?:Mode,key=id,idx?:number):Choice=>
    ({label,mode,action:{k:'point',verb,key,idx,...(item?{uid:item.uid}:{})}})
  const inspect=hit&&local('查看 '+hit.name,'info',hit.name+(hit.sub?' · '+hit.sub:''))
  const recall=local('收回','recall')
  if(f.preview)return pair(local(validSite?'放置 '+C.items[f.preview.id].name:'此处不可放置','commit'),local('收起预览','cancelPlan'))
  if(item){
    if(hit?.kind==='self'){
      if(wearSlot(item.id))return pair(point('装备 '+carried(item),'equip'),recall)
      if(canEat(item,f.t))return pair(point('吃 '+carried(item),'eat','repeat'),recall)
      if(item.id==='bandage')return pair(point('包扎 '+carried(item),'heal','repeat'),recall)
    }
    if(actor&&!actor.down&&!f.solo)return pair(point('交给 '+actor.name,'give','repeat'),recall)
    if(id==='lamp'&&item.id==='bundle'&&!item.wet)return pair(point('添柴 1 捆','fuel','repeat'),recall)
    if(id==='camp'||station?.kind==='pot'||station?.kind==='locker'||station?.kind==='cooler')return pair(point('存入 1 件','stow','repeat'),recall)
    if(station?.kind==='rack'&&item.id==='bundle'&&item.wet)return pair(point('挂湿柴','hang','repeat'),recall)
    if(n?.planted===false&&item.id==='twig')return pair(point('补栽树根','sow'),recall)
    if(hit||!validGround)return pair(undefined,recall)
    const ground=(verb:'drop'|'put',label:string):Choice=>({label,action:{k:'point',verb,key:'',uid:item.uid,x:p.x,z:p.z,one:mods.ctrlKey}})
    const torch=item.id==='tinder'&&item.fuel
    const deploy=()=>clearForTorch(p,f.stations,f.drops)?ground('put','插火把'):local('此处不能插火把','warning','请移开一点，避开设施或其他火把。')
    return pair(ground('drop','放下 '+(mods.ctrlKey?1:item.n)+' 件'),torch?deploy():recall)
  }
  if(!hit){
    if(mods.ctrlKey)return pair(weapon?{label:'向这里挥击',action:{k:'attack',x:p.x-h.x,z:p.z-h.z}}:
      local('需要潮叉或碎岩锤','warning','攻击需要装备潮叉或碎岩锤。'))
    return pair({label:'走到这里',mode:'drag',action:{k:'walkTo',x:p.x,z:p.z}})
  }
  const beast=hit.kind==='threat'&&f.threats.some(q=>q.key===id&&q.active&&q.hp>0)
  const legal=beast||actor&&actor.side!==h.side&&!actor.surrendered&&!actor.down
  const attack=weapon?point('攻击 '+hit.name,'attack','attack'):local('先装备武器','warning','攻击需要装备潮叉或碎岩锤。')
  let left:Choice|undefined,right:Choice|undefined
  if(actor){
    if(actor.down)left=point('按住施救','rescue','rescue')
    else if(actor.hostile&&legal)left=attack
    else right=left=point('交谈 '+actor.name,'talk')
  }else if(beast)left=attack
  else if(n){
    if(n.count){
      if(n.item==='brush'&&(tool?.id!=='hatchet'||!tool.uses))left=local('先装备片石斧','warning','先在行囊装备片石斧。')
      else if(n.item==='water'&&(tool?.id!=='bucket'||tool.water))left=local('需要空木桶','warning','先拿上空木桶。')
      else left=point(n.item==='brush'?'砍树':n.item==='water'?'打水':'采集 '+C.items[n.item].name,'pluck','work',id,hit.stem)
    }else if(n.planted===false)left=point('补栽树根','sow')
    else if(n.item==='brush'&&n.planted===undefined)right=point('挖树桩','dig','work')
  }else if(hit.kind==='resource'){
    const d=f.drops.find(q=>q.key===id)
    if(d)left=point('拾取 '+carried(d.stack),'take')
  }else if(id==='rope'&&f.ropeHits)left=point('修补绳桥','repair')
  else if(id==='camp'||id==='lamp'||station&&station.kind!=='pillar'){
    left=point('查看 '+hit.name,'use')
    if(station?.kind==='pot'&&tool?.water)right=point('倒入淡水','water')
    const dried=station?.dry?.findIndex(t=>t<=0)
    if(dried!==undefined&&dried>=0)right=point('取回干柴','collect',undefined,id,dried)
    if(station?.kind==='beacon'&&!station.fixed)right=point('修复副灯','repair')
    if(station?.built===h.side&&tool?.id==='hammer')right=local('拆除…','salvage',id)
  }
  if(mods.altKey)left=inspect
  else if(mods.ctrlKey&&legal)left=attack
  return pair(left??inspect,right)
}

export const cursorCanUseSelf=(f:Frame)=>{
  const item=f.me.pack.cursor
  return !!item&&(!!wearSlot(item.id)||item.id==='bandage'||canEat(item,f.t))
}
export const stillBusy=(f:Frame)=>!!f.me.action||(f.me.busyUntil??f.me.recovery)>f.t
export class HeldPointer {
  drag=false
  next=0
  refreshed:number
  constructor(readonly id:number,readonly button:number,readonly choice:Choice,readonly down:number,private readonly tick:number){
    this.refreshed=down
    this.next=down+controls.repeat
  }
  /** Drags and conventional repeat are distinct from harvesting. No catch-up queue after a long stall. */
  poll(now:number,f:Frame,p:Position,candidate?:Choice):Input|'end'|undefined{
    const mode=this.choice.mode,a=this.choice.action
    if(mode==='work'||mode==='rescue'||!mode)return
    if(mode==='drag'){
      if(now-this.down<=controls.hold)return
      this.drag=true
      if(stillBusy(f))return
      const moving=dist2(p,f.me)>controls.dragRadius**2
      return {k:'move',x:moving?p.x-f.me.x:0,z:moving?p.z-f.me.z:0,sprint:false}
    }
    if(a.k!=='point')return 'end'
    if(mode==='repeat'){
      const b=candidate?.action
      if(now-this.refreshed>=controls.expiry||b?.k!=='point'||b.verb!==a.verb||b.key!==a.key||b.uid!==a.uid)return 'end'
      if(now-this.down<=controls.hold)return
    }
    // Hit and miss both renew a hold. A timed-out chase cannot restart on its next frame.
    if(mode==='attack'&&f.t-Math.max(this.tick,f.me.contact??0)>=controls.chase*HZ)return 'end'
    if(f.pursuit||stillBusy(f)||now<this.next)return
    if(mode==='attack'){
      if(f.t<Math.max(f.me.recovery,f.me.freeAt??0))return
      if(!f.threats.some(q=>q.key===a.key&&q.active&&q.hp>0)&&!f.actors.some(q=>q.id===a.key&&q.hostile&&!q.down&&!q.surrendered))return 'end'
    }
    this.next=now+controls.repeat;this.refreshed=now
    return a
  }
}

const tileCode=/^(pocket|bag|gear|self|box|overflow):(.+)$/
export function tileAt(f:Frame,ui:UI,code:string,mods:Modifiers,button:number,digit=false){
  const match=tileCode.exec(code)
  if(!match)return
  const area=(match[1]==='pocket'?'bag':match[1]) as TileAction['area']
  const slot=area==='gear'?match[2] as Slot:undefined
  const idx=slot?0:Number(match[2]),gear=slots.includes(slot!)
  if(!Number.isInteger(idx)||idx<0||area==='gear'&&!gear||area==='box'&&ui.screen!=='box')return
  const p=f.me.pack,b=ui.screen==='box'?f.boxes.find(q=>q.id===ui.site):undefined
  const cell=area==='box'?b?.bag[idx]:area==='overflow'?p.gear.body?.contents?.[idx]:slot?p.gear[slot]:area==='bag'?p.bag[idx]:null
  const op:TileAction['op']=button===2||digit?mods.shiftKey?'drop':'use':mods.shiftKey&&!gear?'trade':'move'
  const data:TileAction={k:'tile',area,op,idx,slot,selfRev:p.rev,uid:cell?.uid,ctrl:mods.ctrlKey,
    key:b?.id,rev:b?.rev,cursor:p.cursor?.uid}
  const n=area==='self'?(idx===DRY_CARGO?p.dry:p.wet):cell?.n??0
  const title=cell?C.items[cell.id].name:area==='self'?(idx===DRY_CARGO?'干柴':'湿柴'):'空格'
  const detail=cell?C.items[cell.id].detail:''
  return {data,n,title,detail,inspect:!digit&&button===0&&mods.altKey}
}
export const spot=(f:Frame,p:Position)=>{
  if(!f.preview)return
  const site=snap(f.preview.id,p)
  return {...site,valid:f.preview.sites.some(q=>q.x===site.x&&q.z===site.z),id:f.preview.id}
}
