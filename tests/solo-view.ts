import {C,HZ,DAY,keys,at,type Frame,type Job} from '../packages/contracts'
import {soloCast,identity} from '../packages/contracts/roster'
import {newWorld} from '../packages/core/world'
import {project} from '../packages/core/project'
import {actions,sides,outfits,lengthOf,sampleFrame,startingActor,type Motion} from '../apps/view/solo-samples'
import {wicks,phase,poses} from '../apps/view/rig'
import {Soundscape} from '../apps/view/sounds'
import {effects,type Effect} from '../apps/view/foley'

const check=(ok:unknown,msg:string)=>{if(!ok)throw Error(msg)}
const cues=keys(effects).filter(k=>k!=='reply')
export function manifest(){
  return {cast:soloCast,motions:actions,poses,sides,outfits,cues:cues.map(k=>[k,effects[k][0]])}
}
function paper(width:number,height:number){
  const node=document.createElement('canvas')
  node.width=width;node.height=height
  const ctx=node.getContext('2d',{willReadFrequently:true})!
  ctx.fillStyle='#f6ead4';ctx.fillRect(0,0,width,height)
  return ctx
}
/** Use production pixels to make a contact sheet, without shipping test code with the client. */
export function sheet(id:string){
  const actor=startingActor(identity(id)!)
  const cell=116,rows=keys(actions),ctx=paper(90+8*cell,rows.length*cell)
  ctx.font='600 16px "Microsoft YaHei", sans-serif';ctx.fillStyle='#403731'
  for(const [i,m] of rows.entries()){
    const d=keys(sides)[i%keys(sides).length]
    ctx.fillText(actions[m][0],22,cell*i+54)
    ctx.fillText(sides[d],22,cell*i+78)
    for(let n=0;n<lengthOf(m);n++){
      const gear=m==='strike'?'spear':m==='harvest'?'hatchet':m==='unload'?'wet':m==='walk'?'tinder':m==='craft'?'hammer':m==='run'?'lantern':'current'
      ctx.drawImage(sampleFrame(actor,m,d,n,gear),90+n*cell,cell*i,cell,cell)
    }
  }
  return ctx.canvas.toDataURL()
}
export function frames(id:string){
  const a=startingActor(identity(id)!),initial=JSON.stringify(a)
  const issues:string[]=[]
  let count=0,minimum=Infinity,clipped=0,empty=0,still=0,badMount=0
  const motions={} as Record<Motion,number>
  const issue=(s:string)=>{if(issues.length<44)issues.push(s)}
  const read=paper(192,192)
  for(const motion of keys(actions)){
    motions[motion]=0
    for(const side of keys(sides))for(const outfit of keys(outfits)){
      const hashes=new Set<number>()
      for(let n=0;n<lengthOf(motion);n++){
        const card=sampleFrame(a,motion,side,n,outfit)
        const light=wicks.get(card)
        // The rescue pose frees both hands. A waist lantern stays mounted.
        if(outfit==='tinder'&&motion==='rescue'){
          check(!light?.torch,id+' rescue must free both hands')
        }else if(outfit==='tinder'||outfit==='lantern'){
          const p=outfit==='tinder'?light?.torch:light?.lamp
          if(!p||!(p.x>0&&p.x<192&&p.y>0&&p.y<192)){
            badMount++;issue([motion,side,outfit,n,'mount'].join('/'))
          }
        }
        read.clearRect(0,0,192,192)
        read.drawImage(card,0,0)
        const data=new Uint32Array(read.getImageData(0,0,192,192).data.buffer)
        let ink=0,edge=0,hash=0
        for(let i=0;i<data.length;i++){
          const v=data[i]
          if((v>>>24)>110){
            ink++
            if(i<192||i>=191*192||i%192===0||i%192===191)edge++
            hash=(Math.imul(hash,31)+v+i)|0
          }
        }
        hashes.add(hash)
        minimum=Math.min(minimum,ink)
        if(ink<1900){empty++;issue([motion,side,outfit,n,'empty'].join('/'))}
        if(edge>1){clipped++;issue([motion,side,outfit,n,'edge',edge].join('/'))}
        card.width=1
        count++;motions[motion]++
      }
      if(hashes.size<2){still++;issue([motion,side,outfit,'static'].join('/'))}
    }
  }
  check(JSON.stringify(a)===initial,id+' preview modified starting gear')
  const f={...a,facing:at(1,0)}
  check(phase(f,12,true).f===0&&phase(f,12,false).f===1,'reduced motion')
  check(phase({...f,moving:true,running:true},3,false).pose==='run','run')
  check(phase({...f,moving:true,carries:1},9,false).pose==='walk','loaded gait must be ordinary walk')
  check(phase({...f,gear:{mainHand:'spear'},contact:5},6,false).f===4,'strike contact')
  check(phase({...f,risen:5},7,false).f===3,'rising')
  check(phase({...f,down:true,rescueLeft:900},1,false).f===0,'fall')
  return {count,motions,minimum,clipped,empty,still,badMount,issues}
}

/** Exercise cue routing, including changes triggered by the previous and next gameplay frames. */
function routes(id:string){
  const emitted=new Set<Effect>()
  class Recorder extends Soundscape{
    override cue(k:Effect){emitted.add(k);return true}
  }
  const track=new Recorder({mute:false,music:0,fx:100})
  track.ctx=new OfflineAudioContext(1,1,24000) as unknown as AudioContext
  track.last=-1000
  const world=newWorld({size:'small',seed:'FOG-01',tutorial:false,soloActor:id},'solo-audio')
  const normal=project(world)
  const frame=(t:number):Frame=>({...normal,t,me:{...normal.me,pack:{...normal.me.pack}}})
  const trigger=(k:Effect,setup:(old:Frame,next:Frame)=>void,t=20)=>{
    const prev=frame(t-1),next=frame(t)
    setup(prev,next)
    emitted.clear();track.reset()
    track.transition(next,prev)
    check(emitted.has(k),id+' missing transition '+k)
    check(!emitted.has('reply'),id+' unexpected companion voice')
    emitted.clear()
    track.transition(next,next)
    check(emitted.size===0,id+' duplicate transition '+k)
    hits.add(k)
  }
  const hits=new Set<Effect>()
  const routes=['step','grass','stone','boards','wet','kit','strike','sweep','impact','blunt','shell','hurt',
    'chop','axe','needles','timber','mine','breakRock','hammer','dig','pluck','pickup','fill','unload'] as const
  for(const cue of routes)trigger(cue,(_,f)=>{
    f.actions=[{no:1,actor:id,at:f.t-1,instance:'fixture',clip:'idle',target:'',kind:'sound',cue,frame:0,...at(0,0)}]
    f.actionSeq=1
  })
  for(const cue of ['craft','repair','eat','wrap'] as const)trigger(cue,(_,f)=>{
    f.actors=[{...f.actors[0],instance:'test-loop',started:0,clip:cue==='wrap'?'heal':cue}]
  })
  trigger('land',(_,f)=>{
    f.actions=[{no:1,actor:id,at:f.t-12,instance:'fixture',clip:'fell',target:'tree',kind:'attempt',cue:'timber',frame:0,...at(0,0)}]
  })
  trigger('pack',(_,f)=>{f.me.pack.rev++})
  trigger('ignite',(_,f)=>{f.fuel=20})
  trigger('warning',(_,f)=>{f.me.warnedFor=f.t+60})
  trigger('dark',(_,f)=>{f.me.hit=f.t;f.me.harm='潮噬'})
  trigger('dusk',()=>{},C.seasons[0].day*HZ)
  trigger('phase',()=>{},DAY)
  trigger('chime',(_,f)=>{f.stations=[{key:'bell',kind:'chime',...at(1,0),ringUntil:f.t+1}]})
  for(const k of ['wounded','bell','windup'] as const)trigger(k,(p,f)=>{
    const b={...world.w.beasts[0],kind:k==='bell'?'bellBeast' as const:world.w.beasts[0].kind}
    p.threats=[b]
    f.threats=[{...b,hit:k==='wounded'?f.t:b.hit,wind:k==='wounded'?null:{at:f.t+5}} as typeof b]
  })
  trigger('message',(_,f)=>{f.chat=[{...normal.chat[0],no:20,kind:'good'}]})
  emitted.clear();track.tap()
  check(emitted.has('tap'),'tap')
  hits.add('tap')
  trigger('spark',(p,f)=>{p.fuel=f.fuel=10},17)
  check(cues.every(k=>hits.has(k)),id+' missing live effect route')
  return hits.size
}

// Only the first role's shared samples are embedded in the offline report.
function wave(clip:AudioBuffer,last:number){
  const rate=clip.sampleRate,n=Math.min(clip.length,last+1+Math.round(.06*rate))
  const raw=new ArrayBuffer(44+4*n),v=new DataView(raw)
  const code=(i:number,s:string)=>{for(let j=0;j<s.length;j++)v.setUint8(i+j,s.charCodeAt(j))}
  const short=(i:number,x:number)=>v.setUint16(i,x,true)
  const long=(i:number,x:number)=>v.setUint32(i,x,true)
  code(0,'RIFF');long(4,36+4*n);code(8,'WAVEfmt ');long(16,16)
  short(20,1);short(22,2);long(24,rate);long(28,4*rate);short(32,4);short(34,16)
  code(36,'data');long(40,4*n)
  for(let ch=0;ch<2;ch++){
    const samples=clip.getChannelData(ch)
    for(let i=0;i<n;i++)v.setInt16(44+4*i+2*ch,Math.round(samples[i]*32767),true)
  }
  const bytes=new Uint8Array(raw)
  let binary=''
  for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192))
  return btoa(binary)
}

/** Render each existing effect separately, using the real envelopes, filters and panning. */
export async function audio(id:string){
  const routed=routes(id),samples:Record<string,string>={}
  const rate=24000,rng=Math.random
  const metrics:Record<string,{peak:number;rms:number;duration:number}>={}
  let v=1
  try{
    Math.random=()=>{v=(Math.imul(1664525,v)+1013904223)>>>0;return v/4294967296}
    for(const k of cues){
      const ctx=new OfflineAudioContext(2,rate*2,rate)
      const sound=new Soundscape({mute:false,music:0,fx:100})
      sound.ctx=ctx as unknown as AudioContext
      sound.output=ctx.createGain();sound.output.connect(ctx.destination)
      sound.level.mute=true;check(!sound.cue(k),'muted '+k)
      sound.level.mute=false;sound.level.fx=0;check(!sound.cue(k),'zero gain '+k)
      sound.level.fx=100;sound.active=false;check(!sound.cue(k),'background '+k)
      sound.active=true;check(sound.cue(k)&&sound.lastEffect===k,'cue '+k)
      const clip=await ctx.startRendering()
      let peak=0,sum=0,last=0
      for(let j=0;j<2;j++){
        const arr=clip.getChannelData(j)
        for(let i=0;i<arr.length;i++){
          const u=Math.abs(arr[i])
          peak=Math.max(peak,u);sum+=u*u
          if(u>.00001)last=Math.max(last,i)
        }
      }
      const rms=Math.sqrt(sum/(2*clip.length))
      check(rms>.00001&&Number.isFinite(peak)&&peak<1&&last<clip.length-1,id+' invalid effect '+k+' '+peak+' '+rms)
      if(id===soloCast[0].id)samples[k]=wave(clip,last)
      metrics[k]={peak,rms,duration:last/rate}
    }
  }finally{Math.random=rng}
  return {routed,metrics,samples}
}
