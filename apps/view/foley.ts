import bank from '../../content/audio/action-materials.json'
import {cueNames,type Effect} from '../../packages/contracts/motion'

export type {Effect}
export const effects=Object.fromEntries(Object.entries(cueNames).map(([id,name])=>[id,[name]])) as Record<Effect,[string]>
const rate=bank.rate
type Material=keyof typeof bank.pcm16
type Layer=[Material,number,number,number?,number?,number?] // source, delay, gain, speed, offset, limit
type Body=[number,number,number,number?,number?] // damped resonance in Hz, level, decay, time, frequency fall
type Air=[number,number,number,number?] // low-pass coefficient, level, length, delay
type Recipe={layers?:Layer[];body?:Body[];air?:Air[];volume?:number}
const wood:Body[]=[[163,.54,.116,0,.13],[344,.26,.068,0,.09],[672,.17,.033],[957,.068,.023,.004]]
const soil:Body[]=[[106,.26,.117,0,.45],[214,.11,.062,.012]]
const clack:Layer=['tools',0,.56,1.19,.073,.186]
const brush:Layer=['gear',0,.45,1.22,.03,.25]
const swipe:Layer=['swing',0,.83,1.38,.046,.35]
const ground:Layer=['stride',0,.66,1.28,.017,.32]
const recipes:Record<Effect,Recipe>={
  step:{layers:[ground],body:soil,air:[[.4,.096,.099]],volume:.28},
  grass:{layers:[['stride',0,.81,1.03],['pine',.027,.23,1.52,.11,.29]],body:soil,volume:.3},
  stone:{layers:[['quarry',0,.57,1.14,.017,.077],['bark',.024,.19,1.56,.016,.104],['stride',.012,.24,1.59,.044,.218]],body:[[164,.33,.11,0,.23],[624,.091,.054],[1267,.045,.048,.014]],volume:.33},
  boards:{layers:[['bark',0,.62,.81,.019,.17],brush],body:[[119,.31,.18,0,.087],[259,.17,.10],[487,.13,.055,.012]],volume:.31},
  wet:{layers:[['water',0,.88,1.32,.025,.55]],body:soil,volume:.33},
  kit:{layers:[['gear',0,.7,1.65,.525,.266]],volume:.19},
  axe:{layers:[['swing',0,.84,1.94,.06,.31],['gear',0,.27,2,.03,.3]],volume:.26},
  chop:{layers:[['bark',0,.94,.81,.018,.113],['timber',.008,.18,1.67,.222,.128]],body:wood,air:[[.45,.10,.045]],volume:.69},
  needles:{layers:[['pine',.022,.62,1.82,.225,.587]],volume:.105},
  timber:{layers:[['timber',0,.89,1,.021],['pine',.061,.43,1.12,.08],['swing',.18,.44,.75,.03]],body:[[181,.23,.23,0,.68]],volume:.55},
  land:{layers:[['stride',0,.71,.62],['gear',.146,.5,.9,.15,.32]],body:[[89,.69,.39,0,.73],[147,.4,.23,.012,.52]],air:[[.3,.28,.28]],volume:.67},
  mine:{layers:[['quarry',0,.81,.89,.017],['bite',.026,.17,1.23,.113,.259]],body:[[217,.28,.093,0,.077],[1749,.172,.452],[2697,.091,.26],[3524,.043,.36,.004]],volume:.53},
  breakRock:{layers:[['quarry',0,.75,.52,.018],['bite',.045,.77,.69],['tools',.14,.34,1.1,.22,.59]],body:[[135,.38,.29,0,.52]],volume:.61},
  hammer:{layers:[['quarry',0,.45,.69,.015],['bark',.008,.73,.74,.014]],body:wood,volume:.59},
  dig:{layers:[['stride',0,.83,.8],['pine',.06,.35,1.66,.03,.48]],body:[[114,.29,.21,0,.64]],volume:.38},
  pluck:{layers:[['pine',0,.65,2.31,.154,.58],['bite',.097,.5,1.6,.074,.115]],volume:.3},
  pickup:{layers:[['gear',0,.74,1.4,.421,.43]],body:[[301,.31,.11,0,-.44]],volume:.31},
  fill:{layers:[['water',0,.71,.68],clack],body:[[421,.12,.17,.22,-.41]],volume:.37},
  craft:{layers:[['tools',0,.83,1],['gear',.19,.19,.91,.08,.61],['stride',.796,.13,1.74,0,.31]],volume:.26},
  repair:{layers:[['bark',.062,.34,1.27,.012,.124],['tools',.182,.79,1.22,.014,.79],['gear',.73,.31,1.45,.08,.32]],volume:.28},
  eat:{layers:[['bite',0,.81,1.04,.02],['bite',.55,.32,.8,.23,.25]],volume:.28},
  wrap:{layers:[['gear',0,.48,.87,.032,.39],['pine',.32,.35,1.56,.133,.505]],volume:.22},
  unload:{layers:[['gear',0,.78,.93,.421,.53],['bark',.086,.47,.64,.014,.25]],body:soil,volume:.37},
  strike:{layers:[swipe],air:[[.64,.115,.134,.044]],volume:.47},
  sweep:{layers:[['swing',0,.83,.79],['gear',.016,.22,1.54,.62,.29]],body:[[132,.12,.24,.114,.63]],volume:.52},
  impact:{layers:[['bite',0,.43,1.72,.052,.24],['bark',0,.5,1.53,.014]],body:[[256,.45,.116,0,.69]],volume:.53},
  blunt:{layers:[['bark',0,.63,.58,.012,.25],['stride',.044,.37,.9]],body:[[135,.57,.31,0,.6],[79,.41,.26]],volume:.6},
  shell:{layers:[['quarry',0,.6,1,.018],['bite',.022,.52,1.43,.051,.28]],body:[[314,.29,.18,0,.39]],volume:.52},
  hurt:{layers:[['gear',0,.34,.86,.41,.4]],body:[[244,.22,.188,.022,.59],[509,.09,.132,.049,.43]],air:[[.105,.47,.268,.014]],volume:.45},
  pack:{layers:[['gear',0,.97,1.38,.064,.779]],volume:.24},
  ignite:{layers:[['bite',0,.46,.8,.066,.3],['swing',.016,.68,.61,.048]],air:[[.24,.18,.72,.072]],volume:.42},
  spark:{layers:[['bite',0,.53,2.35,.099,.227]],volume:.09},
  warning:{layers:[['swing',0,.41,.64]],body:[[191,.53,.57,.02,-.68],[137,.51,.68,.31,.61]],volume:.46},
  dark:{body:[[169,.45,.49,0,.81],[116,.33,.63,.01,.3]],air:[[.113,.22,.376]],volume:.54},
  dusk:{layers:[['pine',.08,.35,.84]],body:[[412,.21,.95],[639,.057,.57,.025]],volume:.22},
  phase:{layers:[['pine',0,.57,.77]],air:[[.12,.08,.89]],volume:.13},
  chime:{layers:[['quarry',0,.24,1.66,.015,.143]],body:[[1117,.37,.84],[1753,.22,.61],[3057,.09,.27]],volume:.29},
  wounded:{layers:[['swing',0,.34,1.58,.145,.259]],body:[[312,.28,.22,.014,.58]],air:[[.11,.16,.14]],volume:.25},
  windup:{layers:[['stride',0,.48,.85]],body:[[145,.34,.49,.04,-.49],[72,.18,.4]],volume:.38},
  bell:{layers:[['quarry',0,.47,.55,.016]],body:[[111,.56,1.29,0,.36],[189,.24,1.02],[295,.16,.709]],volume:.46},
  tap:{layers:[clack],body:[[424,.16,.052]],volume:.17},
  message:{layers:[['gear',0,.33,2.21,.563,.239]],body:[[563,.12,.115]],volume:.092},
  reply:{layers:[['tools',0,.32,1.94,.32,.231]],body:[[371,.16,.087,0,-.36]],volume:.2}
}

const masters=new Map<Material,Float32Array>()
function source(name:Material){
  const cached=masters.get(name)
  if(cached)return cached
  const raw=atob(bank.pcm16[name])
  const samples=new Float32Array(raw.length/2)
  for(let i=0;i<samples.length;i++){
    const v=raw.charCodeAt(2*i)+raw.charCodeAt(2*i+1)*256
    samples[i]=(v>32767?v-65536:v)/32768
  }
  masters.set(name,samples)
  return samples
}
const sounds=new Map<Effect,Float32Array>()
/** Ten new, close-miked materials plus short procedural resonances.
 * Rendering into a bounded mono buffer also makes the review and live game bit-identical. */
export function renderCue(key:Effect){
  const cached=sounds.get(key)
  if(cached)return cached
  const r=recipes[key],out=new Float32Array(2*rate)
  let seed=key.charCodeAt(0)*31+key.length
  const noise=()=>((seed=Math.imul(1664525,seed)+1013904223|0)/2147483648)
  let end=1
  function mix(at:number,length:number,fn:(sec:number,i:number)=>number){
    const first=Math.round(at*rate),n=Math.min(out.length-first,Math.round(length*rate))
    for(let i=0;i<n;i++)out[first+i]+=fn(i/rate,i)*Math.min(1,i/11,(n-i-1)/Math.min(250,n*.18))
    end=Math.max(end,first+n)
  }
  for(const [name,delay,gain,speed=1,offset=0,length=2] of r.layers??[]){
    const a=source(name),start=Math.round(rate*offset)
    mix(delay,Math.max(0,Math.min(length,(a.length-start-1)/rate))/speed,(_,i)=>{
      const x=start+i*speed,k=Math.floor(x)
      return gain*(a[k]+(a[k+1]-a[k])*(x-k))
    })
  }
  for(const [freq,amp,duration,at=0,fall=0] of r.body??[]){
    mix(at,duration,t=>amp*Math.sin(Math.PI*2*freq*t*(1-fall*.5*t/duration))*Math.exp(-5.7*t/duration))
  }
  for(const [coefficient,amp,duration,at=0] of r.air??[]){
    let z=0
    mix(at,duration,t=>{
      z+=coefficient*(noise()-z)
      return z*amp*Math.sin(Math.PI*t/duration)**.7
    })
  }
  let peak=.0001
  for(let i=0;i<end;i++)peak=Math.max(peak,Math.abs(out[i]))
  const result=out.slice(0,end)
  for(let i=0;i<end;i++)result[i]=result[i]*(r.volume??.35)/peak
  sounds.set(key,result)
  return result
}
export const sampleRate=rate
export function voiceRate(key:Effect,i:number){
  if(['chop','axe','needles','mine','hammer','grass','step','stone','boards','wet','kit','dig','spark'].includes(key))
    return [1,.937,1.061,.974,1.035][Math.abs(i)%5]
  return 1
}
