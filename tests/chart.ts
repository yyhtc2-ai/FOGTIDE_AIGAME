// Browser-only fixtures for the map panel. Exercise production drawing, CSS and hit testing.
import {P,calendar,at,type Size} from '../packages/contracts'
import {newWorld} from '../packages/core/world'
import {project} from '../packages/core/project'
import {Land,Tile} from '../packages/core/terrain'
import type {Coast} from '../apps/view/scene'
import {UI,el} from '../apps/view/layout'
import {Chart,mapPanel} from '../apps/view/chart'
import {baseChart,colors} from '../apps/view/atlas'

const assert=(ok:boolean,message:string)=>{if(!ok)throw Error(message)}
function probe(){
  const land=new Land('small'),n=land.n,k=n/8
  land.data.fill(Tile.Sea)
  for(let z=-8;z<8;z++)for(let x=-8;x<8;x++)if(x<=-2)land.data[land.index(x,z)]=Tile.Trail
  const visited=[k/2-1+(k/2-1)*k]
  const sample=(rising=false,closed=false)=>baseChart(land,visited,closed,rising,true,17,2,384,256,-4,-4,'fixture')
  const image=sample(),g=image.paper.getContext('2d')!
  const at=(x:number,z:number,b=image)=>b.paper.getContext('2d')!.getImageData(Math.floor((x-b.left)*b.density),Math.floor((z-b.top)*b.density),1,1).data
  assert(at(-1,-2)[3]===255&&at(0,-2)[3]===0&&at(-4,0)[3]===0,'terrain leaked into unvisited paper')
  const edge=g.getImageData(Math.round((-2-image.left)*image.density),Math.round((-4-image.top)*image.density),image.density,1).data
  let mixed=0
  for(let i=0;i<edge.length;i+=4)if(edge[i]>90&&edge[i]<225)mixed++
  assert(mixed<=3,'a road blurred into deep water')
  const index=land.index(-2,-2)
  land.data[index]=Tile.Ford
  assert(at(-2,-2,sample())[0]>180&&at(-2,-2,sample(true))[0]>140&&at(-2,-2,sample(false,true))[0]<90,'incorrect tide')
  land.extra.add(index)
  assert(at(-2,-2,sample(false,true))[0]>120,'man-made bridge lost at high tide')
  land.extra.clear();land.data[index]=Tile.Crossing;land.broken=true
  assert(at(-2,-2,sample())[0]<90,'broken rope crossing still drawn')
  land.broken=false
  assert(at(-2,-2,sample())[0]>120,'repaired rope crossing missing')
  return {mixed,density:image.density,colors:colors.length}
}
const chart=new Chart()
const run=(size:Size,key:string,large:boolean)=>{
  const s=newWorld({size,seed:'FOG-01',tutorial:true},'chart')
  const f=structuredClone(project(s)),region=s.w.region
  const ui=new UI(),r=region.marks
  document.body.classList.toggle('large',large)
  const coast={island:{region,land:s.land}} as Coast
  const full=Array.from({length:(s.land.n/8)**2},(_,i)=>i)
  const all=r.map(p=>p.id)
  const flooded=key==='flood'
  if(key!=='start')f.known=all
  if(['over','near','relit','corner','flood','warning'].includes(key))f.explored=full
  if(key==='lost')f.me.mist=P.mapFade
  if(key==='warning')f.t=calendar(0).warning
  if(flooded)f.t=calendar(0).flood
  if(key==='corner')Object.assign(f.me,at(-14.2,-7.65))
  if(key==='over'||key==='lost')ui.zoom=1
  if(key==='voyage'){f.known=['home'];ui.zoom=2}
  if(key==='relit'){f.relit=['light1','light2','light3'];f.beacons=3;ui.zoom=2}
  if(['near','over','corner','relit','flood'].includes(key))coast.pin={...s.mark(key==='relit'?'light2':'gate')}
  el('board').innerHTML=mapPanel(ui,coast,f)
  const canvas=el<HTMLCanvasElement>('chart')
  const time=performance.now()
  chart.draw(ui,coast,f)
  const ms=Math.round(performance.now()-time),a=chart.labels
  assert(canvas.width>=canvas.clientWidth*2&&canvas.clientWidth>100,'low resolution')
  assert(canvas.height>=canvas.clientHeight*2&&canvas.clientHeight>100,'short canvas')
  for(const [i,b] of a.entries()){
    assert(b.x>b.w/2&&b.x<canvas.clientWidth-b.w/2&&b.y>b.h/2&&b.y<canvas.clientHeight-b.h/2,'clipped label '+b.title)
    assert(!a.slice(0,i).some(c=>Math.abs(b.x-c.x)<(b.w+c.w)/2&&Math.abs(b.y-c.y)<(b.h+c.h)/2),'collision '+b.title)
    if(!b.free)assert(chart.pick(b.x,b.y)?.id===b.id,'incorrect label hit '+b.title)
  }
  if(coast.pin)assert(a.some(b=>b.selected),'selected name missing')
  if(key==='lost')assert(!chart.terrain&&chart.hit.length===0&&a.length===1&&a[0].title.startsWith('最后记忆'),'remembered terrain or lost bearing')
  for(const p of chart.hit)assert(chart.pick(p.x,p.z)?.id===p.id,'wrong marker '+p.id)
  if(key==='start')assert(chart.hit.every(p=>f.known.includes(p.id)),'secret landmark exposed')
  if(key==='voyage')assert(chart.hit.filter(p=>!f.known.includes(p.id)).length===6,'missing estimates')
  if(key==='near'||key==='over')assert(a.some(l=>l.id==='home'),'no main light')
  const prior=canvas.dataset.cache
  f.me.facing=f.me.facing.z<-.1?at(1,0):at(0,-1)
  chart.draw(ui,coast,f)
  assert(prior!==canvas.dataset.cache,'stale heading')
  const panel=document.querySelector('.panel')!
  assert(panel.scrollWidth<=panel.clientWidth+1,'map layout overflows')
  return {key,size,large,ms,canvas:[canvas.width,canvas.height],labels:a.length,hit:chart.hit.length,density:chart.terrain?.density}
}

// A visible selection close to the north rim used to lose its text when both
// vertical positions overlapped the road. Exercise all four edges and corners
// with a real coastline, in both wet and dry states, including off-page pins.
function edgeLabels(size:Size,large:boolean){
  const s=newWorld({size,seed:'FOG-01',tutorial:true},'edges')
  const f=structuredClone(project(s)),region=s.w.region
  const ui=new UI(),pin=s.mark('north')
  const coast={island:{region,land:s.land}} as Coast
  coast.pin={...pin}
  f.known=region.marks.map(m=>m.id)
  document.body.classList.toggle('large',large)
  el('board').innerHTML=mapPanel(ui,coast,f)
  const canvas=el<HTMLCanvasElement>('chart')
  const w=canvas.clientWidth,h=canvas.clientHeight,scale=Math.min(w/37,h/25)
  const targets=[[w/2,19],[w/2,h-19],[19,h/2],[w-19,h/2],
    [19,19],[w-19,19],[19,h-19],[w-19,h-19],[w/2,-12],[w+12,h/2],[-12,h/2],[w/2,h+12]]
  let tested=0
  for(const t of [calendar(0).warning,calendar(0).flood]){
    f.t=t
    for(const [x,y] of targets){
      Object.assign(f.me,at(pin.x-(x-w/2)/scale,pin.z-(y-h/2)/scale+2))
      chart.draw(ui,coast,f)
      const b=chart.labels.find(q=>q.selected)
      if(!b||b.id!==pin.id||b.title!==pin.name)throw Error('missing edge name '+[size,x,y,t])
      assert(b.x-b.w/2>=8&&b.x+b.w/2<=w-8&&b.y-b.h/2>=8&&b.y+b.h/2<=h-8,'edge label outside paper')
      assert(!chart.labels.some(v=>v!==b&&Math.abs(b.x-v.x)<(b.w+v.w)/2&&Math.abs(b.y-v.y)<(b.h+v.h)/2),'edge label collision')
      if(b.free)assert(!chart.hit.some(q=>q.id===pin.id),'off-page location clickable')
      else assert(chart.pick(b.x,b.y)?.id===pin.id,'edge label hit')
      tested++
    }
  }
  return tested
}
Object.assign(window,{run,probe,edgeLabels})
