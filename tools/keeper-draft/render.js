import {paint} from '../../apps/view/rig'
import {fitCanvas} from '../keeper-review/base'
import {pen} from './ink'
import {perform} from './scene'

import {frame} from './framing'

const archiveCache=new Map()
function original(k,t,s){
  const r=t.frames[Math.min(t.frames.length-1,Math.floor(s+.00001))]
  const item={base:'keeper',id:'keeper',gear:r.gear,pose:r.task,oil:r.oil,torch:r.lit,carries:r.wood,wet:r.wet,full:r.full}
  const key=JSON.stringify([item,r.pose,r.i])
  let sprite=archiveCache.get(key)
  if(!sprite){
    sprite=paint(item,'E',r.pose,r.i)
    if(archiveCache.size>=14)archiveCache.delete(archiveCache.keys().next().value)
    archiveCache.set(key,sprite)
  }
  k.disc(0,1,37,6,'#321e2040')
  k.g.drawImage(sprite,-96,-166,192,192)
}
export function viewBox(k,id,t,s,opts,x,w,h,originalView=false){
  const {left,right,top,bottom}=frame(id)
  const scale=Math.min(w/(right-left),h/(top+bottom))
  const facing=opts.side==='W'?-1:1
  const center=x+w/2-(left+right)*scale*facing/2
  const foot=h*.5+(top-bottom)*scale*.5
  k.put(center,foot,0,()=>{
    if(originalView)original(k,t,s)
    else perform(k,id,s,opts)
  },scale*facing,scale)
}
export function stage(canvas,id,trace,s,opts){
  const target=fitCanvas(canvas,1.5)
  if(!target)return
  const {g,w,h}=target,k=pen(g)
  g.imageSmoothingQuality='high'
  if(opts.view==='both'){
    for(let i=0;i<2;i++){
      g.save();g.beginPath();g.rect(i*w/2,0,w/2,h);g.clip()
      viewBox(k,id,trace,s,opts,i*w/2,w/2,h,i===0)
      g.restore()
    }
    k.line([[w/2,0],[w/2,h]],'#fff8d287',2)
  }else viewBox(k,id,trace,s,opts,0,w,h,opts.view==='original')
}
export function thumb(canvas,id,trace,s,opts={},small=false){
  canvas.width=small?115:224;canvas.height=small?115:148
  const g=canvas.getContext('2d'),k=pen(g)
  if(small){
    const {left,right,top}=frame(id)
    const span=Math.max(top+12,right-left-12),scale=115/span
    k.put(57.5-(left+right)*.5*scale,57.5+(top-22)*.5*scale,0,()=>perform(k,id,s,{fx:false,miss:true}),scale)
  }else viewBox(k,id,trace,s,{side:'E',fx:false,...opts},0,canvas.width,canvas.height,opts.view==='original')
}
