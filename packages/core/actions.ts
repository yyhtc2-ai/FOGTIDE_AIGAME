import {HZ,dist2,type Human,type Job,type Position,type Verb} from '../contracts'
import {FPS,immediate,type ActionEvent,type Effect,type Clip,type Ground,atFrame,toFrame,footFrame,instanceOf,
  timing,isStroke,strokes,contactFrame,jobClip} from '../contracts/motion'
import type {Session} from './world'
import {Tile} from './terrain'
import {treeStem} from './forest'

export function surface(tile:Tile):Ground{
  switch(tile){
    case Tile.Ford:case Tile.Sea:return 'wet'
    case Tile.Crossing:return 'boards'
    case Tile.Shale:case Tile.Rock:case Tile.Gallery:return 'stone'
    case Tile.Meadow:case Tile.Moor:case Tile.PineFloor:return 'grass'
    default:return 'step'
  }
}
type Payload=Pick<ActionEvent,'kind'>&Partial<Pick<ActionEvent,'cue'|'level'|'variant'|'result'|'loop'>>
/** Short-lived delivery log, independent of the save, viewport and renderer clocks.
 * Only the active job's cursor is persisted. It is never inferred from a rendered pose. */
export class Activity{
  seq=0
  private serial=0
  private recent:ActionEvent[]=[]
  private releases:{at:number;actor:Human;job:Job;frame:number;result:string}[]=[]
  gates(h:Human,j:Job,busy:number,move:number,ready:number){
    const q=timing.attack
    const later=(tick:number,frame:number,result:string)=>this.releases.push({at:j.start+tick,actor:h,job:j,frame,result})
    later(busy,Math.max(q.busy,toFrame(busy)),'可交互')
    later(move,Math.max(q.move,toFrame(move)),'可移动')
    later(ready,toFrame(ready),'可再攻')
  }
  release(s:Session){
    if(!this.releases.length)return
    this.releases=this.releases.filter(q=>{
      if(q.actor.dead||q.actor.down!==null||q.actor.hit>q.job.start)return false
      if(q.at>s.t)return true
      this.emit(s,q.actor,q.job,'strike',q.frame,{kind:'unlock',result:q.result})
      return false
    })
  }
  private gestures=new Map<string,{clip:Clip;started:number;stops:number;released?:number}>()
  gesture(s:Session,h:Human){
    const a=this.gestures.get(h.id)
    return a&&a.stops>=s.t&&!h.action&&!h.moving&&h.down===null?a:undefined
  }
  immediate(s:Session,h:Human,verb:Verb,target:string){
    if(!(verb in immediate))return
    const [clip,cue]=immediate[verb as keyof typeof immediate]
    this.gestures.set(h.id,{clip,started:s.t,stops:s.t+atFrame(timing.take.end)})
    const instant:Job={kind:'take',start:s.t,end:s.t,target,p:h,before:h.pack.rev,instance:h.id+'/'+s.t+'/'+(++this.serial)}
    this.emit(s,h,instant,clip,0,{kind:'attempt',cue,result:'完成'})
  }
  private emit(s:Session,h:Human,j:Job|undefined,clip:Clip,frame:number,data:Payload,p:Position=h){
    if(h!==s.player&&!s.revealed(p))return
    const target=j?.locked??j?.target??''
    this.recent.push({no:++this.seq,at:s.t,actor:h.id,instance:j?instanceOf(h,j):h.id+'/'+clip+'/'+(h.gait?.start??s.t),
      clip,target,frame,x:p.x,z:p.z,...data})
    if(this.recent.length>384)this.recent.splice(0,96)
  }
  snapshot(s:Session){
    const cutoff=s.t-120
    while(this.recent[0]?.at<cutoff)this.recent.shift()
    return this.recent.filter(e=>e.actor===s.player.id||dist2(s.player,e)<100)
  }
  hurt(s:Session,h:Human){
    this.gestures.delete(h.id)
    this.emit(s,h,undefined,'hurt',0,{kind:'enter',cue:'hurt'})
  }
  movement(s:Session,h:Human){
    if(h.moving||h.action)this.gestures.delete(h.id)
    if(Math.abs(h.facing.x)>.001)h.look=h.facing.x>0?1:-1
    if(!h.moving||h.down!==null||h.action){
      if(h.gait)delete h.gait
      return
    }
    if(!h.gait||h.gait.run!==h.running)h.gait={start:s.t,run:h.running,steps:0}
    const g=h.gait,clip=g.run?'run':'walk'
    const now=toFrame(s.t-g.start)
    while(footFrame(g.run,g.steps)<=now){
      const frame=footFrame(g.run,g.steps),variant=g.steps++,level=(g.run?1:.76)*(variant>4?.6:1)
      const tile=s.land.get(h.x,h.z)
      const cue=s.land.extra.has(s.land.index(h.x,h.z))?'boards':surface(tile)
      this.emit(s,h,undefined,clip,frame,{kind:'sound',cue,level,variant})
      if(h.pack.gear.mainHand||h.pack.gear.back||h.pack.gear.offHand)
        this.emit(s,h,undefined,clip,frame,{kind:'sound',cue:'kit',variant,level:level*.36})
    }
  }
  begin(s:Session,h:Human,j:Job){
    if(j.instance)return
    this.gestures.delete(h.id)
    j.instance=h.id+'/'+j.start+'/'+(++this.serial)
    const clip=jobClip(j)
    const cue:Effect|undefined=clip==='strike'?(j.item==='hammer'?'sweep':'strike'):
      clip==='craft'?'craft':clip==='eat'||clip==='meal'?'eat':
      clip==='heal'||clip==='rescue'?'wrap':clip==='repair'?'repair':undefined
    this.emit(s,h,j,clip,0,{kind:'enter',cue,loop:cue==='craft'||cue==='eat'||cue==='wrap'||cue==='repair'})
    j.frame=-1
  }
  /** Called after input cancellation and damage, before the transactional commit. */
  tick(s:Session,h:Human,j:Job,invalid=''){
    this.begin(s,h,j)
    const clip=jobClip(j),old=j.frame??-1,now=toFrame(s.t-j.start)
    if(now<=old)return
    const crossed=(f:number)=>old<f&&f<=now
    if(isStroke(clip)){
      const q=strokes(clip,j)
      const n=s.nodes.get(j.target),root=n?treeStem(n,j.stem??0):h
      const cue=clip==='fell'?'chop':clip
      for(let i=j.blows??0;i<q.count;i++){
        const f=contactFrame(clip,j,i),enter=f-q.contact
        if(enter>now)break
        if(crossed(enter)){
          if(i)this.emit(s,h,j,clip,enter,{kind:'repeat',result:'继续'})
          if(clip==='fell')this.emit(s,h,j,clip,enter,{kind:'sound',cue:'axe',variant:i})
        }
        if(crossed(f)){
          j.blows=i+1
          if(i<q.count-1)this.emit(s,h,j,clip,f,{kind:'attempt',result:invalid||'接触'},root)
          // A glancing pick sounds even on a failed mining attempt. No false bark hit.
          if(!invalid||clip==='mine')this.emit(s,h,j,clip,f,{kind:'sound',cue,variant:i},root)
          if(!invalid&&clip==='fell')this.emit(s,h,j,clip,f,{kind:'sound',cue:'needles',variant:i},root)
          if(invalid||h.action!==j){j.frame=now;return}
        }
        if(f>now)break
      }
      const last=(j.blows??0)-1
      if(last>=0){
        const unlock=contactFrame(clip,j,last)-q.contact+q.unlock
        if(crossed(unlock))this.emit(s,h,j,clip,unlock,{kind:'unlock',result:'允许续作'})
      }
    }else if(clip==='harvest'&&j.item!=='water'&&!invalid){
      const pluck=Math.max(timing.work.pre,Math.floor(toFrame(j.end-j.start)/2))
      if(crossed(pluck))this.emit(s,h,j,clip,pluck,{kind:'sound',cue:'pluck'})
    }
    j.frame=now
  }
  end(s:Session,h:Human,j:Job,result:string,success=false,cue?:Effect){
    this.begin(s,h,j)
    const clip=jobClip(j),frame=s.t===j.end&&isStroke(clip)?strokes(clip,j).last:
      j.kind==='strike'&&s.t>=j.end?Math.round((s.t-j.start)*FPS/HZ):toFrame(s.t-j.start)
    const n=s.nodes.get(j.target),root=n?treeStem(n,j.stem??0):h
    // A successful last stroke has a contact pose and follow-through after the job is released.
    // This visual tail cannot spend, play sounds, reserve the object or block a new input.
    if(success&&isStroke(clip))this.gestures.set(h.id,{clip,started:j.start,released:s.t,stops:s.t+7})
    if(success&&clip==='take')this.gestures.set(h.id,{clip,started:j.start,released:s.t,stops:j.start+atFrame(timing.take.end)})
    const final=cue??(clip==='take'?'pickup':clip==='unload'||clip==='carry'?'unload':
      clip==='harvest'&&j.item==='water'?'fill':clip==='mine'&&n&&!n.count?'breakRock':
      clip==='fell'?'timber':clip==='craft'?'pickup':undefined)
    if(success||s.t>=j.end)this.emit(s,h,j,clip,frame,{kind:'attempt',result,cue:success?final:undefined},root)
    this.emit(s,h,j,clip,frame,{kind:'exit',result})
  }
}
