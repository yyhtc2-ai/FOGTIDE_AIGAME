// Test-only render fixture. The desktop build never includes this entry or the synthetic state.
import {at,HZ,DAY,calendar,LIFT,SCALE_Z,VIEW_HEIGHT,type Size} from '../packages/contracts'
import {newWorld} from '../packages/core/world'
import {Tile} from '../packages/core/terrain'
import {project} from '../packages/core/project'
import {Papers,atlasCells,plains,fetchPaper,fabric} from '../apps/view/papers'
import {auditArt} from './map-art'
import {Coast} from '../apps/view/scene'
async function start(){
 const papers=new Papers()
 await papers.load()
 const coast=new Coast(document.getElementById('host')!,papers,{soft:!location.hash,reduced:false,names:false})
 console.log('WebGL',coast.v.gl)
 if(coast.v.gl!==(location.hash==='#gpu'))throw Error('Expected render path unavailable')
 ;(window as any).auditArt=()=>auditArt(coast)
 ;(window as any).atlas=async()=>{
   let count=0
   for(const name of plains){
     if(name==='terrain')continue
     const img=await fetchPaper('art/'+name+'.png')
     const ink=fabric(img.width,img.height).getContext('2d',{willReadFrequently:true})!
     ink.drawImage(img,0,0)
     const pixels=ink.getImageData(0,0,img.width,img.height).data
     const alpha=(x:number,y:number)=>pixels[4*(y*img.width+x)+3]
     for(const {key,x,y,right,bottom} of atlasCells(name)){
       if(x<0||y<0||right>img.width||bottom>img.height||papers.get(key).width<5)throw Error('Empty cell '+key)
       for(let i=x;i<right;i++)if(alpha(i,y)>56||alpha(i,bottom-1)>56)throw Error('Row bleed '+key)
       for(let j=y;j<bottom;j++)if(alpha(x,j)>56||alpha(right-1,j)>56)throw Error('Column bleed '+key)
       count++
     }
   }
   return count
 }
 ;(window as any).go=(n:string,size:Size='medium',seed='FOG-01',validate=false)=>{
  const s=newWorld({size,seed,tutorial:true},'scene')
  coast.resize()
  s.ratio=coast.v.ratio
  let root:ReturnType<typeof at>|undefined
  const hero=s.player
  const w=s.w
  const {warning,flood}=calendar(0)
  if(n==='bridge'||n==='broken'){
    Object.assign(hero,at(n==='bridge'?10.5:7,1))
    if(n==='broken')w.ropeHits=2
  }
  if(n==='ford'||n==='warning'||n==='flood'||n==='planks'){
    Object.assign(hero,at(0,n==='flood'?-3:-6))
    if(n==='warning')w.t=warning
    if(n==='flood'||n==='planks')w.t=flood
    if(n==='planks')w.structures.push({...w.structures[0],key:'test-span',kind:'bridge',x:0,z:-6})
  }
  if(n==='edge'){
    // Root lies in the next (not yet visible) terrain patch.
    const tree=s.land.data.findIndex((k,i)=>k===Tile.Tree&&s.land.center(i).z%8===0)
    if(tree<0)throw Error('Missing boundary tree')
    const q=root=s.land.center(tree)
    Object.assign(hero,at(q.x,q.z-.7+(LIFT-VIEW_HEIGHT/2)/SCALE_Z))
  }
  if(['outside','lit','lip','entry','underground'].includes(n)){
    const q=s.mark('cave1')
    let edge
    for(let dx=-4;dx<=4;dx++)for(let dz=-4;dz<=4;dz++){
      const x=Math.round(q.x)+dx,z=Math.round(q.z)+dz
      if(s.land.get(x,z)===Tile.Gallery&&s.land.ok(x,z+1,false)&&s.land.get(x,z+1)!==Tile.Gallery)edge={x,z}
    }
    if(!edge)throw Error('Missing cave lip')
    Object.assign(hero,at(edge.x,edge.z+(n==='outside'?.66:n==='lip'?.35:0)))
    if(n==='entry')Object.assign(hero,at(q.x,q.z+.2))
    if(n==='lit'||n==='lip')hero.pack.gear.offHand={...s.make('tinder'),light:true}
  }
  if(n==='north')Object.assign(hero,at(0,-11))
  if(n==='coast')Object.assign(hero,at(6.4,.9))
  if(n==='sea')Object.assign(hero,at(145,-10))
  if(n==='cave'){const q=s.mark('cave1');hero.x=q.x;hero.z=q.z+3}
  if(n==='night'){w.t=414*HZ;w.fuel=69*HZ}
  if(n==='dead'){hero.down=w.t-HZ*6;hero.hp=0}
  if(n==='rain'){w.t=14*DAY+43*HZ;w.fuel=20*HZ}
  if(n==='frost'){w.t=23*DAY+335*HZ;w.fuel=70*HZ}
  if(n==='attack'){
    Object.assign(hero,at(-14,-5))
    const b=s.w.beasts[5]
    b.active=true
    b.wind={shape:'直道',at:w.t+16,p:at(-15,-5),range:3.2,d:at(.94,.34),width:1.2,angle:0}
  }
  if(n==='bare'){hero.pack.gear.body=null;hero.pack.gear.head=null;hero.pack.gear.mainHand=hero.pack.bag[1]}
  s.clock=calendar(s.t)
  const f=validate?structuredClone(project(s)):project(s)
  const t=performance.now()
  coast.open(s.w.region,f)
  const elapsed=performance.now()-t
  const captions=new Map<string,number>()
  const caption=coast.air.caption
  if(validate&&(n==='broken'||n==='flood')){
    coast.air.caption=function(...args){
      captions.set(args[2],args[1])
      caption.apply(this,args)
    }
  }
  const t2=performance.now()
  for(let i=0;i<4;i++)coast.draw(performance.now())
  coast.air.caption=caption
  if(validate){
    const {v,island}=coast,draw=v.cuts
    const check=(ok:boolean,what:string)=>{if(!ok)throw Error([size,seed,n,what].join(' / '))}
    check(v.gl===!!location.hash,'unexpected renderer')
    check(draw.every((d,i)=>d.p.width>0&&d.p.height>0&&d.alpha>=0&&d.alpha<=1&&
      Number.isFinite(d.order+d.x+d.z+d.height+d.width)&&(!i||d.order>=draw[i-1].order)),'invalid texture or sorting')
    const ground=draw.filter(d=>d.ground&&d.width===8)
    check(ground.length===island!.active.length,'missing floor')
    const player=draw.find(d=>d.foot===166/192&&d.x===hero.x&&d.z===hero.z)!
    check(!!player,'player was not drawn')
    if(n==='flood')check(![...captions.keys()].some(txt=>/潮道/.test(txt)),'floating tide sign')
    if(n==='broken'){
      const name=captions.get(hero.name),notice=captions.get('断桥')
      check(name!==undefined&&notice!==undefined&&name-notice>=Math.max(18,v.pp*.45),'notice overlaps player name')
    }
    check(draw.filter(d=>d.p===papers.get('shade')||d.p===papers.get('ring')).every(d=>d.order< -500),'shadow above objects')
    if(n==='bridge'){
      // Twelve stacked torches must not turn the overlay into an opaque patch.
      const {air}=coast,g=air.ink
      const alphaAtFeet=(count:number)=>{
        const lights=Array.from({length:count},()=>({x:hero.x,z:hero.z,radius:4}))
        g.clearRect(0,0,v.w,v.h)
        air.air({...f,lightZones:lights},s.clock,f.actors,f.t,true)
        const x=v.X(hero.x)*air.canvas.width/v.w,y=v.Y(hero.z)*air.canvas.height/v.h
        return g.getImageData(x,y,1,1).data[3]
      }
      const one=alphaAtFeet(1),crowd=alphaAtFeet(12)
      check(one>80&&one<200&&crowd>60&&crowd<=one+8,'stacked light washed out player')
      coast.draw(performance.now())
    }
    if(n==='bridge'||n==='broken'){
      const parts=draw.filter(d=>d.width===7.78)
      check(parts.length===2&&parts[0].order<player.order&&player.order<parts[1].order,'rail does not enclose actor')
      const front=parts[1].p
      check(!front.getContext('2d')!.getImageData(0,front.height-1,front.width,1).data.some((p,i)=>i%4===3&&p),'clipped rope ends')
      const middle=parts[0].p.getContext('2d')!.getImageData(360,128,140,56).data
      check(middle.some((a,i)=>i%4===3&&a>120)===(n==='bridge'),'broken span still drawn')
    }
    if(n==='ford'||n==='warning'||n==='flood'||n==='planks'){
      check(!draw.some(d=>d.order> -10000&&d.order< -8200),'terrain has detached marks')
      const center=island!.active.find(a=>a.x===3.5&&a.z===-4.5)!
      const state=center.tiles.get(s.clock.season.id+':'+(n==='ford'?'low':n==='warning'?'rising':'high'))
      check(!!state&&ground.some(d=>d.p===state),'wrong tidal material')
      const rgb=state!.getContext('2d')!.getImageData(7,70,20,20).data
      let warmth=0
      for(let i=0;i<rgb.length;i+=4)warmth+=(rgb[i]-rgb[i+2])/400
      check(n==='ford'?warmth>35:n==='warning'?warmth> -38&&warmth<50:warmth< -40,'shoal temperature '+warmth)
      if(n==='planks')check(draw.some(d=>d.ground&&d.x===0&&d.z===-6&&d.p===papers.get('deck0')),'missing planks')
      if(n==='flood'){
        // The west patch has no crossing, but its edge samples the ford at x=0.
        for(const a of island!.active){
          const x=a.x-3.5,z=a.z-3.5
          let near=false
          for(let i=-1;i<=8;i++)for(let j=-1;j<=8;j++)if(s.land.get(x+i,z+j)===Tile.Ford)near=true
          const flood=a.tiles.get(s.clock.season.id+':high')
          if(near)check(!!flood&&ground.some(d=>d.p===flood),'dry seam at '+x+','+z)
        }
      }
    }
    if(root)check(draw.some(d=>d.order===root!.z-.015&&Math.abs(d.x-root!.x)<1&&d.height>1),'crown popped off screen')
    if(n==='outside'||n==='entry'){
      check(draw.some(d=>d.p===papers.get('saltCave')),'lost entrance')
      const a=coast.air.ink.getImageData(0,0,coast.air.canvas.width,coast.air.canvas.height).data
      let blackout=0
      for(let j=0;j<a.length;j+=4)if(a[j]===4&&a[j+1]===8&&a[j+2]===13&&a[j+3]===255)blackout++
      check(blackout<16,'opaque tile masks on surface')
    }
    if(['lit','lip','underground'].includes(n)){
      check(s.inCave(hero)&&f.exposed===(n==='underground'),'cave light state')
      check(!draw.some(d=>d.p===papers.get('saltCave')),'outside entrance visible underground')
      check(coast.hits.every(p=>s.inCave(p)),'surface hover leaking underground')
    }
  }
  const warmMs=(performance.now()-t2)/4
  let swept=0
  // Keep one renderer and the same chunk cache while crossing the gallery lip,
  // or moving the camera and passing both tidal thresholds.
  if(validate&&(n==='lip'||n==='ford')){
    const {v}=coast,x=hero.x,z=hero.z
    const gl=v.renderer?.getContext()
    const buffer=new Uint8Array(v.root.width*v.root.height*4)
    v.renderer?.setClearColor(0xff00ff)
    for(let i=0;i<8;i++){
      if(n==='lip'){
        hero.z=z+[0,.25,.6,.23,-.2,-.28,.32,-.2][i]
        w.t++
      }else{
        w.t=[warning-1,warning,warning+1,flood-1,flood,flood+1,DAY,DAY+1][i]
        Object.assign(hero,at(x+i*.271,z+i*.121))
      }
      s.clock=calendar(s.t)
      const next=structuredClone(project(s))
      next.paused=true
      coast.accept(next)
      if(v.flat){
        v.flat.save();v.flat.resetTransform()
        v.flat.fillStyle='#ff00ff';v.flat.fillRect(0,0,v.root.width,v.root.height);v.flat.restore()
      }
      coast.draw(performance.now())
      if(gl)gl.readPixels(0,0,v.root.width,v.root.height,gl.RGBA,gl.UNSIGNED_BYTE,buffer)
      const p=gl?buffer:v.flat!.getImageData(0,0,v.root.width,v.root.height).data
      for(let j=0;j<p.length;j+=4)if(p[j]===255&&p[j+1]===0&&p[j+2]===255)throw Error('Gap in terrain '+[size,n,i,j/4])
      if(n==='lip'){
        const inside=s.inCave(hero)
        if(coast.hits.some(q=>s.inCave(q)!==inside)||v.cuts.some(d=>d.p===papers.get('saltCave'))===inside)
          throw Error('Stale objects at cave boundary '+[size,i])
      }else if(s.clock.closed!==coast.island!.active.some(a=>v.cuts.some(d=>d.p===a.tiles.get(s.clock.season.id+':high')))){
        throw Error('Stale tide texture '+[size,i])
      }
      swept++
    }
    v.renderer?.setClearColor(0x1b4b58)
    coast.open(s.w.region,f)
    for(let i=0;i<4;i++)coast.draw(performance.now())
  }
  if(validate&&root){
    // Exercise both sides of one canopy on the same cache, with a single actor.
    const {v}=coast
    const q=root
    const canopy=()=>v.cuts.find(d=>d.order===q.z-.015&&Math.abs(d.x-q.x)<1&&d.height>1)!
    const x=canopy().x
    const pose=(offset:number)=>{
      const me={...f.me,x,z:q.z+offset}
      const actor={...f.actors.find(a=>a.id===me.id)!,x,z:me.z}
      coast.accept({...f,me,actors:[actor],paused:true})
      for(let j=0;j<4;j++)coast.draw(coast.clock+60)
      return canopy().alpha
    }
    if(pose(-.6)>.31||pose(.6)<.99)throw Error('Canopy opacity stuck '+seed)
    coast.open(s.w.region,f)
  }
  return {ms:Math.round(elapsed),warmMs,swept,count:coast.v.cuts.length}
 }
}
start().catch(e=>{console.error(e);throw e})
