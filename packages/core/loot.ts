import {C,refundParts,type Item,type Position,type Recipe} from '../contracts'
import {rng} from './terrain'
import type {Session} from './world'

type Prize={id:Item;n?:number}
type Chance=Prize&{chance:number}
type Weighted=Prize&{weight:number}
export type LootTable={
  pool?:{chance?:number;draws:number;items:Weighted[]}
  chance?:Chance[]; shared?:Chance[]; fallback?:Prize[]; fixed?:Prize[]
  salvage?:{id:Recipe;remaining?:number;factor?:number}
  char?:Prize
}
export function weighted<T extends {weight:number}>(items:T[],random:()=>number){
  const total=items.reduce((sum,a)=>sum+a.weight,0)
  if(total<=0||!Number.isFinite(total)||items.some(q=>q.weight<0))throw Error('无效权重')
  let point=random()*total
  return items.find(a=>(point-=a.weight)<0)??items[items.length-1]
}
/** Preserve row order and repeated entries. Only independent and shared rolls suppress fallback. */
export function rollLoot(table:LootTable,random:()=>number){
  const result:{id:Item;n:number}[]=[]
  const add=({id,n=1}:Prize)=>{if(n>0)result.push({id,n})}
  const pool=table.pool
  if(pool&&random()<(pool.chance??1))for(let i=0;i<pool.draws;i++)add(weighted(pool.items,random))
  let hit=false
  for(const a of table.chance??[])if(random()<a.chance){add(a);hit=true}
  for(const a of table.shared??[])if(random()<=a.chance){add(a);hit=true}
  if(!hit)table.fallback?.forEach(add)
  table.fixed?.forEach(add)
  if(table.salvage){
    const {id,remaining=1,factor=.5}=table.salvage
    refundParts(id,remaining,factor).forEach(add)
  }
  if(table.char&&random()<.4)add(table.char)
  return result
}
/** Roll once at the authoritative finish contact. Reloading or drawing cannot reroll a drop. */
export function scatter(s:Session,p:Position,source:string,table:LootTable,toward?:Position){
  const random=rng(s.w.region.seed+'|loot|'+source+'|'+s.t+'|'+s.w.serial)
  const items=rollLoot(table,random)
  for(const {id,n} of items){
    let left=n
    while(left>0){
      const count=Math.min(left,Math.max(1,C.items[id].stack))
      // Timber lands beside the stump. Blocking an occupied root must still defer regrowth.
      const angle=toward?Math.atan2(toward.z-p.z,toward.x-p.x)+(random()-.5)*1.3:random()*Math.PI*2
      const radius=toward?.96:.46
      const point={x:p.x+radius*Math.cos(angle),z:p.z+radius*Math.sin(angle)}
      const landing=toward?s.land.nearest(point,true,3,q=>
        s.land.index(q.x,q.z)!==s.land.index(p.x,p.z)&&s.near(toward,q))??toward:point
      s.dropped(landing,s.make(id,count),p)
      left-=count
    }
  }
  return items
}
