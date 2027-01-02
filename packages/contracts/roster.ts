import {C,people,type Person,type Faction,type Size} from './index'

/** One identity per person. Recruitment changes allegiance, never population. */
export interface Identity {
  id:Person
  base:Person
  name:string
  role:string
  side:Faction
  hp:number
}
export const soloCast:readonly Identity[]=people.map(base=>{
  const {name,role,loyalty}=C.people[base]
  return {id:base,base,name,role,side:['keeper','cen','he'].includes(base)?'camp':loyalty?'east':'traveller',hp:100}
})
export function residents(_size:Size){return soloCast}
export const identity=(id:unknown)=>soloCast.find(d=>d.id===id)

/** Swap the player and one post. The same permutation maps a person back to their post. */
export function personAt(lead:Person,post:Person):Person{
  return post==='keeper'?lead:post===lead?'keeper':post
}
export const nameAt=(lead:Person,post:Person)=>C.people[personAt(lead,post)].name
