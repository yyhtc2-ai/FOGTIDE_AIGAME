import {
  C,P,HZ,DAY,FORMAT,at,box,origin,north,well,lamp,east,rope,keys,species,calendar,pos,dist2,dist,clamp,mmss,SCALE_Z,VIEW_HEIGHT,LIFT,
  type Human,type World,type Job,type Thought,type Time,type Size,type Position,type Faction,type Person,type Item,type Stack,type Region,
  type Beast,type Deposit,type Mark,type Box,type Station,type Create,type Input,type Speech,type Proposal,type Slot,type Order,type Lease
} from '../contracts'
import {basis,inView,type Building,type Point} from '../contracts/interaction'
import {identity,personAt,residents,type Identity} from '../contracts/roster'
import {Land,Tile,generate,rng} from './terrain'
import {plantTrees} from './forest'
import {blank,empty,insert,stack,lights,lampDistance,food,amount,valid} from './items'

import {Activity} from './actions'

/** Non-serialized input/camera state, run flags and indexes. There is a single writer per Session. */
export class Session {
  readonly activity=new Activity()
  clock:Time
  ratio=16/9
  angle=basis(0)
  distance=30
  blueprint?:Building
  challenge?:string
  pursuit?:{intent:Point;began:number;repath:number;tool?:string}
  lastEnemy?:string
  directSince?:number
  steer=at(0,0)
  sprint=false
  walk:Position[]=[]
  holding=false
  pending?:{input:Extract<Input,{k:'attack'}>;until:number}
  harvest?:{key:string;at:number}
  approach?:{key:string;stem?:number}
  observed?:{fuel:number;at:number}
  input:Input[]=[]
  acknowledged=0
  ticket=''
  opened?:string
  /** One storage drawer can be open on this client. Never serialize this capability. */
  openBox?:string
  cursorOrigin?:{uid:string;owner:string;idx:number}
  saveHint=''
  // Optional real-time helper; never serialized, never owns a command.
  onPhrase?:(d:import('../contracts').Draft)=>boolean
  critical=false
  dawn=false
  paused=false
  alarm=0
  /** Maps accelerate repeated lookups but are not objects stored in saves. */
  byId=new Map<string,Human>()
  nodes=new Map<string,Deposit>()
  private patches=new Map<number,Deposit[]>();
  *localNodes(p:Position,radius=1){
    const x=Math.floor(p.x/16),z=Math.floor(p.z/16)
    for(let i=x-radius;i<=x+radius;i++)for(let j=z-radius;j<=z+radius;j++){
      const list=this.patches.get(i+j*128)
      if(list)yield* list
    }
  }
  marks=new Map<string,Mark>()
  front=new Set<number>()
  solids:Station[]=[]
  queues:{when:number;speaker:string;text:string}[]=[]
  cachedCounters:Record<string,number>={}
  private fogStep=-1
  get player(){return this.w.humans[0]}
  resident(post:Person){return this.byId.get(personAt(this.player.base,post))}
  post(h:Human){return personAt(this.player.base,h.base)}
  get camp(){return this.w.crates[0]}
  get outpost(){return this.w.crates[1]}
  get t(){return this.w.t}
  constructor(public w:World, public land:Land){
    this.clock=calendar(w.t)
    w.humans.forEach(h=>this.byId.set(h.id,h))
    for(const n of w.nodes){
      if(n.trunk!==undefined&&!n.count)land.setCleared(n.trunk,true)
      this.nodes.set(n.key,n)
      const k=Math.floor(n.x/16)+Math.floor(n.z/16)*128
      const list=this.patches.get(k)
      if(list)list.push(n);else this.patches.set(k,[n])
    }
    w.region.marks.forEach(m=>this.marks.set(m.id,m))
    this.front=new Set(w.explored)
    this.syncTerrain()
    this.visit()
  }
  syncTerrain(){
    this.land.broken=this.w.ropeHits>=2;this.land.extra.clear()
    this.solids=this.w.structures.filter(s=>s.kind==='pillar')
    for(const s of this.w.structures)if(s.kind==='bridge')this.land.extra.add(this.land.index(s.x,s.z))
  }
  canSee(p:Position,aspect=this.ratio){
    const h=this.player
    return inView(p.x-h.x,p.z-h.z,this.angle,this.distance,aspect)
  }
  revealed(p:Position){
    return this.canSee(p)&&(!this.clock.dark&&!this.inCave(p)||this.lit(p))
  }
  /** Actors only: this gate is used for each direction separately, not just for subtitles. */
  hears(h:Human){
    return !h.dead&&h.down===null&&!this.player.dead&&this.revealed(h)
  }
  sight(a:Position,b:Position){
    // Only the intended resource may be the opaque endpoint of a sight ray.
    const treeEnd='trunk' in b&&typeof b.trunk==='number'&&b.trunk===this.land.index(b.x,b.z)?b.trunk:-1
    return this.land.direct(a,b,false,false,true,treeEnd)&&!this.solids.some(s=>segmentDistance(s,a,b)<.47)
  }
  near(a:Position,b:Position,d=P.aidRange){return dist2(a,b)<=d*d+1e-7&&this.sight(a,b)}
  inCave(h:Position){return this.land.get(h.x,h.z)===Tile.Gallery}
  warm(h:Position){return this.w.fuel>0&&!this.inCave(h)&&dist2(h,lamp)<=P.warmZone**2}
  lit(h:Position){
    if(this.warm(h))return true
    if(this.w.ground.some(q=>q.stack.id==='tinder'&&q.stack.light&&q.stack.fuel&&dist2(h,q)<=16&&this.inCave(h)===this.inCave(q)))return true
    for(const v of this.w.humans){
      const r=lampDistance(v.pack)
      if(r&&!v.dead&&dist2(v,h)<=r*r&&this.inCave(v)===this.inCave(h))return true
    }
    return this.w.structures.some(s=>s.kind==='beacon'&&s.fixed&&dist2(h,s)<=36&&this.inCave(h)===this.inCave(s))
  }
  covered(h:Position){
    return this.w.structures.some(s=>(s.kind==='tent'||s.kind==='shelter')&&dist2(h,s)<4.6)
  }
  shade(h:Position){
    for(let x=-2;x<=2;x++)for(let z=-2;z<=1;z++)if(this.land.get(h.x+x,h.z+z)===Tile.Tree)return true
    return this.covered(h)
  }
  mark(id:string){return this.marks.get(id)!}
  uid(){return 'i'+(++this.w.serial).toString(36)}
  make(item:Item,n=1,wet=false){return stack(item,n,this.uid(),this.t,wet)}
  dropped(p:Position,s:Stack,from?:Position){
    const q=this.land.nearest(p,true)??origin
    this.w.ground.push({...q,key:'loot'+this.uid(),stack:s,...(from?{launch:{...pos(from),at:this.t}}:{})})
  }
  observe(k:string){if(!this.w.tutorialDone.includes(k))this.w.tutorialDone.push(k)}
  event(type:string,who:string,info:string,checkpoint=false){
    const w=this.w
    w.diary.push({seq:++w.seq,tick:w.t,type,who,info})
    if(w.diary.length>160)w.diary.splice(0,w.diary.length-160)
    if(checkpoint)this.critical=true
  }
  log(kind:Speech['kind'],text:string,h?:Human){
    if(kind==='npc'&&(!h||!this.hears(h)))return false
    this.w.chat.push({no:++this.w.seq,tick:this.t,kind,speaker:h?.id??'',name:h?.name??'手札',text})
    if(this.w.chat.length>42)this.w.chat.shift()
    return true
  }
  note(text:string,kind:Speech['kind']='info'){this.log(kind,text)}
  for(h:Human,text:string,kind:Speech['kind']='info'){
    if(h===this.player)this.note(text,kind)
  }
  reply(h:Human,text:string,delay=0){
    if(delay>0)this.queues.push({speaker:h.id,when:this.t+delay,text})
    else if(h===this.player)this.note(text)
    else this.log('npc',text,h)
  }
  available(key:string,owner='',count=1){
    let locked=0
    for(const l of this.w.locks)if(l.id===key&&l.owner!==owner&&l.until>this.t)locked+=l.n
    return Math.max(0,count-locked)
  }
  reserve(id:string,h:Human,n=1,order=0){
    const old=this.w.locks.find(l=>l.id===id&&l.owner===h.id&&l.order===order)
    if(old){old.n=n;old.changed=this.t;return}
    this.w.locks.push({id,owner:h.id,order,n,until:this.t+P.reserve*HZ,renewed:this.t,changed:this.t})
  }
  release(h:Human,order?:number){this.w.locks=this.w.locks.filter(l=>l.owner!==h.id||(order!==undefined&&order!==l.order))}
  record(h:Human,id:string,note:string,dTrust=0){
    if(h.memories.some(e=>e.id===id))return
    h.memories.push({id,note,at:this.t})
    if(h.memories.length>24)h.memories.shift()
    h.trust=clamp(h.trust+dTrust)
  }
  visit(){
    const h=this.player,step=8,n=this.land.n/step
    if((this.clock.dark||this.inCave(h))&&!this.lit(h))return
    const x=Math.floor((h.x+this.land.h)/step),z=Math.floor((h.z+this.land.h)/step)
    if(this.fogStep!==x+z*n){
      this.fogStep=x+z*n
      for(let j=-1;j<=1;j++)for(let i=-1;i<=1;i++){
        const k=x+i+n*(z+j)
        if(!this.front.has(k)&&z+j>=0&&x+i>=0&&x+i<n&&z+j<n){this.front.add(k);this.w.explored.push(k)}
      }
    }
    if(h.mist>=P.mapFade)return
    for(const m of this.w.region.marks)if(!this.w.known.includes(m.id)&&this.revealed(m)){
      this.w.known.push(m.id);this.note('记下路标：'+m.name+'。','good')
    }
  }
  controllable(h:Human){return h!==this.player||this.w.auto}
  clearInputs(){this.challenge=this.pursuit=this.blueprint=this.directSince=this.lastEnemy=undefined;this.pending=this.harvest=this.approach=undefined;this.steer=at(0,0);this.sprint=false;this.walk=[];this.holding=false;this.input=[]}
}

export function segmentDistance(q:Position,a:Position,b:Position){
  const f=clamp(((q.x-a.x)*(b.x-a.x)+(q.z-a.z)*(b.z-a.z))/(dist2(a,b)||1),0,1)
  return Math.hypot(q.x-a.x-(b.x-a.x)*f,q.z-a.z-(b.z-a.z)*f)
}
export const still=(next=0,label='歇脚'):Thought=>({mode:'wait',path:[],next,score:0,label})
export function human(id:string,base:Person,p:Position,side:Faction,t:number):Human{
  const c=C.people[base]
  const pack=blank()
  pack.gear.back=stack('frame',1,id+'-frame',t)
  const h:Human={
    ...pos(p),id,name:c.name,base,
    home:pos(p),role:c.role,side,fitness:c.fitness,mind:c.mind,trust:c.trust??100,loyalty:c.loyalty??0,
    darkSince:null,nextDarkHit:null,warnedFor:null,hp:100,food:P.startFood,stamina:100,cold:0,mist:0,wet:false,wetTicks:0,warmTicks:0,shadeTicks:0,heatTicks:0,
    hot:false,hungerTicks:0,coldTicks:0,mistTicks:0,labor:0,rest:0,look:1,
    rootedUntil:0,recovery:0,hit:-1000,harm:'',down:null,dead:false,facing:base==='keeper'?at(.93,.36):at(-1,.2),
    moving:false,running:false,pack,action:null,mindState:still(t,'整备'),memories:[],fightUntil:0,surrendered:false,
    duty:'',dutyUntil:0,order:null,rescue:'',cooldown:0,aidConsent:-1
  }
  return h
}
const addNode=(nodes:Deposit[],item:Item,p:Position,n:number,name?:string,key?:string,place?:string)=>{
  const s:Deposit={...pos(p),item,count:n,cap:n,name:name??C.items[item].name,key:key??'n'+nodes.length,next:0,place}
  nodes.push(s)
  return s
}
const homePot=at(2.55,-.56)
/** The seed fixes where residents start, not their possessions after play has begun. */
function residences(land:Land){
  return [at(-.87,1.23),origin,at(2.85,2.25),at(-16,7),at(east.x-3,east.z+1)]
    .map(p=>land.nearest(p,true,40)??origin)
}
// Keep the seed's food patches near unoccupied landmarks, regardless of the cast.
function fringeSites(region:Region,land:Land){
  const get=(id:string)=>region.marks.find(m=>m.id===id)!
  const sites=[...residences(land).slice(3),at(east.x+1,east.z+2),get('stone'),at(-19,-14),
    get('saltbay'),get('pines'),at(14,10),at(east.x+4,east.z-1),at(26,-10)]
  for(let i=1;i<=12*(land.n/256-1);i++){
    const theta=i*2.4+.7
    sites.push(at(Math.round(Math.cos(theta)*land.h*.53),Math.round(Math.sin(theta)*land.h*.53)))
  }
  return sites.map(p=>land.nearest(p,true,40)??origin)
}
/** The first stand shares one real stock counter. */
// Minimum stock within twelve walking units when the fords are shut.
export const shoreStock:readonly [Item,number,number][]=[
  ['twig',18,4],['rush',18,4],['flake',9,3],['resin',4,2],
  ['moss',4,2],['brush',6,2],['hardwood',4,2],['hemp',2,2],['kelpGel',1,1]
]
export function populate(region:Region,land:Land){
  const nodes:Deposit[]=[],busy=new Set<number>(),R=rng(region.seed+'|resources')
  const here=(x:number,z:number,id:Item,n:number=1,name?:string,key?:string,r=8,place?:string)=>{
    const p=land.nearest(at(x,z),true,r,q=>!busy.has(land.index(q.x,q.z)) && ![Tile.Ford,Tile.Crossing].includes(land.get(q.x,q.z)))
    if(!p)return
    busy.add(land.index(p.x,p.z))
    return addNode(nodes,id,p,n,name,key,place)
  }
  for(const p of [origin,lamp,box,rope,east,homePot,at(-4.4,-.3)])busy.add(land.index(p.x,p.z))
  here(north.x,north.z,'brush',10,'北林 · 松林','brush-north')
  here(well.x,well.z,'water',5,'风井','well')
  here(-2.78,-2.55,'brush',2,'堤边松林','brush-home')
  here(3.8,-2,'rush',4);here(.93,3.35,'twig',3);here(-2.8,3.2,'flake',3)
  here(-4.5,2,'resin',2);here(5,1.5,'tideleaf');here(-2.6,5.1,'berry',3)
  here(-6,-4.1,'moss',2);here(-7,-7.5,'twig',4);here(2.6,-10.9,'resin',2)
  here(-10,2,'hemp',3);here(-9,4,'rush',4);here(-6,7,'flake',2)
  here(-2,-14,'hardwood',3);here(2,-13,'hemp',4);here(-4,-10,'rush',5)
  here(-13,-3,'moss',4,'药坡 · 药苔');here(-11,-2,'berry',4)
  here(-7,8,'clay',3);here(-1,9,'salt',3);here(6.7,4.2,'copper',2,'潮痕 · 废铜')
  here(4,-2.8,'kelpGel',2);here(-12,-8,'ironSand',3)
  for(let i=0;i<11;i++)here(3.6+i%5*1.05,4.3+Math.floor(i/5)*1.22,'tideleaf',1)
  for(let i=0;i<3;i++)here(4+i*1.53,7.4,'clam',1,'浅滩 · 贝肉')
  for(const m of region.marks){
    if(m.kind==='salt'){
      here(m.x,m.z,'lensShard',2,m.name+' · 镜片','lens-'+m.id,3,m.id)
      here(m.x-2,m.z+1,'sulfur',3);here(m.x+2,m.z,'ironSand',4);here(m.x,m.z+2,'salt',3)
    }
    if(m.kind==='forest'||m.kind==='grove'){
      here(m.x-3,m.z,'brush',6);here(m.x+4,m.z+2,'hardwood',2);here(m.x+3,m.z-2,'berry',4)
    }
    if(m.kind==='cove'||m.kind==='beach'){
      here(m.x+1,m.z-3,'kelpGel',2);here(m.x-3,m.z+2,'clam',2)
    }
    if(m.kind==='village'){
      here(m.x-4,m.z+2,'copper',2);here(m.x+3,m.z,'tideleaf',3);here(m.x-2,m.z-2,'brush',5)
    }
  }
  const groups:Item[][]=[['rush','twig','flake','tideleaf','berry','clay'],['moss','hardwood','brush','resin','hemp','berry','twig'],['sulfur','ironSand','clay','flake','copper'],['tideleaf','salt','clam','kelpGel','copper','rush']]
  for(let i=0;i<land.n*land.n/390;i++){
    const x=Math.floor((R()-.5)*(land.n-12)),z=Math.floor((R()-.5)*(land.n-12))
    if(x*x+z*z<365||!land.ok(x,z,true))continue
    const type=land.get(x,z)
    const pool=groups[type===Tile.PineFloor?1:type===Tile.Shale?2:[Tile.Moor,Tile.Beach].includes(type)?3:0]
    const id=pool[Math.floor(R()*pool.length)]
    here(x,z,id,id==='brush'?5:1+Math.floor(R()*3),undefined,undefined,2)
  }
  // Separate roots, each restoring one unit at its own dawn. Never stock a bag on a timer.
  for(const [x,z] of [[-8,-12],[-7,-15],[-5,-14],[-3,-16],[0,-15],[3,-16],[5,-13],[7,-15],[8,-12],[-13,-7],[-14,1],[11,-9],[-8,6],[-6,8],[-9,2],[-10,8],[-13,6],[-12,4],[-7,3],[-9,-3]])
    here(x,z,'brush',z<=-14?2:1)
  for(const [x,z] of [[-5,9],[-3,11],[4,12],[8,10],[-8,10]])here(x,z,'salt',3)
  for(const [x,z] of [[-11,0],[-10,-5],[-9,-9],[-4,-12],[6,-11]])here(x,z,'berry',4)
  // Outer camps need a local, visible food/torch chain too. A separate stream leaves
  // the original resource roll and tutorial route identical even as population changes.
  const rand=rng(region.seed+'|fringe')
  const habitat:Item[]=['berry','salt','rush','resin','berry','tideleaf','salt','rush','berry','moss','salt','tideleaf','rush','resin','berry','salt','berry','salt','berry','salt','berry']
  for(const p of fringeSites(region,land)){
    const offset=rand()*Math.PI*2
    habitat.forEach((id,i)=>{
      const a=offset+i*2.4,r=4+rand()*8
      let x=p.x+r*Math.cos(a),z=p.z+r*Math.sin(a)
      if(Math.hypot(x,z)<17){
        const d=Math.hypot(p.x,p.z)||1
        x=p.x+r*p.x/d;z=p.z+r*p.z/d
      }
      const q=land.nearest(at(x,z),true,5,b=>{
        if(Math.hypot(b.x,b.z)<15||[Tile.Ford,Tile.Crossing,Tile.Gallery].includes(land.get(b.x,b.z)))return false
        for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++)if(busy.has(land.index(b.x+i,b.z+j)))return false
        return true
      })
      if(q)here(q.x,q.z,id,id==='tideleaf'?2:3,undefined,undefined,1)
    })
  }
  // Use a separate stream so changing starter guarantees never rerolls the region.
  const start=residences(land)[0],roll=rng(region.seed+'|shore-workshop')
  const dry=(p:Position)=>{
    if(dist2(p,start)>11**2||[Tile.Ford,Tile.Crossing,Tile.Gallery].includes(land.get(p.x,p.z)))return false
    const route=land.highPath(start,p)
    return !!route&&land.pathLength(start,route)<=12
  }
  const local=nodes.filter(dry)
  // Harvestable patches, no gifts. Leave the central work area and the tide channel free.
  const sites:Position[]=[]
  for(let z=-9;z<=9;z++)for(let x=-10;x<=9;x++){
    const q=at(x,z)
    if(dist2(q,origin)<20||busy.has(land.index(x,z))||!land.ok(x,z,true,true)||!dry(q))continue
    sites.push(q)
  }
  for(const [id,goal,patch] of shoreStock){
    let need=goal-local.reduce((sum,n)=>sum+(n.item===id?n.count:0),0)
    if(need<=0)continue
    const angle=roll()*Math.PI*2
    while(need>0&&sites.length){
      const a=angle+need*2.4,r=5+roll()*3
      const center=at(Math.cos(a)*r,Math.sin(a)*r)
      const score=(q:Position)=>dist2(q,center)+(local.some(n=>dist2(q,n)<2.2)?18:0)
      const q=sites.reduce((a,b)=>score(a)<=score(b)?a:b)
      sites.splice(sites.indexOf(q),1)
      const n=here(q.x,q.z,id,Math.min(need,patch),undefined,undefined,0)!
      local.push(n);need-=n.count
    }
    if(need>0)throw Error('营地缺少可抵达的采集地 · '+id)
  }
  return nodes
}


/** Players bring their own kit. Relief workers inherit the supplies and bonds of their post. */
export function spawnResident(who:Identity,p:Position,t:number,post:Identity=who){
  const {id}=who,base=post.base
  const h=human(id,who.base,p,post.side,t)
  if(who.id!==post.id){
    const c=C.people[base]
    h.trust=c.trust??100;h.loyalty=c.loyalty??0
  }
  h.hp=who.hp
  let j=0
  const give=(item:Item,n=1)=>insert(h.pack.bag,stack(item,n,id+'-start'+j++,t))
  const wear=(slot:Slot,item:Item)=>h.pack.gear[slot]=stack(item,1,id+'-'+slot,t)
  if(base==='keeper'){
    wear('head','brim');wear('body','coat')
    give('hatchet');give('spear');give('bandage');give('tinder');give('tideleaf',2)
  }else if(base==='cen')wear('mainHand','hatchet')
  else if(base==='he'){give('bandage');give('bandage');give('tideleaf',2)}
  else if(base==='lu')wear('mainHand','spear')
  else if(base==='yan'){give('copper',3);give('cord',2)}
  if(h.side!=='camp'){
    give('fruit',2);give('tinder')
    if(base==='lu')give('hide')
    h.facing=at(-.65,.76)
  }
  return h
}

export function newWorld(init:Create,branch:string):Session{
  const solo=init.soloActor!==undefined
  const {playerActor='keeper'}=init
  const lead=identity(solo?init.soloActor:playerActor)
  if(!lead||solo&&init.playerActor!==undefined)throw Error(solo?'请选择有效的单人测试角色。':'请选择有效的旅程角色。')
  const {region,land}=generate(init)
  const t=init.tutorial?300*HZ:0
  const humans:Human[]=[],structures:Station[]=[],beasts:Beast[]=[]
  const get=(id:string)=>region.marks.find(m=>m.id===id)!
  const here=(x:number,z:number)=>land.nearest(at(x,z),true,40)??origin
  const nextTo=(id:string,x=0,z=0)=>here(get(id).x+x,get(id).z+z)
  const spots=residences(land)
  const cast=residents(init.size)
  const player=spawnResident(lead,spots[0],t)
  player.side='camp'
  player.slotCarry=true
  humans.push(player)
  if(!solo){
    for(let i=1;i<cast.length;i++){
      const post=cast[i],who=identity(personAt(lead.id,post.id))!
      const h=spawnResident(who,spots[i],t,post)
      if(i===2)h.home=at(2.85,2.25)
      humans.push(h)
    }
  }
  const place=(key:string,kind:Station['kind'],p:Position)=>structures.push({key,kind,...pos(p)})
  place('camp-pot','pot',homePot)
  place('lean-to','tent',at(-4.4,-.3))
  place('east-tent','tent',at(east.x+2,east.z-1))
  place('west-tent','tent',here(-19,-14))
  place('field-tent','tent',here(14,10))
  // Tents are part of the seeded settlement, even on an unoccupied coast.
  for(let i=3;i<cast.length;i++){
    const home=spots[i]
    if(structures.some(a=>a.kind==='tent'&&dist2(a,home)<8**2))continue
    const p=land.nearest(home,true,6,q=>land.get(q.x,q.z)!==Tile.Gallery&&dist2(q,home)>1.5)
    if(p)place('tent-'+cast[i].id,'tent',p)
  }
  for(const m of region.marks)if(m.kind==='light'){
    place(m.id,'beacon',m)
    if(m.id==='light3'){
      place('pillar-1','pillar',nextTo('light3',2,2))
      place('pillar-2','pillar',nextTo('light3',-2,-2))
    }
  }
  // Shared shelter stock. No consumption of terrain or loot RNG.
  const shelters:Position[]=[]
  for(const [index,who] of cast.entries()){
    const home=spots[index]
    if(who.side==='camp'||shelters.some(q=>dist2(q,home)<=9&&land.direct(q,home,true)))continue
    shelters.push(home)
    const h=solo?humans[0]:humans[index]
    if(solo&&h.id!==who.id)continue
    for(let i=1;i<Math.ceil(calendar(t).season.night/P.tinderSec);i++)
      insert(h.pack.bag,stack('tinder',1,'shelter-'+h.id+'-'+i,t))
  }
  const nests=[at(10.5,3),nextTo('light3',3,-2),here(7,6),here(3,-14),at(0,-6),here(-15,-5),here(-22,12),here(5,3)]
  function beast(i:number,p:Position,key:string){
    const kind=species[i],definition=C.enemies[kind]
    const first=!init.tutorial||i===0
    beasts.push({...pos(p),key,kind,nest:pos(p),hp:definition.hp,active:first,spawnDay:first?1:2,generation:1,
      facing:at(-1,.4),moving:false,hit:-500,target:'',lost:0,recovering:0,wind:null,bites:0,retreat:false})
  }
  nests.forEach((p,i)=>beast(i,p,'beast-'+i))
  const R=rng(init.seed+'|den')
  for(let i=0;i<3+6*C.sizes[init.size].size/256;i++){
    const j=[2,3,5,6,7][i%5]
    const theta=R()*2*Math.PI,r=(.26+R()*.5)*land.h
    const p=here(Math.round(Math.cos(theta)*r),Math.round(Math.sin(theta)*r))
    if(dist2(p,origin)<550)continue
    beast(j,p,'den-'+i)
  }
  const crates:Box[]=[
    {...box,id:'camp',name:'营地木箱',bag:empty(20),rev:0,faction:'camp'},
    {...east,id:'east',name:'东堤箱',bag:empty(20),rev:0,faction:'east'},
    {...homePot,id:'camp-pot',name:'锅边餐盘',bag:empty(6),rev:0,faction:'camp'}
  ]
  insert(crates[1].bag,stack('bundle',4,'eastlogs',t),true)
  insert(crates[1].bag,stack('copper',6,'eastore',t),true)
  insert(crates[1].bag,stack('fruit',4,'eastfruit',t),true)
  const w:World={
    schema:FORMAT,config:C.fingerprint,branch,region,t,tutorial:init.tutorial,seq:0,serial:0,nextOrder:17,humans,beasts,
    fauna:[at(-6.3,-6.5),here(-8.1,-11.3),here(11,9)].map((p,i)=>({...p,home:pos(p),key:'sail-'+i,facing:at(-1,0),moving:false,flee:0,nextDrop:t+HZ*(12+i*12)})),
    nodes:populate(region,land),crates,structures,ground:[],chat:[],diary:[],locks:[],offers:[],orders:[],history:[],receipts:[],explored:[],
    known:['home','north','well','herb','beach','gate','east'],fuel:0,lanternStreak:true,goodNights:0,signal:0,diedAt:null,ropeHits:0,bait:[],
    auto:false,strategy:'guard',lastNight:'',tutorialDone:[],outpost:{short:0,refused:false,knows:false,raid:0,warned:0,guest:false,guestSafe:false,promised:false,hired:false}
  }
  if(solo)w.solo=true
  plantTrees(w,land)
  const s=new Session(w,land)
  if(solo)s.note('单人 Debug · '+s.player.name+'。F2 查看数值，F3 检查动作与音效。','good')
  else s.note(init.tutorial?'暮潮将至。按 Enter 请'+s.resident('cen')!.name+'备柴，让'+s.resident('he')!.name+'守灯。':'这是盐脊营地。先找食物和干柴；按 M 查看岛图。','good')
  s.event('open',s.player.id,init.size+' / '+init.seed)
  return s
}

export function planAt(s:Session,h:Human,target:Position,mode:Thought['mode'],label:string,avoidLow=true){
  const path=s.land.path(h,target,s.clock.closed,avoidLow)
  if(!path)return false
  h.mindState={mode,path,goal:pos(target),label,score:0,next:s.t+20}
  return true
}
/** Advance towards points with residual movement spent on the next segment within the tick. */
export function follow(s:Session,h:Human,path:Position[],speed:number){
  let left=speed/HZ
  const before=pos(h)
  while(left>1e-10&&path.length){
    const p=path[0],d=dist(h,p)
    if(d<1e-8){path.shift();continue}
    const delta=Math.min(left,d)
    h.facing=at((p.x-h.x)/d,(p.z-h.z)/d)
    const expected=at(h.x+delta*h.facing.x,h.z+delta*h.facing.z)
    s.land.move(h,delta*h.facing.x,delta*h.facing.z,s.clock.closed,false)
    if(dist2(expected,h)>1e-8)return 'stuck'
    if(delta>=d-1e-9){h.x=p.x;h.z=p.z;path.shift()}
    left-=delta
  }
  h.moving=dist2(h,before)>1e-9
  return path.length?'walking':'arrived'
}
export function standing(h:Human){return !h.dead&&h.down===null}
export function stopJob(s:Session,h:Human,reason='',success=false){
  if(h.action)s.activity.end(s,h,h.action,reason||(success?'完成':'中断'),success)
  if(h.action?.kind==='rescue'){
    const patient=s.byId.get(h.action.target)
    if(patient?.rescue===h.id)patient.rescue=''
  }
  if(h.action&&reason)s.for(h,reason,'alert')
  s.release(h,0)
  h.action=null
}
export function estimateMealValue(h:Human,t:number){
  return h.pack.bag.reduce((total,s)=>total+(s?(food[s.id]||0)*valid(s,t):0),0)
}
