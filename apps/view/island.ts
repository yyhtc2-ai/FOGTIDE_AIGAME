import {C,type Position,type Frame,VIEW_HEIGHT,SCALE_Z,clamp,type Region,type Time,type Mark} from '../../packages/contracts'
import {Land,Tile,localRandom,hash32} from '../../packages/core/terrain'
import {fabric,brush,type Papers,type Paper} from './papers'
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
type Chunk={x:number;z:number;last:number;seen:number;tiles:Map<string,Paper>;inside?:Paper;tidal:boolean;flora:Bush[]}
function mix(a:Float32Array,i:number,x:number,z:number){
  return ((1-x)*a[i]+x*a[i+1])*(1-z)+((1-x)*a[i+H]+x*a[i+H+1])*z
}
function palette(p:Papers){
  const s=p.mineral.width/2
  const g=fabric(M*2,M*2).getContext('2d',{willReadFrequently:true})!
  for(let i=0;i<4;i++){
    const x=i%2,z=i>>1
    if(i===2){g.drawImage(p.ocean,0,M,M,M);continue}
    g.drawImage(p.mineral,x*s+9,z*s+10,s-19,s-20,x*M,z*M,M,M)
  }
  const data=g.getImageData(0,0,2*M,2*M).data
  for(let y=0;y<M;y++)for(let x=0;x<M;x++){
    const l=(M+x+y*2*M)*4
    if(data[l]>182)for(let c=0;c<3;c++)data[l+c]=data[l+c]*.78+[34,28,16][c]
  }
  return data
}
type Tide='low'|'rising'|'high'
const voidTile=fabric(4,4,g=>{g.fillStyle='#04080d';g.fillRect(0,0,4,4)})
// Foreground draws share a set of halo samples. A suspended paint job owns its
// halo, so drawing another tile between strips cannot change its shoreline.
const buffers=()=>Array.from({length:15},()=>new Float32Array(H*H))
const field=buffers()
function* paint(pal:Uint8ClampedArray,land:Land,X:number,Z:number,tide:Tide,inside=false,season="spr",marks:Mark[]=[],rows=0):Generator<void,Paper>{
  const [sea,green,rock,ford,gallery,path,pine,heath,meadow,beach,shadow,sun,bay,ridge,shore]=rows?buffers():field
  const within=(id:string)=>marks.find(m=>m.id===id&&Math.abs(m.x-X-4)<15&&Math.abs(m.z-Z-4)<15)
  const salt=within('saltbay'),stone=within('stone'),strand=within('beach')
  const summer=season==='sum',autumn=season==='aut',winter=season==='win'
  let caves=false,hasTide=false
  for(let v=0,i=0;v<H;v++)for(let u=0;u<H;u++,i++){
    const k=land.get(X+u-2,Z+v-2)
    sea[i]=water(k)?1:0
    green[i]=baseGreen[k];rock[i]=baseRock[k]
    ford[i]=k===Tile.Ford?1:0
    gallery[i]=k===Tile.Gallery?1:0
    path[i]=k===Tile.Trail?1:0
    pine[i]=k===Tile.PineFloor||k===Tile.Tree?1:0
    heath[i]=k===Tile.Moor?1:0
    meadow[i]=k===Tile.Meadow?1:0
    beach[i]=k===Tile.Beach?1:0
    shadow[i]=k===Tile.Rock?1:0
    sun[i]=k===Tile.Sun?1:0
    const x=X+u-2,z=Z+v-2
    bay[i]=salt?weight((7-Math.hypot(x-salt.x-3,z-salt.z))*.5):0
    ridge[i]=stone?weight((8-Math.hypot(x-stone.x,z-stone.z))*.5):0
    shore[i]=strand?weight((5-Math.hypot(x-strand.x,z-strand.z))*.7):0
    if(gallery[i])caves=true
    if(ford[i])hasTide=true
  }
  if(inside&&!caves)return voidTile
  const g=fabric(N,N).getContext('2d')!
  const patch=g.createImageData(N,N),px=patch.data
  const grass=M*4,waterY=M*(M*2)*4
  const high=tide==='high',rising=tide==='rising'
  let i=0
  for(let v=0;v<N;v++){
    if(rows&&v&&v%rows===0)yield
    const z=(v+.5)/DENSITY-.5+Z
    const wind=Math.sin(z*5.12)*.073+Math.sin(z*1.8)*.083
    const sz=mirror(z*23.48+307)*1024
    const swirl=Math.sin(z*.83)*6
    for(let u=0;u<N;u++,i+=4){
      const x=(u+.5)/DENSITY-.5+X
      const j=(mirror(z*30.31+211+Math.sin(x*.45)*14+x*4.9)*1024+mirror(x*39.3+z*8.91+137))*4
      const grain=pal[j+grass]*.00265-.35
      const ox=(x-X)+2+wind+grain
      const oy=(z-Z)+2+(Math.sin(x*2.61+z*.6)*.09+Math.sin(x*8.91)*.04+grain*.74)
      const qx=ox|0,qz=oy|0,index=qx+qz*H
      const fx=weight(ox-qx),fz=weight(oy-qz)
      const cavern=caves?mix(gallery,index,fx,fz):0
      const lip=weight((cavern-.05)*1.14)
      px[i+3]=255
      if(inside){
        for(let c=0;c<3;c++){
          const wall=c===0?4:c===1?8:13
          px[i+c]=wall+lip*(pal[j+c+grass+waterY]*.89-wall)
        }
        continue
      }
      const shoal=hasTide?mix(ford,index,fx,fz):0
      const rim=mix(sea,index,fx,fz)+(high?shoal:0)
      const deep=weight((rim-.38)*4.2)
      // Only the dedicated unmarked ocean wash contributes to the water.
      if(deep>0){
        const b=(sz+mirror(x*31.6+swirl))*4+waterY
        const a=(mirror(z*14.37-x*6.6)*1024+mirror(x*20.38+z*7.2))*4+waterY
        const tideLight=weight((.98-rim)*2.25)
        const l=weight((pal[j] - 160)*.014)
        for(let c=0;c<3;c++){
          const blue=pal[b+c]*(.71-.33*l)+pal[a+c]*(.22+.33*l)
          px[i+c]=blue+(c===0?7:c===1?4:-1)+tideLight*(c===0?41:c===1?55:31)
        }
        if(deep===1)continue
      }
      const slate=mix(rock,index,fx,fz)
      const greenTone=mix(green,index,fx,fz)
      const mossAmt=weight((greenTone+grain*.62-.05)*1.12)*(1-slate*.77)
      const clay=1-mossAmt-slate
      const trees=mix(pine,index,fx,fz)
      const mire=mix(heath,index,fx,fz)
      const grassland=mix(meadow,index,fx,fz)
      const fruiting=weight((grain+.18)*3.9)
      const landHeat=mix(sun,index,fx,fz)
      const road=mix(path,index,fx,fz)
      const rut=weight((.25-Math.abs(road-.65)+grain*.39)*4.7)*(.34+.66*fruiting)
      const cliff=mix(shadow,index,fx,fz)
      const scree=slate*(1-cliff)
      const dry=mix(beach,index,fx,fz)
      const damp=weight((rim+.09*dry-.012)*3.8)
      const dark=1-.12*greenTone-.065*slate-.13*trees-.18*cliff-.14*rut-.26*damp
      const loam=weight((mire*1.12+grain*2-.54)*1.7)
      // Intertidal sediment is a continuous sand body. Narrow channels collect
      // water first, then wet sand darkens, then deep water covers the whole bed.
      const shoalAmt=high?0:weight((shoal-.04)*1.54)
      let striae=0,pool=0
      if(shoalAmt>0){
        const bend=z*1.62+Math.sin(x*1.58+z*1.23)*.45+Math.sin(x*2.4-z*2.1)*.19+Math.sin(z*3+1.6*x)*.095
        const sill=Math.sin(bend*4.7+grain*2.5+x*1.7)
        const fine=Math.sin(bend*10.4+grain*3)
        striae=sill*12+fine*4+grain*37+fruiting*4
        pool=weight((.33-shoal+.4*rim-sill*.21-grain+Math.sin(x*4.1+z*2.15)*.097+(rising?.69:.12))*2.1)
      }
      const low=weight((.2-Math.abs(rim-.22)+grain*.36)*4.7)*dry
      const arc=strand?mix(shore,index,fx,fz)*weight((.82-Math.abs(z-7.85+.083*(x-4.3)**2-grain*1.7))*1.35):0
      const inlet=salt?mix(bay,index,fx,fz)*weight((.42-Math.abs(.5-shoal)+grain)*2.45):0
      const vein=stone?mix(ridge,index,fx,fz)*weight((.52-Math.abs(z-stone.z-.27*(x-stone.x)-Math.sin(x*1.19)*.16)+grain)*1.93):0
      const wetMark=autumn?weight((grain+.065)*6)*(road*.09+rut*.25):0
      const snow=winter?weight((cliff-.12)*1.55)*weight((.95-cliff)*2)*fruiting:0
      const baked=summer?weight(1-greenTone-slate)*(1-damp):0
      for(let c=0;c<3;c++){
        const stone=pal[j+c+grass+waterY]
        const leaf=pal[j+grass+c]
        const soil=pal[j+c]
        const pigment=(soil*clay+leaf*mossAmt+stone*slate)*dark
        const cooler=trees*(c===0?-14:c===1?2:13)+loam*(c===0?-10:c===1?12:14)
        const sunny=grassland*(c===0?-6:c===1?18+fruiting*10:4)+landHeat*(c===0?10:c===1?2:-6)
        const surface=pigment+cooler+sunny+road*(c===0?4:9)-scree*(stone-116)*.48+low*(c===0?-10:c===1?3:11)
        const sand=(c===0?192:c===1?153:104)+(soil-(c===0?222:c===1?178:128))*.53+striae
        const mud=sand+(rising?(c===0?-69:c===1?-28:9):0)
        const bed=mud+pool*((c===0?72:c===1?124:125)+striae*.42-mud)
        const relief=surface+(bed-surface)*shoalAmt
        const bank=(arc*.9+inlet)*(c===0?-44:c===1?-19:0)
        const streak=vein*(c===0?46:c===1?-8:-25)
        const ground=relief*(1-wetMark)+bank+streak+baked*(c===0?13:c===1?5:-6)+snow*(c===0?57:79)
        const rockLip=stone*.5+(c===0?9:c===1?12:15)
        const landTone=ground+(rockLip-ground)*lip
        px[i+c]=landTone+(px[i+c]-landTone)*deep
      }
    }
  }
  g.putImageData(patch,0,0)
  if(inside)return g.canvas
  // Ground brushwork stays under the furniture. No repeating tokens on a path or the sea.
  for(let n=0;n<32;n++){
    const x=localRandom(X*32+n,Z,1025)*(BLOCK-1),z=localRandom(X*32+n,Z,8500)*(BLOCK-1)
    const k=land.get(x+X,z+Z)
    if(water(k)||k===Tile.Ford||k===Tile.Gallery)continue
    const b=localRandom(X+n,Z,711)
    g.save();g.translate((x+.5)*DENSITY,(z+.5)*DENSITY)
    g.scale(.4+b*.66,.4+b*.62);g.rotate((localRandom(n+Z,X,911)-.5)*1.14)
    const {line,disc}=brush(g)
    if(k===Tile.PineFloor||k===Tile.Tree){
      disc(0,0,14,4,'#283b3727')
      line('M-8-5L2 0M-12-2L3 1M-9 3L1 2M2-2L6-4','#553c3083',1.4)
      line('M-7-4L0 0M-4 2L3 2','#e299516b',1.15)
    }else if(k===Tile.Sun&&n%3===0){
      line('M-12 2L-4-1L1 1L9-2M1 1L3 5L7 7M-4-1L-5-4','#8b533658',1.25)
    }else if(k===Tile.Rock||k===Tile.Shale||n%2===0||k===Tile.Trail||k===Tile.Soil){
      if(k===Tile.Shale&&n%4!==1){g.restore();continue}
      const stone=k===Tile.Rock||k===Tile.Shale
      disc(0,0,6,1.8,stone?'#342f374b':'#632f1947');disc(-6,-1,3,2,stone?'#3a363c62':'#ac663d50')
      disc(-5,-2,2.5,.75,'#fff0cf59')
    }else if(k!==Tile.Beach){
      line('M2 2L-4-6M3 1L6-9M4 1Q10-6 14-5','#5038186b',2.1)
      line('M1 0L-6-8M5 0L8-10M7-1Q13-7 17-6','#ffdfa157',1.75)
    }
    g.restore()
  }
  return g.canvas
}


export function makeRope(broken:boolean,frontOnly=false){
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
          const d=broken?k===0?'M51-68Q187-15 268 -4':'M805-68Q722-22 621 -6':'M51-68Q422-1 805-68'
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
    if(frontOnly){railing(true);return}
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
  })
}

type Job={a:Chunk;id:string;paint:Generator<void,Paper>}

function finish(job:Generator<void,Paper>){
  for(;;){
    const result=job.next()
    if(result.done)return result.value
  }
}
const phase=(c:Time,a:Chunk):Tide=>!a.tidal?'low':c.closed?'high':c.foam?'rising':'low'
const tides:Tide[]=['low','high','rising']
export class Island{
  private job?:Job
  private held=0
  private cx=NaN
  private cz=NaN
  land:Land
  seed:number
  pal:Uint8ClampedArray
  cache=new Map<number,Chunk>()
  bridge=[makeRope(false),makeRope(true)]
  railing=[makeRope(false,true),makeRope(true,true)]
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
    // Sampling blends into neighbouring cells. A ford outside the patch can
    // change its edge pixels even on an adjoining patch with no tidal cells.
    let tidal=false
    for(let z=Z-2;z<=Z+BLOCK+1&&!tidal;z++)for(let x=X-2;x<=X+BLOCK+1;x++){
      if(this.land.get(x,z)===Tile.Ford){tidal=true;break}
    }
    const chunk:Chunk={x:X+BLOCK/2-.5,z:Z+BLOCK/2-.5,tidal,tiles:new Map(),seen:0,flora:[],last:this.serial}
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
        else if(R(4)<.39)add('spire',1.4+R(6)*1.17,true,.72,.93)
        else add('rock',1.65+R(6)*1.38,true,.84,.91)
      }
      // All trees, including the seeded terrain cells, are drawn by the interactive forest pass.
      if(water(k)||k===Tile.Ford||k===Tile.Gallery||k===Tile.Rock||k===Tile.Tree)continue
      const cover=k===Tile.PineFloor?.28:k===Tile.Meadow?.24:k===Tile.Moor?.19:k===Tile.Sun?.12:
        k===Tile.Soil?.024:k===Tile.Trail?.018:k===Tile.Beach?.038:.085
      if(R(5)<cover&&!(x*x+z*z<7.2)){
        if((x-5.6)**2+(z-6.1)**2<13||(x+5.5)**2+(z+4)**2<2)continue
        const big=cover>.1
        const name=k===Tile.Shale?R(0)<.56?'sedge':'turf':
          R(0)<.09?'bloom':R(0)<.24?'bush':R(0)<.54?'turf':R(0)<.63?'amber':R(0)<.70?'drift':'sedge'
        add(name,(big?.67:.38)+R(4)*(big?.91:.42),false,big?.75:.62,.94,(R(3)-.5)*.66,(R(4)-.5)*.7)
      }
    }
    return chunk
  }
  // A visible tile must match both the current season and the live tide. If a
  // move overtakes the painter, finish that exact surface before presenting it.
  private texture(a:Chunk,season:string,tide:Tide){
    const id=season+':'+tide
    let p=a.tiles.get(id)
    if(!p){
      if(this.job?.a===a&&this.job.id===id){
        p=finish(this.job.paint)
        this.job=undefined
      }else{
        p=finish(paint(this.pal,this.land,a.x-3.5,a.z-3.5,tide,false,season,this.region.marks))
      }
      a.tiles.set(id,p)
    }
    return p
  }
  private queue(a:Chunk,season:string,tide:Tide){
    const id=season+':'+tide
    if(a.tiles.has(id))return false
    this.job={a,id,paint:paint(this.pal,this.land,a.x-3.5,a.z-3.5,tide,false,season,this.region.marks,12)}
    return true
  }
  private prepare(c:Time,x:number,z:number,w:number,h:number){
    const season=c.season.id
    const near=this.active
    // Nearest block boundary comes first, including where two edges enter at once.
    const left=near[0],right=near[near.length-1]
    let edge:Chunk|undefined,distance=BLOCK+3
    for(let v=left.z-BLOCK;v<=right.z+BLOCK;v+=BLOCK)for(let u=left.x-BLOCK;u<=right.x+BLOCK;u+=BLOCK){
      if(u>=left.x&&u<=right.x&&v>=left.z&&v<=right.z)continue
      const gap=Math.max(Math.abs(u-x)-w,Math.abs(v-z)-h)
      if(gap>distance)continue
      const b=this.chunk(u-3.5,v-3.5)
      if(!b.tiles.has(season+':'+phase(c,b))){edge=b;distance=gap}
    }
    if(edge&&distance<=BLOCK/2+3){this.queue(edge,season,phase(c,edge));return}
    for(const a of near)if(a.tidal&&this.queue(a,season,c.closed?'low':c.foam?'high':'rising'))return
    if(edge){this.queue(edge,season,phase(c,edge));return}
    const settled=this.held>=40
    if(!settled&&(c.seq%7!==0||!c.closed))return
    const order=C.seasons.findIndex(s=>s.id===season)
    // Dawn always starts at low tide. All other variants are optional and
    // never replace what is on screen until an exact key matches the clock.
    for(const tide of tides)for(let i=1;i<=C.seasons.length;i++){
      if(!settled&&(tide!=='low'||i!==1))return
      const other=C.seasons[(order+i)%C.seasons.length].id
      for(const a of near)if((tide==='low'||a.tidal)&&this.queue(a,other,tide))return
    }
  }
  draw(stage:Stage,f:Frame,c:Time,elapsed:number,reduce:boolean){
    const season=c.season.id
    const x=stage.x,z=stage.z,w=stage.spanX/2+.05,h=stage.spanZ/2+.06
    this.active.length=0
    this.serial++
    const startX=Math.floor((x-w+.5)/BLOCK)*BLOCK,endX=x+w+.5
    const startZ=Math.floor((z-h+.5)/BLOCK)*BLOCK,endZ=z+h+.5
    const inside=this.land.get(f.me.x,f.me.z)===Tile.Gallery
    // The foot can be outside a visible tile while the crown is still on screen.
    // Build only the object list here. Terrain work in the fringe is sliced below.
    for(let Z=startZ-BLOCK;Z<=endZ+BLOCK;Z+=BLOCK)for(let X=startX-BLOCK;X<=endX+BLOCK;X+=BLOCK){
      const core=X>=startX&&X<=endX&&Z>=startZ&&Z<=endZ
      if(!core&&(inside||X+BLOCK<x-w-9||X>x+w+9||Z+BLOCK<z-h-9||Z>z+h+9))continue
      const a=this.chunk(X,Z)
      if(core){
        this.active.push(a)
        a.seen=this.serial
        const p=inside?(a.inside??=finish(paint(this.pal,this.land,X,Z,'low',true)))
          :this.texture(a,season,phase(c,a))
        if(!inside&&stage.gl&&this.serial%60===0)stage.retain(a.tiles.values())
        stage.floor(p,a.x,a.z,BLOCK)
      }
      if(inside)continue
      // Only broad foreground crowns fade, not the cliff on the other side of a river.
      for(const p of a.flora){
        if(!stage.within(p.x,p.z,Math.max(p.width/2,p.height)))continue
        let opacity=1
        if(p.canFade){
          const fade=f.actors.some(q=>stage.depth(q.x-p.x,q.z-p.z)<=.04&&stage.depth(p.x-q.x,p.z-q.z)<p.height*1.15&&Math.abs(stage.right(q.x-p.x,q.z-p.z))<p.width*.39+.14)
          const target=fade?.30:1,prev=this.fading.get(p.id)??1
          opacity=reduce?target:prev+clamp(target-prev,-elapsed/190,elapsed/190)
          if(opacity===1)this.fading.delete(p.id)
          else this.fading.set(p.id,opacity)
          stage.cut(this.papers.get('shade'),p.x,p.z,p.width*.81,-7020,.53,.56)
        }
        // Don't put a decorative clump in front of a gatherable, or a crown over the light.
        if(!p.canFade&&f.resources.some(q=>q.count&&Math.abs(q.x-p.x)<p.width*.47+.41&&p.z-q.z>-.24&&p.z-q.z<p.height+.23))continue
        if(p.canFade&&f.stations.some(q=>q.kind==='beacon'&&Math.abs(q.x-p.x)<p.width*.49+.88&&Math.abs(q.z-p.z)<p.height*.82))opacity*=.29
        const name=season==='aut'&&p.name==='bush'&&(p.id%3)?'amber':p.name
        stage.cut(this.papers.season(name,season),p.x,p.z,p.width,p.z-.015,opacity,p.foot,p.flip,p.height)
      }
    }
    // Drop speculative seasons outside the visible area, then the old ring.
    if(this.cache.size>54||this.serial%60===0)for(const [key,a] of this.cache){
      if(a.last<this.serial-75){this.cache.delete(key);continue}
      if(a.seen<this.serial-30)for(const id of a.tiles.keys())if(!id.startsWith(season+':'))a.tiles.delete(id)
    }
    if(!inside&&stage.within(10.5,1,5)){
      const state=f.ropeHits>=2?1:0
      if(!stage.heading){
        stage.cut(this.bridge[state],10.5,1,7.78,-8000,1,.74)
        stage.cut(this.railing[state],10.5,1,7.78,1.55,1,.74)
      }else{
        const depth=7.78*210/860/SCALE_Z
        stage.floor(this.bridge[state],10.5,1-.24*depth,7.78,-8000,depth)
        stage.floor(this.railing[state],10.5,1-.24*depth,7.78,-7999,depth)
      }
    }
    if(inside){this.job=undefined;return}
    if(this.job&&(Math.abs(this.job.a.x-x)>w+12||Math.abs(this.job.a.z-z)>h+12))this.job=undefined
    this.held=Math.abs(x-this.cx)+Math.abs(z-this.cz)<.001?this.held+1:0
    this.cx=x;this.cz=z
    if(!this.job)this.prepare(c,x,z,w,h)
    const job=this.job
    // One job, 12 scanlines per slice. The 25 Hz fallback can use more rows
    // per draw to stay ahead of a sprint without doing a full strip of tiles.
    const slices=!stage.gl&&elapsed>=29?8:3
    for(let n=0;job&&n<slices;n++){
      const result=job.paint.next()
      if(result.done){
        job.a.tiles.set(job.id,result.value)
        stage.prime(result.value)
        this.job=undefined
        break
      }
    }
  }
}
