import {at,clamp,SCALE_Z,type Deposit,type PublicActor,type Position,type Time,type Frame} from '../../packages/contracts'
import {basis} from '../../packages/contracts/interaction'
import {treeMotion,fallMotion,recoil,fallTicks} from '../../packages/contracts/felling'
import {treeStem,woodlots} from '../../packages/core/forest'
import {localRandom} from '../../packages/core/terrain'
import {brush,fabric,type Papers,type Paper} from './papers'
import type {Stage} from './stage'

// Place screen-aligned particles in the same rotated basis as the camera.
const straight=basis(0)
function offset(v:Stage,p:Position,dx:number,dz:number):[number,number]{
  const d=(v.angle??straight).world(dx,dz)
  return [p.x+d.x,p.z+d.z]
}
function stance(p:Position,a:Position,side:1|-1,width:number,b:typeof straight){
  const across=b.screen(p.x-a.x,p.z-a.z).x
  const dir:1|-1=b.radians&&Math.abs(across)>.05?across>0?1:-1:side
  const d=b.world(-dir*width,.065)
  return {x:p.x+d.x,z:p.z+d.z,side:dir}
}
// Atlas artwork has asymmetric roots. Register each species at the base of the trunk.
export const anchors={pine:.46,cedar:.456,twist:.273,windPine:.504,umbrella:.631}
type Species=keyof typeof anchors
type Tree=Position&{kind:Species;width:number;height:number;flip:boolean;anchor:number}
const tops=new WeakMap<Paper,Paper>()
function severed(src:Paper){
  let p=tops.get(src)
  if(!p){
    p=fabric(src.width,src.height,g=>{
      g.beginPath();g.rect(0,0,src.width,src.height*.834);g.clip()
      g.drawImage(src,0,0)
    })
    tops.set(src,p)
  }
  return p
}
function fragment(kind:'chip'|'leaf'|'notch'|'dust'){
  return fabric(64,40,g=>{
    const {line,path,disc}=brush(g)
    if(kind==='chip'){
      path('M4 18L38 6L59 13L38 27L16 33Z','#f1ba69',5)
      line('M11 19L40 10L52 13','#ffdf98',4)
    }else if(kind==='leaf'){
      path('M4 32Q16 1 58 8Q39 37 4 32Z','#72934e',4.2)
      line('M9 29L42 14','#c9b34f',4)
    }else if(kind==='dust'){
      disc(33,22,25,13,'#e0b87d',0)
    }else{
      path('M4 6L52 14L60 23L8 36L16 22Z','#5b321f',3.8)
      path('M4 20L50 21L7 34Z','#fad18a',0)
      line('M6 7L29 12L47 12','#bd773c',3)
    }
  })
}
let chips:ReturnType<typeof fragments>|undefined
const fragments=()=>({chip:fragment('chip'),leaf:fragment('leaf'),notch:fragment('notch'),dust:fragment('dust')})

// Every standing and severed piece uses the same registered root.
function tree(n:Deposit,index:number,kit:Papers,seed:number):Tree{
  const {x,z}=treeStem(n,index)
  const R=(i:number)=>localRandom(x,z,seed+i*16211)
  let kind:Species,width:number,height:number|undefined,flip=R(2)<.41
  if(n.trunk!==undefined){
    kind=x===-7&&z===6?'cedar':(x===-3&&z===-13)||(x===4&&z===-12)?'pine':
      R(1)<.15?'twist':R(1)<.36?((x+z)&1?'windPine':'umbrella'):R(1)<.7?'pine':'cedar'
    width=kind==='twist'?3.9+R(3)*1.6:kind==='cedar'?1.85+R(3)*.87:2.3+R(3)*1.7
  }else if(n.landmarkTree!==undefined){
    const m=woodlots[n.landmarkTree]
    kind=m[1];width=m[4];height=m[5];flip=m[6]
  }else{
    kind=index?(index%2?'cedar':'pine'):n.key==='brush-home'?'pine':R(1)<.45?'cedar':'pine'
    width=index?(kind==='cedar'?1.55:1.79)*(n.cap>=5?.75:.95):n.key==='brush-home'?2.23:1.85+R(3)*.54
    if(index)flip=!!(index&1)
  }
  const p=kit.get(kind)
  return {x,z,kind,width,height:height??width*p.height/p.width,flip,anchor:anchors[kind]}
}
const mid=(p:Tree)=>p.x+(.5-p.anchor)*p.width*(p.flip?-1:1)

function debris(v:Stage,p:Tree,side:number,age:number,hits:number,landing=false){
  const u=age/(landing?9:10)
  if(u<0||u>=1)return
  const b=chips??=fragments()
  const count=landing?10:6+Math.min(5,hits)
  for(let i=0;i<count;i++){
    const r=localRandom(i,hits,371)
    const dx=landing?(i-4)*.33:-(.12+.91*r)
    const dz=landing?.1:u*.2
    const x=p.x+side*(landing?.96+dx*(.27+u):-.09+dx*u)
    const lift=(landing?.09:.52)+u*(1.32+r*1.7)-u*u*3.2
    if(lift<0)continue
    const size=(landing?.23:.078)+r*(landing?.17:.097)
    v.cut(landing?b.dust:b.chip,...offset(v,p,x-p.x,dz-lift/SCALE_Z),size,p.z+.24,(landing?.55:1)*(1-u*u),.5,false,size*.62,(i*.78+u*5)*side)
  }
  if(!landing)for(let i=0;i<4;i++){
    const x=p.x+side*((i-1.45)*.32+Math.sin(i+5*u)*.16)
    const y=p.height*(.71-i*.062)-1.19*u*u
    v.cut(b.leaf,...offset(v,p,x-p.x,-y/SCALE_Z),.14,p.z+.19,1-u*u,.5,false,.092,Math.sin(u*7+i)*1.6)
  }
}

/** Local body step into a side-on stance. The world position, collision and camera remain authoritative. */
export function fellingActor(a:PublicActor,resources:Deposit[],kit:Papers,seed:number,t:number,b=straight){
  const job=a.felling
  if(!job){
    if(a.moving||a.down||a.pose!=='idle'||a.gear.mainHand!=='hatchet')return a
    // Blend the last contact back out without moving the camera, collision or hitbox.
    for(const n of resources){
      if(n.item!=='brush'||Math.abs(n.x-a.x)>4||Math.abs(n.z-a.z)>4)continue
      for(const p of n.stems??[n]){
        const fall=p.fall
        if(!fall||fall.by!==a.id||t-fall.at>=7||t<fall.at)continue
        const k=clamp((t-fall.at)/7,0,1),w=1-k*k*(3-2*k)
        const target=stance(p,a,fall.side,.92,b)
        return {...a,x:a.x+(target.x-a.x)*w,z:a.z+(target.z-a.z)*w}
      }
    }
    return a
  }
  const n=resources.find(n=>n.key===job.key)
  if(!n)return a
  const base=tree(n,job.stem,kit,seed)
  const w=clamp((t-job.start)/7,0,1)
  const eased=w*w*(3-2*w)
  const target=stance(base,a,job.side,base.kind==='pine'?.875:.96,b)
  return {...a,felling:{...job,side:target.side},x:a.x+(target.x-a.x)*eased,z:a.z+(target.z-a.z)*eased}
}

export function drawTree(v:Stage,kit:Papers,f:Frame,n:Deposit,t:number,season:Time['season']['id'],seed:number,
  reduced:boolean,addHit?:(p:Position,w:number,h:number,title:string,sub:string,stem:number)=>void){
  if(!v.within(n.x,n.z,9))return
  const shadow=(p:Position,w:number,alpha=.57)=>v.cut(kit.get('shade'),p.x,p.z,w,-7020,alpha,.56)
  const drawOne=(p:Tree,i:number)=>{
    const job=f.actors.find(a=>a.felling?.key===n.key&&a.felling.stem===i)?.felling
    const motion=job&&treeMotion(job,t)
    const main=!!job||i===0,alpha=1
    const {x,z,width,height,flip,anchor}=p
    if(!v.within(x,z,Math.max(width,height)))return
    const a=main&&motion&&job?job.side*recoil(motion.age,motion.hits,reduced):0
    const nearby=!job&&f.actors.some(q=>q.felling?.key===n.key)
    const dim=f.actors.some(q=>(q.felling?.key!==n.key||q.felling.stem!==i)&&(
      v.heading?Math.abs(v.right(q.x-x,q.z-z))<width*.44+.34&&v.depth(q.x-x,q.z-z)<=.04&&v.depth(x-q.x,z-q.z)<height*1.15:
      q.z<=z+.04&&z-q.z<height*1.15&&Math.abs(q.x-mid(p))<width*.44+.34))
    const beacon=f.stations.some(q=>q.kind==='beacon'&&Math.abs(q.x-mid(p))<width*.49+.88&&Math.abs(q.z-z)<height*.82)
    const opacity=alpha*(nearby?(dim?.105:.30):dim?.26:beacon?.33:main?1:.89)
    shadow(p,width*.81,.51*alpha)
    v.cut(kit.season(p.kind,season),x,z,width,z-.015,opacity,.945,flip,height,a,anchor)
    if(main&&job&&motion&&motion.hits){
      const b=chips??=fragments(),depth=Math.min(5,motion.hits)
      v.cut(b.notch,...offset(v,p,-job.side*(.096-.013*depth),-.52/SCALE_Z),.124+depth*.037,z+.012,.97,.5,job.side<0,.08+depth*.011,a)
      if(!reduced)debris(v,p,job.side,motion.age,motion.hits)
    }
    if(addHit){
      const title=n.name,sub='装备片石斧 · 每棵得 1 捆干柴'+(n.count>1?' · 余 '+n.count+' 棵':'')
      addHit(p,Math.min(width*.62,1.52),height*.83,title,sub,i)
    }
  }
  for(let i=0;i<(n.stems?.length??1);i++){
    const root=treeStem(n,i)
    const fall=root.fall,age=fall?t-fall.at:Infinity
    const p=tree(n,i,kit,seed)
    if(n.count&&!fall){drawOne(p,i);continue}
    if(n.count||n.planted===undefined){
      shadow(p,.84)
      v.cut(kit.get('stump'),p.x,p.z,.74,p.z-.02,.98,.92)
    }
    const worker=fall&&v.heading&&f.actors.find(a=>a.id===fall.by)
    const side=fall&&worker?stance(p,worker,fall.side,.92,v.angle).side:fall?.side??1
    if(fall&&age>=0&&age<fallTicks){
      if(!reduced)debris(v,p,side,age,5)
      const {angle,opacity}=fallMotion(age,reduced)
      const pivot=.115*p.height*Math.cos(angle)
      shadow(at(...offset(v,p,Math.sin(angle)*p.height*.4*side,0)),p.width*.89,.44*opacity)
      v.cut(severed(kit.season(p.kind,season)),...offset(v,p,0,-pivot/SCALE_Z),p.width,p.z-.015,opacity,.83,p.flip,p.height,angle*side,p.anchor)
    }
    if(!reduced&&fall&&age>=11&&age<20)debris(v,p,side,age-11,4,true)
  }
}
