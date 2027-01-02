import {Tile,type Land} from '../../packages/core/terrain'
import {fabric,type Paper} from './papers'

// An unvisited survey square is transparent, including at the shoreline.
// Keep these in Tile order; the last wash is wet, still traversable sand.
export const colors=['#40818b','#d6ab74','#688957','#9c8b7c','#a3b391','#dfa357','#ffe8b4',
  '#e2c593','#685957','#305e49','#a25b32','#4b4946','#efd59e','#a2b76c','#a0b49e']
const inks=['#234f5a','#a37b56','#476846','#706050','#707f57','#ae7946','#b48a55',
  '#976948','#453933','#214936','#623d2b','#332a29','#ba955a','#788652','#637d75']
const none=255
const numbers=(s:string)=>[1,3,5].map(i=>parseInt(s.slice(i,i+2),16))
const paints=colors.map(numbers),edges=inks.map(numbers)
export type ChartBase={paper:Paper;left:number;top:number;density:number;key:string;area:Path2D}

// Select the dominant biome using four surrounding centres, without blending
// inks. Rounded corners preserve a single-cell strait. Never sample fogged data.
function covering(k:number,a:number,b:number,d:number,u:number,v:number){
  if(a===none||b===none||d===none||a!==b||a===k)return k
  return (d===a?u+v-u*v:u+v-2*u*v)>.5?a:k
}
export function baseChart(land:Land,explored:number[],closed:boolean,rising:boolean,close:boolean,
  scale:number,ratio:number,w:number,h:number,x:number,z:number,id:string,cache?:ChartBase):ChartBase{
  const n=land.n
  // Near: include guard space for small camera moves. Far: sample the full island
  // at >= 3 texels per metre, and downsample only once to the physical display.
  const density=Math.max(3,Math.ceil(scale*ratio))
  const cx=close?Math.round(x/8)*8:0,cz=close?Math.round(z/8)*8:0
  const rx=close?Math.ceil(w/(2*scale))+5:land.h,rz=close?Math.ceil(h/(2*scale))+5:land.h
  const key=[id,land.broken,closed,rising,density,cx,cz,rx,rz,explored.join('.'),[...land.extra].join('.'),[...land.clearings].join('.')].join('|')
  if(cache?.key===key)return cache
  const left=cx-rx-.5,top=cz-rz-.5
  const paper=fabric(rx*2*density,rz*2*density),g=paper.getContext('2d')!
  const area=new Path2D()
  const mask=new Uint8Array(n*n).fill(none)
  for(const patch of explored){
    const x0=patch%(n/8)*8,z0=Math.floor(patch/(n/8))*8
    if(x0+8<left+land.h-1||x0>left+land.h+rx*2+1||z0+8<top+land.h-1||z0>top+land.h+rz*2+1)continue
    area.rect(x0-land.h-.5,z0-land.h-.5,8,8)
    for(let j=z0;j<z0+8;j++)for(let i=x0;i<x0+8;i++){
      const index=i+j*n,k=land.data[index]
      mask[index]=land.extra.has(index)?Tile.Crossing:
        k===Tile.Crossing&&land.broken?Tile.Sea:
        k===Tile.Ford?closed?Tile.Sea:rising?14:k:k
    }
  }
  const width=paper.width,height=paper.height
  const cells=new Uint8Array(width*height).fill(none)
  const plane=g.createImageData(width,height),data=plane.data
  const at=(a:number,b:number)=>a>=0&&b>=0&&a<n&&b<n?mask[a+b*n]:none
  for(let j=0;j<rz*2;j++)for(let i=0;i<rx*2;i++){
    const a=cx-rx+i+land.h,b=cz-rz+j+land.h,k=at(a,b)
    if(k===none)continue
    const index=(j*width+i)*density
    const l=at(a-1,b),r=at(a+1,b),up=at(a,b-1),dn=at(a,b+1)
    if(k===l&&k===r&&k===up&&k===dn){
      for(let v=index;v<index+width*density;v+=width)cells.fill(k,v,v+density)
      continue
    }
    for(let q=0;q<density;q++){
      const f=(q+.5)/density-.5
      const t=f<0?up:dn,dz=f<0?-1:1,sw=at(a-1,b+dz),se=at(a+1,b+dz)
      const off=index+q*width
      for(let p=0;p<density;p++){
        const u=(p+.5)/density-.5
        cells[off+p]=u<0?covering(k,l,t,sw,-u,Math.abs(f)):covering(k,r,t,se,u,Math.abs(f))
      }
    }
  }
  // A small world-anchored displacement softens grid geometry. Skip planks
  // and the survey boundary; at a tile centre the classification is unchanged.
  const field=close?cells.slice():cells
  const warp=(len:number,base:number)=>Float32Array.from({length:len},(_,i)=>{
    const x=(i+.5)/density+base
    return .095*Math.sin(x*2.31)+.049*Math.sin(x*4.7)+.027*Math.sin(x*11.39)
  })
  const dx=warp(height,top),dy=warp(width,left)
  if(close)for(let j=0,i=0;j<height;j++)for(let p=0;p<width;p++,i++){
    const k=cells[i]
    if(k===none||k===Tile.Crossing)continue
    const a=p+Math.round(dx[j]*density),b=j+Math.round(dy[p]*density)
    if(a<0||a>=width||b<0||b>=height)continue
    const next=field[a+b*width]
    if(next!==none&&next!==Tile.Crossing)cells[i]=next
  }
  const radius=close?Math.max(1,Math.round(ratio*.83)):1
  // Thin contact edges distinguish dark forest from rock, and roads from sand.
  // Do not borrow edge pigment from an unvisited patch.
  for(let j=0,i=0;j<height;j++)for(let p=0;p<width;p++,i++){
    const k=cells[i]
    if(k===none)continue
    const isEdge=p>=radius&&cells[i-radius]!==k||p<width-radius&&cells[i+radius]!==k||
      j>=radius&&cells[i-radius*width]!==k||j<height-radius&&cells[i+radius*width]!==k
    const edge=!isEdge?0:k===Tile.Sea||k===Tile.Tree||k===Tile.Rock||k===Tile.Crossing?.91:k===Tile.Trail?.70:.32
    const wash=paints[k],rim=edges[k]
    const noise=Math.imul(Math.imul(p,1597334677)^Math.imul(j,3812015801),1274126177)>>>28
    const grain=(noise-7.5)*.57+(close?(dx[j]*dy[p]*155+(dy[p]+dx[j])*13):0)
    for(let c=0;c<3;c++)data[i*4+c]=wash[c]+(rim[c]-wash[c])*edge+grain
    data[i*4+3]=255
  }
  g.putImageData(plane,0,0)
  return {paper,left,top,density,key,area}
}
