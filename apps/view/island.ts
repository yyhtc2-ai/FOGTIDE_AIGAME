import {type Position,type Frame,VIEW_HEIGHT,SCALE_Z,clamp,type Region,calendar,type Time,type Mark} from '../../packages/contracts'
import {Land,Tile,localRandom,hash32} from '../../packages/core/terrain'
import {fabric,brush,type Ink,type Papers,type Paper} from './papers'
import type {Stage} from './stage'

// Eight-square mini patches subdivide each 32 m simulation block. The motion and flora streams
// never touch world RNG. The maps for soil, grass, sea and slate are mixed in source sRGB.
export const BLOCK=8
const DENSITY=36, N=BLOCK*DENSITY, H=BLOCK+4, M=512
const weight=(n:number)=>n<0?0:n>1?1:n*n*(3-2*n)
const baseGreen=[0,0,.9,.12,.50,.42,.055,.14,.4,.8,0,.08,.03,.87]
const baseRock=[0,0,.09,.77,.21,.04,.09,.38,.61,.2,0,.86,.025,.038]
const water=(k:Tile)=>k===Tile.Sea||k===Tile.Crossing
const mirror=(val:number)=>{
  const p=Math.floor(val)&1023
  return p<512?p:1023-p
}
type Bush=Position & {name:string;width:number;height:number;flip:boolean;foot:number;canFade:boolean;id:number}
type Chunk={x:number;z:number;last:number;flat:Paper;flood?:Paper;ford:Position[];waves:(Position&{phase:number;width:number})[];flora:Bush[]}
function mix(a:Float32Array,i:number,x:number,z:number){
  return ((1-x)*a[i]+x*a[i+1])*(1-z)+((1-x)*a[i+H]+x*a[i+H+1])*z
}
function palette(p:Papers){
  const s=p.mineral.width/2
  const g=fabric(M*2,M*2).getContext('2d',{willReadFrequently:true})!
  for(let i=0;i<4;i++){
    const x=i%2,z=i>>1
    g.drawImage(p.mineral,x*s+9,z*s+10,s-19,s-20,x*M,z*M,M,M)
  }
  return g.getImageData(0,0,2*M,2*M).data
}
const field=[0,1,2,3].map(i=>new Float32Array(H*H))
function sheet(pal:Uint8ClampedArray,land:Land,X:number,Z:number,wet:boolean){
  const [sea,green,rock,ford]=field
  for(let v=0,i=0;v<H;v++)for(let u=0;u<H;u++,i++){
    const x=X+u-2,z=Z+v-2
    const k=land.get(x,z)
    sea[i]=water(k)?1:k===Tile.Ford?(wet?.94:.25):0
    green[i]=baseGreen[k]
    rock[i]=baseRock[k]
    ford[i]=k===Tile.Ford?1:0
  }
  const g=fabric(N,N).getContext('2d')!
  const patch=g.createImageData(N,N),px=patch.data
  let i=0
  const damp=wet?1:.24
  const grass=M*4,waterY=M*(M*2)*4
  for(let v=0;v<N;v++){
    const z=(v+.5)/DENSITY-.5+Z
    const wind=Math.sin(z*5.12)*.093+Math.sin(z*1.8)*.095
    const rz=mirror(z*30.31+211)*1024,sz=mirror(z*23.48+307)*1024
    for(let u=0;u<N;u++,i+=4){
      const x=(u+.5)/DENSITY-.5+X
      const j=((mirror(z*30.31+211+Math.sin(x*.45)*14+x*4.9))*1024+mirror(x*39.3+z*8.91+137))*4
      const grain=pal[j+grass]*.00295-.4
      const ox=(x-X)+2+wind+grain
      const oy=(z-Z)+2+(Math.sin(x*2.61+z*.6)*.11+Math.sin(x*8.91)*.05+grain*.8)
      const qx=ox|0,qz=oy|0,index=qx+qz*H
      const fx=weight(ox-qx),fz=weight(oy-qz)
      const rim=mix(sea,index,fx,fz)
      const tidal=mix(ford,index,fx,fz)
      const deep=weight((rim-.42)*8.5)
      const step=weight((tidal-.34)*3)
      const b=(sz+mirror(x*31.6))*4+waterY
      const waves=weight((.2-Math.abs(.61-rim)+grain*.54)*6.8)*(.52+grain)*1.32
      const surf=weight((.057-Math.abs(rim-.61)+grain*.12)*23)*.44+waves
      const sandEdge=weight((rim-.03)*2.9)*(1-deep)
      const beach=1-deep
      const slate=mix(rock,index,fx,fz)
      const greenTone=mix(green,index,fx,fz)
      const moss=weight((greenTone+grain*.8-.07)*1.06)
      const mossAmt=clamp(moss*(1-slate*.72),0,1)
      const clay=1-mossAmt-slate
      const heat=(1-.28*sandEdge-.105*greenTone-.14*slate)
      const tint=step*(1-damp)
      // Slate crevices and bright, narrow foamlace never change collision.
      for(let c=0;c<3;c++){
        const pigment=(pal[j+c]*clay+pal[j+grass+c]*mossAmt+pal[j+grass+waterY+c]*slate)*heat
        const bed=pigment-tint*(c===0?22:c===1?7:1)+sandEdge*(c===2?2:0)
        const water=pal[b+c]*.88+(c===0?9:c===1?5:-2)
        const normal=bed*beach+water*deep
        px[i+c]=normal+(c===0?220-normal:c===1?235-normal:218-normal)*surf
      }
      px[i+3]=255
    }
  }
  g.putImageData(patch,0,0)
  // Scattered beach pebbles, contact strokes, and tide-swept short grass.
  for(let n=0;n<24;n++){
    const x=localRandom(X+n,Z,1025)*BLOCK-.5,z=localRandom(X+n,Z,8500)*BLOCK-.5
    const k=land.get(x+X,z+Z)
    if(water(k)||k===Tile.Ford)continue
    const b=localRandom(X+n,Z,711)
    g.save();g.translate((x+.5)*DENSITY,(z+.5)*DENSITY)
    g.scale(.38+b*.78,.4+b*.6)
    const {line,disc}=brush(g)
    if(n%2===0||k===Tile.Trail||k===Tile.Soil){
      disc(0,0,6,1.8,'#632f195c');disc(-6,-1,3,2,'#ac663d6f');disc(-5,-2,2.5,.75,'#fff0cf80')
      line('M5-2L11-1','#864c2b6a',1.2)
    }else{
      line('M2 2L-4-6M3 1L6-9M4 1Q10-6 14-5','#50381883',2.5)
      line('M1 0L-6-8M5 0L8-10M7-1Q13-7 17-6','#ffe2a1a6',2)
    }
    g.restore()
  }
  return g.canvas
}

function makeRope(broken:boolean){
  return fabric(860,210,g=>{
    const {path,line,disc,group}=brush(g)
    const pole=(x:number,y:number,flag=false)=>{
      group(x,y,0,()=>{
        path('M-8 4L-10-105L11-107L9 2Z','#995e37',4)
        line('M5-4L4-101','#6e3a29',3.8);line('M-5-5L-6-99','#d49554',3)
        disc(0,-106,11,5,'#e7ac62',3)
        if(flag)path('M5-99Q28-102 40-81L53-86L86-56L67-60L74-50Q40-50 32-72L6-75Z','#b14329',3.5)
        line('M-10-73L14-68M-11-66L12-62M-10-59L10-53','#4b2c1d',8)
        line('M-10-73L14-68M-11-66L12-62M-10-59L10-53','#f2c174',4)
      })
    }
    const railing=(front:boolean)=>{
      const y=front?200:119
      group(0,y,0,()=>{
        for(let k=0;k<2;k++){
          const d=broken?k===0?'M51-68Q187-9 278 16':'M805-68Q722-19 618 7':'M51-68Q422-1 805-68'
          line(d,k?'#c59159':'#43291d',k?6:12)
        }
        for(let i=0;i<=18;i++){
          if(broken&&i>4&&i<14)continue
          const q=i/18,x=54+750*q
          const z=-(64-(broken?292:136)*q*(1-q))
          const s=`M${x} ${z}L${x-3} -3`
          line(s,'#46291e',7);line(s,'#e2af65',3.8)
        }
      })
      pole(51,y,front);pole(805,y)
    }
    railing(false)
    for(let i=0;i<27;i++){
      if(broken&&i>6&&i<20)continue
      const swing=broken&&i===6?.45:broken&&i===20?-.35:(Math.sin(i*8)-.6)*.06
      group(38+i*30.2,156+Math.sin(i*6.66)*3,swing,()=>{
        path('M-14-45L13-42L14 37L-12 42Z',i%4===0?'#a76640':'#bd8350',3)
        line('M-7-30L-5 25M4 28L5-8','#76462bab',2)
        line('M-13-41L10-40','#f7ce87',4)
        disc(2,-27,2.5,2.5,'#3d2d23');disc(1,28,2.5,2.5,'#3d2d23')
      })
    }
    railing(true)
  })
}

export class Island{
  land:Land
  seed:number
  pal:Uint8ClampedArray
  cache=new Map<number,Chunk>()
  bridge=[makeRope(false),makeRope(true)]
  active:Chunk[]=[]
  fading=new Map<number,number>()
  serial=0
  constructor(public region:Region,public papers:Papers){
    this.land=Land.restore(region)
    this.seed=hash32(region.seed)
    this.pal=palette(papers)
  }
  private chunk(X:number,Z:number):Chunk{
    const key=X+Z*10000
    const cache=this.cache.get(key)
    if(cache){cache.last=this.serial;return cache}
    const flat=sheet(this.pal,this.land,X,Z,false)
    const chunk:Chunk={x:X+BLOCK/2-.5,z:Z+BLOCK/2-.5,flat,waves:[],flora:[],ford:[],last:this.serial}
    this.cache.set(key,chunk)
    for(let x=X;x<X+BLOCK;x++)for(let z=Z;z<Z+BLOCK;z++){
      const k=this.land.get(x,z)
      const R=(i:number)=>localRandom(x,z,this.seed+i*16211)
      const add=(name:string,width:number,canFade=false,squish=1,foot=.93,dx=0,dz=0)=>{
        const art=this.papers.get(name)
        chunk.flora.push({id:(x+2048)*8192+z,x:x+dx,z:z+dz,width,height:width*art.height/art.width*squish,flip:R(2)<.41,name,canFade,foot})
      }
      if(k===Tile.Rock){
        const cliff=this.land.get(x+1,z)===Tile.Sea||this.land.get(x,z-1)===Tile.Sea||R(8)<.26
        if(cliff)add(R(10)<.50?'ledge':'cliff',2.15+R(6)*1.35,true,.74,.9)
        else if(R(4)<.39)add('spire',1.4+R(6)*1.17,true,.87,.93)
        else add('rock',1.65+R(6)*1.38,true,.84,.91)
      }
      if(k===Tile.Tree){
        const kind=(x===-7&&z===6)?'cedar':R(1)<.16?'twist':R(1)<.36?'umbrella':R(1)<.7?'pine':'cedar'
        const w=kind==='twist'?3.9+R(3)*1.6:kind==='cedar'?1.85+R(3)*.87:2.3+R(3)*1.7
        add(kind,w,true,1,.945,kind==='twist'?(R(2)<.41?-.182:.182)*4:0)
      }
      if(water(k)||k===Tile.Ford){
        if(k===Tile.Ford)chunk.ford.push({x,z})
        if(R(6)<.28)chunk.waves.push({x:x+R(1)*.7-.35,z,phase:R(2)*Math.PI*2,width:R(3)*.92+.23})
        continue
      }
      const cover=k===Tile.PineFloor?.28:k===Tile.Meadow?.24:k===Tile.Moor?.19:k===Tile.Sun?.12:
        k===Tile.Soil?.024:k===Tile.Trail?.018:k===Tile.Beach?.038:k===Tile.Gallery?.03:.085
      if(R(5)<cover&&!(x*x+z*z<7.2)){
        const big=cover>.1
        const name=k===Tile.Shale||k===Tile.Gallery?R(0)<.56?'rock':'turf':
          R(0)<.14?'bloom':R(0)<.28?'bush':R(0)<.51?'turf':R(0)<.69?'amber':R(0)<.78?'drift':'rush'
        add(name,(big?.74:.35)+R(4)*(big?1.14:.48),false,big?.76:.62,.94,(R(3)-.5)*.66,(R(4)-.5)*.7)
      }
    }
    return chunk
  }
  draw(stage:Stage,f:Frame,c:Time,elapsed:number,reduce:boolean){
    const x=stage.x,z=stage.z,w=stage.width/2+.05,h=VIEW_HEIGHT/SCALE_Z/2+.06
    this.active.length=0
    this.serial++
    const startX=Math.floor((x-w+.5)/BLOCK)*BLOCK,endX=x+w+.5
    const startZ=Math.floor((z-h+.5)/BLOCK)*BLOCK,endZ=z+h+.5
    for(let Z=startZ;Z<=endZ;Z+=BLOCK)for(let X=startX;X<=endX;X+=BLOCK){
      const a=this.chunk(X,Z)
      this.active.push(a)
      if(a.ford.length&&c.closed&&!a.flood)a.flood=sheet(this.pal,this.land,X,Z,true)
      stage.floor(c.closed&&a.flood?a.flood:a.flat,a.x,a.z,BLOCK+.004)
      // Only broad foreground crowns fade, not the cliff on the other side of a river.
      for(const p of a.flora){
        if(!stage.within(p.x,p.z,Math.max(p.width/2,p.height)))continue
        let opacity=1
        if(p.canFade){
          const fade=f.actors.some(q=>q.z<=p.z+.04&&p.z-q.z<p.height*1.15&&Math.abs(q.x-p.x)<p.width*.39+.14)
          const target=fade?.30:1,prev=this.fading.get(p.id)??1
          opacity=reduce?target:prev+clamp(target-prev,-elapsed/190,elapsed/190)
          if(opacity===1)this.fading.delete(p.id)
          else this.fading.set(p.id,opacity)
          stage.cut(this.papers.get('shade'),p.x,p.z,p.width*.81,p.z-.08,.53,.56)
        }
        stage.cut(this.papers.get(p.name),p.x,p.z,p.width,p.z-.015,opacity,p.foot,p.flip,p.height)
      }
    }
    if(this.cache.size>54)for(const [key,a] of this.cache)if(a.last<this.serial-2)this.cache.delete(key)
    if(stage.within(10.5,1,5)){
      stage.cut(this.bridge[f.ropeHits>=2?1:0],10.5,1,7.78,-8000,1,.74)
    }
    // Prewarm one patch at a time instead of stalling on a whole row when crossing a boundary.
    if(this.serial%3===0){
      const expanded=[...this.active].sort((a,b)=>Math.hypot(a.x-x,a.z-z)-Math.hypot(b.x-x,b.z-z))
      for(const a of expanded){
        if(c.foam&&a.ford.length&&!a.flood){a.flood=sheet(this.pal,this.land,a.x-3.5,a.z-3.5,true);return}
        for(const [u,v] of [[-8,0],[8,0],[0,-8],[0,8]]){
          const x0=a.x-3.5+u,z0=a.z-3.5+v
          if(Math.abs(x0+3.5-x)>w+6||Math.abs(z0+3.5-z)>h+6||this.cache.has(x0+z0*10000))continue
          this.chunk(x0,z0);return
        }
      }
    }
  }
}
