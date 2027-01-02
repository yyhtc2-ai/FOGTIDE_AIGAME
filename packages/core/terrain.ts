import { C, at, type Create, type Position, type Region, type Mark, type Size, MAP_VERSION, dist, dist2, pos, origin, lamp, box, north, highBend, east, rope, well } from '../contracts'

// Cell centres have integer world coordinates. x grows right; z grows towards the viewer.
export enum Tile { Sea, Soil, PineFloor, Shale, Moor, Sun, Trail, Ford, Rock, Tree, Crossing, Gallery, Beach, Meadow }
export function hash32(text:string):number{
  let h=2166136261
  for(let i=0;i<text.length;i++) h=Math.imul(h ^ text.charCodeAt(i),16777619)
  return h>>>0
}
export function rng(seed:string|number){
  let n=typeof seed==='string'?hash32(seed):seed|0
  return () => {
    n=(n+0x6D2B79F5)|0
    let z=n
    z=Math.imul(z ^ z>>>15, 1 | z)
    z ^= z+Math.imul(z ^ z>>>7, 61|z)
    return ((z^z>>>14)>>>0)/4294967296
  }
}
export function localRandom(x:number,z:number,s:number){
  let h=(Math.imul(x,374761393)+Math.imul(z,668265263)+s)|0
  h=Math.imul(h^(h>>>13),1274126177)
  return ((h^(h>>>16))>>>0)/4294967296
}
const digits='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'
/** Each token is two URL-safe characters, 4 bits of tile data, 8 bits of count minus one. */
export function encode(a:Uint8Array){
  const out:string[]=[]
  for(let i=0;i<a.length;){
    const k=a[i],end=Math.min(a.length,i+256)
    let j=i+1
    while(j<end&&a[j]===k)j++
    const n=(k<<8)|(j-i-1)
    out.push(digits[n>>6],digits[n&63]);i=j
  }
  return out.join('')
}
export function decode(encoded:string,size:number){
  if(encoded.length%2||encoded.length>size*size*2)throw Error('地形长度异常')
  const a=new Uint8Array(size*size)
  let n=0
  for(let i=0;i<encoded.length;i+=2){
    const l=digits.indexOf(encoded[i]),r=digits.indexOf(encoded[i+1])
    const v=l*64+r, count=(v&255)+1
    if(l<0||r<0||(v>>8)>Tile.Meadow||n+count>a.length)throw Error('地图数据损坏')
    a.fill(v>>8,n,n+count);n+=count
  }
  if(n!==a.length)throw Error('地图未写完')
  return a
}

const offsets=[[1,0],[0,1],[-1,0],[0,-1],[1,1],[-1,1],[-1,-1],[1,-1]]
export class Land {
  readonly n:number
  readonly h:number
  readonly data:Uint8Array
  readonly extra=new Set<number>()
  /** This overlay never mutates the seed's encoded region. */
  readonly clearings=new Set<number>()
  setCleared(i:number,cleared:boolean){
    if(cleared){
      if(this.data[i]!==Tile.Tree)return
      this.clearings.add(i)
      this.data[i]=Tile.PineFloor
    }else if(this.clearings.delete(i))this.data[i]=Tile.Tree
  }
  syncClearings(next:number[]){
    for(const i of this.clearings)if(!next.includes(i))this.setCleared(i,false)
    for(const i of next)this.setCleared(i,true)
  }
  broken=false
  constructor(public readonly size:Size, data?:Uint8Array){
    this.n=C.sizes[size].size;this.h=this.n/2;this.data=data??new Uint8Array(this.n*this.n)
  }
  static restore(region:Region){
    if(region.ver!==MAP_VERSION||region.hash!==hash32(region.rle).toString(16))throw Error('地图版本或地形指纹不匹配')
    return new Land(region.size,decode(region.rle,C.sizes[region.size].size))
  }
  index(x:number,z:number){return (Math.floor(z+.5)+this.h)*this.n+Math.floor(x+.5)+this.h}
  center(index:number){return at(index%this.n-this.h, Math.floor(index/this.n)-this.h)}
  get(x:number,z:number):Tile{
    if(x< -this.h-.5||z< -this.h-.5||x>=this.h-.5||z>=this.h-.5)return Tile.Sea
    return this.data[this.index(x,z)]
  }
  canIndex(i:number,flood:boolean,avoidLow=false){
    const k=this.data[i]
    if(!k||k===Tile.Rock||k===Tile.Tree)return false
    if(k===Tile.Crossing)return !this.broken||this.extra.has(i)
    if(k===Tile.Ford&&(flood||avoidLow))return this.extra.has(i)
    return true
  }
  ok(x:number,z:number,flood:boolean,preferHigh=false){
    return x>=-this.h&&z>=-this.h&&x<this.h-1&&z<this.h-1&&this.canIndex(this.index(x,z),flood,preferHigh)
  }
  direct(a:Position,b:Position,flood:boolean,avoidLow=false,checkSight=false,treeEnd=-1){
    const dx=b.x-a.x,dz=b.z-a.z
    const steps=Math.ceil(Math.sqrt(dx*dx+dz*dz)*5)||1
    let last=this.index(a.x,a.z)
    for(let j=1;j<=steps;j++){
      const x=a.x+dx*j/steps,z=a.z+dz*j/steps
      const i=this.index(x,z), tile=this.data[i]
      if(checkSight){if(tile===Tile.Rock||tile===Tile.Tree&&i!==treeEnd)return false}
      else {
        if(!this.canIndex(i,flood,avoidLow))return false
        if(Math.abs(last-i)>1 && Math.abs(last-i)!==this.n){
          const v=i>last?this.n:-this.n
          if(!this.canIndex(last+v,flood,avoidLow)||!this.canIndex(i-v,flood,avoidLow))return false
        }
      }
      last=i
    }
    return true
  }
  /** Move in small increments, never across a closed edge. Axis slide is manual only. */
  move(a:Position,dx:number,dz:number,flood:boolean,slide=true){
    const last=pos(a)
    const n=Math.max(1,Math.ceil(Math.hypot(dx,dz)/.17))
    dx/=n;dz/=n
    for(let i=0;i<n;i++){
      const x=a.x+dx,z=a.z+dz
      const okX=this.ok(x,a.z,flood),okZ=this.ok(a.x,z,flood)
      if(okX&&okZ&&this.ok(x,z,flood)){a.x=x;a.z=z}
      else if(!slide)break
      else if(okX&&(!okZ||Math.abs(dx)>Math.abs(dz)))a.x=x
      else if(okZ)a.z=z
    }
    return dist2(last,a)>1e-11
  }
  nearest(a:Position,flood=true,maxR=20,allow:(p:Position)=>boolean=()=>true):Position|null {
    if(this.ok(a.x,a.z,flood)&&allow(a))return pos(a)
    let best:Position|null=null,score=Infinity
    const x=Math.round(a.x),z=Math.round(a.z)
    for(let i=0;i<=maxR;i++){
      for(let k=-i;k<=i;k++)for(let l=-i;l<=i;l++){
        if(Math.max(Math.abs(k),Math.abs(l))!==i||!this.ok(x+k,z+l,flood))continue
        const p=at(x+k,z+l),d=dist2(p,a)
        if(d<score&&allow(p)){best=p;score=d}
      }
      if(best&&(i+.5)**2>score)return best
    }
    return best
  }
  treeApproach(p:Position,root:Position,trunk:number,closed:boolean){
    return this.ok(p.x,p.z,closed,closed)&&this.get(p.x,p.z)!==Tile.Gallery&&this.direct(p,root,false,false,true,trunk)
  }
  /** Shore cleanup can leave a tree stranded behind rock. Peel groves from reachable
   * edges on the generation grid. Unreachable cells stay solid without offering wood.
   * This happens before encoding only, so replaying a saved region never edits it. */
  settleForest(){
    const reachable:number[]=[],pending:number[]=[]
    const canChop=(i:number)=>{
      const root=this.center(i)
      return offsets.some(([dx,dz])=>this.treeApproach(at(root.x+dx,root.z+dz),root,i,false))
    }
    for(let i=0;i<this.data.length;i++){
      if(this.data[i]!==Tile.Tree)continue
      if(canChop(i)){this.data[i]=Tile.PineFloor;reachable.push(i)}
      else pending.push(i)
    }
    let before=0
    while(pending.length&&before!==pending.length){
      before=pending.length
      for(let j=before-1;j>=0;j--){
        const i=pending[j]
        if(canChop(i)){
          this.data[i]=Tile.PineFloor;reachable.push(i)
          pending[j]=pending[pending.length-1];pending.pop()
        }
      }
    }
    for(const i of reachable)this.data[i]=Tile.Tree
    for(const i of pending)this.data[i]=Tile.Rock
  }
  /** Octile A*; deterministic ties. Block the diagonal if either side of the edge is solid. */
  path(a:Position,b:Position,flood:boolean,avoidLow=false):Position[]|null{
    if(!this.ok(b.x,b.z,flood,avoidLow))return null
    if(this.direct(a,b,flood,avoidLow))return [pos(b)]
    const start=this.index(a.x,a.z),end=this.index(b.x,b.z)
    if(start===end)return [pos(b)]
    const queue:number[]=[start],g=new Map([[start,0]]),f=new Map([[start,0]]),prev=new Map<number,number>(),done=new Set<number>()
    const less=(a:number,b:number)=>f.get(a)!<f.get(b)! || f.get(a)===f.get(b)&&a<b
    const push=(i:number)=>{
      let j=queue.length
      while(j>0){
        const k=(j-1)>>1
        if(!less(i,queue[k]))break
        queue[j]=queue[k];j=k
      }
      queue[j]=i
    }
    const pop=()=>{
      const head=queue[0],last=queue.pop()!
      if(queue.length){
        let j=0
        for(;;){
          let k=j*2+1
          if(k>=queue.length)break
          if(k+1<queue.length&&less(queue[k+1],queue[k]))k++
          if(!less(queue[k],last))break
          queue[j]=queue[k];j=k
        }
        queue[j]=last
      }
      return head
    }
    while(queue.length){
      const i=pop()
      if(i===end){
        const v=[pos(b)]
        let k=end
        while((k=prev.get(k)!)!==start)v.push(this.center(k))
        v.reverse()
        const out:Position[]=[]
        let p=a
        for(let j=0;j<v.length;){
          let m=j
          while(m+1<v.length&&this.direct(p,v[m+1],flood,avoidLow))m++
          if(!this.direct(p,v[m],flood,avoidLow)){
            const here=this.center(this.index(p.x,p.z))
            if(dist2(here,p)>.0001){out.push(here);p=here;continue}
            const there=this.center(this.index(v[m].x,v[m].z))
            if(dist2(there,v[m])>.0001){out.push(there);p=there;continue}
            return null
          }
          out.push(v[m]);p=v[m];j=m+1
        }
        return out
      }
      if(done.has(i))continue
      done.add(i)
      for(const [dx,dz] of offsets){
        const u=dx+dz*this.n,j=i+u
        if(done.has(j)||!this.canIndex(j,flood,avoidLow))continue
        if(dx&&dz&&(!this.canIndex(i+dx,flood,avoidLow)||!this.canIndex(i+dz*this.n,flood,avoidLow)))continue
        const d=g.get(i)!+(dx&&dz?Math.SQRT2:1)
        if(d>=(g.get(j)??Infinity))continue
        const tx=Math.abs(j%this.n-end%this.n),tz=Math.abs(Math.floor(j/this.n)-Math.floor(end/this.n))
        g.set(j,d);prev.set(j,i);f.set(j,d+Math.max(tx,tz)+.41421356*Math.min(tx,tz))
        push(j)
      }
    }
    return null
  }
  pathLength(a:Position,path:Position[]){
    let sum=0
    for(const p of path){sum+=dist(a,p);a=p}
    return sum
  }
  highPath(a:Position,b:Position):Position[]|null {
    if(((dist2(a,origin)<.001&&dist2(b,north)<.001)||(dist2(b,origin)<.001&&dist2(a,north)<.001))&&
      this.direct(a,highBend,true)&&this.direct(highBend,b,true))return [pos(highBend),pos(b)]
    return this.path(a,b,true,true)
  }
  /** Return connected component of the camp with the specified tidal and construction state. */
  flood(flood:boolean,queue=new Int32Array(this.n*this.n)){
    const data=this.data,n=this.n,seen=new Uint8Array(data.length)
    let head=0,tail=1
    queue[0]=this.index(0,0);seen[queue[0]]=1
    const add=(j:number)=>{
      if(seen[j])return
      const k=data[j]
      if(k===Tile.Sea||k===Tile.Rock||k===Tile.Tree)return
      if(k===Tile.Ford&&flood&&!this.extra.has(j))return
      if(k===Tile.Crossing&&this.broken&&!this.extra.has(j))return
      seen[j]=1;queue[tail++]=j
    }
    while(head<tail){const i=queue[head++];add(i-1);add(i+1);add(i-n);add(i+n)}
    return {seen,count:tail}
  }
}
export const landMarks=(size:number,R:()=>number):Mark[]=>{
  const fixed=(id:string,name:string,kind:Mark['kind'],p:Position):Mark=>({id,name,kind,...p})
  const s=Math.min(1.6,1+(size-256)/380)
  const varying=(x:number,z:number)=>at(Math.round(x*s+(R()-.5)*14),Math.round(z*s+(R()-.5)*14))
  return [
    fixed('home','盐脊营地','camp',origin),fixed('north','北林','forest',north),fixed('well','风井','well',well),
    fixed('east','东堤旧哨','village',east),fixed('beach','贝滩','beach',at(5.6,5.8)),fixed('herb','药坡','hill',at(-13,-3)),
    fixed('west','风剪岗','grove',at(-26,13)),fixed('gate','北门','gate',at(-4,-3)),
    fixed('cave1','白牙盐洞','salt',varying(-21,-27)),fixed('cave2','潮眼盐洞','salt',varying(28,30)),
    fixed('cave3','沉钟盐洞','salt',varying(42,-39)),
    fixed('light1','西岬副灯','light',varying(-36,-14)),fixed('light2','南屿副灯','light',varying(-11,38)),
    fixed('light3','旧哨副灯','light',varying(42,-24)),
    fixed('saltbay','退潮湾','cove',varying(19,17)),fixed('pines','黑松林','forest',varying(-40,36)),
    fixed('stone','赤岩岭','hill',varying(-48,-47)),fixed('far','长风角','grove',at(Math.round(size*.32),Math.round(size*.12)))
  ]
}


/**
 * Saltspine: contour -> biomes -> stranded tide pools -> reserve landmarks and footways ->
 * camp island -> remove isolated walkable cells. Shape and population streams are independent.
 */
export function generate(init:Create){
  const {size,seed}=init,land=new Land(size),N=land.n,h=land.h,a=land.data
  const R=rng(seed+'|'+size+'|shore'), ph=R()*6.28,ph2=R()*6.28
  const marks=landMarks(N,rng(seed+'|points'))
  const roll=rng(seed+'|districts'),offset=roll()*Math.PI*2
  const districts=[['forest','杉脂林'],['hill','铜脊岭'],['grove','苔果泽'],['cove','潮壳湾']] as const
  const total=4*(N/128)
  for(let i=0;i<total;i++){
    const a=offset+2*Math.PI*(i+roll()*.34)/total,r=h*(.57+roll()*.2)
    const [kind,label]=districts[i%4]
    marks.push({id:'wild-'+i,kind,name:label+' · '+(1+Math.floor(i/4)),x:Math.round(Math.cos(a)*r),z:Math.round(Math.sin(a)*r)})
  }
  const put=(x:number,z:number,k:Tile)=>{
    if(x>1-h&&z>1-h&&x<h-2&&z<h-2)a[(z+h)*N+x+h]=k
  }
  const ellipse=(x:number,z:number,rx:number,rz:number,k:Tile,onlyLand=false)=>{
    for(let j=Math.ceil(z-rz);j<=z+rz;j++){
      const w=rx*Math.sqrt(Math.max(0,1-(j-z)**2/(rz*rz)))
      for(let i=Math.ceil(x-w);i<=x+w;i++){
        if(onlyLand&&land.get(i,j)===Tile.Sea)continue
        put(i,j,k)
      }
    }
  }
  const line=(p:Position,q:Position,w:number,k:Tile)=>{
    const steps=Math.ceil(dist(p,q)*1.4)
    for(let i=0;i<=steps;i++){
      const t=i/(steps||1)
      ellipse(p.x+(q.x-p.x)*t,p.z+(q.z-p.z)*t,w,w,k)
    }
  }
  // Build variable coast profiles on both sides, not merely a larger camera.
  for(let z=-h+4;z<h-4;z++){
    const w=(h-6)*Math.sqrt(1-(z/(h-4))**2)
    const l=Math.max(-h+2,Math.round(-w*(.92+.047*Math.sin(z*.07+ph)+.059*Math.sin(z*.18+ph2))+R()*3))
    const r=Math.min(h-2,Math.round(w*(.93+.09*Math.sin(z*.08+ph2)+.04*Math.cos(z*.23+ph))-R()*3))
    if(r<=l)continue
    const v=(z+h)*N+h
    a.fill(Tile.Beach,v+l,v+r)
    if(r-l>10)a.fill(z< -h*.28?Tile.PineFloor:z>h*.28?Tile.Sun:Tile.Meadow,v+l+4,v+r-4)
  }
  const groups=Math.round(N*N/180)
  for(let i=0;i<groups;i++){
    const x=Math.round((R()-.5)*N),z=Math.round((R()-.5)*N)
    if(land.get(x,z)===Tile.Sea||x*x+z*z<290)continue
    const type=R()
    const k=type<.28?Tile.PineFloor:type<.52?Tile.Moor:type<.74?Tile.Shale:type<.88?Tile.Meadow:Tile.Sun
    const radius=3+R()*12
    ellipse(x,z,radius,radius*(.5+R()*.52),k,true)
    if(type>.94){
      ellipse(x,z,radius*.84,radius*.57,Tile.Ford,true)
      ellipse(x,z,radius*.5,radius*.36,Tile.Sea)
    }else{
      for(let j=0,count=R()*9+2;j<count;j++){
        const ix=x+Math.round((R()-.5)*radius*1.8),iz=z+Math.round((R()-.5)*radius)
        if(land.get(ix,iz)!==Tile.Sea)put(ix,iz,k===Tile.PineFloor||k===Tile.Meadow?Tile.Tree:Tile.Rock)
      }
    }
  }
  // Paint large coherent groves first, then cut permanent paths between them.
  for(const m of marks)if(m.id.startsWith('wild-')){
    const k=m.kind==='forest'?Tile.PineFloor:m.kind==='hill'?Tile.Shale:m.kind==='cove'?Tile.Beach:Tile.Moor
    for(let n=0;n<6;n++){
      const x=m.x+roll()*16-8,z=m.z+roll()*14-7
      ellipse(x,z,8+roll()*7,7+roll()*7,k,true)
      if(k===Tile.Shale||k===Tile.PineFloor)ellipse(x,z,1,1,k===Tile.Shale?Tile.Rock:Tile.Tree,true)
    }
    if(k===Tile.Beach){ellipse(m.x+7,m.z,6,9,Tile.Ford,true);ellipse(m.x+8,m.z,3,6,Tile.Sea)}
  }
  for(let i=0;i<marks.length;i++){
    const m=marks[i]
    if(i>=8){
      const prev=marks.slice(0,i).sort((a,b)=>dist2(a,m)-dist2(b,m))[0]
      const p=at((m.x+prev.x)*.5+R()*6-3,(m.z+prev.z)*.5+R()*8-4)
      line(m,p,1.27,Tile.Trail);line(p,prev,1.2,Tile.Trail)
    }
    ellipse(m.x,m.z,5,4,m.kind==='salt'?Tile.Gallery:m.kind==='hill'?Tile.Shale:m.kind==='village'?Tile.Sun:Tile.Soil)
    if(m.kind==='salt'){
      for(let j=-3;j<=3;j++)put(m.x+j,m.z-3,Tile.Rock)
    }
    if(m.id==='saltbay')ellipse(m.x+3,m.z,2,4,Tile.Ford)
  }
  // Uninterrupted public loop. All optional bridges may break simultaneously.
  line(at(-13,-3),north,1.1,Tile.Trail);line(at(-13,-3),at(-26,13),1.2,Tile.Trail)
  line(north,at(18,-13),1.3,Tile.Trail);line(at(18,-13),east,1.2,Tile.Trail)
  line(at(-26,13),at(-4,10),1,Tile.Trail);line(at(-4,10),at(17,10),1.4,Tile.Trail)
  ellipse(0,0,16,15,Tile.Meadow);ellipse(0,-13,9,5,Tile.PineFloor)
  ellipse(0,0,9,6,Tile.Soil);ellipse(0,4,6,5,Tile.Soil)
  ellipse(10,-3,4.8,11.6,Tile.Sea)
  ellipse(5,-6,8.6,2.35,Tile.Sea)
  for(let z=-8;z<=-4;z++){
    for(let x=-1;x<=1;x++)put(x,z,Tile.Ford)
  }
  for(let x=5;x<=8;x++)for(let z=5;z<=7;z++)if(land.get(x,z)===Tile.Sea)put(x,z,Tile.Ford)
  ellipse(6,6,1.62,2.3,Tile.Beach)
  // Fixed outer edge of the teaching ground + seed-specific vegetation in neighbouring groves.
  for(const [x,z] of [[-10,-8],[-9,-3],[-10,3],[-7,6],[-12,-5],[4,-12],[-3,-13],[2,9],[-8,9],[14,-8],[-4,13]])put(x,z,Tile.Tree)
  for(const [x,z] of [[4,-4],[6,-2],[-3,-4],[-9,0],[5,8],[-3,7],[-11,5],[1,-9],[-3,-10],[7,4]])put(x,z,Tile.Rock)
  for(let i=0;i<18;i++){
    const x=Math.round((R()-.5)*32), z=Math.round((R()-.5)*31)
    if(x*x+z*z<102||dist2(at(x,z),north)<10||dist2(at(x,z),at(-13,-3))<6||!land.ok(x,z,true))continue
    put(x,z,R()<.58?Tile.Tree:Tile.Rock)
  }
  line(origin,highBend,1.04,Tile.Trail);line(north,highBend,1.04,Tile.Trail)
  ellipse(0,0,4.5,2.9,Tile.Soil)
  line(at(-5,5),at(-4,10),1.3,Tile.Trail)
  line(at(-11,0),at(-6,1),1.3,Tile.Trail)
  for(const p of [origin,north,lamp,box,rope,well,east])ellipse(p.x,p.z,1.02,1.02,Tile.Soil)
  // A tree from the random grove must not replace the middle board or its landing.
  for(let x=5;x<=17;x++)put(x,1,x>=8&&x<=13?Tile.Crossing:Tile.Trail)
  // Reserve egress without trusting the shortcut. Shelf cells must have a dry neighbour path.
  land.broken=true
  let {seen}=land.flood(true)
  for(const m of marks) {
    if(seen[land.index(m.x,m.z)])continue
    // A mineral vein can cut the last edge to a far clearing. Join the nearest dry shelf;
    // the camp's tidal reference lane is excluded from such repairs.
    const join=land.nearest(m,true,N,p=>!!seen[land.index(p.x,p.z)] && dist2(p,origin)>240)
    if(!join||dist2(m,origin)<130)throw Error('首营连通异常 '+m.id+' / '+seed)
    line(m,join,1.2,Tile.Trail)
    seen=land.flood(true).seen
  }
  for(let i=0;i<a.length;i++){
    const k=a[i]
    if(!seen[i]&&k!==Tile.Sea&&k!==Tile.Rock&&k!==Tile.Tree&&k!==Tile.Ford&&k!==Tile.Crossing)a[i]=Tile.Rock
  }
  const low=land.flood(false).seen
  land.broken=false
  for(let i=0;i<a.length;i++)if(!low[i]&&a[i]===Tile.Ford)a[i]=Tile.Sea
  for(const m of marks)if(!seen[land.index(m.x,m.z)])throw Error('无法抵达 '+m.name+' / '+seed)
  land.settleForest()
  const rle=encode(a)
  const region:Region={size,seed,ver:MAP_VERSION,hash:hash32(rle).toString(16),rle,marks}
  return {region,land}
}
