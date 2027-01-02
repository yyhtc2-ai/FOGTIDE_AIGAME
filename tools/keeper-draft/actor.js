import {ink,ivory,straw,rust,iron,strap,pail,flame,lamp,bundle} from './ink'
import {at,between,mix,clamp,ramp,pulse,poseStep,shoulder,rad} from './motion'
const skin='#eba96b'
// Planar two-link joints. The wrist/ankle is the constraint, not the end of a stretched sprite.
function joint(a,b,len,bend){
  const x=b[0]-a[0],y=b[1]-a[1],d=Math.max(.2,Math.hypot(x,y))
  const h=Math.sqrt(Math.max(0,len*len-d*d/4))*bend/d
  return [(a[0]+b[0])/2-y*h,(a[1]+b[1])/2+x*h]
}
function legs(k,p,near){
  const {line,path,put,disc}=k
  const i=near?0:1
  const foot=p.ft[i],hip=poseStep(p,near?6:-6,-2)
  const knee=joint(hip,foot,24,-1)
  if(p.fold){
    const k2=between(knee,[near?1:-26,near?-9:-10],p.fold)
    knee[0]=k2[0];knee[1]=k2[1]
  }
  knee[1]=Math.min(-10,knee[1])
  line([hip,knee,foot],ink,22)
  line([hip,knee,foot],near?'#84543b':'#503529',16.4)
  line([hip,knee],near?'#9d6540':'#664232',16.4)
  const mid=between(hip,knee,.68)
  line([[mid[0]+6,mid[1]-2],[knee[0]+5,knee[1]-3]],near?'#d5995a':'#82513b',2.2)
  const cuff=between(foot,knee,.51)
  const angle=Math.atan2(foot[1]-knee[1],foot[0]-knee[0])/rad-90
  put(cuff[0],cuff[1],angle,()=>{
    path('M-10-4Q-2-1 10-4L10 2Q-2 6-10 3Z',near?'#c28d4e':'#86522f',2)
    line('M-7 0L5 1','#efbd6a',1.4)
  })
  put(...foot,p.toes[i],()=>{
    path('M-9-7Q-2-4 6-9L8-4Q19-4 19 3L16 7L-10 7Z',near?'#824726':'#603727',2.5)
    path('M-10 3Q7 5 19 2L18 7H-10Z','#4a3128',1.65)
    line('M9 0Q12-2 15 0M-6-4L-1-3',near?'#dc9a51':'#aa6641',1.85)
    disc(5,-3,1.65,1.65,'#e8b667',1)
  })
}
function cape(k,p){
  const {path,line,grad}=k
  const w=p.wind-p.lag+4,tail=-51-w*.84,h=23-w*.58
  const cloth=new Path2D()
  cloth.moveTo(9,-45)
  cloth.bezierCurveTo(-27,-54,-20-w*.24,-22,tail-6,h-4)
  cloth.lineTo(tail+12,h-9);cloth.lineTo(tail+4,h+7);cloth.lineTo(tail+26,h-6)
  cloth.lineTo(tail+20,h+5)
  cloth.quadraticCurveTo(-17-w*.24,6,-9,-19)
  cloth.lineTo(-15,-17)
  cloth.quadraticCurveTo(1,-31,9,-45)
  cloth.closePath()
  path(cloth,grad(-22,-45,-13,h,'#ffce57','#fbb333','#df7822'),2.9)
  const f=new Path2D()
  f.moveTo(-8,-41)
  f.quadraticCurveTo(-14,-19,tail+12,h-9)
  f.quadraticCurveTo(-16,-31,-8,-41)
  path(f,'#ffdf7a',0)
  line([[-20,-13],[tail+27,h-12],[tail+24,h-9]],'#9e4b20',1.2)
  line([[tail+9,h-13],[tail+4,h-10]],'#ffdd76',1.7)
  path('M12-44Q-13-55-23-36L-30-15L-22-20L-25-10Q-9-26 4-31L21-22L19-34Z','#f9b138',2.4)
  path('M-15-36Q-8-41 5-42L-4-39L-17-25L-13-32Z','#ffe189',0)
  line('M-21-25L-16-32M-11-26L-7-31','#ac561f',1.1)
}
function rack(k,p){
  const {line,path,put}=k
  put(-27,-22,-10,()=>{
    path('M-11-18H11V16L-12 21Z','#724129',2.4)
    for(const y of [-14,-3,10])put(0,y,0,()=>path('M-13-3H15V3H-13Z','#bb7940',1.8))
    for(const x of [-12,7])put(x,0,0,()=>{
      path('M-3-29L4-28V23L-3 25Z','#af6833',2.1)
      line('M-1-26V6','#f4ad4e',1.8)
      line('M-4-17L5-15M-4-14L5-12','#ecd58d',1.75)
    })
    if(p.load)bundle(k,-1,-6,.96,-1)
  })
}
function torso(k,p){
  const {put,path,line,disc,grad}=k
  put(p.x,p.y,p.a,()=>{
    rack(k,p)
    path('M-13-48Q-25-39-20-22L-25 8Q-9 16 5 11L20 13L23 7L18-22L20-35Q13-50-13-48Z',grad(-21,-40,20,-4,'#62382a','#956040','#b27545'),2.8)
    path('M-11-40Q-16-27-7 10L-23 7Q-18-17-20-30Z','#653829',0)
    line('M13-34L9-19L13 8M17 5L15 0','#562f24',1.7)
    line('M-3 9L-5 5M2 4L2 8M17-17L15-30','#e5a968',1.3)
    path('M-19-15L19-16L21-9Q0-5-21-7Z','#603422',2.2)
    path('M8-16L18-17L19-9L8-8Z','#ecc16a',1.7)
    line('M12-13L16-13','#774323',2)
    path('M-5-12L5-11L5 0L-1 4L-9-1Z','#a95b2f',1.65)
    line('M-7-6L-1-4L3-6','#f0ac49',1.5)
    cape(k,p)
    path('M-17-46Q-5-50 13-44L19-41L11-33L-6-35L-15-30L-13-39Z','#aa4022',2.1)
    path('M-8-44L11-43L14-39L0-40Z','#df6131',0)
    disc(-5,-39,4.5,4.5,'#9b612c',1.7)
    disc(-5,-40,2.1,1.8,'#ffcf62')
  })
}
function brim(k,trail){
  const {path,grad,line,disc}=k
  k.put(-28,-9,trail*.6,()=>{
    path('M11-3Q-9-16-32-8L-21-5L-28 0Q-10-4 13 3Z','#d6822b',1.85)
    line('M-17-7Q-9-10 6-4','#ffca53',1.7)
  })
  path('M-43 3Q2 20 47 3L32-5L-17-7Z','#533322',2.6)
  path('M-48 1Q-29-10-13-21Q-4-29 5-26L17-19L46-2L48 2Q19 7 4 4Q-11 5-25 8L-48 6Z',grad(-4,-25,-3,9,'#fee7a0','#f4b740','#cd7024'),2.75)
  path('M-40 0L-5-23L-23-3L-12-6L-4-1L-22 0Z','#ffdc76',0)
  path('M-14-19L-8-23L6-24L15-18L11-15L0-16L-7-14Z','#a64a25',1.5)
  line('M-8-21Q1-24 10-19','#f58c35',1.2)
  line('M-10-14L-31 1M-5-14L-17 0M0-14L-3-3M5-13L10-1M9-14L24-2M14-14L33-2','#aa6326',1.16)
  line('M-30-5L-28-3M17-6L20-5M-8-5L-7-7M6-8L5-10','#fff0a8',1.55)
  path('M-48 1Q-10-8 46-2L49 3Q16 4 2 3Q-21 5-44 9L-49 5Z','#a25728',2.15)
  line('M-45 4Q-11-5 45 1','#ffcf60',2.5)
  disc(-29,1,1.15,1.15,'#72351a')
}
function head(k,p,s){
  const {put,path,line,disc}=k
  const [x,y]=poseStep(p,4,-65)
  const a=p.head
  put(x,y,a,()=>{
    path('M-19-8Q-26-2-22 8L-16 6L-20 14L-10 10L-8 16L-2 4L-6-10Z','#b49c7e',2.4)
    path('M-16-13Q6-24 16-11L18 0L25 5L24 8L16 9L13 18L-4 15L-14 8Z',skin,2.55)
    path('M-11-4Q-1-12 16-8L16-1Q0-6-8 6Z','#c77442',0)
    path('M-20-9L-1-13L-7 1L-12 7L-17 4L-19 11L-23 0Z','#dfc6a0',2)
    path('M-6 3Q-12-6-16 1Q-18 10-8 9L-5 7',skin,1.7)
    line('M-13 4Q-13 1-10 4M18 5L21 6','#a65e36',1.4)
    line('M3-3L13-1',ink,2.4)
    if(p.blink<.65)disc(11,1,1.8,2.8*(1-p.blink),ink)
    else line('M6 2Q10 0 13 2',ink,1.6)
    line('M4 2L7 3M3 5L6 6','#af5c32',.94)
    path('M-1-5Q1-10 8-8L15-4L13-2L6-4Z','#fff1cb',1.5)
    put(-2,8,p.lag*.44,()=>{
      path('M-7-4L5 2L13-1Q23 0 23 4L18 5Q26 10 24 19L17 14L16 20Q8 18 3 14L4 18Q-8 11-7-4Z','#f7e2bb',2.1)
      path('M-5 2Q-4 12 4 15L3 12Q9 15 15 17L13 12L19 14L13 8L4 9Z','#d4b78e',0)
      line('M10 5L16 7M2 8L6 11M14 11L17 12','#976c4b',1.24)
      path('M4 1Q14-5 22 2L20 5L13 3L8 5Z','#fff0c9',1.28)
    })
  })
  if(p.cap)return put(...p.cap,()=>brim(k,p.lag))
  const c=at([x,y],a,0,-14)
  const t=p.hat||0
  const hat=between(c,[132,-10],t)
  put(hat[0],hat[1]-Math.sin(t*Math.PI)*15,mix(-6+a*.86+p.lag*.49,-1,t),()=>brim(k,p.lag))
}
function arm(k,p,near){
  const src=shoulder(p,near),wrist=near?p.r:p.l
  const bend=joint(src,wrist,26.6,near?.88:.77)
  // The forearm stays above the ground when the hand supports a fall.
  bend[1]=Math.min(-9,bend[1])
  const {line,put,path}=k
  const col=near?'#a46941':'#72402c',shade=near?'#75412c':'#553328'
  line([src,bend,wrist],ink,near?19.7:18.3)
  line([src,bend,wrist],shade,near?14.5:13)
  line([src,bend],col,near?14.5:13)
  line([between(src,bend,.22),between(src,bend,.76)],near?'#d39055':'#935735',2.6)
  const wrap=between(bend,wrist,.59)
  const angle=Math.atan2(wrist[1]-bend[1],wrist[0]-bend[0])/rad
  put(...wrap,angle,()=>{
    path('M-7-7L4-8L5 7L-7 8Z',near?'#97532f':'#653920',1.9)
    line('M-4-6L-2 6M1-6L3 6',near?'#efb664':'#be8146',1.9)
  })
}
function hand(k,q,open,far=false){
  const {put,line,path,disc}=k
  put(...q,0,()=>{
    if(open){
      path('M-6-5L3-6L7-2L11 0L12 4L4 6L-5 5L-7 1Z',far?'#ba7148':skin,2)
      line('M5 4L9 3M4 1L9 1','#995037',1.18)
    }else{
      disc(0,0,7.6,7.2,far?'#cb7847':skin,2.45)
      line('M1-3L4-1M-4 0L0 2','#9e4c2e',1.28)
      line('M-3-4L-1-5','#ffdb9a',1.55)
    }
  })
}
export function drawKeeper(k,p,id,s,hooks={}){
  const {disc}=k
  const f=p.fold||0
  disc(p.x*.55+f*14,1,36+f*47,5.9,'#321e2044')
  for(const x of p.ft)disc(x[0],.5,14,2.8,'#39212424')
  hooks.behind?.()
  legs(k,p,false);legs(k,p,true)
  arm(k,p,false)
  hand(k,p.l,p.open,true)
  torso(k,p)
  head(k,p,s)
  hooks.middle?.()
  if(p.item&&p.item!=='bucket')iron(k,p.item,...p.r,p.tool,s,p.light)
  if(p.item&&p.item!=='tinder'&&(p.item!=='hatchet'||id!=='break'||s<74))hand(k,p.l,0,true)
  arm(k,p,true)
  if(p.item==='bucket')pail(k,...p.r,p.tool,p.water)
  if(id==='lantern'){
    const a=poseStep(p,19,-6)
    lamp(k,a[0],a[1]+21,p.light,s,.88)
  }
  hooks.held?.()
  hand(k,p.r,p.grasp?false:p.open)
  hooks.front?.()
}
