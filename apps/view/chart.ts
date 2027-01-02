import {basis} from '../../packages/contracts/interaction'
import {at,C,P,HZ,calendar,clamp,dist,mmss,north,origin,highBend,type Region,type Frame,type Position,type Mark} from '../../packages/contracts'
import {landMarks} from '../../packages/core/terrain'
import {head,btn,safe,el,row,boxPanel,UI} from './layout'
import {brush} from './papers'
import {baseChart,type ChartBase} from './atlas'
import type {Coast} from './scene'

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
// Only dots within the current field of view are live. Grouping is for the list, not the map.
function surveyed(f:Frame,size:number,q:Position){
  return f.explored.includes(Math.floor((q.z+size/2)/8)*(size/8)+Math.floor((q.x+size/2)/8))
}
function patches(f:Frame,size:number){
  return f.resources.filter(q=>q.count>0&&surveyed(f,size,q)).sort((a,b)=>dist(a,f.me)-dist(b,f.me))
}
export function mapPanel(ui:UI,c:Coast,f:Frame){
  const r=c.island!.region,s=C.sizes[r.size],t=calendar(f.t)
  const nearby=locate(r,f)
  const lost=f.me.mist>=P.mapFade
  const marks=lost?nearby.filter(m=>m.id===f.known.at(-1)):nearby
  const voyage=ui.zoom===2&&!lost
  const forage=ui.foraging&&!lost&&!ui.zoom
  const found=patches(f,s.size)
  const resources=found.filter((q,i)=>found.findIndex(n=>n.item===q.item)===i).map(a=>
    btn('pin:patch-'+a.key,'<b>'+safe(C.items[a.item].name)+'</b><span>'+Math.ceil(dist(a,f.me))+' m</span>','place'+(c.pin?.id==='patch-'+a.key?' on':''))).join('')
  const title=forage?'采集手图':lost?'雾中迷向':voyage?'远航旧图':'海岸手图'
  const info=forage?'仅标出探明区域内可见的物资。点列表定位最近一处，红色三角代表野兽。':lost?'退回亮处，路线才会重新清晰。':voyage?'虚线圈是旧海图的估计范围。走近后，才会记下确切位置。':s.size+' m　·　发现 '+f.known.length+' / '+r.marks.length+'　·　'+safe(r.seed)
  const cross=t.closed?'潮道封闭，请走西岸高路。':(t.foam?'涨潮中，':'潮道可通，')+mmss((t.flood-t.local)/HZ)+' 后封闭。西岸高路常通。'
  const places=marks.map(a=>btn('pin:'+a.id,`<b>${safe(a.name)}</b><span>${Math.round(dist(f.me,a))} m</span>`,
    'place'+(c.pin?.name===a.name?' on':''))).join('')
  const route=voyage?survey(r,f).map(a=>{
    const note=a.rough?'约 '+Math.round(dist(f.me,a)/5)*5+' m':f.relit.includes(a.id)?'已亮':Math.round(dist(f.me,a))+' m'
    return btn((a.rough?'clue:':'pin:')+a.id,'<b>'+safe(a.name)+'</b><span>'+note+'</span>',
      'place'+(c.pin?.name===a.name?' on':'')+(a.rough?' rough':''))
  }).join(''):''
  return boxPanel(head(title,info)+
    `<div class="chartbody"><div class="chartpaper"><canvas id="chart" aria-label="仅显示已探索地形、个人位置与已知的地标"></canvas>
        <div class="chartTools">${btn('turn:left','↶','',false,'Q · 左转')+btn('recenter','回正','',false,'回正并居中')+btn('turn:right','↷','',false,'E · 右转')}</div></div>
      <div class="itinerary">
        ${lost?'':row(btn('near','周边',ui.zoom||forage?'':'on')+btn('forage','采集',forage?'on':'')+btn('overview','全岛',ui.zoom===1?'on':'')+btn('survey','远航',voyage?'on':''),'zoom')}
        <b>${forage?'附近物资':lost?'最后的路标':voyage?'巡灯路线':'标记方向'}</b><div class="scroller places">${forage?resources||'周围没有可见资源':voyage?route:places}</div>
        ${btn('unpin','移除标记','text',!c.pin)}
      </div></div>
      <footer><span>${lost?'仅保留最后一个已记路标。':voyage?'每洞 2 片镜片 · 回铆钉台制潮棱镜':cross}</span><span class="hint">副灯 ${f.beacons} / 3　·　${f.signal?'第 '+f.signal+' 夜已发信号':'守夜 '+f.nights+' 次'}</span></footer>`,'map')
}

type Box={x:number;y:number;w:number;h:number}
type Point=Position&{name:string;id:string}
type Label=Box&{id:string;title:string;tx:number;ty:number;selected:boolean;free:boolean}
const overlaps=(a:Box,b:Box)=>Math.abs(a.x-b.x)<(a.w+b.w)*.5+3&&Math.abs(a.y-b.y)<(a.h+b.h)*.5+3
export class Chart{
  factor=1
  offset=at(0,0)
  private pixels=1
  private basis=basis(0)
  private extent=128
  reset(){this.factor=1;this.offset=at(0,0)}
  pan(x:number,y:number){
    const q=this.basis.world(x/this.pixels,y/this.pixels),limit=this.extent
    this.offset=at(clamp(this.offset.x+q.x,-limit,limit),clamp(this.offset.z+q.z,-limit,limit))
  }
  zoom(delta:number,x:number,y:number){
    const old=this.factor
    this.factor=clamp(old*(delta>0?1/1.18:1.18),.5,3.3)
    this.pan(x*(1-old/this.factor),y*(1-old/this.factor))
  }
  hit:Point[]=[]
  labels:Label[]=[]
  terrain?:ChartBase
  pick(x:number,y:number){
    const label=this.labels.find(b=>Math.abs(x-b.x)<=b.w/2&&Math.abs(y-b.y)<=b.h/2)
    if(label)return this.hit.find(p=>p.id===label.id)
    // Overlapping districts should remain individually selectable in overview.
    let nearest:Point|undefined,distance=16
    for(const point of this.hit){
      const gap=Math.hypot(point.x-x,point.z-y)
      if(gap<distance){distance=gap;nearest=point}
    }
    return nearest
  }
  draw(ui:UI,c:Coast,f:Frame){
    const canvas=el<HTMLCanvasElement>('chart')
    if(!canvas)return
    const coast=c.island!,land=coast.land,r=coast.region
    const w=canvas.clientWidth,h=canvas.clientHeight
    if(!w||!h)return
    const t=calendar(f.t),lost=f.me.mist>=P.mapFade
    const ratio=Math.min(3,Math.max(2,devicePixelRatio*1.25))
    const large=document.body.classList.contains('large')
    const a=this.basis=c.v?.angle??basis(0)
    this.extent=land.h
    const angle=Math.atan2(f.me.facing.z,f.me.facing.x)-a.radians
    const now=[ui.foraging,f.t,f.session,r.hash,f.relit.join('.'),w,h,ratio,large,ui.zoom,c.pin?.name,this.factor,this.offset.x,this.offset.z,a.radians,
      Math.round(f.me.x*16),Math.round(f.me.z*16),Math.round(angle*50),f.known.join('.'),lost,
      t.closed,t.foam,f.explored.join('.'),land.broken,[...land.extra].join('.'),[...land.clearings].join('.')].join('|')
    if(canvas.dataset.cache===now)return
    canvas.width=Math.round(w*ratio);canvas.height=Math.round(h*ratio)
    const g=canvas.getContext('2d')!
    g.scale(canvas.width/w,canvas.height/h)
    const {path,line,disc,group}=brush(g)
    const over=ui.zoom!==0&&!lost,voyage=over&&ui.zoom===2
    const outer=Math.max(63*Math.min(1.6,1+(land.n-256)/380),Math.abs(f.me.x)+8,Math.abs(f.me.z)+8)
    const baseScale=voyage?Math.min(w-34,h-24)/(2*outer):over?Math.min(w-16,h-16)/land.n:Math.min(w/37,h/25)
    const scale=this.pixels=baseScale*(lost?1:this.factor)
    const aimX=(over?0:f.me.x)+(lost?0:this.offset.x),aimZ=(over?0:f.me.z-2)+(lost?0:this.offset.z)
    const X=(x:number,z=aimZ)=>((x-aimX)*a.c+(z-aimZ)*a.s)*scale+w/2
    const Z=(z:number,x=aimX)=>((z-aimZ)*a.c-(x-aimX)*a.s)*scale+h/2
    const unit=clamp(h*.038,14,22)*(large?1.19:1)
    const parchment=g.createRadialGradient(w*.45,h*.5,h*.05,w*.5,h*.5,Math.hypot(w,h)*.6)
    parchment.addColorStop(0,'#f0e4c4');parchment.addColorStop(1,'#d2bd91')
    g.fillStyle=parchment;g.fillRect(0,0,w,h)
    this.hit=[];this.labels=[]
    const meters=(voyage?16:over?32:4)*(this.factor>=2?.5:this.factor<.7?2:1)
    const pitch=meters*scale
    if(!lost){
      const spanX=w*Math.abs(a.c)+h*Math.abs(a.s),spanZ=h*Math.abs(a.c)+w*Math.abs(a.s)
      const crop=!over||scale*ratio*land.n>3600
      const density=Math.min(ratio,3600/(Math.max(spanX,spanZ)+12*scale))
      const base=this.terrain=baseChart(land,f.explored,t.closed,t.foam,crop,scale,density,spanX,spanZ,aimX,aimZ,f.session+r.hash,this.terrain)
      g.save()
      g.translate(X(0,0),Z(0,0));g.rotate(-a.radians);g.scale(scale,scale)
      g.clip(base.area)
      g.imageSmoothingEnabled=true;g.imageSmoothingQuality='high'
      g.drawImage(base.paper,base.left,base.top,base.paper.width/base.density,base.paper.height/base.density)
      if(!over){
        // Only ink routes on surveyed paper. All tidal ink disappears at closure,
        // while constructed planks are always drawn with the bridge material.
        g.beginPath();g.moveTo(origin.x,origin.z);g.lineTo(highBend.x,highBend.z);g.lineTo(north.x,north.z)
        g.strokeStyle='#fff1c9';g.lineWidth=6/scale;g.stroke()
        g.strokeStyle='#214940';g.lineWidth=2.6/scale;g.stroke()
        if(!t.closed){
          g.save();g.setLineDash([6/scale,5/scale]);g.beginPath()
          g.moveTo(origin.x,origin.z);g.lineTo(north.x,north.z)
          g.strokeStyle=t.foam?'#8f3922':'#985427';g.lineWidth=2.45/scale;g.stroke();g.restore()
        }
      }
      g.beginPath()
      const mx=spanX/scale/2,mz=spanZ/scale/2
      for(let x=Math.ceil((aimX-mx)/meters)*meters;x<=aimX+mx;x+=meters){g.moveTo(x,aimZ-mz);g.lineTo(x,aimZ+mz)}
      for(let z=Math.ceil((aimZ-mz)/meters)*meters;z<=aimZ+mz;z+=meters){g.moveTo(aimX-mx,z);g.lineTo(aimX+mx,z)}
      g.lineWidth=.8/scale;g.strokeStyle='#372b201c';g.stroke()
      g.restore()
    }else this.terrain=undefined
    const playerX=X(f.me.x,f.me.z),playerY=Z(f.me.z,f.me.x)
    const reserve:Box[]=[
      {x:playerX,y:playerY,w:34,h:34},{x:79,y:26,w:152,h:48},{x:w-26,y:32,w:42,h:52},
      {x:18+pitch/2+19,y:h-19,w:pitch+56,h:28}
    ]
    if(!over&&!lost){
      // Label leaders may cross these routes but type must not obscure them.
      for(let i=0;i<=24;i++){
        const z=north.z*i/24
        const x=highBend.x*(1-Math.abs(i-12)/12)
        reserve.push({x:X(x,z),y:Z(z,x),w:8,h:8})
        if(!t.closed)reserve.push({x:X(0,z),y:Z(z,0),w:6,h:6})
      }
    }
    const forage=ui.foraging&&!lost&&!over
    if(forage){
      const sites=patches(f,land.n)
      for(const q of sites.reverse()){
        const x=X(q.x,q.z),y=Z(q.z,q.x),id='patch-'+q.key
        if(x<10||x>w-10||y<12||y>h-10)continue
        this.hit.push({id,x,z:y,name:q.name})
        const color=q.item==='brush'?'#26503b':q.item==='flake'||q.item==='copper'?'#425970':'#a76321'
        disc(x,y,5,5,color,1.8,'#fff4d8')
        if(c.pin?.id===id)disc(x,y,10,10,'',2.8,'#c23e27')
      }
      for(const b of f.threats)if(surveyed(f,land.n,b))group(X(b.x,b.z),Z(b.z,b.x),0,()=>path('M0-8L7 6L-7 6Z','#ac3027',2,'#fff4d8'))
    }
    const chosen=(p:Mark)=>p.name===c.pin?.name
    const priority=(p:Mark)=>chosen(p)?0:p.id==='home'?1:p.kind==='light'?2:p.kind==='salt'?3:4
    const known=(forage?[]:voyage?survey(r,f):locate(r,f)).filter(m=>!lost||m.id===f.known.at(-1))
      .sort((a,b)=>priority(a)-priority(b)||dist(f.me,a)-dist(f.me,b))
    const points=known.map(m=>{
      const x=X(m.x,m.z),y=Z(m.z,m.x),selected=chosen(m)
      const inset=selected?16:10
      const off=x<inset||x>w-inset||y<(voyage?25:inset)||y>h-inset
      const rough=voyage&&!f.known.includes(m.id)
      const d=Math.atan2(m.z-aimZ,m.x-aimX)-a.radians
      return {m,x,y,off,d,rough,selected}
    })
    for(const {m,x,y,selected,off,rough} of points){
      if(off||lost)continue
      if(rough){
        g.save();g.setLineDash([6,4]);g.beginPath();g.arc(x,y,10*scale,0,Math.PI*2)
        g.fillStyle=m.kind==='light'?'#ab472119':'#3156551f';g.fill()
        g.lineWidth=1.5;g.strokeStyle=m.kind==='light'?'#944c2b':'#385f55';g.stroke();g.restore()
      }
      this.hit.push({...m,x,z:y})
      const size=selected?27:voyage?21:over?7:12
      reserve.push({x,y:y-(voyage?4:0),w:size,h:size+(voyage?8:0)})
    }
    const font=`700 ${unit}px "Microsoft YaHei","PingFang SC",sans-serif`
    g.font=font;g.textAlign='center';g.textBaseline='middle'
    const drawn:Box[]=[]
    const localCluster=(x:number,y:number)=>over&&!voyage&&Math.hypot(x-playerX,y-playerY)<19
    for(const {m,x,y,selected,off,d,rough} of points){
      const free=off||lost
      if(free&&!lost&&!selected)continue
      if(over&&!voyage&&!selected&&m.id!=='home'&&(localCluster(x,y)||drawn.length>=Math.max(7,Math.floor(h/47))))continue
      const title=(lost?'最后记忆 · ':rough?'约 ':'')+m.name
      const tw=g.measureText(title).width+(free?19:0)+10,th=unit*1.27+3
      if(tw>w-18)continue
      // Put off-page directions on the paper edge without cropping their text.
      const reach=free?Math.min((w-tw-24)/2/Math.max(.001,Math.abs(Math.cos(d))),
        (h-th-24)/2/Math.max(.001,Math.abs(Math.sin(d)))):0
      const tx=free?w/2+Math.cos(d)*reach:x
      const ty=free?h/2+Math.sin(d)*reach:y
      const gap=(selected?16:voyage?20:over?7:10)+th*.55
      // A visible pin can be closer to the rim than half a line of text.
      // Clamp both axes before checking overlap with the route and other labels.
      const candidate=(x:number,y:number):Box=>({
        x:clamp(x,tw/2+9,w-tw/2-9),y:clamp(y,th/2+9,h-th/2-9),w:tw,h:th
      })
      const fits=(rect:Box)=>!drawn.some(b=>overlaps(b,rect))&&!reserve.some(b=>overlaps(b,rect))
      let found:Box|undefined
      for(let ring=0;ring<=(free||selected||m.id==='home'?6:voyage?3:over?1:2)&&!found;ring++){
        const offset=ring*(th+4)
        const positions=free?[[0,-offset],[0,offset],[offset,0],[-offset,0]]:[
          [0,-gap-offset],[0,gap+offset],[tw/2+12+offset,0],[-tw/2-12-offset,0],
          [tw*.48,-gap-offset],[-tw*.48,-gap-offset],[tw*.48,gap+offset],[-tw*.48,gap+offset]
        ]
        for(const [dx,dy] of positions){
          const rect=candidate(tx+dx,ty+dy)
          if(fits(rect)){found=rect;break}
        }
      }
      if(!found&&(selected||lost||m.id==='home')){
        // Dense overview clusters sometimes block every preferred direction.
        // Search for the nearest gap before giving up a selected name.
        let best=Infinity
        const step=Math.max(8,th/2)
        for(let py=0;py<h+step;py+=step)for(let px=0;px<w+step;px+=step){
          const box=candidate(px,py)
          const distance=(box.x-tx)**2+(box.y-ty)**2
          if(distance<best&&fits(box)){best=distance;found=box}
        }
      }
      if(found){
        this.labels.push({...found,id:m.id,title,tx,ty,selected,free})
        drawn.push(found)
      }
    }
    // Fine leaders sit below pins, readable text and the player.
    for(const b of this.labels){
      if(b.free||Math.hypot(b.tx-b.x,b.ty-b.y)<unit*1.66)continue
      g.beginPath();g.moveTo(b.tx,b.ty)
      g.lineTo(clamp(b.tx,b.x-b.w*.47,b.x+b.w*.47),clamp(b.ty,b.y-b.h*.43,b.y+b.h*.43))
      g.strokeStyle='#fff1c6';g.lineWidth=2.9;g.stroke()
      g.strokeStyle='#513d30';g.lineWidth=1.18;g.stroke()
    }
    for(const {m,x,y,selected,off} of [...points].reverse()){
      if(off||lost||!selected&&localCluster(x,y))continue
      const size=over?3.5:5.3
      if(selected){
        const radius=Math.hypot(x-playerX,y-playerY)<12?16+Math.hypot(x-playerX,y-playerY):12
        disc(x,y,radius,radius,'#e2a95263',6,'#ffedb2')
        disc(x,y,radius,radius,'',2.5,'#983c20')
      }
      if(voyage&&m.kind==='light'){
        const on=f.relit.includes(m.id)
        group(x,y,0,()=>{
          const tower='M-8 6L-5-2L-6-11L0-16L6-11L5-2L8 6Z'
          path(tower,'',4.8,'#f9ebbd')
          path(tower,on?'#e5a132':'#735548',2.1,'#3c3329')
          path('M-3-10H3V-5H-3Z',on?'#fff7bc':'#302e2b',0)
          if(on)line('M-10-13L-14-16M10-13L14-16M0-20V-24','#5c391b',2.2)
        })
      }else if(voyage&&m.kind==='salt')group(x,y,0,()=>path('M-10 5L-6-7L0-12L7-8L11 5L4 5L0-4L-4 5Z','#29484a',1.5,'#f9ebbd'))
      else if(Math.hypot(x-playerX,y-playerY)>12)disc(x,y,size,size,selected?'#ac4327':'#223b35',1.9,'#fff1bf')
    }
    this.hit=this.hit.filter(p=>!localCluster(p.x,p.z)||this.labels.some(b=>b.id===p.id))
    for(const b of this.labels){
      const accent=b.selected||b.free
      if(accent){
        g.fillStyle='#ffeaca';g.beginPath();g.roundRect(b.x-b.w/2,b.y-b.h/2,b.w,b.h,4);g.fill()
        g.strokeStyle='#933f26';g.lineWidth=1.2;g.stroke()
      }
      if(b.free){
        const d=points.find(p=>p.m.id===b.id)!.d
        group(b.x-b.w/2+13,b.y,d,()=>path('M8 0L-6 5L-3 0L-6-5Z','',1.9,'#853823'))
      }
      const x=b.x+(b.free?9:0)
      g.lineWidth=unit*.27;g.strokeStyle=accent?'#ffeaca':'#f9eac2';g.strokeText(b.title,x,b.y)
      g.fillStyle=accent?'#812e17':'#1c372e';g.fillText(b.title,x,b.y)
    }
    group(playerX,playerY,angle,()=>{
      disc(0,0,9,9,'#fcd76d',4.8,'#fff1bf');disc(0,0,9,9,'',2.5,'#763f20')
      path('M5-5L18 0L5 5Z','#ac3620',1.9,'#fff1bf')
    })
    group(w-31,34,-a.radians,()=>{
      g.font='bold 14px Georgia';g.fillStyle='#243632';g.lineWidth=3;g.strokeStyle='#f8e7c2'
      g.strokeText('N',0,-17);g.fillText('N',0,-17)
      path('M0-12L6 10L0 7L-6 10Z','#273c35',1.6,'#fbe3ae')
      path('M0-12V6L-6 10Z','#b14b28',0)
    })
    group(17,h-14,0,()=>{
      const size=meters+' m'
      const bar=`M0-5V0H${pitch}V-5`
      line(bar,'#f6e9c2',4.6);line(bar,'#263e37',2.4)
      g.fillStyle='#25382e';g.font='bold 14px Georgia';g.textAlign='left';g.strokeStyle='#f6e9c2';g.lineWidth=3
      g.strokeText(size,pitch+7,-4);g.fillText(size,pitch+7,-4)
    })
    g.lineWidth=1.3;g.strokeStyle='#51311e65';g.strokeRect(6,6,w-12,h-12)
    canvas.dataset.cache=now
  }
}
