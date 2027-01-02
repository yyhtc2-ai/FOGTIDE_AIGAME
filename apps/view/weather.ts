import {P,C,HZ,DAY,clamp,dist,at,lamp,SCALE_Z,type Position,type Frame,type Time,type Aim,type PublicActor,type Species} from '../../packages/contracts'
import {Tile,localRandom} from '../../packages/core/terrain'
import type {Island} from './island'
import {fabric,brush,type Paper,type Ink} from './papers'
import {Stage} from './stage'
export const lerp=(x:number,y:number,t:number)=>x+(y-x)*t
export const lerpP=(a:Position,b:Position,t:number)=>at(lerp(a.x,b.x,t),lerp(a.z,b.z,t))
const motion=(t:number)=>Math.sin(t)*.5+.5
const font=(n:number)=>'bold '+Math.round(n)+'px "Microsoft YaHei", sans-serif'
const palettes:Record<string,string>={spr:'#ffe2a3',sum:'#ffb94d',aut:'#61777e',win:'#bccbdd'}
type Source=Position&{radius:number;power:number;halo:number;focus:number}
type Wick=Position&{radius:number;screenX:number;screenY:number}
type Pop=Position&{at:number;value:string;color:string}
export class Weather {
  canvas:Paper
  ink:Ink
  world?:Island
  pops:Pop[]=[]
  wicks:Wick[]=[]
  lampWake=-1000
  angle=0
  shadeCanvas?:Paper
  private lightMask?:Paper
  get w(){return this.v.w}
  get h(){return this.v.h}
  get pp(){return this.v.pp}
  constructor(host:HTMLElement,public v:Stage){
    this.canvas=fabric(1,1);this.canvas.id='weather';host.append(this.canvas)
    this.ink=this.canvas.getContext('2d')!
  }
  size(scale:number){
    this.canvas.width=this.w*scale;this.canvas.height=this.h*scale
    this.ink.setTransform(scale,0,0,scale,0,0)
    this.shadeCanvas=fabric(Math.round(this.w*.6),Math.round(this.h*.6))
  }
  accept(f:Frame,previous?:Frame){
    if(!previous){
      this.lampWake=-1000;this.pops=[];return
    }
    if(f.fuel&&!previous.fuel)this.lampWake=f.t
    const delta=(a:Position,n:number)=>{
      if(!n)return
      this.pops.push({x:a.x,z:a.z,at:f.t,value:(n>0?'+':'−')+Math.abs(n),color:n>0?'#b8ffc8':'#ffad80'})
    }
    delta(f.me,Math.round(f.me.hp-previous.me.hp))
    for(const q of f.threats){
      const p=previous.threats.find(a=>a.key===q.key)
      if(p)delta(q,q.hp-p.hp)
    }
    this.pops=this.pops.filter(a=>a.at>=f.t-18).slice(-12)
  }
  circle(g:Ink,x:number,y:number,r:number,colors:[number,string][],ratio=1){
    g.save()
    g.translate(x,y);g.scale(1,ratio)
    const gl=g.createRadialGradient(0,0,0,0,0,r)
    colors.forEach(([stop,code])=>gl.addColorStop(stop,code))
    g.fillStyle=gl;g.beginPath();g.arc(0,0,r,0,2*Math.PI);g.fill();g.restore()
  }
  air(f:Frame,c:Time,actors:PublicActor[],now:number,reduce:boolean){
    const g=this.ink,v=this.v,w=this.w,h=this.h,r=this.pp,sec=now/HZ
    const local=c.local/HZ,twilight=clamp((local-c.season.day)/8,0,1)
    const night=clamp((local-c.night/HZ+7.5)/8,0,1)
    const dawn=1-clamp(local/3,0,1)
    const cave=this.world!.land.get(f.me.x,f.me.z)===Tile.Gallery
    const dim=cave||c.dark?1:Math.max(dawn*.55,night*.68)
    const grade=(color:string,amount:number)=>{
      if(amount<.002)return
      g.save();g.globalAlpha=amount;g.fillStyle=color;g.fillRect(0,0,w,h);g.restore()
    }
    if(!cave){
      grade(palettes[c.season.id],(1-night)*({spr:.023,sum:.046,win:.137,aut:.075}[c.season.id]??0))
      if(c.rain)grade('#224156',.23)
      if(c.sun)grade('#ffd49f',.031)
      grade('#d2622a',(1-night)*twilight*.127)
      if(dawn>0){
        const dawnLight=g.createLinearGradient(0,0,0,h)
        dawnLight.addColorStop(0,'#d6f5ed');dawnLight.addColorStop(1,'#8bc8cf00')
        g.save();g.globalAlpha=dawn*.23;g.fillStyle=dawnLight;g.fillRect(0,0,w,h);g.restore()
      }
    }
    const sources:Source[]=f.lightZones.map(p=>({...p,power:1,halo:1,focus:p.radius===5?.43:p.radius===6?1.39:1.18}))
    // Limit accumulated screen blending around a group. Leave the visibility
    // mask and gameplay light radii intact. A flame has a much smaller footprint
    // than its warm tint, so keep distinct flame centres readable.
    for(const source of sources){
      let wide=1,core=1
      for(const other of sources){
        if(other===source)continue
        const d=dist(source,other)/other.radius
        wide+=Math.max(0,1-d*d)
        core+=Math.max(0,1-d/.36)
      }
      source.halo=1/wide
      source.power=1/core
    }
    if(dim>0&&this.shadeCanvas){
      const a=this.shadeCanvas.getContext('2d')!
      a.save()
      a.setTransform(this.shadeCanvas.width/w,0,0,this.shadeCanvas.height/h,0,0)
      const wash=a.createLinearGradient(0,0,0,h)
      wash.addColorStop(0,'#0b2136');wash.addColorStop(.57,'#142b42');wash.addColorStop(1,'#0f1a2c')
      a.fillStyle=c.dark||cave?'#04080d':wash;a.fillRect(0,0,w,h)
      a.globalCompositeOperation='destination-out'
      for(const s of sources){
        this.circle(a,v.sx(s),v.sy(s),r*s.radius,[[0,'#000'],[.85,'#000'],[1,'#0009']],SCALE_Z)
      }
      a.restore()
      g.globalAlpha=dim;g.drawImage(this.shadeCanvas,0,0,w,h);g.globalAlpha=1
    }
    if(dim<1&&f.me.mist>15)grade('#bacdc7',f.me.mist*.00125)
    if(dim<1&&(c.season.id==='win'||c.rain||dim>.33)){
      g.save()
      const high=dim>.33?.08:.04
      for(let i=0;i<3;i++){
        const p=i*1.71+sec*.077
        const m=.22+.30*i+.05*Math.sin(p)
        g.globalAlpha=high
        this.circle(g,w*(.5+.44*Math.sin(p)),h*m,w*.52,[[0,'#dee3d7'],[.6,'#e3ebda8a'],[1,'#d2dbca00']],.175)
      }
      g.restore()
    }
    const vignet=g.createRadialGradient(w/2,h*.53,h*.23,w/2,h*.5,Math.hypot(w,h)*.58)
    vignet.addColorStop(0,'#20202b00')
    vignet.addColorStop(.63,'#221d2c24')
    vignet.addColorStop(1,'#10253297')
    g.fillStyle=vignet;g.fillRect(0,0,w,h)
    // One alpha sample per cell. Bilinear sampling feathers the ambient tint
    // at a gallery edge without covering any part of a character or doorway.
    const clipLight=this.shadeCanvas&&sources.length&&(cave||this.world!.region.marks.some(m=>m.kind==='salt'&&v.within(m.x,m.z,7)))
    const glow=clipLight?this.shadeCanvas!.getContext('2d')!:g
    glow.save()
    if(glow!==g){
      glow.setTransform(glow.canvas.width/w,0,0,glow.canvas.height/h,0,0)
      glow.clearRect(0,0,w,h)
    }
    glow.globalCompositeOperation='screen'
    for(const source of sources){
      const x=v.sx(source),y=v.sy(source),radius=r*source.radius
      glow.globalAlpha=source.halo
      this.circle(glow,x,y,radius,[[0,'#eb851a88'],[.43,'#ffb0394a'],[1,'#e98b1a00']],SCALE_Z)
      if(dim>.32){
        glow.setLineDash([r*.12,r*.26])
        glow.beginPath();glow.ellipse(x,y,radius,radius*SCALE_Z,0,0,Math.PI*2)
        glow.lineWidth=r*.018;glow.strokeStyle='#fada8e88';glow.stroke()
      }
    }
    if(glow!==g){
      const cols=Math.ceil(v.spanX)+4,rows=Math.ceil(v.spanZ)+4
      const left=Math.floor(v.x-v.spanX/2)-1,top=Math.floor(v.z-v.spanZ/2)-1
      if(this.lightMask?.width!==cols||this.lightMask.height!==rows)this.lightMask=fabric(cols,rows)
      const mask=this.lightMask.getContext('2d')!
      mask.clearRect(0,0,cols,rows)
      const land=this.world!.land
      for(let z=0;z<rows;z++)for(let x=0;x<cols;x++){
        if((land.get(left+x,top+z)===Tile.Gallery)===cave)mask.fillRect(x,z,1,1)
      }
      glow.globalAlpha=1
      glow.globalCompositeOperation='destination-in'
      glow.save()
      glow.translate(v.X(left-.5,top-.5),v.Y(top-.5,left-.5))
      glow.scale(r,r*SCALE_Z);glow.rotate(-v.angle.radians)
      glow.drawImage(this.lightMask,0,0,cols,rows)
      glow.restore()
      g.save();g.globalCompositeOperation='screen'
      g.drawImage(glow.canvas,0,0,w,h);g.restore()
    }
    glow.restore()
    for(const source of sources){
      const wick=source.radius<=5?this.wicks.find(p=>p.x===source.x&&p.z===source.z&&p.radius===source.radius):undefined
      const x=wick?.screenX??v.sx(source),y=wick?.screenY??v.sy(source),h=wick?0:r*source.focus
      const flicker=reduce?1:.98+Math.sin(sec*13.8+x*.006)*.024+Math.sin(sec*4.5)*.034
      g.save()
      g.globalCompositeOperation='screen'
      g.globalAlpha=source.power
      this.circle(g,x,y-h,source.radius*r*.26*flicker,[[0,'#ffeb94cc'],[.2,'#ffb3328d'],[1,'#f6721100']])
      if(source.radius>=6){
        this.circle(g,x,y-h,.49*r*flicker,[[0,'#fff8b3'],[.27,'#ffb32ead'],[1,'#efac3100']])
        if(!reduce){
          for(let i=0;i<11;i++){
            const s=(sec*.6+i*.618)%1
            const u=x+r*(.18*Math.sin(i*2+s*4)+s*.43)
            g.fillStyle=s<.44?'#ffe092':'#f4ac59'
            g.globalAlpha=(1-s)*source.power
            g.fillRect(u,y-h-r*(.13+1.78*s),r*.044,r*.069)
          }
        }
      }
      g.restore()
    }
    if(f.exposed){
      const x=v.sx(f.me),y=v.sy(f.me),due=f.me.nextDarkHit
      const time=due===null?P.darkFirst:due-now
      const fraction=clamp(time/P.darkWarning,0,1)
      const width=r*(.55+1.65*(reduce?Math.ceil(fraction*3)/3:fraction))
      g.save();g.translate(x,y);g.scale(1,SCALE_Z)
      g.strokeStyle=time>P.darkWarning?'#bf9868':'#ff8760';g.lineWidth=3
      for(const angle of [0,Math.PI]){
        g.beginPath();g.arc(0,0,width,angle-.94,angle+.94);g.stroke()
        g.beginPath();g.arc(0,0,width+r*.2,angle-.53,angle+.53);g.stroke()
      }
      g.lineWidth=Math.max(4,r*.091);g.lineCap='round'
      g.beginPath();g.moveTo(-r*.31,-r*.29);g.lineTo(-r*.137,-r*.04);g.moveTo(r*.13,r*.05);g.lineTo(r*.31,r*.31);g.stroke()
      g.restore()
    }
    if(reduce||cave)return
    g.save()
    if(c.rain){
      // Fleeting impacts are tied to rainfall, never to the sea or tidal path.
      for(let i=0;i<17;i++){
        const age=sec*1.58+i*.624,turn=Math.floor(age),p=age-turn
        if(p>.82)continue
        const x=localRandom(i,turn,610)*w,y=localRandom(i,turn,232)*h
        const q=v.world(x,y),tile=this.world!.land.get(q.x,q.z)
        if(tile!==Tile.Moor&&tile!==Tile.PineFloor&&tile!==Tile.Shale&&tile!==Tile.Meadow)continue
        g.strokeStyle='#bcd6d8';g.lineWidth=1.13;g.globalAlpha=(.82-p)*.52
        g.beginPath();g.ellipse(x,y,r*(.03+p*.19),r*(.014+p*.075),0,0,Math.PI*2);g.stroke()
      }
      g.globalAlpha=1
    }
    for(let i=0;i<(c.rain?72:c.sun?18:34);i++){
      const drift=localRandom(i,12,234)
      const rain=c.rain,ice=c.season.id==='win'
      const x=((localRandom(i,35,12)+sec*(rain?.11:ice?.023:.027)*(drift+.21))%1)*(w+32)-16
      const y=((localRandom(i,71,29)+sec*(rain?.85:ice?.069:.018)*(drift+.72))%1)*(h+28)-14
      if(rain){
        g.beginPath();g.moveTo(x,y);g.lineTo(x+r*.066,y+r*(.17+.24*drift))
        g.lineWidth=1.35;g.strokeStyle='#dae9e546';g.stroke()
      }else{
        if(!ice){
          const q=v.world(x,y),k=this.world!.land.get(q.x,q.z)
          if(k===Tile.Sea||k===Tile.Crossing||k===Tile.Ford||c.sun&&k!==Tile.Soil&&k!==Tile.Sun&&k!==Tile.Trail)continue
        }
        g.globalAlpha=motion(sec*2.5+i)*.55
        g.fillStyle=ice?'#fff4df':dim>.33?'#fce38e':'#fff2b9'
        g.beginPath();g.ellipse(x,y+Math.sin(i+sec*2)*3,r*.036,r*.021,-.7+i*.3,0,Math.PI*2);g.fill()
      }
    }
    g.restore()
  }
  /** The exact telegraph comes from the simulation, not a second set of attack stats. */
  aim(a:Aim,enemy:boolean,t:number,reduce:boolean,kind?:Species){
    const g=this.ink,v=this.v,r=this.pp
    const angle=Math.atan2(a.d.z,a.d.x)-v.angle.radians
    const end=a.at-t
    const hue=a.tied?'#ffe6a4':enemy?'#ffb470':'#fff4b8'
    g.save();g.translate(v.sx(a.p),v.sy(a.p))
    g.scale(r,r*SCALE_Z);g.rotate(angle)
    g.beginPath()
    if(a.outline){
      g.moveTo(a.outline[0].x,a.outline[0].z)
      for(const q of a.outline)g.lineTo(q.x,q.z)
      g.closePath()
    }
    else if(a.shape==='直道')g.rect(0,-a.width/2,a.range,a.width)
    else if(a.shape==='圆形')g.arc(0,0,a.range,0,Math.PI*2)
    else{
      g.moveTo(0,0);const half=a.angle*Math.PI/360
      g.arc(0,0,a.range,-half,half);g.closePath()
    }
    g.fillStyle=a.tied?'#c676227a':enemy?end<=7?'#e7472d9e':'#9f261d73':'#ffd68847'
    g.fill()
    g.lineWidth=.118;g.strokeStyle=enemy?'#651e18c0':'#44271591';g.stroke()
    g.lineWidth=.05;g.strokeStyle=hue;g.stroke()
    g.clip()
    if(a.tied){
      g.lineWidth=.042;g.strokeStyle='#ffdc9eb3'
      for(let x=-a.range;x<=a.range*2;x+=.21){
        g.beginPath();g.moveTo(x-1,-2);g.lineTo(x+1,2);g.stroke()
      }
    }
    if(a.shape==='圆形'&&a.duration&&!reduce){
      g.lineWidth=.045;g.strokeStyle=hue
      g.beginPath();g.arc(0,0,a.range*clamp(end/a.duration),0,Math.PI*2);g.stroke()
    }
    // All accents remain inside the authoritative telegraph clip.
    if(kind==='rootVine'){
      const {path,group}=brush(g)
      const u=a.range
      for(let i=0;i<3;i++)group(0,0,i*Math.PI*2/3,()=>{
        path('M'+u+' -.17Q'+(u*.62)+' -.13 '+(u*.42)+' .11L'+(u*.72)+' .075L'+u+' .18Z','#965036',.038,'#ffc47b')
      })
    }
    if(kind==='lampMoth'){
      const {line,disc}=brush(g)
      disc(0,0,.23,.23,'#461e2ab5',.04,'#e8ad74')
      line('M-.1-.14L-.05-.04M.05.04L.1.14','#fff2b1',.072)
    }
    if(kind==='finEel'){
      const phase=reduce?1:clamp(1-end/(a.duration||HZ))
      for(let i=0;i<2;i++){
        const x=a.range*(.26+.27*i+.22*phase),dy=a.width*(.46-.10*i)
        g.beginPath();g.moveTo(x-.2,-dy);g.quadraticCurveTo(x+.18,0,x-.2,dy)
        g.lineWidth=.047;g.strokeStyle='#ffda84';g.stroke()
      }
    }
    if(kind==='fogCrow'){
      const x=a.range-.05,half=a.width*.47
      g.beginPath();g.moveTo(x-.32,-half);g.lineTo(x,0);g.lineTo(x-.32,half)
      g.lineWidth=.115;g.strokeStyle='#422333';g.stroke()
      g.lineWidth=.044;g.strokeStyle='#ffde91';g.stroke()
    }else if(a.shape!=='圆形'){
      const x=a.range*(reduce?.77:.64+motion(t*.7)*.16)
      g.beginPath();g.moveTo(x-.23,-.2);g.lineTo(x,0);g.lineTo(x-.23,.2)
      g.lineWidth=.096;g.strokeStyle='#482515';g.stroke()
      g.lineWidth=.06;g.strokeStyle=hue;g.stroke()
    }
    g.restore()
    if(enemy&&!kind)this.caption(v.sx(a.p),v.sy(a.p)+r*.38,(a.tied?'咬绳 ':'! ')+(Math.ceil(Math.max(0,end)/2)/10).toFixed(1)+' 秒',hue,.34)
  }
  caption(x:number,y:number,txt:string,color='#fff8dd',scale=.33,heavy=false){
    const g=this.ink
    g.save()
    const sz=Math.max(14,this.pp*scale)
    g.font=font(sz);g.textBaseline='middle';g.textAlign='center'
    g.lineJoin='round';g.lineWidth=Math.max(3,sz*.19)
    g.strokeStyle=heavy?'#142728':'#2c2219d9';g.strokeText(txt,x,y)
    g.fillStyle=color;g.fillText(txt,x,y)
    g.restore()
  }
  popsAndHurt(t:number,hit:number,reduce:boolean){
    const v=this.v,g=this.ink
    for(const p of this.pops){
      const a=clamp((t-p.at)/17,0,1)
      if(a>=1)continue
      g.globalAlpha=1-a**4
      this.caption(v.sx(p)+this.pp*.38,v.sy(p)-this.pp*(1.53+(reduce?0:a*.93)),p.value,p.color,.47,true)
    }
    g.globalAlpha=1
    if(hit+10>t&&hit>=0&&!reduce){
      const gr=g.createRadialGradient(this.w/2,this.h/2,this.h*.22,this.w/2,this.h/2,this.w*.55)
      gr.addColorStop(0,'#af231600');gr.addColorStop(1,'#bf3015')
      g.save();g.globalAlpha=.57*clamp((hit+10-t)/10,0,1);g.fillStyle=gr;g.fillRect(0,0,this.w,this.h);g.restore()
    }
  }
}
