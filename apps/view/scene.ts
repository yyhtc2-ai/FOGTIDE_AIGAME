import {C,P,HZ,DAY,LIFT,SCALE_Z,clamp,calendar,at,dist,dist2,box,lamp,rope,east,mmss,type Position,type Frame,type Region,type PublicActor,type Time,type Item,type Species,type StationType,type Mark} from '../../packages/contracts'
import {cursorCanUseSelf} from './controls'
import type {Building} from '../../packages/contracts/interaction'
import {tossMotion} from '../../packages/contracts/motion'
import {Tile,localRandom} from '../../packages/core/terrain'
import {Stage} from './stage'
import {Papers,brush,fabric,type Paper} from './papers'
import {Weather,lerpP} from './weather'
import {threatPose} from './wildlife'
import {Rig,wicks} from './rig'
import {Island} from './island'
import {drawTree,fellingActor} from './forest'

export type Hover=Position&{stem?:number;name:string;id:string;sub:string;radius:number;height:number;kind:'station'|'actor'|'resource'|'threat'|'mark'|'self'}
export type Look={reduced:boolean;soft:boolean;names:boolean}
const stands:Record<StationType,[string,number,string]>={
  locker:['locker',1.5,'榫木箱'],cooler:['cooler',1.55,'冰盐柜'],
  bench:['bench',1.92,'铆钉台'],pot:['pot',1.48,'石臼锅'],tent:['tent',2.86,'避雨篷'],rack:['rack',1.73,'晒架'],
  beacon:['beacon',2.12,'副灯'],chime:['bellStand',1.25,'风信铃'],bed:['bed',1.77,'草铺'],bridge:['bridge',1,'栈桥段'],
  pillar:['pillar',1.42,'礁柱'],shelter:['tent',2.85,'避雨篷']
}
const widths:Partial<Record<Item,number>>={
  tideleaf:.69,moss:1.08,hemp:.88,rush:1.16,water:2.19,berry:.94,twig:.76,clam:.63,
  resin:1.08,hardwood:1,lensShard:.72,copper:.73
}
const animals:Record<Species,[number,number,boolean]>={
  saltCrab:[1.54,.91,false],ropeOtter:[1.69,.88,true],rootVine:[1.87,.91,true],fogCrow:[1.51,.98,false],
  mossBoar:[2.14,.98,false],bellBeast:[3.28,.91,true],lampMoth:[1.19,.91,false],finEel:[1.55,.91,false]
}
const bigJob=(k:string)=>['dig','take','eat','heal'].includes(k)||k==='work'||k==='harvest'||k==='craft'||k==='repair'||k==='salvage'||k==='unload'||k==='rescue'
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
  ghost?:Position&{id:Building|'tinder';valid:boolean;rotation:number}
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
    const {heading,distance}=this.v
    this.v.dispose()
    this.v=this.air.v=new Stage(this.host,this.options.soft)
    this.v.configure(heading,distance)
    this.host.append(this.air.canvas)
    this.resize()
  }
  open(region:Region,f:Frame){
    this.v.reset();this.v.configure(0,30);this.rig.clear()
    this.ghost=undefined;this.pin=undefined;this.clicked=undefined;this.hover=undefined;this.focused=''
    this.air.world=this.island=new Island(region,this.kit)
    this.f=this.prev=undefined
    this.accept(f)
    this.draw(performance.now())
  }
  close(){this.f=this.prev=undefined;this.v.reset();this.air.world=this.island=undefined}
  accept(f:Frame){
    if(this.island){
      // The same screen coordinates may cover different levels; keep this a
      // view-only selection so simulation, saves and command routing stay intact.
      const land=this.island.land
      land.syncClearings(f.clearings)
      const inside=land.get(f.me.x,f.me.z)===Tile.Gallery
      const same=(p:Position)=>(land.get(p.x,p.z)===Tile.Gallery)===inside
      if(this.f&&!same(this.f.me)){
        this.f=this.prev=undefined
        this.clicked=undefined
      }
      if(inside||this.island.region.marks.some(m=>m.kind==='salt'&&Math.abs(m.x-f.me.x)<this.v.spanX/2+12&&Math.abs(m.z-f.me.z)<this.v.spanZ/2+14)){
        f={...f,actors:f.actors.filter(same),resources:f.resources.filter(same),silhouettes:f.silhouettes.filter(same),
          stations:f.stations.filter(same),drops:f.drops.filter(same),bait:f.bait.filter(same),
          threats:f.threats.filter(same),fauna:f.fauna.filter(same),targets:f.targets.filter(same)}
      }
      this.island.land.broken=f.ropeHits>=2;this.island.land.extra.clear()
      for(const s of f.stations)if(s.kind==='bridge')this.island.land.extra.add(this.island.land.index(s.x,s.z))
    }
    if(this.f&&f.t>this.f.t){this.prev=this.f;this.arrival=performance.now()}
    this.air.accept(f,this.f)
    this.f=f
  }
  thing(id:string,c:Position,name:string,width:number,height:number,kind:Hover['kind'],sub='',stem?:number){
    this.hits.push({id,stem,x:c.x,z:c.z,name,radius:Math.max(.34,width*.49),height,kind,sub})
  }
  ground(p:Position){
    const land=this.island?.land,f=this.f
    if(!land||!f||!land.ok(p.x,p.z,true))return false
    const inside=land.get(p.x,p.z)===Tile.Gallery
    return inside===(land.get(f.me.x,f.me.z)===Tile.Gallery)&&(!inside&&!calendar(f.t).dark||f.lightZones.some(l=>dist2(l,p)<=l.radius*l.radius))
  }
  targetAt(x:number,y:number){
    const v=this.v,p=v.pp
    return this.hits.filter(q=>Math.abs(v.sx(q)-x)/p<=q.radius&&v.sy(q)+p*.18>=y&&v.sy(q)-p*q.height<=y)
      .sort((a,b)=>{
        const priority=(q:Hover)=>q.kind==='self'?4:q.kind==='actor'||q.kind==='threat'?3:
          q.kind==='resource'&&this.f?.drops.some(d=>d.key===q.id)?2:q.kind==='mark'?0:1
        if(priority(a)!==priority(b))return priority(b)-priority(a)
        // In a dense grove the nearest trunk wins over the canopy in front of it.
        const score=(q:Hover)=>Math.hypot((v.sx(q)-x)/p,(v.sy(q)-y)/p-.34)
        if(a.stem!==undefined||b.stem!==undefined)return score(a)-score(b)||v.depth(b.x-a.x,b.z-a.z)
        return v.depth(b.x-a.x,b.z-a.z)
      })[0]
  }
  shadow(q:Position,w:number,alpha=.8){
    this.v.cut(this.kit.get('shade'),q.x,q.z,w*1.17,-7010,alpha,.51)
  }
  private landmark(f:Frame,m:Mark,season:string){
    const land=this.island!.land,v=this.v
    if(!v.within(m.x,m.z,10))return
    // These are background silhouettes. No hit box, collision or path cost is added.
    const frame=(name:string,dx:number,dz:number,w:number,h:number,mirror=false,tone=1)=>{
      // Pick a fixed site by terrain only. A harvested plant or a new building
      // may fade a silhouette, but cannot move a mast to a different spot.
      const offset=dx<0?-1:1
      for(const [a,b] of [[0,0],[offset*.65,-.8],[-offset*.56,-.84],[0,-1.38],[offset*.94,.43],[-offset*1.08,.36],[offset*1.54,-1],[offset*2.1,-1.88],[offset*1.83,1.3],[offset*2.41,1.43]]){
        const x=m.x+dx+a,z=m.z+dz+b
        const ground=land.get(x,z)
        if(ground===Tile.Trail||ground===Tile.Crossing||ground===Tile.Ford||ground===Tile.Sea||ground===Tile.Gallery||
          ground===Tile.Tree||ground===Tile.Rock)continue
        if(!v.within(x,z,h+w*.5))return
        const blocked=f.stations.some(q=>Math.abs(q.x-x)<w*.4+.63&&Math.abs(q.z-z)<1.27)
        const prized=f.resources.some(q=>(q.count||q.planted!==undefined)&&Math.abs(q.x-x)<w*.36+.26&&q.z<z+.22&&q.z>z-h*.78)
        const fade=f.actors.some(q=>Math.abs(q.x-x)<w*.46+.22&&q.z<z+.08&&q.z>z-h*1.27)
        const opacity=fade?.21:blocked?.32:prized?.62:tone
        this.shadow({x,z},w*.78,.5)
        v.cut(this.kit.season(name,season),x,z,w,blocked||prized?z-h-1:z-.04,opacity,.94,mirror,h)
        return
      }
    }
    switch(m.id){
      case 'east':frame('mast',-.72,-1.87,2.36,3.19);break
      case 'west':
        frame('sedge',-1.6,.85,1.23,.61)
        break
      case 'stone':
        frame('redShale',-3.64,.11,2.95,1.35)
        frame('redShale',2.78,-1.85,3.36,1.97,true)
        break
      case 'far':frame('streamer',2.72,-2.96,3.6,3.79);break
      case 'herb':frame('bush',-2.38,1.12,1.48,.93);break
      case 'beach':frame('sedge',-3.47,.27,1.14,.67);break
    }
  }
  objects(f:Frame,c:Time,t:number){
    const k=this.kit,v=this.v,reduce=this.options.reduced
    const sway=(n:number,r:number)=>reduce?0:Math.sin(t/12+n)*r
    const prop=(q:Position,key:string,kind:string,name:string,width:number,fade=false,foot=.94,tip='',mirror=false)=>{
      if(!v.within(q.x,q.z,4))return
      const p=k.season(kind,c.season.id)
      const h=width*p.height/p.width
      const overlap=fade&&f.actors.some(a=>Math.abs(v.right(q.x-a.x,q.z-a.z))<width*.4&&v.depth(q.x-a.x,q.z-a.z)>.01&&v.depth(q.x-a.x,q.z-a.z)<h*1.17)
      this.shadow(q,width*.96)
      v.cut(p,q.x,q.z,width,q.z,overlap?.38:1,foot,mirror)
      this.thing(key,q,name,width,h,'station',tip)
    }
    const inside=this.island!.land.get(f.me.x,f.me.z)===Tile.Gallery
    if(!inside){
      prop(lamp,'lamp',f.fuel?'flame':'lamp','风箱灯',2.05,true,.94,f.fuel?'余火 '+Math.ceil(f.fuel/HZ)+' 秒':'每捆干柴燃烧 20 秒')
      prop(box,'camp','crate','营地木箱',1.47,false,.89,f.chestWood!==null?'干柴 '+f.chestWood+' 捆':'靠近后查看')
      prop(east,'east','eastCrate','旧哨遗箱',1.46)
      if(f.ropeHits&&v.within(rope.x,rope.z))this.thing('rope',rope,'西桥桩',1,1.4,'station','草绳 ×1 补桥')
      for(const m of this.island!.region.marks){
        this.landmark(f,m,c.season.id)
        if(m.kind==='salt')prop(m,m.id,m.id==='cave1'?'saltCave':m.id==='cave2'?'tideCave':'bellCave',m.name,3.75,true)
        if(m.kind==='gate'&&v.within(-5.5,-3)){
          prop(at(-4.76,-4.33),'sign','post','北门 · 高路',1.32,true,.93,'沿西岸向北')
        }
      }
    }
    for(const s of f.stations){
      const [key,width,name]=stands[s.kind]
      if(s.kind==='bridge'){
        const land=this.island!.land,i=land.index(s.x,s.z)
        const mask=[i-land.n,i+1,i+land.n,i-1].reduce((a,q,j)=>land.extra.has(q)?a|(1<<j):a,0)
        v.floor(k.get('deck'+mask),s.x,s.z,1.012,-8123)
        if(s.built===f.me.side)this.thing(s.key,s,name,1,.25,'station','营地搭建')
        continue
      }
      const hot=f.fuel>0&&dist2(lamp,s)<=P.warmZone**2
      const cover=s.kind==='tent'&&s.key!=='lean-to'?(s.key==='east-tent'?'eastTent':s.key==='field-tent'?'tent':'trailTent'):key
      const look=s.kind==='rack'?!s.dry?.length?'rackEmpty':s.dry.length===1?'rackOne':key:
        s.kind==='beacon'&&s.fixed?'beaconFixed':s.kind==='pot'&&!hot?'potCold':cover
      const sub=s.kind==='beacon'?s.fixed?'已修复 · 夜间照明':'需要潮棱镜':
        s.kind==='pot'?hot?'可以烹饪':'主灯未点亮，锅是冷的':
        s.kind==='rack'?'挂柴 '+(s.dry?.length||0)+'/2':''
      prop(s,s.key,look,name,width,true,.93,sub,!!s.rotation&&s.rotation>=4)
    }
    const seed=this.island!.seed
    if(!inside)for(const n of f.silhouettes)drawTree(v,k,f,n,t,c.season.id,seed,reduce)
    for(const n of f.resources){
      if(n.item==='brush'){
        drawTree(v,k,f,n,t,c.season.id,seed,reduce,(p,w,h,title,sub,stem)=>this.thing(n.key,p,title,w,h,'resource',sub,stem))
        if(n.count)continue
      }
      if(!v.within(n.x,n.z,2.52))continue
      if(!n.count){
        if(n.planted===false){
          this.shadow(n,.57)
          v.floor(k.get('hollow'),n.x,n.z,.71,-6950,.49)
          this.thing(n.key,n,'空树穴',.57,.48,'resource','用枝条补栽')
        }else if(n.item==='brush'&&n.planted===undefined){
          this.thing(n.key,n,'树桩',.71,.45,'resource','挖出树根 · 需补栽')
        }else if(n.planted&&n.item==='brush'){
          this.shadow(n,.68)
          v.cut(k.get('sapling'),n.x,n.z,.78,n.z-.009,1,.85)
          this.thing(n.key,n,'补栽的树根',.68,.74,'resource','生长中')
        }
        continue
      }
      const size=widths[n.item]??.78
      const patch=n.item==='tideleaf'
      const flora=localRandom(n.x,n.z,1421)
      const p=n.item==='water'?k.get('well'):n.item==='resin'?k.get('sapWood'):
        patch&&flora<.47?k.get('kelp'):k.item(n.item)
      const shift=patch?(flora-.5)*.5:0
      const lift=patch?(localRandom(n.x,n.z,127)-.5)*.44:0
      const wobble=sway(n.x*.73+n.z,.02)
      const w=size*(patch?.67+flora*.5:1)*(n.item==='water'?1:1+localRandom(n.x,n.z,253)*.15)
      const h=w*p.height/p.width
      this.shadow(n,w*.95)
      if(n.item==='berry'||n.item==='tideleaf'||n.item==='rush'){
        const dim=n.item==='tideleaf'
        const w2=dim?w*.76:w*.97
        const a=n.item==='rush'?k.get('rush'):p
        v.cut(a,n.x-.13+wobble+shift,n.z-.04+lift,w2,n.z-.03,1,.91,true,.70*h)
      }
      const fade=w>1.25&&f.actors.some(a=>n.z>a.z+.05&&n.z-a.z<h&&Math.abs(a.x-n.x)<w*.43)
      v.cut(p,n.x+shift+(n.item==='rush'?wobble:0),n.z+lift,w,n.z-.009,fade?.45:1,.905,patch&&flora<.26)
      this.thing(n.key,n,n.name,w,h,'resource','还可取 '+n.count+' 份')
    }
    for(const d of f.drops){
      this.shadow(d,.61,.6)
      const lit=d.stack.light&&(d.stack.id==='tinder'||d.stack.id==='lantern')
      const a=d.launch,u=a&&!reduce?Math.min(1,Math.max(0,(t-a.at)/9)):1
      const x=a?a.x+(d.x-a.x)*u:d.x,z=a?a.z+(d.z-a.z)*u:d.z
      const lift=v.angle.world(0,-(1-u)*(.18+1.85*u)/SCALE_Z)
      v.cut(lit?k.get(d.stack.id+'Lit'):k.item(d.stack.id),x+lift.x,z+lift.z,.54,z+.01,1,1.04+sway(d.x,.09))
      this.thing(d.key,d,C.items[d.stack.id].name,.65,.81,'resource','落在地上 ×'+d.stack.n)
    }
    for(const d of f.bait){
      const launch=d.launch
      if(!launch||reduce||t-launch.at>=14){v.cut(k.get('lure'),d.x,d.z,.48);continue}
      const {released,u,height,angle}=tossMotion(t-launch.at)
      if(!released)continue
      const z=launch.z+(d.z-launch.z)*u,x=d.x+(launch.x+launch.side*.53-d.x)*(1-u)
      const lift=v.angle.world(0,-height/SCALE_Z)
      v.cut(k.get('lure'),x+lift.x,z+lift.z,.33+.15*u,z+lift.z+.11+height/SCALE_Z,1,.93,false,undefined,angle*launch.side)
    }
  }
  people(f:Frame,actors:PublicActor[],t:number,workTime=t){
    const k=this.kit,v=this.v
    this.air.wicks.length=0
    for(const a of actors){
      const p=this.rig.get(a,workTime,this.options.reduced)
      const light=wicks.get(p),point=a.oil?light?.lamp:light?.torch
      const owner=point&&f.actors.find(q=>q.id===a.id)
      if(point&&owner){
        const size=v.pp*1.87/192
        this.air.wicks.push({x:owner.x,z:owner.z,radius:a.oil?5:4,
          screenX:v.sx(a)+(point.x-96)*size,screenY:v.sy(a)+(point.y-166)*size})
      }
      this.shadow(a,1.16,.77)
      if(a.id===f.me.id)v.cut(k.get('ring'),a.x,a.z,1.52,-7000,1,.45)
      v.cut(p,a.x,a.z,1.87,a.z+.045,1,166/192)
      if(a.id===f.me.id&&cursorCanUseSelf(f))this.thing(a.id,a,a.name,.94,1.56,'self')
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
      const p=k.get(threatPose(b,t,this.options.reduced)),bird=b.kind==='fogCrow'||b.kind==='lampMoth'
      const flutter=bird?.37+swing(.29,.105):b.moving?.06+Math.abs(swing(.54,.073)):0
      const height=width*p.height/p.width
      this.shadow(point,width*.91,bird?.48:.84)
      v.cut(p,point.x,point.z,width,point.z+.035,1,foot+flutter/height,v.right(b.wind?.d.x??b.facing.x,b.wind?.d.z??b.facing.z)>=0?left:!left,height)
      this.thing(b.key,point,C.enemies[b.kind].name,width,height+flutter,'threat',C.enemies[b.kind].counter)
    }
    for(const b of f.fauna){
      const old=this.prev?.fauna.find(q=>q.key===b.key)
      const q=old?lerpP(old,b,a):b
      this.shadow(q,.97,.61)
      v.cut(k.get('sail'),q.x,q.z,1.16,q.z+.045,1,.95+(b.moving?Math.abs(swing(.54,.1)):0),v.right(b.facing.x,b.facing.z)>0)
      this.thing(b.key,q,'帆耳兽',1.16,1.23,'threat','温顺 · 远远观察')
    }
  }
  details(f:Frame,c:Time,acts:PublicActor[],t:number){
    const v=this.v,r=v.pp,u=this.air,g=u.ink,reduce=this.options.reduced
    const {disc,line}=brush(g)
    const inCave=(p:Position)=>this.island!.land.get(p.x,p.z)===Tile.Gallery
    const inside=inCave(f.me),dark=c.dark||inside
    const visible=(p:Position)=>inCave(p)===inside&&(!dark||f.lightZones.some(l=>dist2(l,p)<=l.radius*l.radius))
    this.hits=this.hits.filter(q=>q.kind==='self'||visible(q))
    this.hover=this.targetAt(this.pointer.x,this.pointer.z)
    const pick=this.ghost?undefined:this.hover??f.targets.find(q=>q.key===this.focused)??f.targets[0]
    if(this.ghost){
      const q=this.ghost,x=v.sx(q),y=v.sy(q),hue=q.valid?'#83f6b5':'#ff866d'
      g.save()
      g.translate(x,y);g.scale(r,r*SCALE_Z);g.rotate(q.rotation*Math.PI/4-v.angle.radians)
      g.fillStyle=q.valid?'#54e69455':'#df614e66';g.strokeStyle=hue;g.lineWidth=2.2/r
      g.beginPath();g.roundRect(-.52,-.52,1.04,1.04,.12);g.fill();g.stroke()
      g.beginPath();g.moveTo(-.19,-.57);g.lineTo(0,-.77);g.lineTo(.19,-.57);g.stroke()
      g.restore()
    }
    if(this.clicked){
      const m=this.clicked,n=t-m.first
      if(n<11&&n>=0)disc(v.sx(m),v.sy(m),r*(.2+n*.036),r*(.13+n*.024),'',2,'#ffe49f')
    }
    if(pick&&visible(pick)&&f.me.down===null&&!f.me.action){
      const x=v.sx(pick),y=v.sy(pick)
      g.save();g.setLineDash([r*.11,r*.09])
      g.strokeStyle='#f8d794';g.lineWidth=2.4
      for(const a of [0,Math.PI]){
        g.beginPath();g.ellipse(x,y,r*.57,r*.209,0,a-1.38,a+1.38);g.stroke()
      }
      g.restore()
    }
    // Reserve priority in screen pixels. The label and anything attached to it
    // (navigation arrow, progress, health bar) use the same resolved anchor.
    const slots:{x:number;y:number;w:number;h:number}[]=[]
    const place=(xx:number,yy:number,text:string,scale:number,tail=0,important=false)=>{
      const font=Math.max(14,r*scale)
      g.save();g.font='bold '+Math.round(font)+'px "Microsoft YaHei", sans-serif'
      const width=Math.max(tail?1.28*r:0,g.measureText(text).width)+10
      g.restore()
      const h=font+6+tail
      const x=clamp(xx,width/2+3,v.w-width/2-3)
      const y=clamp(yy,font/2+5,v.h-font/2-5-tail)
      for(const offset of [0,-1,-2,-3,1,2,-4,3]){
        const top=y+h*offset,b={x,y:top+tail/2,w:width,h}
        if(top<font/2+3||top>v.h-font/2-3-tail)continue
        if(slots.some(a=>Math.abs(a.x-x)<(a.w+width)/2&&Math.abs(a.y-b.y)<(a.h+h)/2))continue
        slots.push(b);return {x,y:top}
      }
      return important?{x,y}:undefined
    }
    const markList=this.island!.region.marks
    const messages=new Map<string,{x:number;y:number;text:string;scale:number}>()
    const names=[...acts].sort((a,b)=>Number(b.id===f.me.id)-Number(a.id===f.me.id)||Number(!!b.down)-Number(!!a.down))
    for(const a of names){
      const main=a.id===f.me.id,working=bigJob(a.pose)
      if(!main&&!a.down)continue
      const text=a.down?'倒地  '+a.name+' · '+Math.ceil((a.rescueLeft||0)/HZ)+' 秒':a.name
      const scale=a.down?.41:.345
      const label=place(v.sx(a),v.sy(a)-r*(a.down?1.48:working?2.05:1.88),text,scale,working?r*.19:0,true)!
      messages.set(a.id,{...label,text,scale})
    }
    slots.push({x:v.sx(f.me),y:v.sy(f.me)-r*.75,w:1.61*r,h:r*1.72})
    if(!dark&&this.pin&&f.me.mist<P.mapFade){
      if(this.pin.rough&&this.pin.id&&f.known.includes(this.pin.id)){
        const mark=markList.find(m=>m.id===this.pin!.id)
        if(mark)this.pin={...mark}
      }
      const p=this.pin,x=v.sx(p),y=v.sy(p),d=dist(f.me,p)
      if(d<1.35)this.pin=undefined
      else{
        const title=p.name+(p.rough?' 附近 ':' ')+Math.round(d)+' m'
        const badge=place(clamp(x,r*2,v.w-r*2),clamp(y,r*3,v.h-r*3.3)-r*.47,title,.314,r*.65,true)!
        const px=badge.x,py=badge.y+r*.47
        const off=Math.abs(x-px)>r||Math.abs(y-py)>r
        g.save();g.translate(px,py);g.rotate(off?Math.atan2(y-py,x-px):Math.PI/2)
        const head=`M${-r*.13} ${-r*.16}L${r*.18} 0L${-r*.13} ${r*.16}`
        line(head,'#503522',r*.133);line(head,'#ffce75',r*.063);g.restore()
        u.caption(px,badge.y,title,'#ffdf91',.314)
      }
    }
    if(visible(rope)&&f.ropeHits&&v.within(7,1)){
      const title=f.ropeHits===2?'断桥':'绳结松脱'
      const hint=place(v.sx(rope),v.sy(rope)-r*1.64,title,.32,0,true)!
      u.caption(hint.x,hint.y,title,'#ffd48c',.32)
    }

    for(const b of f.threats){
      const x=v.sx(b),y=v.sy(b)-r*(animals[b.kind][0]*.85+.43)
      if(b.wind)u.aim(b.wind,true,t,reduce,b.kind)
      const def=C.enemies[b.kind],hurt=t-b.hit<52
      if(hurt||b.wind||b.target===f.me.id||(b.counterUntil??0)>t||this.options.names||this.hover?.id===b.key){
        const seconds=b.wind?(b.wind.tied?'  咬绳 ':'  ')+(Math.ceil(Math.max(0,b.wind.at-t)*10/HZ)/10).toFixed(1)+' 秒':''
        const title=def.name+'  '+b.hp+seconds+((b.counterUntil??0)>t?'  反击':'')
        const tag=place(x,y,title,.34,r*.18,!!b.wind)
        if(tag){
          u.caption(tag.x,tag.y,title,'#ffd5b3',.34)
          g.fillStyle='#452b23';g.fillRect(tag.x-r*.62,tag.y+r*.25,r*1.24,r*.087)
          g.fillStyle='#df7953';g.fillRect(tag.x-r*.62,tag.y+r*.25,r*1.24*b.hp/def.hp,r*.06)
        }
      }
      if(b.wind){
        const k=b.kind,progress=clamp(1-(b.wind.at-t)/(C.enemies[k].windup*HZ),0,1)
        const p=reduce?1:progress
        g.save();g.translate(x,v.sy(b)-r*.22)
        g.scale(b.wind.d.x<0?-1:1,1)
        g.strokeStyle='#522e2b';g.fillStyle='#f4bd69';g.lineWidth=r*.04
        for(let j=0;j<6;j++){
          const t=j/6
          let dx=t-.5,dy=-p*t,size=.061
          switch(k){
            case 'saltCrab':dx=.52+.15*Math.sin((t+p)*2);dy=-.44-.24*p-.295*t;size=.054-t*.03;break
            case 'ropeOtter':dx=.52+t*.54*Math.abs(b.wind.d.x);dy=-.014+t*b.wind.d.z*.42-((p+t)%1)*.11;size=.064*(1-t*.68);break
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
      if(!reduce&&b.hit+4>t)disc(x,v.sy(b)-r*.56,r*.43,r*.33,'#fff3b89a')
    }
    if(!reduce)for(const e of f.actions){
      if(e.cue!=='mine'&&e.cue!=='dig'&&e.cue!=='breakRock'&&e.cue!=='hammer')continue
      const age=t-e.at
      if(age<0||age>=9.33||!visible(e))continue
      if(f.actions.some(end=>end.instance===e.instance&&end.kind==='exit'&&end.result!=='完成'))continue
      const dig=e.cue==='dig',rock=e.cue==='breakRock',u=age/9.33
      g.save()
      g.globalAlpha=1-u*u
      for(let i=0;i<(rock?14:8);i++){
        const v0=localRandom(e.at,i,52)
        const dx=(i%2?1:-1)*(.06+u*(.28+v0*.65))
        const height=.22+(1.7+v0*1.8)*u-3.7*u*u
        if(height<0)continue
        g.save();g.translate(v.sx(e)+r*dx,v.sy(e)-height*r)
        g.rotate((i+.5)*3.5*u)
        const w=r*(.025+.048*v0)
        g.fillStyle=dig?(i%2?'#714131':'#c58a53'):rock?(i%2?'#6d6864':'#adbdaf'):(i%2?'#fff0bb':'#ffc26c')
        g.fillRect(-w,-w*.42,w*2,w*.84)
        g.restore()
      }
      g.restore()
    }
    for(const a of acts){
      const x=v.sx(a),y=v.sy(a),main=a.id===f.me.id
      const since=t-(a.contact??-100)
      if(since>=0&&since<4&&visible(a)){
        const angle=Math.atan2(a.facing.z*SCALE_Z,a.facing.x)
        g.save();g.translate(x,y-r*.72);g.rotate(angle)
        g.strokeStyle=a.impact?'#ffcf76':'#e4f5eb8c';g.lineWidth=r*.06
        g.beginPath();g.arc(0,0,r*(a.gear.mainHand==='spear'?1.47:.92),-.69,.69);g.stroke()
        if(a.impact&&since<1.35&&!reduce){
          g.save();g.translate(r*(a.gear.mainHand==='spear'?1.47:.92),0);g.scale(r,r)
          brush(g).path('M-.24 0L-.07-.06L0-.21L.06-.07L.24-.03L.07.05L.03.21L-.06.08Z','#ffd375',.062,'#512f26')
          g.restore()
        }
        if(a.impact&&!reduce)for(let j=0;j<6;j++)disc(r*(1+Math.cos(j)*.1*since),r*Math.sin(j)*.13*since,r*.045,r*.045,'#ffdd94')
        g.restore()
      }
      if(a.attack)u.aim(a.attack,a.hostile,t,reduce)
      const working=bigJob(a.pose)
      const show=main||this.options.names||this.chat||a.down||a.hostile||working||this.hover?.id===a.id
      const message=messages.get(a.id)
      const text=message?.text??(a.surrendered?a.name+' · 停战':a.name)
      const ink=a.down||a.hostile?'#ffba8c':main?'#fffbe9':'#e2ffde'
      const tag=message||(show?place(x,y-r*(working?2.05:1.88),text,.345,working?r*.19:0,working):undefined)
      if(tag)u.caption(tag.x,tag.y,text,ink,message?.scale??.345,main)
      if(working&&tag){
        const Y=tag.y+Math.max(12,r*.29)
        g.fillStyle='#21302c';g.fillRect(tag.x-r*.62,Y,r*1.24,r*.14)
        g.fillStyle='#ffe197';g.fillRect(tag.x-r*.575,Y+r*.042,r*1.15*a.progress,r*.06)
      }
      if(!reduce&&a.hit+4>t&&a.hit>=0)disc(x,y-r*.89,r*.44,r*.51,'#ff992957')
    }
    if(this.hover&&this.hover.kind!=='self'&&this.hover.kind!=='actor'&&this.hover.kind!=='threat'&&!this.chat){
      const h=this.hover
      const tag=place(v.sx(h),v.sy(h)-r*(h.height+.32),h.name,.346,0,true)!
      u.caption(tag.x,tag.y,h.name,'#fff4cc',.346)
    }
    if(this.options.names)for(const m of markList){
      if(!visible(m)||!f.known.includes(m.id)||!v.within(m.x,m.z,.1)||m.id==='home'||m.id==='well'||m.name===this.pin?.name||m.name===this.hover?.name)continue
      const tag=place(v.sx(m),v.sy(m)-r*(m.kind==='salt'?3.42:1.89),m.name,.31)
      if(tag)u.caption(tag.x,tag.y,m.name,'#f8dea8',.31)
    }
    u.popsAndHurt(t,f.me.hit,reduce)
  }
  /** World rendering and F2/F3 must describe the same horizontal facing. */
  private projectActor(a:PublicActor,f:Frame,workTime:number){
    const projected=this.v.heading?{...a,facing:this.v.angle.screen(a.facing.x,a.facing.z)}:a
    return fellingActor(projected,f.resources,this.kit,this.island!.seed,workTime,this.v.angle)
  }
  debugActor(f:Frame){
    return this.projectActor(f.actors.find(q=>q.id===f.me.id)!,f,f.t-1)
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
    // Start the impact on the arriving simulation tick, then interpolate the spring-back.
    const workTime=f.t-1+(f.paused||!span?0:Math.min(.999,alpha))
    const shown=actors.map(a=>this.projectActor(a,f,workTime))
    const pose={...f,actors:shown}
    world.draw(this.v,pose,c,dt,this.options.reduced)
    this.objects(pose,c,workTime)
    this.beasts(f,now,alpha)
    this.people(pose,shown,now,workTime)
    if(this.ghost){
      const q=this.ghost
      if(q.id==='bridge')this.v.floor(this.kit.get('deck0'),q.x,q.z,1,-8100,1,.68)
      else{
        const [name,width]=q.id==='tinder'?['tinderLit',.67] as const:stands[q.id]
        const card=q.id==='tinder'?this.kit.get(name):this.kit.season(name,c.season.id)
        this.v.cut(card,q.x,q.z,width,q.z+.02,q.valid?.73:.42,.93,q.rotation>=4)
      }
    }
    this.v.render()
    this.air.ink.clearRect(0,0,this.v.w,this.v.h)
    this.air.air(f,c,actors,now,this.options.reduced)
    this.details(f,c,shown,now)
  }
}
