import {C,DAY,P,HZ,calendar,clamp,keys,dist,at,mmss,north,origin,highBend,type Region,type Frame,type Position,type Mark} from '../../packages/contracts'
import {Land,Tile,landMarks,localRandom} from '../../packages/core/terrain'
import {head,btn,safe,el,tag,row,boxPanel,hr,kbd,UI} from './layout'
import {fabric,brush,type Paper} from './papers'
import type {Coast} from './scene'

const colors=['#598c90','#e2c992','#829267','#817767','#9aa27f','#d0ac63','#fbe5ad','#9ebcb0','#625d55','#3c6650','#ad8350','#827870','#dec088','#b6ae71']
const locate=(r:Region,f:Frame)=>r.marks.filter(q=>f.known.includes(q.id)).sort((a,b)=>dist(a,f.me)-dist(b,f.me))
/** A salvaged chart is not a radar. Use the unseeded survey centres (up to ±7 m
 * on either axis), never undiscovered seed positions, live supplies, or NPC locations. */
const onRoute=(m:Mark)=>m.kind==='salt'||m.kind==='light'||m.id==='home'
export function survey(r:Region,f:Frame){
  return landMarks(C.sizes[r.size].size,()=>.5).filter(onRoute).map(clue=>{
    const found=f.known.includes(clue.id)&&r.marks.find(a=>a.id===clue.id)
    return {...(found||clue),rough:!found}
  })
}
export function mapPanel(ui:UI,c:Coast,f:Frame){
  const r=c.island!.region,s=C.sizes[r.size],t=calendar(f.t)
  const nearby=locate(r,f)
  const lost=f.me.mist>=P.mapFade
  const marks=lost?nearby.filter(m=>m.id===f.known.at(-1)):nearby
  const voyage=ui.zoom===2&&!lost
  const title=lost?'雾中迷向':voyage?'远航旧图':'海岸手图'
  const info=lost?'退回亮处，路线才会重新清晰。':voyage?'虚线圈是旧海图的估计范围。走近后，才会记下确切位置。':s.size+' m　·　开局 '+s.npc+' 名 NPC　·　'+safe(r.seed)
  const cross=t.closed?'潮道封闭，请走西岸高路。':'潮道 '+mmss(t.flood/HZ)+' 封闭，西岸高路常通。'
  const places=marks.map(a=>btn('pin:'+a.id,`<b>${safe(a.name)}</b><span>${Math.round(dist(f.me,a))} m</span>`,
    'place'+(c.pin?.name===a.name?' on':''))).join('')
  const route=voyage?survey(r,f).map(a=>{
    const note=a.rough?'约 '+Math.round(dist(f.me,a)/5)*5+' m':f.relit.includes(a.id)?'已亮':Math.round(dist(f.me,a))+' m'
    return btn((a.rough?'clue:':'pin:')+a.id,'<b>'+safe(a.name)+'</b><span>'+note+'</span>',
      'place'+(c.pin?.name===a.name?' on':'')+(a.rough?' rough':''))
  }).join(''):''
  return boxPanel(head(title,info)+
    `<div class="chartbody"><div class="chartpaper"><canvas id="chart" aria-label="仅显示已探索地形、个人位置与已知的地标"></canvas></div>
      <div class="itinerary">
        ${lost?'':row(btn('near','周边',ui.zoom?'':'on')+btn('overview','全岛',ui.zoom===1?'on':'')+btn('survey','远航',voyage?'on':''),'zoom')}
        <b>${lost?'最后的路标':voyage?'巡灯路线':'标记方向'}</b><div class="scroller places">${voyage?route:places}</div>
        ${btn('unpin','移除标记','text',!c.pin)}
      </div></div>
      <footer><span>${lost?'仅保留最后一个已记路标。':voyage?'每洞 2 片镜片 · 回铆钉台制潮棱镜':cross}</span><span class="hint">副灯 ${f.beacons} / 3　·　${f.signal?'第 '+f.signal+' 夜已发信号':'守夜 '+f.nights+' 次'}</span></footer>`,'map')
}

export class Chart{
  hit:(Position&{name:string;id:string})[]=[]
  image?:Paper
  key=''
  last=''
  base(c:Coast,f:Frame){
    const island=c.island!,land=island.land
    const id=f.session+':'+f.explored.length+':'+land.broken+':'+land.extra.size
    if(this.image&&id===this.key)return this.image
    const p=this.image=fabric(land.n,land.n),g=p.getContext('2d')!
    const step=8,n=land.n/step
    for(const q of f.explored){
      const x=q%n*step,z=Math.floor(q/n)*step
      for(let j=z;j<z+step;j++)for(let i=x;i<x+step;i++){
        const k=land.data[i+j*land.n]
        g.fillStyle=land.extra.has(i+j*land.n)?colors[Tile.Crossing]:k===Tile.Crossing&&land.broken?colors[Tile.Sea]:colors[k]
        g.fillRect(i,j,1,1)
      }
    }
    this.key=id
    return p
  }
  draw(ui:UI,c:Coast,f:Frame){
    const canvas=el<HTMLCanvasElement>('chart')
    if(!canvas)return
    const coast=c.island!,land=coast.land,r=coast.region
    const w=canvas.clientWidth,h=canvas.clientHeight
    if(!w||!h)return
    const t=calendar(f.t),lost=f.me.mist>=P.mapFade
    const now=[f.session,f.beacons,w,h,ui.zoom,c.pin?.name,Math.round(f.me.x*12),Math.round(f.me.z*12),f.known.length,lost,t.closed,f.explored.length,f.ropeHits,f.stations.length].join('-')
    if(canvas.dataset.cache===now)return
    canvas.dataset.cache=now
    const ratio=Math.min(devicePixelRatio*1.5,2)
    canvas.width=w*ratio;canvas.height=h*ratio
    const g=canvas.getContext('2d')!
    g.scale(ratio,ratio)
    const {path,line,disc,group}=brush(g)
    const over=ui.zoom&&!lost,voyage=over&&ui.zoom===2
    const outer=Math.max(63*Math.min(1.6,1+(land.n-256)/380),Math.abs(f.me.x)+8,Math.abs(f.me.z)+8)
    const scale=voyage?Math.min(w-34,h-24)/(2*outer):over?Math.min(w-16,h-16)/land.n:Math.min(w/38,h/26)
    const aimX=over?0:f.me.x,aimZ=over?0:f.me.z-2
    const X=(x:number)=>(x-aimX)*scale+w/2
    const Z=(z:number)=>(z-aimZ)*scale+h/2
    const unit=Math.max(13,Math.min(23,h*.041))*(document.body.classList.contains('large')?1.25:1)
    const parchment=g.createRadialGradient(w*.46,h*.49,h*.2,w*.51,h*.5,Math.hypot(w,h)*.6)
    parchment.addColorStop(0,'#e9d9ae');parchment.addColorStop(1,'#b9ab82')
    g.fillStyle=parchment;g.fillRect(0,0,w,h)
    if(!lost){
      const base=this.base(c,f)
      g.imageSmoothingEnabled=true
      g.drawImage(base,X(-land.h-.5),Z(-land.h-.5),land.n*scale,land.n*scale)
      const pitch=(voyage?16:over?32:4)*scale
      g.beginPath()
      for(let x=X(0)%pitch;x<w;x+=pitch){g.moveTo(x,0);g.lineTo(x,h)}
      for(let y=Z(0)%pitch;y<h;y+=pitch){g.moveTo(0,y);g.lineTo(w,y)}
      g.lineWidth=1;g.strokeStyle='#46382623';g.stroke()
      if(!over){
        const explored=new Set(f.explored)
        for(let z=Math.floor(aimZ-h/scale/2);z<=aimZ+h/scale/2+1;z++)for(let x=Math.floor(aimX-w/scale/2);x<=aimX+w/scale/2+1;x++){
          const tile=land.get(x,z),id=Math.floor((x+land.h)/8)+land.n/8*Math.floor((z+land.h)/8)
          if(!explored.has(id))continue
          if(tile===Tile.Ford||tile===Tile.Crossing){
            const i=land.index(x,z),closed=tile===Tile.Ford?t.closed:land.broken
            if(closed&&!land.extra.has(i)){
              group(X(x),Z(z),0,()=>line('M-4-4L4 4M-4 4L4-4','#943a2d',2))
            }
          }
          if(tile===Tile.Tree)group(X(x),Z(z),0,()=>{
            path('M-7 1L0-9L7 1H3L7 6H-7L-4 1Z','#254a3d',1.5,'#efdeae')
          })
          if(tile===Tile.Sea&&localRandom(x,z,399)<.13){
            group(X(x),Z(z),0,()=>line('M-7 0Q-4-4 0 0T8 0','#b5d1c3ad',1.6))
          }
        }
        g.beginPath();g.moveTo(X(0),Z(0));g.lineTo(X(highBend.x),Z(highBend.z));g.lineTo(X(0),Z(north.z))
        g.strokeStyle='#fff5c9';g.lineWidth=6;g.stroke()
        g.strokeStyle='#35554c';g.lineWidth=3;g.stroke()
        g.save();g.setLineDash([6,5]);g.beginPath();g.moveTo(X(0),Z(0));g.lineTo(X(0),Z(-12))
        g.strokeStyle='#ad4528';g.lineWidth=3;g.stroke();g.restore()
      }
    }
    this.hit=[]
    const known=voyage?survey(r,f):locate(r,f)
    const taken:{x:number;y:number;w:number}[]=[]
    const writing=(value:string,x:number,y:number,main=false)=>{
      g.font='bold '+unit+'px "STZhongsong","SimSun",serif'
      g.textAlign='center';g.textBaseline='middle';g.lineJoin='round'
      const width=g.measureText(value).width
      x=clamp(x,width/2+6,w-width/2-6)
      for(let k=0;k<4;k++){
        const conflict=taken.some(p=>Math.abs(p.x-x)<(p.w+width)/2+5&&Math.abs(p.y-y)<unit*1.12)
        if(!conflict)break
        y+=unit*1.18
      }
      if(y>h-12)return
      g.lineWidth=unit*.28;g.strokeStyle='#f5e4b5';g.strokeText(value,x,y)
      g.fillStyle=main?'#983f26':'#203f36';g.fillText(value,x,y)
      taken.push({w:width,x,y})
    }
    for(const m of known){
      if(lost&&m.id!==f.known.at(-1))continue
      const selected=c.pin?.name===m.name
      const x=X(m.x),y=Z(m.z)
      if(x<5||x>w-5||y<5||y>h-5){
        if(lost||selected){
          const d=Math.atan2(m.z-aimZ,m.x-aimX)
          writing(m.name,w/2+Math.cos(d)*w*.34,h/2+Math.sin(d)*h*.37,true)
        }
        continue
      }
      const rough=voyage&&!f.known.includes(m.id)
      if(rough){
        g.save();g.setLineDash([6,4]);g.beginPath();g.arc(x,y,10*scale,0,Math.PI*2)
        g.fillStyle=m.kind==='light'?'#ab47211f':'#31565526';g.fill()
        g.lineWidth=1.7;g.strokeStyle=m.kind==='light'?'#9c4827':'#345453';g.stroke();g.restore()
      }
      if(voyage&&m.kind==='light'){
        const on=f.relit.includes(m.id)
        group(x,y,0,()=>{
          path('M-9 6L-6-2L-6-11L0-17L6-11V-2L9 6Z',on?'#e7a632':'#723f30',1.6,'#f9ebbd')
          path('M-3-10H3V-5H-3Z',on?'#fff5c4':'#edcd7f',0)
        })
      }else if(voyage&&m.kind==='salt')group(x,y,0,()=>path('M-10 5L-6-7L0-12L7-8L11 5L4 5L0-4L-4 5Z','#29484a',1.5,'#f9ebbd'))
      if(selected)disc(x,y,12,12,'#f8c36080',2,'#913e27')
      disc(x,y,over?3.4:6,over?3.4:6,selected?'#ad4b27':'#1e4343',1.8,'#f8ebb9')
      if(!over||selected||voyage||m.kind==='light'||m.id==='home')writing(m.name,x,clamp(y+(voyage&&m.kind==='light'?unit+8:-(voyage?unit+10:unit)),12,h-18),selected)
      this.hit.push({...m,x,z:y})
    }
    const d=Math.atan2(f.me.facing.z,f.me.facing.x)
    group(X(f.me.x),Z(f.me.z),d,()=>{
      disc(0,0,9,9,'#fcd76d',2.7,'#763f20')
      path('M6-5L18 0L6 5Z','#b04626',2,'#fff0bd')
    })
    group(w-27,41,0,()=>{
      g.font='bold 14px Georgia';g.fillStyle='#303e34';g.textAlign='center';g.fillText('N',0,-16)
      path('M0-12L6 10L0 7L-6 10Z','#273c35',1.2,'#fbe3ae')
      path('M0-12V6L-6 10Z','#b14b28',0)
    })
    const len=(voyage?16:over?32:4)*scale
    group(17,h-14,0,()=>{
      line(`M0-5V0H${len}V-5`,'#33433b',2.5)
      g.fillStyle='#25382e';g.font='bold 14px Georgia';g.textAlign='left';g.fillText(voyage?'16 m':over?'32 m':'4 m',len+7,-1)
    })
    g.lineWidth=1.3;g.strokeStyle='#51311e55';g.strokeRect(6,6,w-12,h-12)
  }
}
