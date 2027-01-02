import {at,dist2,type Position,type Stem,type Deposit,type World} from '../contracts'
import {Land,Tile} from './terrain'

// Former landmark cutouts retain their original offsets and silhouettes but now have roots.
export const woodlots=[
  ['north','pine',-4.15,-3.55,2.58,3.7,false],['north','cedar',2.3,-4.45,2.24,3.44,true],
  ['north','windPine',-5.8,-1.9,3.28,2.76,false],['west','twist',-3.4,.4,4.28,3.85,false],
  ['west','windPine',3.76,-1.46,3.6,3.21,false],['pines','cedar',-3.2,-3.07,2.65,4.15,false],
  ['pines','pine',-.35,-4.26,2.6,3.93,true],['pines','cedar',2.42,-3.69,2.15,3.76,false],
  ['pines','pine',3.8,1.6,2,3.46,false]
] as const

// One supply reservation can cover several trunks. Each still has a stable location,
// a separate fall time and a stump. Keep every stem within reach of the original site.
const places=[[0,0],[-1.01,-.56],[1.01,-.57],[-.25,-1.33],[-1.16,.62],[1.18,.65],
  [.54,-1.24],[-.43,.87],[.54,1.06],[.05,-.65],[-1.42,.01],[1.42,.03],[.04,1.41]]
function grove(n:Deposit,land:Land):Stem[]{
  const roots:Stem[]=[]
  for(const radius of [1,.74,.49,.32]){
    for(const [dx,dz] of places){
      const p=at(n.x+dx*radius,n.z+dz*radius)
      if(!land.ok(p.x,p.z,true,true)||!land.direct(n,p,true,true)||
          [Tile.Crossing,Tile.Gallery,Tile.Ford].includes(land.get(p.x,p.z))||
          roots.some(a=>dist2(p,a)<.38*radius*radius))continue
      roots.push(p)
      if(roots.length===n.cap)return roots
    }
  }
  throw Error('林木数量与地块不符。')
}
export function treeStem(n:Deposit,index:number):Stem{
  return n.stems?.[index]??n
}
export function firstStem(n:Deposit){
  return n.stems?n.stems.findIndex(p=>!p.fall):0
}
export function stemUp(n:Deposit,i:number){
  return !!n.count&&(n.stems?!!n.stems[i]&&!n.stems[i].fall:i===0)
}

/** Generate harvestable trees once, when starting a new world. */
export function plantTrees(w:World,land:Land){
  const occupied=new Set<number>()
  for(const n of w.nodes){
    if(n.item==='brush'){
      if(n.cap>1)n.stems=grove(n,land)
      n.name=n.key==='brush-home'?'堤边松林':n.key==='brush-north'?'北林 · 松林':n.cap===1?'树木':'林木'
    }
    occupied.add(land.index(n.x,n.z))
  }
  const root=(p:Position,key:string,extra:Pick<Deposit,'trunk'|'landmarkTree'>)=>{
    const n:Deposit={...p,key,item:'brush',count:1,cap:1,name:'树木',next:0,...extra}
    w.nodes.push(n)
    return n
  }
  for(let i=0;i<land.data.length;i++){
    if(land.data[i]!==Tile.Tree)continue
    const key='tree-'+i
    root(land.center(i),key,{trunk:i})
  }
  for(const [i,[place,,dx,dz]] of woodlots.entries()){
    const key='woodlot-'+i
    const m=w.region.marks.find(p=>p.id===place)
    if(!m)continue
    const p=land.nearest(at(m.x+dx,m.z+dz),true,3,q=>{
      const k=land.get(q.x,q.z)
      return ![Tile.Crossing,Tile.Gallery,Tile.Trail,Tile.Ford].includes(k)&&
        !occupied.has(land.index(q.x,q.z))&&!w.structures.some(a=>dist2(q,a)<.82)
    })
    if(p){root(p,key,{landmarkTree:i});occupied.add(land.index(p.x,p.z))}
  }
}

/** A saved forest owns its individual roots. Missing trees are invalid, never regenerated on load. */
export function checkRoots(w:World,land:Land){
  const trunks=new Set<number>()
  for(const n of w.nodes){
    if(n.item==='brush'&&n.cap>1&&!n.stems)throw Error('林地缺少树干记录。')
    if(n.landmarkTree!==undefined&&(n.item!=='brush'||!woodlots[n.landmarkTree]||n.cap!==1))throw Error('地标树木记录异常。')
    if(n.trunk===undefined)continue
    if(n.item!=='brush'||n.cap!==1||land.data[n.trunk]!==Tile.Tree||land.index(n.x,n.z)!==n.trunk||trunks.has(n.trunk))throw Error('林木位置与存档地图不符。')
    trunks.add(n.trunk)
  }
  for(let i=0;i<land.data.length;i++)if(land.data[i]===Tile.Tree&&!trunks.has(i))throw Error('地图缺少树木记录。')
}

/** A solid tree is targeted at its trunk, but walking and route quotes use a dry neighbouring cell. */
export function workSpot(land:Land,n:Deposit,from:Position,closed=true):Position|null{
  if(n.trunk===undefined||!n.count)return n
  let best:Position|null=null,cost=Infinity
  for(const [dx,dz] of [[-1,0],[1,0],[0,1],[0,-1],[-1,1],[1,1],[-1,-1],[1,-1]]){
    const p=at(n.x+dx,n.z+dz)
    if(!land.treeApproach(p,n,n.trunk,closed))continue
    // The worker never enters a solid trunk. A visible diagonal root is reachable from a dry corner.
    const score=Math.sqrt(dist2(p,from))+(dz?1.2:0)+(land.ok(p.x,p.z,true)?0:3)
    if(score<cost){cost=score;best=p}
  }
  return best
}
export function treeSide(from:Position,n:Position):1|-1{
  return n.x>=from.x?1:-1
}
