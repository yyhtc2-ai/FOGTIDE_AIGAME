import {brush} from '../../apps/view/papers'
import {paint,poses} from '../../apps/view/rig'
import {db,fitCanvas} from './base'
export const sides={S:'正面',E:'向右',N:'背面',W:'向左'}
export const outfits={auto:'实录装备',none:'空手',hatchet:'片石斧',spear:'潮叉',hammer:'碎岩锤',bucket:'满水桶',tinder:'举火',lantern:'腰灯',dry:'干柴',wet:'湿柴',base:'无穿戴'}
export const poseName={idle:'待机',walk:'行走',run:'奔跑',work:'作业',carry:'负重',strike:'攻击',down:'倒地'}
export const poseText=r=>`${poseName[r.pose]}  ${r.i+1} / ${poses[r.pose]}`
export const signature=r=>[r.pose,r.i,r.face,r.task,r.gear.mainHand,r.gear.offHand,r.gear.waist,r.lit,r.oil,r.wood,r.full,r.wet].join('|')
function actor(r,look){
  const a={base:'keeper',id:'keeper',gear:r.gear,pose:r.task,oil:r.oil,torch:r.lit,carries:r.wood,wet:r.wet,full:r.full}
  if(look!=='auto'){
    a.gear={head:'brim',body:'coat',back:'frame'}
    a.oil=a.torch=a.full=a.wet=false
    a.carries=0
    if(look==='base')a.gear={}
    else if(look==='lantern'){a.gear.waist='lantern';a.oil=true}
    else if(look==='tinder'){a.gear.offHand='tinder';a.torch=true}
    else if(look==='dry'||look==='wet'){a.carries=3;a.wet=look==='wet'}
    else if(look!=='none'){a.gear.mainHand=look;a.full=look==='bucket'}
  }
  return a
}
const cache=new Map()
function sprite(r,side,look='auto'){
  const k=signature(r)+side+look
  let p=cache.get(k)
  if(!p){
    p=paint(actor(r,look),side,r.pose,r.i)
    if(cache.size>=42)cache.delete(cache.keys().next().value)
  }else cache.delete(k)
  cache.set(k,p)
  return p
}
function draw(g,r,side,look,cx,cy,s,dark){
  g.save()
  g.translate(cx,cy)
  g.imageSmoothingEnabled=true
  g.imageSmoothingQuality='high'
  g.fillStyle=dark?'#060c0b80':'#4a2a1d45'
  g.beginPath()
  g.ellipse(0,s*.36,s*(r.pose==='down'?.27:.21),s*.042,0,0,2*Math.PI)
  g.fill()
  g.drawImage(sprite(r,side,look),-s/2,-s/2,s,s)
  g.restore()
}
export function thumb(c,frame,side,look='auto',width=96,height=96){
  c.width=width;c.height=height
  draw(c.getContext('2d'),frame,side,look,width*.5,height*.5,Math.min(width,height)*1.03)
}
// The same local overlays as scene.ts. The ability is always the recorded one even if the preview prop changes.
function combat(g,frame,side,cx,cy,s,feedback){
  const r=s/1.87,age=feedback.step-(frame.contact??-100),foot=cy+(166/192-.5)*s
  const {disc}=brush(g)
  if(age>=0&&age<4){
    const radius=r*(feedback.weapon==='spear'?1.47:.92)
    g.save()
    g.translate(cx,foot-r*.72)
    g.rotate(({E:0,S:.5,W:1,N:-.5})[side]*Math.PI)
    g.strokeStyle=frame.hit?'#ffcf76':'#e4f5eb8c';g.lineWidth=r*.06
    g.beginPath();g.arc(0,0,radius,-.69,.69);g.stroke()
    if(frame.hit&&age<1.35){
      g.save();g.translate(radius,0);g.scale(r,r)
      brush(g).path('M-.24 0L-.07-.06L0-.21L.06-.07L.24-.03L.07.05L.03.21L-.06.08Z','#ffd375',.062,'#512f26')
      g.restore()
    }
    if(frame.hit)for(let j=0;j<6;j++)disc(r*(1+Math.cos(j)*.1*age),r*Math.sin(j)*.13*age,r*.045,r*.045,'#ffdd94')
    g.restore()
  }
  if(frame.injury>=0&&frame.injury+4>feedback.step)disc(cx,foot-r*.89,r*.44,r*.51,'#ff992957')
}
export function stage(c,r,side,look,quad,dark,feedback){
  const v=fitCanvas(c,2)
  if(!v)return
  const {g,w,h}=v
  if(!quad){
    const long=feedback?.weapon==='spear',attack=feedback&&db.weapons[feedback.weapon]
    const vertical=side==='N'||side==='S'
    const s=Math.min(w*.99,h*.91,attack?(vertical?h:w)*(long?.49:.685):Infinity,long&&!vertical?h*.76:Infinity)
    const cy=h*(vertical&&attack?.51:.49)
    draw(g,r,side,look,w/2,cy,s,dark)
    if(feedback)combat(g,r,side,w/2,cy,s,feedback)
    return
  }
  const cols=w/h>2.4?4:2
  const cw=w/cols,ch=h/(4/cols)
  for(const [j,d] of ['S','E','N','W'].entries()){
    const x=(.5+j%cols)*cw,y=(.5+Math.floor(j/cols))*ch
    draw(g,r,d,look,x,y-ch*.024,Math.min(cw*.98,ch*.93),dark)
    g.fillStyle='#133b3cea'
    g.beginPath()
    g.roundRect(x-20,y+ch*.5-23,40,18,7)
    g.fill()
    g.fillStyle='#fff9eb'
    g.font='500 11px "Microsoft YaHei",sans-serif'
    g.textAlign='center'
    g.fillText(sides[d],x,y+ch*.5-10)
  }
}
export function cover(c,m){
  const f=db.traces[m.id].frames[m.at]
  thumb(c,f,m.face)
}
// Prefer the first full cycle of the authored pose family. Keep changes of props visible on idle actions.
export function keysFor(m,t){
  const f=t.frames
  const ids=f.map((r,i)=>i).filter(i=>!i||signature(f[i])!==signature(f[i-1]))
  let result=[]
  if(['chop','break','pick','craft','repair','salvage','bucket','rescue','unload'].includes(m.id))
    result=ids.filter(i=>f[i].pose==='work').slice(0,6)
  else if(['walk','run','carry','idle','rise','down'].includes(m.id))
    result=ids.filter(i=>f[i].pose===f[m.at].pose).slice(0,poses[f[m.at].pose])
  else if(db.weapons[m.id]) result=ids.filter(i=>f[i].pose==='strike')
  else if(m.id==='dash') result=[0,1,2,3,4,5]
  else if(m.id==='turn') result=[0,6,12,13,19,25,32,33]
  else result=[...new Set([0,...m.marks.map(p=>p[0]),f.length-1])].sort((a,b)=>a-b)
  return result
}
