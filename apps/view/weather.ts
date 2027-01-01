import {P,C,HZ,DAY,clamp,dist,at,lamp,SCALE_Z,type Position,type Frame,type Time,type Aim,type PublicActor} from '../../packages/contracts'
import {Tile,localRandom} from '../../packages/core/terrain'
import type {Island} from './island'
import {fabric,brush,type Paper,type Ink} from './papers'
import {Stage} from './stage'
export const lerp=(x:number,y:number,t:number)=>x+(y-x)*t
export const lerpP=(a:Position,b:Position,t:number)=>at(lerp(a.x,b.x,t),lerp(a.z,b.z,t))
const motion=(t:number)=>Math.sin(t)*.5+.5
const font=(n:number)=>'bold '+Math.round(n)+'px "Microsoft YaHei", sans-serif'
const palettes:Record<string,string>={spr:'#ffe2a3',sum:'#ffb94d',aut:'#61777e',win:'#bccbdd'}
type Source=Position&{radius:number;power:number;focus:number}
type Pop=Position&{at:number;value:string;color:string}
export class Weather {
  canvas:Paper
  ink:Ink
  world?:Island
  pops:Pop[]=[]
  lampWake=-1000
  angle=0
  shadeCanvas?:Paper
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
  foam(c:Time,t:number){
    const g=this.ink,v=this.v
    const {line,disc}=brush(g)
    g.save()
    g.lineWidth=Math.max(1,this.pp*.04)
    for(const p of this.world!.active){
      for(const s of p.waves){
        const x=v.X(s.x)+Math.sin(t*.76+s.phase)*this.pp*.3,y=v.Y(s.z)
        const k=s.width*this.pp
        g.beginPath();g.moveTo(x,y)
        g.bezierCurveTo(x+k*.2,y+k*.04,x+k*.6,y-.08*k,x+k,y-.04*k)
        g.strokeStyle=`rgba(214,250,229,${.06+.31*motion(t*1.5+s.phase)})`;g.stroke()
      }
      for(const q of p.ford){
        const i=this.world!.land.index(q.x,q.z)
        if(this.world!.land.extra.has(i))continue
        const x=v.X(q.x),y=v.Y(q.z)
        g.save();g.translate(x,y)
        g.scale(this.pp/60,this.pp/60)
        if(c.closed){
          if(Math.abs(q.x)<.25||i%3===0){
            const xmark='M-10-9L10 9M-11 9L11-9'
            line(xmark,'#2e1f1cbe',7);line(xmark,'#ffc792',3.3)
          }
        }else if(c.foam){
          const a=Math.sin(t*2+q.z+q.x)
          line('M-25-5Q-9-15 4-7T26-11','#fffad9',3)
          disc(14,6,3,3,'#fffddb');disc(17,12,2,2,'#fffddb')
          disc(-10+a*5,10,4,3,'',2,'#fffddb')
        }else{
          const lean=localRandom(q.x,q.z,357),b=localRandom(q.x,q.z,-69)
          g.translate((b-.5)*17,(lean-.5)*11)
          g.rotate(lean*.93-.4);g.scale(.8+lean*.5,.78+b*.5)
          disc(-4,-2,15,7,'#504c47a6')
          disc(-3,-4,13,6,'#bdad8b')
          disc(9.3,5,7*b,3.5*b,'#c1ae83')
          line('M-14-4Q-5-13 6-8','#f4e7be',2)
        }
        g.restore()
      }
    }
    g.restore()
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
    grade(palettes[c.season.id],(1-night)*({spr:.023,sum:.108,win:.205,aut:.092}[c.season.id]??0))
    if(c.rain)grade('#224156',.23)
    if(c.sun)grade('#ffd49f',.1)
    grade('#d2622a',(1-night)*twilight*.127)
    grade('#f8cb81',dawn*.15)
    const sources:Source[]=f.lightZones.map(p=>({...p,power:1,focus:p.radius===5?.43:p.radius===6?1.39:1.18}))
    if(dim>0&&this.shadeCanvas){
      const a=this.shadeCanvas.getContext('2d')!
      a.save()
      a.setTransform(this.shadeCanvas.width/w,0,0,this.shadeCanvas.height/h,0,0)
      const wash=a.createLinearGradient(0,0,0,h)
      wash.addColorStop(0,'#0b2136');wash.addColorStop(.57,'#142b42');wash.addColorStop(1,'#0f1a2c')
      a.fillStyle=c.dark||cave?'#04080d':wash;a.fillRect(0,0,w,h)
      a.globalCompositeOperation='destination-out'
      for(const s of sources){
        this.circle(a,v.X(s.x),v.Y(s.z),r*s.radius,[[0,'#000'],[.85,'#000'],[1,'#0009']],SCALE_Z)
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
    for(const source of sources){
      const x=v.X(source.x),y=v.Y(source.z),h=r*source.focus
      const flicker=reduce?1:.98+Math.sin(sec*13.8+x*.006)*.024+Math.sin(sec*4.5)*.034
      g.save()
      g.globalCompositeOperation='screen'
      g.globalAlpha=source.power
      this.circle(g,x,y,r*source.radius,[[0,'#eb851a88'],[.43,'#ffb0394a'],[1,'#e98b1a00']],SCALE_Z)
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
      if(dim>.32){
        g.save();g.setLineDash([r*.12,r*.26])
        g.beginPath();g.ellipse(x,y,r*source.radius,r*source.radius*SCALE_Z,0,0,Math.PI*2)
        g.lineWidth=r*.018;g.strokeStyle='#fada8e88';g.stroke();g.restore()
      }
    }
    // Preserve the opaque layer across the gallery lip, including in daylight.
    const land=this.world!.land
    if(this.world!.region.marks.some(m=>m.kind==='salt'&&v.within(m.x,m.z,7))){
      const dx=Math.ceil(w/r/2)+1,dz=Math.ceil(h/r/SCALE_Z/2)+3
      g.save();g.fillStyle='#04080d'
      for(let i=-dx;i<=dx;i++)for(let j=-dz;j<=dz;j++){
        const x=Math.round(v.x)+i,z=Math.round(f.me.z)+j
        const inside=land.get(x,z)===Tile.Gallery
        if(inside!==cave&&(inside||c.dark))
          g.fillRect(v.X(x-.5),v.Y(z-.5),r+.5,r*SCALE_Z+.5)
      }
      g.restore()
    }
    if(f.exposed){
      const x=v.X(f.me.x),y=v.Y(f.me.z),due=f.me.nextDarkHit
      const time=due===null?P.darkFirst:due-now
      const fraction=clamp(time/P.darkWarning,0,1)
      const width=r*(.55+1.65*(reduce?Math.ceil(fraction*3)/3:fraction))
      g.save();g.translate(x,y);g.scale(1,SCALE_Z)
      g.strokeStyle=time>P.darkWarning?'#bf9868':'#ff8760';g.lineWidth=3
      for(const angle of [0,Math.PI]){
        g.beginPath();g.arc(0,0,width,angle-.94,angle+.94);g.stroke()
        g.beginPath();g.arc(0,0,width+r*.2,angle-.53,angle+.53);g.stroke()
      }
      g.beginPath();g.moveTo(-r*.23,-r*.23);g.lineTo(-r*.07,0);g.moveTo(r*.08,0);g.lineTo(r*.22,r*.23);g.stroke()
      g.restore()
    }
    if(reduce)return
    g.save()
    for(let i=0;i<(c.rain?128:34);i++){
      const drift=localRandom(i,12,234)
      const rain=c.rain,ice=c.season.id==='win'
      const x=((localRandom(i,35,12)+sec*(rain?.11:ice?.023:.027)*(drift+.21))%1)*(w+32)-16
      const y=((localRandom(i,71,29)+sec*(rain?.85:ice?.069:.018)*(drift+.72))%1)*(h+28)-14
      if(rain){
        g.beginPath();g.moveTo(x,y);g.lineTo(x+r*.086,y+r*.36)
        g.lineWidth=1.35;g.strokeStyle='#dae9e546';g.stroke()
      }else{
        g.globalAlpha=motion(sec*2.5+i)*.55
        g.fillStyle=ice?'#fff4df':dim>.33?'#fce38e':'#fff2b9'
        g.beginPath();g.ellipse(x,y+Math.sin(i+sec*2)*3,r*.036,r*.021,-.7+i*.3,0,Math.PI*2);g.fill()
      }
    }
    g.restore()
  }
  /** The exact telegraph comes from the simulation, not a second set of attack stats. */
  aim(a:Aim,enemy:boolean,t:number,reduce:boolean){
    const g=this.ink,v=this.v,r=this.pp
    const angle=Math.atan2(a.d.z,a.d.x)
    const end=a.at-t
    const hue=a.tied?'#ffe6a4':enemy?'#ffb470':'#fff4b8'
    g.save();g.translate(v.X(a.p.x),v.Y(a.p.z))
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
    if(a.shape!=='圆形'){
      const x=a.range*(reduce?.77:.64+motion(t*.7)*.16)
      g.beginPath();g.moveTo(x-.23,-.2);g.lineTo(x,0);g.lineTo(x-.23,.2)
      g.lineWidth=.096;g.strokeStyle='#482515';g.stroke()
      g.lineWidth=.06;g.strokeStyle=hue;g.stroke()
    }
    g.restore()
    if(enemy)this.caption(v.X(a.p.x),v.Y(a.p.z)+r*.38,(a.tied?'咬绳 ':'! ')+(Math.ceil(Math.max(0,end)/2)/10).toFixed(1)+' 秒',hue,.34)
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
      this.caption(v.X(p.x)+this.pp*.38,v.Y(p.z)-this.pp*(1.53+(reduce?0:a*.93)),p.value,p.color,.47,true)
    }
    g.globalAlpha=1
    if(hit+10>t&&hit>=0&&!reduce){
      const gr=g.createRadialGradient(this.w/2,this.h/2,this.h*.22,this.w/2,this.h/2,this.w*.55)
      gr.addColorStop(0,'#af231600');gr.addColorStop(1,'#bf3015')
      g.save();g.globalAlpha=.57*clamp((hit+10-t)/10,0,1);g.fillStyle=gr;g.fillRect(0,0,this.w,this.h);g.restore()
    }
  }
}
