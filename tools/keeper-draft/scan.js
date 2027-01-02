// Browser-side inspection of proposed artwork. Draw into an oversized surface so clipped pixels stay visible.
import {pen} from './ink'
import {perform} from './scene'
import {frame} from './framing'
export function bounds(entries){
  const c=document.createElement('canvas')
  c.width=496;c.height=308
  const g=c.getContext('2d',{willReadFrequently:true})
  const results=[]
  for(const {id,end} of entries){
    const extremes=[0,0,0,0]
    const at=[0,0,0,0]
    for(let s=0;s<=end;s+=.5){
      g.resetTransform();g.clearRect(0,0,c.width,c.height)
      g.translate(188,243)
      const k=pen(g)
      perform(k,id,s,{fx:true,miss:false})
      const pixels=g.getImageData(0,0,c.width,c.height).data
      let xmin=496,xmax=0,ymin=308,ymax=0,n=0
      for(let y=0;y<308;y++)for(let x=0;x<496;x++){
        if(pixels[(y*496+x)*4+3]<106)continue
        xmin=Math.min(xmin,x);xmax=Math.max(xmax,x)
        ymin=Math.min(ymin,y);ymax=Math.max(ymax,y);n++
      }
      if(n<1000)throw Error(id+' empty pose '+s)
      for(const [i,v] of [188-xmin,xmax-188,243-ymin,ymax-243].entries())if(v>extremes[i]){at[i]=s;extremes[i]=v}
    }
    const {left,right,top,bottom}=frame(id)
    const spare=[-left,right,top,bottom].map((v,i)=>v-extremes[i])
    if(Math.min(...spare)<8)throw Error(id+' edge clearance '+spare)
    results.push({id,extremes,at,count:end*2+1,spare})
  }
  return results
}
