import {C,calendar,HZ,DAY,at,type Frame,type Beast,type Species} from '../packages/contracts'
import {encode,hash32,Tile} from '../packages/core/terrain'
import {newWorld} from '../packages/core/world'
import {project} from '../packages/core/project'
import {Island} from '../apps/view/island'
import {fabric,type Papers} from '../apps/view/papers'
import {wicks} from '../apps/view/rig'
import {threatPose} from '../apps/view/wildlife'
import type {Coast} from '../apps/view/scene'

function check(ok:boolean,info:string){if(!ok)throw Error('Map art: '+info)}
function emptyCoast(papers:Papers,coast:Coast){
  const s=newWorld({size:'small',seed:'clear-water',tutorial:true},'plain')
  const f=structuredClone(project(s))
  const center=at(63,43)
  const t=calendar(0)
  const v=coast.v
  let frames=0
  for(const tile of [Tile.Sea,Tile.Ford]){
    const rle=encode(s.land.data.fill(tile))
    const world=new Island({...s.w.region,marks:[],rle,hash:hash32(rle).toString(16)},papers)
    for(const tick of [t.warning-1,t.warning,t.flood-1,t.flood,DAY])for(const reduce of [false,true]){
      v.start(center)
      world.draw(v,{...f,t:tick,me:{...f.me,...center}},calendar(tick),16,reduce)
      // Every empty coastal frame must consist exclusively of its terrain patches.
      // This excludes per-cell sprites, decorative water marks and paving overlays
      // even if someone changes their asset names or draw-order constants.
      check(v.cuts.length===world.active.length&&v.cuts.every(d=>d.ground&&d.width===8&&d.order===-10000),
        'extra sea / shoal layer at '+[tile,tick,reduce])
      frames++
    }
  }
  const sea=fabric(512,512,g=>g.drawImage(papers.ocean,0,0,512,512))
  const px=sea.getContext('2d')!.getImageData(0,0,512,512).data
  let white=0
  for(let j=0;j<px.length;j+=4)if(px[j]>145&&px[j+1]>155&&px[j+2]>155)white++
  check(white===0,'high-contrast streak in ocean wash')
  return frames
}
function drawings(papers:Papers){
  for(const id of ['clay','ironSand','flake','lensShard','fruit','stew','resin','hemp','water'] as const){
    const art=papers.item(id)
    check(art.width>30&&art.height>30&&art!==papers.get('well'),'bad inventory mapping: '+id)
  }
  for(const [a,b] of [['tinder','tinderLit'],['lantern','lanternLit'],['rush','sedge'],['rackEmpty','rackOne'],['rackOne','rack'],['pot','potCold'],['bridge','deck0'],['crate','eastCrate'],['resin','sapWood'],['stump','sapWood']]){
    check(papers.get(a).toDataURL()!==papers.get(b).toDataURL(),'identical states: '+a)
  }
  const cards=['post','sapWood','hollow','sapling','ropeOtter','saltCrab','rootVine','lampMoth','claw1','claw2','claw3','claw4','bellBeat0','bellBeat1','bellBeat2','bellBeat3']
  for(const card of cards){
    const p=papers.get(card),w=p.width,h=p.height
    const data=p.getContext('2d')!.getImageData(0,0,w,h).data
    const alpha=(x:number,y:number)=>data[4*(x+y*w)+3]
    for(let x=0;x<w;x++)check(Math.max(alpha(x,0),alpha(x,h-1))<120,'vertical clipping '+card)
    for(let y=0;y<h;y++)check(Math.max(alpha(0,y),alpha(w-1,y))<120,'horizontal clipping '+card)
  }
  return cards.length
}
function effects(coast:Coast,frame:Frame,example:Beast){
  const v=coast.v,p=coast.kit
  const hero=frame.actors.find(a=>a.id===frame.me.id)!
  const sample={...frame,paused:true,stations:[],targets:[],fauna:[],resources:[],drops:[],bait:[],threats:[],actors:[hero]}
  let threats=0,light=0
  const testRange=(kind:Species,dx:number,reduce:boolean)=>{
    const def=C.enemies[kind]
    const d=at(dx,0),point=at(2,3)
    const duration=Math.round(HZ*def.windup)
    if(def.shape!=='扇形'&&def.shape!=='直道'&&def.shape!=='圆形')throw Error('Unrecognised aim')
    const wind:NonNullable<Beast['wind']>={p:kind==='lampMoth'?at(0,2):point,range:def.reachM,
      width:def.widthM??0,angle:def.angleDeg??0,shape:def.shape,d,at:frame.t+duration,duration,tied:kind==='ropeOtter'}
    const b={...example,kind,wind,...point,facing:d,moving:false,hp:def.hp}
    const data=JSON.stringify(wind)
    const phases=new Set<string>()
    coast.options.reduced=reduce
    for(let i=0;i<5;i++){
      const t=frame.t+Math.floor(i*duration/5)
      const f={...sample,threats:[b],t}
      const key=threatPose(b,t,reduce)
      phases.add(key)
      coast.accept(f);coast.draw(coast.clock+40)
      const art=v.cuts.find(q=>q.p===p.get(key))
      check(!!art,'missing pose '+kind)
      if(kind==='saltCrab')check(art!.mirror===(dx<0)&&key.startsWith('claw'),'wrong attacking claw')
      if(kind==='ropeOtter')check(key==='ropeBite','rope must follow attack state')
      check(data===JSON.stringify(wind),'aim geometry mutated')
      threats++
    }
    if(reduce)check(phases.size===1,'unstable reduced pose '+kind)
    else if(kind==='bellBeast'||kind==='saltCrab')check(phases.size>=3,'windup phases '+kind)
  }
  for(const kind of Object.keys(C.enemies) as Species[])for(const dx of [-1,1])for(const reduce of [false,true])testRange(kind,dx,reduce)
  const plain={...example,kind:'ropeOtter' as const}
  check(threatPose({...plain,wind:null},frame.t,false)==='ropeOtter','idle otter rope')
  for(const facing of [at(0,1),at(0,-1),at(1,0),at(-1,0)])for(const reduce of [false,true])for(const oil of [false,true]){
    coast.options.reduced=reduce
    const a={...hero,facing,oil,torch:!oil,gear:oil?{waist:'lantern' as const}:{offHand:'tinder' as const}}
    const zone={x:a.x,z:a.z,radius:oil?5:4}
    const f={...sample,actors:[a],lightZones:[zone]}
    coast.accept(f);coast.draw(coast.clock+60)
    const sprite=v.cuts.find(d=>d.foot===166/192)!
    const point=wicks.get(sprite.p)?.[oil?'lamp':'torch']!
    const wick=coast.air.wicks[0]
    check(!!point&&!!wick&&wick.radius===zone.radius&&wick.x===zone.x&&wick.z===zone.z,'light radius/foot')
    check(Math.abs(wick.screenX-(v.X(a.x)+sprite.width*v.pp*(point.x/192-.5)))<.01,'light x')
    check(Math.abs(wick.screenY-(v.Y(a.z)+sprite.height*v.pp*(point.y/192-sprite.foot)))<.01,'light y')
    light++
  }
  coast.options.reduced=false
  return {threats,light}
}
// The foreground can cut ahead of the painter as a camera crosses a chunk.
// A suspended tile may only be published after all its pixels are complete.
function seasonalTerrain(coast:Coast,frame:Frame){
  const v=coast.v
  const region=coast.island!.region
  const world=new Island(region,coast.kit)
  const draw=(island:Island,t:number,x=0,z=0)=>{
    const center=at(x,z)
    v.start(center)
    island.draw(v,{...frame,t,me:{...frame.me,...center}},calendar(t),13.33,false)
    return v.cuts.filter(r=>r.ground&&r.width===8).map(r=>r.p)
  }
  const pixels=(p:HTMLCanvasElement)=>new Uint32Array(p.getContext('2d')!.getImageData(0,0,p.width,p.height).data.buffer)
  let checked=0,transitions=0
  const match=(hot:HTMLCanvasElement[],cold:HTMLCanvasElement[])=>{
    check(hot.length===cold.length&&hot.length>0,'missing terrain on switch')
    for(const [i,tile] of hot.entries()){
      check(tile.width===cold[i].width&&tile.height===cold[i].height,'different patch resolution')
      const a=pixels(tile),b=pixels(cold[i])
      for(let j=0;j<a.length;j++)if(a[j]!==b[j])throw Error('Incomplete patch '+[transitions,i,j])
      checked++
    }
  }
  const fresh=new Island(region,coast.kit)
  // Interrupt a strip with an unrelated synchronous draw, then return home.
  draw(world,0)
  const interrupted=draw(world,0,7.5,4)
  match(interrupted,draw(fresh,0,7.5,4))
  for(let i=0;i<1800;i++)draw(world,60*HZ)
  const prepared=new Set(world.active.flatMap(a=>[...a.tiles.values()]))
  const uploaded=[...prepared].filter(p=>v.textures.has(p))
  check(v.gl?uploaded.length>0:uploaded.length===0,'incorrect texture preparation path')
  for(let i=0;i<C.seasons.length;i++){
    const dawn=i*7*DAY,c=calendar(dawn)
    for(const local of [0,c.warning,c.flood]){
      const tick=dawn+local
      const surfaces=draw(world,tick)
      check(surfaces.every(p=>prepared.has(p)),'seasonal draw was cold '+[i,local])
      if(v.gl&&i>0)check(surfaces.every(p=>v.textures.has(p)),'missing prepared GPU texture')
      for(const [n,a] of world.active.entries()){
        const phase=!a.tidal||local===0?'low':local===c.warning?'rising':'high'
        check(a.tiles.get(c.season.id+':'+phase)===surfaces[n],'wrong season or tide '+[n,i,local])
      }
      match(surfaces,draw(fresh,tick))
      transitions++
    }
  }
  // A travelling camera must release old tints instead of retaining the whole island.
  const left=world.active.slice()
  for(let i=0;i<135;i++)draw(world,0,58,49)
  check(left.every(q=>![...world.cache.values()].includes(q)),'camera left a ring of old sheets')
  if(v.gl){
    // Old surfaces must be eligible for normal texture disposal once off screen.
    for(let i=0;i<=450;i++){v.start(at(58,49));v.render()}
    check(!uploaded.some(p=>v.textures.has(p)),'GPU retained the old season off screen')
  }
  match(draw(world,0),draw(fresh,0))
  return {transitions,checked,uploaded:uploaded.length}
}


export function auditArt(coast:Coast){
  const layers=emptyCoast(coast.kit,coast),cards=drawings(coast.kit)
  const s=newWorld({size:'medium',seed:'FOG-01',tutorial:true},'art')
  const frame=structuredClone(project(s))
  coast.open(s.w.region,frame)
  const terrain=seasonalTerrain(coast,frame)
  coast.open(s.w.region,frame)
  const measured=effects(coast,frame,s.w.beasts[0])
  const v=coast.v
  const tree={key:'brush-home',item:'brush' as const,x:2,z:1,count:0,cap:5,next:3,name:'松树'}
  const states=['hollow','sapling','pine','sapWood']
  const stages=[{...tree,planted:false},{...tree,planted:true},{...tree,planted:true,count:3},{...tree,count:1,item:'resin' as const}]
  for (const [i,n] of stages.entries()){
    coast.accept({...frame,resources:[n],drops:[],paused:true})
    coast.draw(coast.clock+60)
    const visible=states.filter(key=>v.cuts.some(d=>d.p===coast.kit.get(key)&&d.x===n.x&&d.z===n.z))
    check(visible.length===1&&visible[0]===states[i],'resource state '+states[i]+' got '+visible.join(','))
  }
  const landmarks=['east','far','west','pines','stone','cave1','cave2','cave3']
  for(const key of landmarks){
    const m=s.mark(key)
    Object.assign(s.player,at(m.x,m.z+(m.kind==='salt'?5:1.6)))
    const f=structuredClone(project(s))
    coast.open(s.w.region,f)
    const names:Record<string,string>={east:'mast',far:'streamer',west:'windPine',pines:'cedar',stone:'redShale',cave1:'saltCave',cave2:'tideCave',cave3:'bellCave'}
    const card=coast.kit.get(names[key])
    const has=()=>v.cuts.filter(q=>q.p===card&&Math.hypot(q.x-m.x,q.z-m.z)<8)
    const saved=has().map(d=>[d.x,d.z])
    check(saved.length>0,'missing landmark '+key)
    coast.accept({...f,resources:f.resources.filter(n=>n.item==='brush')});coast.draw(coast.clock+40)
    check(JSON.stringify(has().map(d=>[d.x,d.z]))===JSON.stringify(saved),'moved after harvest '+key)
  }
  return {layers,cards,resources:stages.length,landmarks:landmarks.length,...measured,...terrain}
}
