import assert from 'node:assert/strict'
import {C,HZ,DAY,at,dist,keys,type Position,type Frame,type Size,type Policy,type Human,type Item} from '../packages/contracts'
import {newWorld,standing,Session} from '../packages/core/world'
import {tick,enqueue} from '../packages/core/simulation'
import {validateSave} from '../packages/core/saves'
import {amount,weight,cap} from '../packages/core/items'
import {project} from '../packages/core/project'

const stepTime:number[]=[]
const num=(a:number)=>Number(a.toFixed(2))
const sample=(s:Session)=>{
  const h=s.player
  const humans=s.w.humans.filter(standing)
  const named=s.w.humans.slice(0,3).map(h=>h.dead?'†'+h.harm:h.down!==null?'down':`${Math.round(h.hp)}/${Math.ceil(h.food)}@${Math.round(h.x)},${Math.round(h.z)} ${h.mindState.label}`)
  console.log(`D${s.clock.day} t=${s.t} living=${humans.length}/${s.w.humans.length} east=${humans.filter(q=>q.side==='east').length} fuel=${Math.floor(s.w.fuel/HZ)} kept=${s.w.goodNights} wood=${amount(s.camp.bag,'bundle')} mobs=${s.w.beasts.filter(q=>q.active).length} drops=${s.w.ground.length} ${named.join(' | ')}`)
  if(process.env.FOG_DEBUG==='1'||process.env.FOG_DAY&&s.clock.day>=Number(process.env.FOG_DAY)){
    for(const v of s.w.humans.slice(0,3))console.log(v.id,'chill='+Math.ceil(v.cold),'mist='+Math.ceil(v.mist),v.mindState.label,v.pack.bag.map(q=>q&&q.id+':'+q.n).filter(Boolean).join(' '),v.pack.dry,v.pack.wet,v.pack.gear.mainHand?.id)
  }
}
export function run(size:Size,seed:string,strategy:Policy,days:number){
  const s=newWorld({size,seed,tutorial:true},'soakcase')
  enqueue(s,1,{k:'control',enabled:true,policy:strategy})
  console.log('soak',size,seed,strategy)
  sample(s)
  const start=performance.now()
  let last=0
  for(;s.t<days*DAY&&s.w.diedAt===null;){
    const now=performance.now()
    tick(s)
    if(s.t%10===0)project(s)
    stepTime.push(performance.now()-now)
    if(s.t%400===0||s.w.diedAt!==null)validateSave(s.w,s.w.branch)
    if(s.t%DAY===0||s.w.diedAt!==null||process.env.FOG_DEBUG==='1'&&s.t%1600===0||Number(process.env.FOG_DAY)<=s.clock.day&&s.t%Number(process.env.FOG_GAP||800)===0)sample(s)
    if(s.w.diedAt===null)assert.equal(last<s.t,true)
    last=s.t
    if(s.t===DAY&&strategy==='guard')assert(s.w.goodNights,'default keeper failed first night')
  }
  console.log('simulated',Math.round(s.t/HZ),'world seconds in',num((performance.now()-start)/1000),'real seconds')
  console.log('deaths:',s.w.humans.filter(h=>h.dead).map(h=>h.name+':'+h.harm).join(' '))
  const sorted=stepTime.sort((a,b)=>a-b)
  const quant=(v:number)=>num(sorted[Math.min(sorted.length-1,Math.floor(sorted.length*v))])
  console.log({samples:sorted.length,p50:quant(.5),p95:quant(.95),p99:quant(.99),max:quant(1)})
  stepTime.length=0
}
if(!process.env.FOG_IMPORT)run((process.env.FOG_SIZE||'medium') as Size,process.env.FOG_SEED||'FOG-01',(process.env.FOG_POLICY||'guard') as Policy,Number(process.env.FOG_DAYS||9))
