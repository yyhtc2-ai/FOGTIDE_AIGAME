import type {Felling} from './index'
import {strokes,contactFrame,atFrame} from './motion'

export const treeBlows=(job:Span)=>strokes('fell',job).count
export const fallTicks=15
type Span=Pick<Felling,'start'|'end'>
export const treeContact=(job:Span,i:number)=>job.start+atFrame(contactFrame('fell',job,i))
export function treeMotion(job:Span,t:number){
  const count=treeBlows(job)
  let hits=0,last=-Infinity
  while(hits<count&&treeContact(job,hits)<=t)last=treeContact(job,hits++)
  const i=Math.max(0,hits-1)
  const mid=treeContact(job,i)
  const end=hits<count?treeContact(job,hits):job.end
  // Hit pose 4 holds for the impulse. Each interval passes through settle → rise → downswing.
  const frame=!hits?Math.min(3,Math.floor(4*Math.max(0,t-job.start)/Math.max(1,mid-job.start))):
    hits===count?4+Math.min(3,Math.floor(4*(t-mid)/Math.max(1,end-mid))):
    (4+Math.min(7,Math.floor(8*(t-mid)/Math.max(1,end-mid))))%8
  return {frame,hits,age:t-last}
}
/** Bark springs back first. Small delayed motion at the crown comes from bending about the roots. */
export function recoil(age:number,hits:number,reduced=false){
  if(age<0||age>=11)return 0
  const impulse=Math.sin((age+.45)*.75)*Math.exp(-age*.27)*(1-age/11)
  return impulse*(.101+Math.min(6,hits)*.013)*(reduced?.23:1)
}
export function fallMotion(age:number,reduced=false){
  const u=Math.max(0,Math.min(1,age/fallTicks))
  const k=Math.min(1,u/.73)
  const bounce=u<.73?0:Math.sin((u-.73)/.27*Math.PI)*.044
  const fade=Math.max(0,Math.min(1,(u-.73)/.27))
  return {angle:reduced?.07*u:1.49*(k*.18+k*k*.82)-bounce,opacity:reduced?1-u:1-fade*fade*(3-2*fade)}
}
