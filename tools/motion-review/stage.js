import {paint} from '../../apps/view/rig'
import {drawTree,fellingActor} from '../../apps/view/forest'
import {tossMotion} from '../../packages/contracts/motion'
import {SCALE_Z} from '../../packages/contracts'
import {hash32} from '../../packages/core/terrain'

const tau=Math.PI*2
const clamp=(x,a=0,b=1)=>Math.min(b,Math.max(a,x))
export async function art(cards){
  const entries=await Promise.all(Object.entries(cards).map(async([k,url])=>{
    const im=new Image();im.src=url;await im.decode()
    return [k,im]
  }))
  const all=Object.fromEntries(entries)
  return {get:k=>all[k],season:k=>all[k]}
}
export function size(canvas){
  const dpr=Math.max(1.25,Math.min(2.5,devicePixelRatio))
  const W=canvas.clientWidth,H=canvas.clientHeight
  const w=Math.round(W*dpr),h=Math.round(H*dpr)
  if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}
  const g=canvas.getContext('2d')
  g.setTransform(dpr,0,0,dpr,0,0)
  g.imageSmoothingQuality='high'
  return [g,W,H]
}
const oval=(g,x,y,w,h,color)=>{
  g.fillStyle=color;g.beginPath();g.ellipse(x,y,w,h,0,0,tau);g.fill()
}
function sprite(g,p,x,y,w,foot=.93,flip=false,alpha=1,angle=0,anchor=.5,h=w*p.height/p.width){
  g.save()
  g.translate(x,y);g.rotate(angle);g.scale(flip?-1:1,1)
  g.globalAlpha*=alpha
  g.drawImage(p,-w*anchor,-h*foot,w,h)
  g.restore()
}
const skies=new Map()
function backdrop(g,W,H,kit,night){
  const key=[W,H,g.canvas.width,night].join()
  if(skies.has(key)){g.drawImage(skies.get(key),0,0,W,H);return}
  const canvas=document.createElement('canvas')
  canvas.width=g.canvas.width;canvas.height=g.canvas.height
  const b=canvas.getContext('2d');b.setTransform(g.getTransform())
  let seed=437821
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
  const col=night?['#1f4140','#5b8076','#a39060']:['#a6c3b7','#f9ecc9','#debe80']
  const grad=b.createLinearGradient(0,0,0,H)
  grad.addColorStop(0,col[0]);grad.addColorStop(.52,col[1]);grad.addColorStop(1,col[2])
  b.fillStyle=grad;b.fillRect(0,0,W,H)
  const sx=.734*W,sy=H*.237
  const halo=b.createRadialGradient(sx,sy,0,sx,sy,H*.4)
  halo.addColorStop(0,night?'#e0e6b951':'#ffe4a2da');halo.addColorStop(1,'#fff1d500')
  b.fillStyle=halo;b.fillRect(0,0,W,H)
  oval(b,sx,sy,H*.087,H*.087,night?'#faf4db':'#fff8d5')
  for(let i=0;i<26;i++){
    const x=rand()*W,y=rand()*.39*H,w=W*(rand()*.081+.03)
    oval(b,x,y,w,H*(rand()*.003+.0013),night?'#ede7c008':'#fffbdd42')
  }
  for(let i=0;i<4;i++){
    const x=.26*W+(i-1.5)*H*.061,y=H*(.159+.026*Math.sin(i*4))
    b.strokeStyle='#4c5a4eae';b.lineWidth=1.45
    b.beginPath();b.moveTo(x-6,y-3);b.quadraticCurveTo(x-2,y-4,x,y);b.quadraticCurveTo(x+3,y-5,x+7,y-5);b.stroke()
  }
  for(let n=0;n<4;n++){
    const base=H*(.37+n*.075)
    const ridge=x=>base+H*(Math.sin(6.4*x/W+n*5)*.046+Math.sin(x/W*13+n*2.4)*.043+Math.cos(x/W*25.3+n)*.017)
    b.beginPath();b.moveTo(0,H)
    for(let x=0;x<=W+5;x+=5)b.lineTo(x,ridge(x)+rand()*3)
    b.lineTo(W,H);b.closePath()
    b.fillStyle=['#7a999044','#60847842','#496d6154','#375e5652'][n];b.fill()
    for(let i=0;i<16+n*7;i++){
      const x=rand()*W,h=H*(rand()*.096+.036)*(1+n*.32)
      sprite(b,kit.get(i%4===0?'windPine':'cedar'),x,ridge(x)+h*.56,h*.88,.93,rand()>.5,.028+n*.024)
    }
  }
  const mist=b.createLinearGradient(0,.39*H,0,.705*H)
  mist.addColorStop(0,'#fdf6d400');mist.addColorStop(1,night?'#63735180':'#e6e7bdcd')
  b.fillStyle=mist;b.fillRect(0,.39*H,W,.31*H)
  for(const [x,y,w,flip] of [[.04,.68,.57,1],[.965,.68,.49,0],[.18,.62,.234,0],[.925,.675,.26,1]])
    sprite(b,kit.get(w>.3?'windPine':'pine'),W*x,H*y,H*w,.94,!!flip,w>.3?.31:.18)
  // The ground layers stay fixed while poses change. A printed contour edge and
  // a few grasses establish the foot plane even when the review is paused.
  const land=b.createLinearGradient(0,H*.64,0,H)
  land.addColorStop(0,night?'#566751':'#abb06f')
  land.addColorStop(.53,night?'#a68c57':'#dfc186')
  land.addColorStop(1,night?'#4b614a':'#94985d')
  b.fillStyle=land
  b.beginPath();b.moveTo(0,H*.59);b.quadraticCurveTo(.55*W,H*.765,W,H*.595);b.lineTo(W,H);b.lineTo(0,H);b.fill()
  for(let i=0;i<365;i++){
    const x=rand()*W,y=H*(.677+rand()*.36)
    const r=1+rand()*16
    oval(b,x,y,r,r*.12,i%2?'#7951281c':'#ffedad3b')
  }
  oval(b,W*.5,H*.795,W*.42,H*.082,'#fff1b130')
  for(let i=0;i<84;i++){
    const x=rand()*W,y=(.64+rand()*.4)*H
    if(Math.abs(x/W-.5)<.28&&y/H<.91)continue
    b.beginPath();b.moveTo(x-6,y-1);b.lineTo(x-3,y-6);b.lineTo(x,y);b.lineTo(x+6,y-9);b.lineTo(x+3,y)
    b.fillStyle=i%3?'#4259384f':'#f6db8c94';b.fill()
  }
  for(const [x,y,w,k] of [[.039,.743,.207,'rock'],[.98,.779,.286,'sedge'],[.91,.724,.177,'bush'],[.136,.717,.116,'sedge'],
    [.026,.947,.274,'sedge'],[.88,1.026,.198,'sedge'],[.985,.976,.228,'rock'],[.18,.976,.137,'bush']])
    sprite(b,kit.get(k),x*W,y*H,w*H,.91,x>.5,.8)
  for(let i=0;i<Math.floor(W*H*.21);i++){
    b.fillStyle=i%2?'#f8efbe19':'#352d1b12';b.fillRect(rand()*W,rand()*H,.8,.8)
  }
  if(skies.size>4)skies.clear()
  skies.set(key,canvas)
  g.drawImage(canvas,0,0,W,H)
}
const cache=new Map()
function actor(frame,side){
  const a={base:frame.base,id:frame.base,pose:frame.task,gear:frame.gear,full:frame.full,oil:frame.oil,torch:frame.torch,
    wet:frame.wet,carries:frame.load}
  const key=JSON.stringify([side,frame.pose,frame.k,a])
  if(!cache.has(key)){
    if(cache.size>72)cache.delete(cache.keys().next().value)
    cache.set(key,paint(a,side,frame.pose,frame.k))
  }
  return cache.get(key)
}


function treeScene(g,W,H,kit,c,f,t,pp,reduced){
  const role={x:c.tree.x-.99,z:c.tree.z+.065,id:f.base,pose:f.task,gear:f.gear,felling:f.root}
  const n={...c.tree,cap:1,count:f.fall===undefined?1:0,item:'brush',fall:f.fall===undefined?undefined:
      {at:f.fall,side:1,by:f.base,remaining:0}}
  const start=clamp((t-(f.fall??1e8))/13)
  const origin=W*.526-pp*(start*start*(3-2*start))*.72
  const X=x=>origin+(x-n.x)*pp,Y=z=>H*.797+(z-n.z)*pp*SCALE_Z
  const seed=hash32('FOG-01')
  const a=fellingActor(role,[n],kit,seed,t)
  const list=[]
  const stage={within:()=>true,cut:(p,x,z,width,order=z,alpha=1,foot=.93,mirror=false,height,angle=0,anchor=.5)=>
    list.push({order,draw:()=>sprite(g,p,X(x),Y(z),width*pp,foot,mirror,alpha,angle,anchor,height===undefined?undefined:height*pp)})}
  drawTree(stage,kit,{actors:[a],stations:[]},n,t,'spr',seed,reduced)
  stage.cut(kit.get('shade'),a.x,a.z,1.04,-7000,.72,.5)
  stage.cut(actor(f,'E'),a.x,a.z,1.87,a.z+.045,1,166/192)
  list.sort((x,y)=>x.order-y.order).forEach(p=>p.draw())
}
const sizes={rock:1.28,well:1.61,bed:1.31,rackEmpty:1.55,rackOne:1.55,potCold:1.14,crate:1.1,
  tent:2.13,stump:.86,hollow:.77,sapling:.81,rush:.68,tideleaf:.72,twig:.49,saltCrab:1.13,lamp:1.75,flame:1.75,cord:.67}
function normal(g,W,H,kit,c,f,t,reduced){
  const base=H*.795
  const pp=Math.min(H*.35,W/(c.scenery?4.22:3.44))
  const itemOK=c.scenery&&c.scenery!=='tent'
  const ax=W*.5-(itemOK?.62:0)*pp
  const cx=ax+pp*1.32
  const shadow=(x,y,w)=>sprite(g,kit.get('shade'),x,y,w,.5,false,.78)
  const prop=(look,x,y,w=sizes[look]||1,r=0,alpha=1,mirror=false)=>{
    sprite(g,kit.get(look),x,y,w*pp,.93,mirror,alpha,r)
  }
  if((c.id==='walk'||c.id==='run'||c.id==='cross')&&!reduced){
    const offset=f.travel*pp*.39
    for(let j=0;j<7;j++){
      const x=((j*.192*W-offset)%(W*1.34)+W*1.34)%(W*1.34)-.17*W
      const y=H*(j%2?.897:.704)
      prop(j%2?'sedge':'rock',x,y,j%2?.28:.24,0,.63)
    }
  }
  if(c.id==='cross'){
    const cue=c.sounds.filter(e=>e.tick<=t&&e.cue!=='kit').at(-1)?.cue
    if(cue==='wet')oval(g,ax,base,pp*1.35,pp*.117,'#5d9cafad')
    if(cue==='boards')for(let i=-2;i<=2;i++){
      g.fillStyle='#875332';g.fillRect(ax+pp*(i*.46-.2),base-.115*pp,.43*pp,.23*pp)
      g.fillStyle='#bd8b55';g.fillRect(ax+pp*(i*.46-.215),base-.115*pp,.405*pp,.183*pp)
    }
  }
  let look=c.scenery
  const done=c.events.find(e=>e.kind==='attempt'&&e.result==='完成')
  if(done&&t>=done.tick){
    if(c.id==='pick'||c.id==='mine'||c.id==='salvage')look=''
    if(c.id==='craft')look='cord'
    if(c.id==='repair')look='ropeBack'
  }
  if(c.id==='rack'&&f.plantedSite)look='rackOne'
  if(c.id==='sow'&&f.planted)look='sapling'
  if(c.id==='stump'&&f.planted===false)look='hollow'
  if(c.id==='repair'){
    // Frame the west post of the actual bridge and the cord awaiting repair.
    const x=ax+.12*pp
    sprite(g,kit.get('ropeBack'),x,base,7.78*pp,.74,false,1,0,0)
    sprite(g,kit.get('ropeRail'),x,base,7.78*pp,.74,false,1,0,0)
    if(f.broken)prop('cord',x+pp*.51,base+pp*.025,.39)
    look=''
  }
  if(look){
    const crab=look==='saltCrab'
    const x=look==='tent'?ax:crab?ax+pp*(1.24+(f.bx>2?.87:0)):cx
    const j=c.sounds.filter(e=>e.tick<=t&&['mine','hammer','blunt','shell'].includes(e.cue)).at(-1)
    const age=j?t-j.tick:100
    const impact=age<7&&!reduced?Math.sin(age*2.2)*Math.exp(-age*.41):0
    const q=look==='rock'?.88+Math.max(0,1-t/122)*.34:sizes[look]
    shadow(x,base,pp*(q??1))
    prop(look==='lamp'&&f.lit?'flame':look,x+pp*.12*impact,base,q,impact*.12,look==='tent'?.79:1,crab)
  }
  if(c.id==='drop'&&f.drops)prop('twig',ax+.58*pp,base,.49)
  if(c.id==='bait'){
    const {released,u,height,angle}=tossMotion(t-5)
    if(released)prop('lure',ax+(.53+u*1.07)*pp,base-height*pp,.33+.15*u,reduced?0:angle)
  }
  shadow(ax,base,1.18*pp)
  sprite(g,actor(f,f.side),ax,base,pp*1.87,166/192)
  if(!reduced)for(const e of c.sounds){
    const u=(t-e.tick)/9
    if(u<0||u>1||!['mine','breakRock','shell','blunt','dig','hammer','fill','hurt'].includes(e.cue))continue
    g.save();g.globalAlpha=1-u
    for(let i=0;i<9;i++){
      const x=(e.cue==='hurt'?ax:cx-pp*.22)+pp*Math.cos(i*2.7)*u*.88
      const y=base-pp*((e.cue==='hurt'?1:.48)+u*(2.4+Math.sin(i)*.8)-3.13*u*u)
      if(y<base)oval(g,x,y,pp*.034,pp*.019,e.cue==='fill'?'#b5eff4':e.cue==='dig'?'#996136':i%2?'#fff4bb':'#ffc864')
    }
    g.restore()
  }
}
export function draw(canvas,kit,clip,t,side,reduced=false){
  const [g,W,H]=size(canvas)
  const f=clip.frames[clamp(Math.floor(t),0,clip.frames.length-1)]
  g.save()
  backdrop(g,W,H,kit,clip.group==='灯火')
  if(side<0){g.translate(W,0);g.scale(-1,1)}
  if(clip.tree)treeScene(g,W,H,kit,clip,f,t,Math.min(H*.28,W/4.56),reduced)
  else normal(g,W,H,kit,clip,f,t,reduced)
  g.restore()
}
