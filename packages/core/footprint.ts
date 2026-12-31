import {at,type Aim,type Position} from '../contracts'
import {clearLine} from './combat'
import type {Session} from './world'

// Only the visual outline is sampled; the simulation still tests the exact shape at contact.
// An Aim is immutable while locked. Avoid raycasting every render tick for the same swing.
const memo=new WeakMap<Aim,{closed:boolean; result:Aim}>()
export function footprint(s:Session,a:Aim,ford=false,tied=false,duration=0):Aim{
  const cached=memo.get(a)
  if(cached&&cached.closed===s.clock.closed)return cached.result
  const from=a.p,d=a.d
  const outline:Position[]=[]
  let clipped=false
  const vertex=(x:number,z:number)=>{
    const end=at(from.x+d.x*x-d.z*z,from.z+d.z*x+d.x*z)
    if(clearLine(s,from,end,ford)){
      outline.push(at(x,z));return
    }
    clipped=true
    // Search the first occluder to within one screen pixel at 1080p.
    let lo=0,hi=1
    for(let i=0;i<10;i++){
      const m=(lo+hi)*.5
      if(clearLine(s,from,at(from.x+(end.x-from.x)*m,from.z+(end.z-from.z)*m),ford))lo=m
      else hi=m
    }
    outline.push(at(x*lo,z*lo))
  }
  const line=(x:number,z:number,u:number,v:number)=>{
    const n=Math.ceil(Math.hypot(x-u,z-v)*20)||1
    for(let i=0;i<n;i++)vertex(x+(u-x)*i/n,z+(v-z)*i/n)
  }
  if(a.shape==='直道'){
    const w=a.width*.5
    line(0,-w,a.range,-w);line(a.range,-w,a.range,w);line(a.range,w,0,w)
    vertex(0,w);vertex(0,0)
  }else{
    const circle=a.shape==='圆形'
    if(!circle)vertex(0,0)
    const half=circle?Math.PI:a.angle*Math.PI/360
    const n=Math.max(32,Math.ceil(2*half*a.range*20))
    for(let i=0;i<=n;i++){
      const angle=half*(2*i/n-1)
      vertex(Math.cos(angle)*a.range,Math.sin(angle)*a.range)
    }
  }
  const result={...a,tied,duration,outline:clipped?outline:undefined}
  memo.set(a,{closed:s.clock.closed,result})
  return result
}
