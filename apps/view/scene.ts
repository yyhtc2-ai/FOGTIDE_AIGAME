import {C,P,HZ,DAY,LIFT,SCALE_Z,clamp,calendar,at,dist,dist2,box,lamp,rope,east,mmss,type Position,type Frame,type Region,type PublicActor,type Time,type Item,type Species,type StationType} from '../../packages/contracts'
import {Tile,localRandom} from '../../packages/core/terrain'
import {Stage} from './stage'
import {Papers,brush,fabric,type Paper} from './papers'
import {Weather,lerpP} from './weather'
import {Rig} from './rig'
import {Island} from './island'

type Hover=Position&{name:string;id:string;sub:string;radius:number;height:number;kind:'station'|'actor'|'resource'|'threat'|'mark'}
export type Look={reduced:boolean;soft:boolean;names:boolean}
const stands:Record<StationType,[string,number,string]>={
  bench:['bench',1.92,'铆钉台'],pot:['pot',1.48,'石臼锅'],tent:['tent',2.86,'避雨篷'],rack:['rack',1.73,'晒架'],
  beacon:['beacon',2.12,'副灯'],chime:['chime',1.13,'风信铃'],bed:['bed',1.4,'草铺'],bridge:['bridge',1,'栈桥段'],
  pillar:['pillar',1.42,'礁柱'],shelter:['tent',2.85,'避雨篷']
}
const widths:Partial<Record<Item,number>>={
  brush:1.77,tideleaf:.69,moss:1.08,hemp:.88,rush:1.16,water:2.19,berry:.94,twig:.76,clam:.63,
  resin:.60,hardwood:1,lensShard:.72,copper:.73
}
const animals:Record<Species,[number,number,boolean]>={
  saltCrab:[1.3,.86,false],ropeOtter:[1.69,.88,true],rootVine:[1.87,.91,true],fogCrow:[1.51,.98,false],
  mossBoar:[2.14,.98,false],bellBeast:[2.87,.96,true],lampMoth:[1.19,.91,false],finEel:[1.55,.91,false]
}
const bigJob=(k:string)=>k==='work'||k==='harvest'||k==='craft'||k==='repair'||k==='salvage'||k==='unload'||k==='rescue'
export class Coast{
  v:Stage
  kit:Papers
  air:Weather
  island?:Island
  rig=new Rig()
  f?:Frame
  prev?:Frame
  pointer=at(-1000,-1000)
  hits:Hover[]=[]
  hover?:Hover
  focused=''
  clicked?:Position & {first:number}
  pin?:Position & {name:string;rough?:boolean;id?:string}
  arrival=0
  clock=0
  chat=false
  options:Look
  constructor(public host:HTMLElement,kit:Papers,config:Look){
    this.options=config;this.kit=kit
    this.v=new Stage(host,config.soft)
    this.air=new Weather(host,this.v)
    this.resize()
  }
  resize(){
    const h=this.host.clientHeight||innerHeight,w=this.host.clientWidth||innerWidth
    const dpr=Math.min(1.65,devicePixelRatio,1440/h)
    this.v.size(w,h,this.options.soft?Math.min(dpr,960/h):dpr)
    this.air.size(dpr)
  }
  switchRenderer(){
    this.v.dispose()
    this.v=this.air.v=new Stage(this.host,this.options.soft)
    this.host.append(this.air.canvas)
    this.resize()
  }
  open(region:Region,f:Frame){
    this.v.reset();this.rig.clear()
    this.pin=undefined;this.clicked=undefined;this.hover=undefined;this.focused=''
    this.air.world=this.island=new Island(region,this.kit)
    this.f=this.prev=undefined
    this.accept(f)
    this.draw(performance.now())
  }
  close(){this.f=this.prev=undefined;this.v.reset();this.air.world=this.island=undefined}
  accept(f:Frame){
    if(this.island){
      this.island.land.broken=f.ropeHits>=2;this.island.land.extra.clear()
      for(const s of f.stations)if(s.kind==='bridge')this.island.land.extra.add(this.island.land.index(s.x,s.z))
    }
    if(this.f&&f.t>this.f.t){this.prev=this.f;this.arrival=performance.now()}
    this.air.accept(f,this.f)
    this.f=f
  }
  thing(id:string,c:Position,name:string,width:number,height:number,kind:Hover['kind'],sub=''){
    this.hits.push({id,x:c.x,z:c.z,name,radius:Math.max(.34,width*.49),height,kind,sub})
  }
  targetAt(x:number,y:number){
    const v=this.v,p=v.pp
    return this.hits.filter(q=>Math.abs(v.X(q.x)-x)/p<=q.radius&&v.Y(q.z)+p*.18>=y&&v.Y(q.z)-p*q.height<=y)
      .sort((a,b)=>b.z-a.z)[0]
  }
  shadow(q:Position,w:number,alpha=.8){
    this.v.cut(this.kit.get('shade'),q.x,q.z,w*1.17,q.z-.07,alpha,.51)
  }
  objects(f:Frame,c:Time,t:number){
    const k=this.kit,v=this.v,reduce=this.options.reduced
    const sway=(n:number,r:number)=>reduce?0:Math.sin(t/12+n)*r
    const prop=(q:Position,key:string,kind:string,name:string,width:number,fade=false,foot=.94,tip='')=>{
      if(!v.within(q.x,q.z,4))return
      const p=k.get(kind)
      const h=width*p.height/p.width
      const overlap=fade&&f.actors.some(a=>Math.abs(q.x-a.x)<width*.4&&q.z>a.z+.01&&q.z-a.z<h*1.17)
      this.shadow(q,width*.96)
      v.cut(p,q.x,q.z,width,q.z,overlap?.38:1,foot)
      this.thing(key,q,name,width,h,'station',tip)
    }
    prop(lamp,'lamp',f.fuel?'flame':'lamp','风箱灯',2.05,true,.94,f.fuel?'余火 '+Math.ceil(f.fuel/HZ)+' 秒':'每捆干柴燃烧 20 秒')
    prop(box,'camp','crate','营地木箱',1.47,false,.89,f.chestWood!==null?'干柴 '+f.chestWood+' 捆':'靠近后查看')
    prop(east,'east','crate','东堤箱',1.46)
    if(f.ropeHits&&v.within(rope.x,rope.z))this.thing('rope',rope,'西桥桩',1,1.4,'station','草绳 ×1 补桥')
    for(const m of this.island!.region.marks){
      if(m.kind==='salt')prop(m,m.id,'cave',m.name,3.75,true)
      if(m.kind==='gate'&&v.within(-5.5,-3)){
        prop(at(-5.45,-3.34),'sign','post','北门 · 高路',1.03,true,.93,'沿西岸向北')
      }
    }
    for(const s of f.stations){
      const [key,width,name]=stands[s.kind]
      if(s.kind==='bridge'){v.floor(k.get('bridge'),s.x,s.z,1.04,-8123);continue}
      const hot=f.fuel>0&&dist2(lamp,s)<=P.warmZone**2
      const cover=s.kind==='tent'&&s.key!=='lean-to'?'eastTent':key
      const look=s.kind==='rack'?!s.dry?.length?'rackEmpty':s.dry.length===1?'rackOne':key:
        s.kind==='beacon'&&s.fixed?'beaconFixed':s.kind==='pot'&&!hot?'potCold':cover
      const sub=s.kind==='beacon'?s.fixed?'已修复 · 夜间照明':'需要潮棱镜':
        s.kind==='pot'?hot?'可以烹饪':'主灯未点亮，锅是冷的':
        s.kind==='rack'?'挂柴 '+(s.dry?.length||0)+'/2':''
      prop(s,s.key,look,name,width,true,.93,sub)
    }
    for(const n of f.resources){
      if(!n.count){
        if(n.planted===false){
          this.shadow(n,.57)
          v.cut(k.get('twig'),n.x,n.z,.33,n.z,.55,.81)
          this.thing(n.key,n,'空树穴',.57,.48,'resource','用枝条补栽')
        }
        continue
      }
      if(!v.within(n.x,n.z,2.52))continue
      const size=widths[n.item]??.78
      const patch=n.item==='tideleaf'
      const flora=localRandom(n.x,n.z,1421)
      const pile=n.item==='brush'&&n.key!=='brush-home'&&n.key!=='brush-north'
      const p=pile?k.get(flora<.34?'stump':flora<.73?'fallenBranch':'brush'):patch&&flora<.47?k.get('kelp'):k.item(n.item)
      const shift=patch?(flora-.5)*.5:0
      const lift=patch?(localRandom(n.x,n.z,127)-.5)*.44:0
      const wobble=sway(n.x*.73+n.z,.02)
      const w=size*(patch?.67+flora*.5:pile?.60+.28*flora:1)*(n.item==='water'?1:1+localRandom(n.x,n.z,253)*.15)
      const h=w*p.height/p.width
      this.shadow(n,w*.95)
      if(n.item==='moss'||n.item==='berry'||n.item==='tideleaf'||n.item==='rush'){
        const dim=n.item==='tideleaf'
        const w2=dim?w*.76:w*.97
        const a=n.item==='rush'?k.get('rush'):p
        v.cut(a,n.x-.13+wobble+shift,n.z-.04+lift,w2,n.z-.03,1,.91,true,.70*h)
      }
      const fade=w>1.25&&f.actors.some(a=>n.z>a.z+.05&&n.z-a.z<h&&Math.abs(a.x-n.x)<w*.43)
      v.cut(p,n.x+shift+(n.item==='rush'?wobble:0),n.z+lift,w,n.z-.009,fade?.45:1,.905,patch&&flora<.26||pile&&localRandom(n.x,n.z,37)>.5)
      this.thing(n.key,n,n.name,w,h,'resource','还可取 '+n.count+' 份')
    }
    for(const d of f.drops){
      this.shadow(d,.61,.6)
      v.cut(k.item(d.stack.id),d.x,d.z,.54,d.z+.01,1,1.04+sway(d.x,.09))
      this.thing(d.key,d,C.items[d.stack.id].name,.65,.81,'resource','落在地上 ×'+d.stack.n)
    }
    for(const d of f.bait)v.cut(k.get('lure'),d.x,d.z,.48)
  }
  people(f:Frame,actors:PublicActor[],t:number){
    const k=this.kit,v=this.v
    for(const a of actors){
      const p=this.rig.get(a,t,this.options.reduced)
      this.shadow(a,1.16,.77)
      if(a.id===f.me.id)v.cut(k.get('ring'),a.x,a.z,1.52,a.z-.044,1,.45)
      v.cut(p,a.x,a.z,1.87,a.z+.045,1,166/192)
      if(a.id!==f.me.id)this.thing(a.id,a,a.name,1,1.64,'actor',a.down?'倒地待援':a.role)
    }
  }
  beasts(f:Frame,t:number,a:number){
    const k=this.kit,v=this.v
    const swing=(phase:number,power:number)=>this.options.reduced?0:Math.sin(t*phase)*power
    for(const b of f.threats){
      const old=this.prev?.threats.find(q=>q.key===b.key)
      const point=old?lerpP(old,b,a):b
      const [width,foot,left]=animals[b.kind]
      const p=k.get(b.kind),bird=b.kind==='fogCrow'||b.kind==='lampMoth'
      const flutter=bird?.37+swing(.29,.105):b.moving?.06+Math.abs(swing(.54,.073)):0
      const pitch=0
      const height=width*p.height/p.width
      this.shadow(point,width*.91,bird?.48:.84)
      v.cut(p,point.x,point.z,width*(1+pitch),point.z+.035,1,foot+flutter/height,b.facing.x>0?left:!left,height*(1-pitch))
      this.thing(b.key,point,C.enemies[b.kind].name,width,height+flutter,'threat',C.enemies[b.kind].counter)
    }
    for(const b of f.fauna){
      const old=this.prev?.fauna.find(q=>q.key===b.key)
      const q=old?lerpP(old,b,a):b
      this.shadow(q,.97,.61)
      v.cut(k.get('sail'),q.x,q.z,1.16,q.z+.045,1,.95+(b.moving?Math.abs(swing(.54,.1)):0),b.facing.x>0)
      this.thing(b.key,q,'帆耳兽',1.16,1.23,'threat','温顺 · 远远观察')
    }
  }
  details(f:Frame,c:Time,acts:PublicActor[],t:number){
    const v=this.v,r=v.pp,u=this.air,g=u.ink,reduce=this.options.reduced
    const {disc,line}=brush(g)
    const dark=c.dark||this.island!.land.get(f.me.x,f.me.z)===Tile.Gallery
    const visible=(p:Position)=>!(dark||this.island!.land.get(p.x,p.z)===Tile.Gallery)||f.lightZones.some(l=>dist2(l,p)<=l.radius*l.radius)
    this.hits=this.hits.filter(visible)
    this.hover=this.targetAt(this.pointer.x,this.pointer.z)
    const pick=f.targets.find(q=>q.key===this.focused)||f.targets[0]
    if(this.clicked){
      const m=this.clicked,n=t-m.first
      if(n<11&&n>=0)disc(v.X(m.x),v.Y(m.z),r*(.2+n*.036),r*(.13+n*.024),'',2,'#ffe49f')
    }
    if(pick&&f.me.down===null&&!f.me.action){
      const x=v.X(pick.x),y=v.Y(pick.z)
      g.save();g.setLineDash([r*.11,r*.09])
      disc(x,y,r*.57,r*.209,'',2.4,'#f8d794');g.restore()
    }
    if(visible(rope)&&f.ropeHits&&v.within(7,1))u.caption(v.X(7),v.Y(1)-r*1.64,f.ropeHits===2?'断桥':'绳结松脱','#ffd48c',.32)
    if(visible(at(0,-5))&&v.within(0,-5)&&c.closed){
      u.caption(v.X(0),v.Y(-5.5),'潮道封闭 · 走西岸','#ffd2a8',.35)
    }
    const marks=this.island!.region.marks
    if(this.options.names)for(const m of marks){
      if(!visible(m)||!f.known.includes(m.id)||!v.within(m.x,m.z,.1)||m.id==='home'||m.id==='well')continue
      u.caption(v.X(m.x),v.Y(m.z)-r*1.78,m.name,'#f8dea8',.31)
    }
    for(const b of f.threats){
      const x=v.X(b.x),y=v.Y(b.z)-r*(animals[b.kind][0]*.85+.43)
      if(b.wind)u.aim(b.wind,true,t,reduce)
      const def=C.enemies[b.kind],hurt=t-b.hit<52
      if(hurt||b.wind||this.options.names||this.hover?.id===b.key){
        u.caption(x,y,def.name+'  '+b.hp,'#ffd5b3',.34)
        g.fillStyle='#452b23';g.fillRect(x-r*.62,y+r*.216,r*1.24,r*.087)
        g.fillStyle='#df7953';g.fillRect(x-r*.62,y+r*.216,r*1.24*b.hp/def.hp,r*.06)
      }
      if(b.wind){
        const k=b.kind,progress=clamp(1-(b.wind.at-t)/(C.enemies[k].windup*HZ),0,1)
        const p=reduce?1:progress
        g.save();g.translate(x,v.Y(b.z)-r*.22)
        g.scale(b.facing.x<0?-1:1,1)
        g.strokeStyle='#522e2b';g.fillStyle='#f4bd69';g.lineWidth=r*.04
        for(let j=0;j<6;j++){
          const t=j/6
          let dx=t-.5,dy=-p*t,size=.061
          switch(k){
            case 'saltCrab':dx=.44+.19*Math.cos(t*5);dy=-.34-.74*p+.18*Math.sin(t*5);size=.103;break
            case 'ropeOtter':dx=.36+t*.47;dy=-((t+p)%1)*.67;size=.077*(1-t*.52);break
            case 'fogCrow':dx=(t-.42)*(1-p)*1.55;dy=-.66-t*.36;break
            case 'bellBeast':dx=.54+t*.48;dy=-.47+Math.sin(p*6*Math.PI)*.13+t*.3;size=.081;break
            case 'finEel':dy=-.3-Math.sin(t*Math.PI)*p*.47;size=t<p?.087:.028;break
            case 'mossBoar':dx=-.27-t*.65;dy=.13-Math.sin(t*4+p*5)*.11;break
            case 'rootVine':dx=Math.cos(t*6.28)*(1-p)*.86;dy=Math.sin(t*6.28)*(1-p)*.41;break
            case 'lampMoth':dx=Math.cos(t*6.28+p*4)*(1-p*.75);dy=-.59+Math.sin(t*6.28+p*4)*(1-p*.75);break
          }
          g.beginPath();g.ellipse(dx*r,dy*r,r*size,r*size*(k==='fogCrow'?2:1),dx,0,Math.PI*2);g.fill();g.stroke()
        }
        g.restore()
      }
      if(!reduce&&b.hit+4>t)disc(x,v.Y(b.z)-r*.56,r*.43,r*.33,'#fff3b89a')
    }
    for(const a of acts){
      const x=v.X(a.x),y=v.Y(a.z),main=a.id===f.me.id
      const since=t-(a.contact??-100)
      if(since>=0&&since<4&&visible(a)){
        const angle=Math.atan2(a.facing.z*SCALE_Z,a.facing.x)
        g.save();g.translate(x,y-r*.72);g.rotate(angle)
        g.strokeStyle=a.impact?'#ffcf76':'#e4f5eb8c';g.lineWidth=r*.06
        g.beginPath();g.arc(0,0,r*(a.gear.mainHand==='spear'?1.47:.92),-.69,.69);g.stroke()
        if(a.impact)for(let j=0;j<6;j++)disc(r*(1+Math.cos(j)*.1*since),r*Math.sin(j)*.13*since,r*.045,r*.045,'#ffdd94')
        g.restore()
      }
      if(a.attack)u.aim(a.attack,a.hostile,t,reduce)
      const working=bigJob(a.pose)
      const show=main||this.options.names||this.chat||a.down||a.hostile||working||this.hover?.id===a.id
      const text=a.down?a.name+' · '+Math.ceil((a.rescueLeft||0)/HZ)+' 秒':a.surrendered?a.name+' · 停战':a.name
      const ink=a.down||a.hostile?'#ffba8c':main?'#fffbe9':'#e2ffde'
      if(show)u.caption(x,y-r*(a.down?1.43:1.88),text,ink,a.down?.41:.345,main)
      if(working){
        const Y=y-r*1.61
        g.fillStyle='#21302c';g.fillRect(x-r*.6,Y,r*1.2,r*.107)
        g.fillStyle='#ffe197';g.fillRect(x-r*.575,Y+r*.024,r*1.15*a.progress,r*.06)
      }
      if(!reduce&&a.hit+4>t&&a.hit>=0)disc(x,y-r*.89,r*.44,r*.51,'#ff992957')
    }
    if(this.hover&&this.hover.kind!=='actor'&&this.hover.kind!=='threat'&&!this.chat){
      const h=this.hover
      u.caption(v.X(h.x),v.Y(h.z)-r*(h.height+.28),h.name,'#fff4cc',.346)
    }
    if(!dark&&this.pin&&f.me.mist<P.mapFade){
      if(this.pin.rough&&this.pin.id&&f.known.includes(this.pin.id)){
        const mark=marks.find(m=>m.id===this.pin!.id)
        if(mark)this.pin={...mark}
      }
      const p=this.pin,x=v.X(p.x),y=v.Y(p.z)
      const px=clamp(x,r*2,v.w-r*2),py=clamp(y,r*3,v.h-r*3.3)
      const d=dist(f.me,p)
      const off=Math.abs(x-px)>r||Math.abs(y-py)>r
      if(d<1.35)this.pin=undefined
      else{
        g.save();g.translate(px,py);g.rotate(off?Math.atan2(y-py,x-px):Math.PI/2)
        const head=`M${-r*.13} ${-r*.16}L${r*.18} 0L${-r*.13} ${r*.16}`
        line(head,'#503522',r*.133);line(head,'#ffce75',r*.063);g.restore()
        u.caption(px,py-r*.47,p.name+(p.rough?' 附近 ':' ')+Math.round(d)+'m','#ffdf91',.314)
      }
    }
    u.popsAndHurt(t,f.me.hit,reduce)
  }
  draw(time:number){
    const world=this.island,f=this.f,old=this.prev
    if(!world||!f)return
    const dt=clamp(time-this.clock,0,70)
    this.clock=time
    const span=old?f.t-old.t:0
    const alpha=!span||f.paused?1:clamp((time-this.arrival)/Math.min(200,(this.chat?200:50)*span),0,1)
    const now=f.t-(1-alpha)*span
    const c=calendar(f.t)
    const actors=f.actors.map(q=>{
      const prev=old?.actors.find(a=>a.id===q.id)
      return prev&&dist2(q,prev)<4?{...q,...lerpP(prev,q,alpha),stride:(prev.stride||0)+((q.stride||0)-(prev.stride||0))*alpha}:q
    })
    const hero=actors.find(q=>q.id===f.me.id)||f.me
    this.v.start(hero)
    this.hits.length=0
    world.draw(this.v,f,c,dt,this.options.reduced)
    this.objects(f,c,now)
    this.beasts(f,now,alpha)
    this.people(f,actors,now)
    this.v.render()
    this.air.ink.clearRect(0,0,this.v.w,this.v.h)
    this.air.foam(c,this.options.reduced?0:now/HZ)
    this.air.air(f,c,actors,now,this.options.reduced)
    this.details(f,c,actors,now)
  }
}
