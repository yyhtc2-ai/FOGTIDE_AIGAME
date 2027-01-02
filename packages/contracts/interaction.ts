import {at,clamp,unit,box,lamp,well,dist2,type Station,type Drop,VIEW_HEIGHT,SCALE_Z,LIFT,type Position,type Slot,type Recipe,type Verb} from './index'

/** Physical times are seconds. Work contacts and attack recovery still use the action timeline. */
export const controls={
  hold:8/30,repeat:.2,expiry:1,dragRadius:1,search:6,walking:3,chase:5,
  forget:.2,craftRepeat:.15,craftLatch:1,turn:.25,zoom:.1,mapStep:.025,mapSpeed:100
} as const

export const siteTypes=['pot','rack','bench','bridge','chime','bed','locker','cooler'] as const satisfies readonly Recipe[]
export type Building=typeof siteTypes[number]
export const building=(r:unknown):r is Building=>siteTypes.some(k=>k===r)
export function snap(id:Building,p:Position){
  const n=id==='bridge'?1:2
  return at(Math.round(p.x*n)/n,Math.round(p.z*n)/n)
}
/** Deployed lights need solid ground (checked by each caller) and local clearance. */
export function clearForTorch(p:Position,stations:Station[],drops:Drop[]){
  return [box,lamp,well].every(q=>dist2(q,p)>=.55**2)
    &&stations.every(q=>q.kind==='bridge'||dist2(q,p)>=.55**2)
    &&drops.every(q=>q.stack.id!=='tinder'||!q.stack.light||dist2(q,p)>=.8**2)
}
export type Preview={id:Building;tx?:string;sites:Position[]}
export const pointVerbs=['attack','talk','pluck','take','dig','sow','use','repair','rescue','water','collect',
  'equip','eat','heal','hang','give','stow','fuel','drop','put'] as const satisfies readonly (Verb|'attack'|'talk')[]
export type PointVerb=typeof pointVerbs[number]
/** Only identities cross the process boundary. Positions describe empty ground, never entity locations. */
export type Point={k:'point';verb:PointVerb;key:string;idx?:number;uid?:string;x?:number;z?:number;one?:boolean;confirm?:string}
export type TileAction={
  k:'tile';area:'bag'|'self'|'gear'|'box'|'overflow';op:'move'|'trade'|'drop'|'return'|'use'
  idx:number;slot?:Slot;ctrl?:boolean;key?:string;selfRev:number;rev?:number;uid?:string;cursor?:string
}
export type Interaction=Point|TileAction
  |{k:'access';key:string}
  |{k:'seek';mode:'action'|'attack';force?:boolean;repeat?:boolean}
  |{k:'prepare';id:Building}|{k:'unplan'}|({k:'place';id:Building;tx?:string;rotation:number}&Position)

/** Same orthogonal basis for hit-testing, hearing, sprite depth, keyboard and map. */
export function basis(steps:number){
  const radians=steps*Math.PI/4,clean=(n:number)=>Math.abs(n)<1e-10?0:n
  const c=clean(Math.cos(radians)),s=clean(Math.sin(radians))
  return {
    radians,c,s,
    screen:(x:number,z:number)=>at(x*c+z*s,-x*s+z*c),
    world:(x:number,z:number)=>at(x*c-z*s,x*s+z*c),
    move:(x:number,z:number)=>unit(x*c-z*s,x*s+z*c)
  }
}
export const viewHeight=(distance:number)=>VIEW_HEIGHT*clamp(distance,15,50)/30
export function inView(dx:number,dz:number,angle:ReturnType<typeof basis>,distance:number,ratio:number,margin=0){
  const p=angle.screen(dx,dz),height=viewHeight(distance)
  return Math.abs(p.x)<=height*ratio/2+margin&&Math.abs(p.z*SCALE_Z+LIFT)<=height/2+margin
}
