import {C,HZ,pos,type Stack,type Human,type Item,type Batch} from '../contracts'
import type {Session} from './world'
import {empty,ingredients,valid,freshness,receive,fork,stack} from './items'
import {rng} from './terrain'
import {weighted} from './loot'

export const kettleId=(key:string)=>'kettle-'+key
export const potFor=(s:Session,id:string)=>s.w.structures.find(v=>v.kind==='pot'&&kettleId(v.key)===id)
export function availableBox(s:Session,h:Human,id?:string){
  const b=id&&s.w.crates.find(b=>b.id===id)
  if(!b||b.faction!==h.side||!s.near(h,b))return
  if(b.storage==='kettle'){
    const pot=potFor(s,b.id)
    if(!pot||pot.batch)return
  }
  return b
}
export function accessBox(s:Session,id:string){
  const h=s.player
  if(!id){s.openBox=undefined;return ''}
  const pot=potFor(s,id)
  if(pot&&s.near(h,pot)&&!pot.batch&&!s.w.crates.some(b=>b.id===id)){
    s.w.crates.push({...pos(pot),id,name:'石臼锅 · 四格慢煮',storage:'kettle',excludeFromCrafting:true,rev:0,bag:empty(4),faction:pot.built??'camp'})
  }
  const box=availableBox(s,h,id)
  s.openBox=box?.id
  return box?'':'这个容器现在不能打开。'
}

type Dish={product:Item; seconds:number; priority:number; weight:number; test:(a:Record<string,number>)=>boolean}
const dishes:Dish[]=[
  {product:'chowder',seconds:9,priority:3,weight:1,test:a=>a.sea>=1&&a.greens>=1&&a.salt>=1},
  {product:'stew',seconds:7,priority:2,weight:1,test:a=>a.sea>=2},
  {product:'soup',seconds:6,priority:1,weight:2,test:a=>a.greens>=2},
  {product:'fruit',seconds:6,priority:1,weight:1,test:a=>a.berry>=2},
  {product:'mash',seconds:5,priority:0,weight:1,test:()=>true}
]
/** Ingredient aliases and tags are matched once, when the four inputs are committed. */
export function simmer(parts:Stack[],t:number,random:()=>number):Batch{
  const tags:Record<string,number>={greens:0,sea:0,salt:0,berry:0}
  if(parts.length!==4||parts.some(a=>a.n!==1||!ingredients.has(a.id)||!valid(a,t)))throw Error('四格都需要未腐坏的食材。')
  for(const {id} of parts){
    const name=id==='fruit'?'berry':id
    tags[name]=(tags[name]??0)+1
    if(['clam','chowder','stew'].includes(id))tags.sea++
    if(['tideleaf','soup'].includes(id))tags.greens++
  }
  const matches=dishes.filter(d=>d.test(tags))
  const priority=Math.max(...matches.map(d=>d.priority))
  const dish=weighted(matches.filter(d=>d.priority===priority),random)
  const fresh=parts.filter(p=>p.fresh)
  const ratio=fresh.length?.5+.5*fresh.reduce((sum,p)=>sum+freshness(p,t),0)/fresh.length:1
  return {product:dish.product,ready:t+dish.seconds*HZ,ratio}
}
export function cook(s:Session,h:Human,id:string,serve:boolean){
  const pot=potFor(s,id)
  if(!pot||!s.near(h,pot)||(pot.built??'camp')!==h.side)return '请靠近自己的石臼锅。'
  if(!s.available('tool:'+pot.key,h.id)||s.w.humans.some(a=>a.action?.target===pot.key&&a.action.kind==='salvage'))return '锅正在使用。'
  if(serve){
    const batch=pot.batch
    if(!batch||s.t<batch.ready)return '还没有煮好的料理。'
    const p=fork(h.pack),out=stack(batch.product,1,s.uid(),s.t)
    if(out.fresh)out.fresh.fill(s.t+Math.round(C.items[out.id].life*HZ*batch.ratio))
    const why=receive(h,p,out)
    if(why)return why
    p.rev++;h.pack=p;delete pot.batch
    s.event('serve',h.id,pot.key+' '+out.id,true)
    s.for(h,'盛出一碗'+C.items[out.id].name+'。','good')
    return ''
  }
  if(pot.batch)return '锅里还有一份料理。'
  if(!s.warm(pot))return '先点亮锅旁的主灯。'
  const b=availableBox(s,h,id)
  if(s.openBox!==id||!b||b.storage!=='kettle')return '请先打开四格锅。'
  const parts=b.bag.filter((a):a is Stack=>!!a)
  if(parts.length!==4||parts.some(q=>!valid(q,s.t)))return '每格放一件未腐坏的食材。'
  pot.batch=simmer(parts,s.t,rng(s.w.region.seed+'|'+id+'|'+parts.map(q=>q.uid).join('/')))
  b.bag=empty(4);b.rev++;s.openBox=undefined
  s.event('simmer',h.id,pot.key+' '+pot.batch.product,true)
  s.for(h,'开始慢煮，'+Math.ceil((pot.batch.ready-s.t)/HZ)+' 秒后回锅边盛取。','good')
  return ''
}
