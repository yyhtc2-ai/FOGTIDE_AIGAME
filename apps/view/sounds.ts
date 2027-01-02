import {renderCue,sampleRate,voiceRate,type Effect} from './foley'
import {basis} from '../../packages/contracts/interaction'
import {HZ,calendar,clamp,dist,lamp,type Frame,type Position} from '../../packages/contracts'

export type Level={mute:boolean;music:number;fx:number}
type Voice={source:AudioBufferSourceNode;gain:GainNode;pan:StereoPannerNode;owner?:string;loop:boolean}
type Options={level?:number;pan?:number;delay?:number;owner?:string;loop?:boolean}
/** The optional score is independent of the action bank. No network or microphone access. */
export class Soundscape{
  ctx?:AudioContext
  output?:GainNode
  wave?:GainNode
  private buffers=new Map<Effect,AudioBuffer>()
  private voices=new Set<Voice>()
  private delivered=-1
  private lastTick=-1
  private stream=''
  get loopCount(){return Array.from(this.voices).filter(a=>a.loop).length}
  song?:HTMLAudioElement
  active=true
  inside=false
  step=-1
  last=0
  private failed=false
  private gainTarget=-1
  lastEffect?:Effect
  constructor(public level:Level){}
  unlock(){
    if(this.level.mute||this.failed)return
    try{
      if(!this.ctx){
        const c=this.ctx=new AudioContext({latencyHint:'interactive'})
        const gain=this.output=c.createGain()
        const limit=c.createDynamicsCompressor()
        limit.threshold.value=-7;limit.ratio.value=6;limit.attack.value=.003;limit.release.value=.12
        gain.connect(limit);limit.connect(c.destination)
        // A low, seamless offshore wash. No files or shared noise buffer for effects.
        const sea=c.createBuffer(1,c.sampleRate*8,c.sampleRate),data=sea.getChannelData(0)
        let brown=0,soft=0
        for(let i=0;i<data.length;i++){
          brown=.96*brown+.12*(Math.random()-.5);soft+=.016*(brown-soft)
          data[i]=(brown-soft)*Math.min(1,i/6000,(data.length-1-i)/6000)
        }
        const sound=c.createBufferSource(),swell=this.wave=c.createGain()
        sound.buffer=sea;sound.loop=true;swell.gain.value=.01
        sound.connect(swell);swell.connect(gain);sound.start()
        const song=this.song=new Audio('between-tides.ogg')
        song.loop=true;song.preload='auto'
        this.refresh()
      }
      const ctx=this.ctx
      if(this.active&&ctx.state==='suspended')ctx.resume().catch(()=>{})
      if(this.song?.paused&&this.active&&this.level.music>0)this.song.play().catch(()=>{})
    }catch{this.failed=true}
  }
  focus(on:boolean){
    this.active=on
    if(!on){this.silence();this.song?.pause();this.ctx?.suspend().catch(()=>{})}
    else this.unlock()
    this.refresh()
  }
  refresh(){
    if(this.level.mute||!this.level.fx||!this.active)this.silence()
    const a=this.song
    if(a){
      const at=a.currentTime,tail=isFinite(a.duration)?a.duration-at:20
      const fade=clamp(Math.min((at+.08)/1.5,tail/5.3),0,1)
      a.muted=this.level.mute||!this.active
      a.volume=clamp(this.level.music/100*(this.inside?.39:.66)*fade,0,1)
    }
    if(this.ctx&&this.output){
      const v=this.active&&!this.level.mute?this.level.fx/100:0
      // Read the last scheduled target. AudioParam.value can still be the pre-mute
      // value when two UI changes arrive in one audio quantum.
      if(v!==this.gainTarget){
        this.gainTarget=v
        const t=this.ctx.currentTime
        this.output.gain.cancelScheduledValues(t)
        this.output.gain.setTargetAtTime(v,t,.028)
      }
    }
  }
  private stop(v:Voice){
    const t=v.gain.context.currentTime
    v.gain.gain.cancelScheduledValues(t)
    v.gain.gain.setTargetAtTime(0,t,.004)
    try{v.source.stop(t+.02)}catch{}
    this.voices.delete(v)
  }
  silence(){
    for(const v of this.voices)this.stop(v)
  }
  reset(){
    this.silence()
    this.delivered=this.lastTick=-1;this.stream=''
    this.lastEffect=undefined
  }
  cue(key:Effect,variation=0,options:Options={}){
    const c=this.ctx,output=this.output
    if(!c||!output||this.level.mute||!this.active||!this.level.fx)return false
    if(options.loop&&Array.from(this.voices).some(v=>v.loop&&v.owner===options.owner))return false
    if(this.voices.size>48){
      const first=Array.from(this.voices).find(v=>!v.loop)
      if(first)this.stop(first)
    }
    let buffer=this.buffers.get(key)
    if(!buffer||buffer.sampleRate!==sampleRate){
      const data=renderCue(key)
      buffer=c.createBuffer(1,data.length,sampleRate)
      buffer.getChannelData(0).set(data)
      this.buffers.set(key,buffer)
    }
    const source=c.createBufferSource(),gain=c.createGain()
    source.buffer=buffer;source.loop=!!options.loop
    source.playbackRate.value=voiceRate(key,variation)
    gain.gain.value=clamp(options.level??1,0,1)
    const pan=c.createStereoPanner()
    pan.pan.value=clamp(options.pan??0,-1,1)
    source.connect(gain);gain.connect(pan);pan.connect(output)
    const voice={source,gain,pan,owner:options.owner,loop:source.loop}
    this.voices.add(voice)
    source.onended=()=>{this.voices.delete(voice);source.disconnect();gain.disconnect();pan.disconnect()}
    source.start(c.currentTime+(options.delay??0))
    this.lastEffect=key
    return true
  }
  tap(soft=false){
    if(soft&&performance.now()-this.last<100)return
    this.last=performance.now()
    this.cue(soft?'message':'tap')
  }
  tick(time:number,f?:Frame){
    this.inside=!!f
    this.refresh()
    if(!this.ctx||!this.wave||this.level.mute)return
    const v=(f?.paused?.009:.055)*(1+.5*Math.sin(time/1900)+.25*Math.sin(time/630))
    this.wave.gain.setTargetAtTime(v,this.ctx.currentTime,.28)
  }
  transition(f:Frame,old?:Frame,angle=basis(0)){
    const panAt=(p:Position)=>clamp(angle.screen(p.x-f.me.x,p.z-f.me.z).x/10,-1,1)
    if(!old||this.stream!==f.session||f.t<this.lastTick){
      this.reset();this.stream=f.session
      if(!old||old.session!==f.session){this.delivered=f.actionSeq;this.lastTick=f.t;return}
    }
    if(f.paused||f.diedAt!==null){this.silence();this.delivered=f.actionSeq;this.lastTick=f.t;return}
    if(!this.active||!this.ctx||this.level.mute||!this.level.fx){this.delivered=f.actionSeq;return}
    if(f.t<=old.t&&!old.paused)return
    const live=new Set(f.actors.map(a=>a.instance).filter(Boolean))
    for(const v of this.voices)if(v.loop&&v.owner&&!live.has(v.owner))this.stop(v)
    for(const a of f.actors){
      if(!a.instance||!a.clip||a.started===undefined||!live.has(a.instance))continue
      const cue=a.clip==='craft'?'craft':a.clip==='eat'||a.clip==='meal'?'eat':
        a.clip==='rescue'||a.clip==='heal'?'wrap':a.clip==='repair'?'repair':undefined
      const loop=Array.from(this.voices).find(v=>v.owner===a.instance&&v.loop)
      if(loop)loop.pan.pan.value=panAt(a)
      else if(cue)this.cue(cue,0,{owner:a.instance,loop:true,level:a.id===f.me.id?1:.33,pan:panAt(a)})
    }
    if(f.t<=old.t||f.t===this.lastTick)return
    this.lastTick=f.t
    const h=f.me,t=f.t
    if(h.warnedFor!==null&&old.me.warnedFor!==h.warnedFor){
      this.cue('warning')
    }
    if(calendar(t).phase==='暮光'&&calendar(old.t).phase==='白昼'){
      this.cue('dusk')
    }
    const batch=f.actions.filter(e=>e.no>Math.max(old.actionSeq,this.delivered))
    this.delivered=Math.max(this.delivered,f.actionSeq)
    const committed=batch.some(e=>e.actor===h.id&&e.kind==='attempt'&&(!!e.cue||e.result==='完成'))
    const canceled=new Set(batch.filter(e=>e.kind==='exit'&&e.result!=='完成'&&e.result!=='命中'&&e.result!=='落空').map(e=>e.instance))
    for(const v of this.voices)if(v.owner&&canceled.has(v.owner))this.stop(v)
    for(const event of batch){
      if(!event.cue||event.loop||canceled.has(event.instance)&&event.cue!=='mine')continue
      const d=dist(h,event)
      if(d>10&&event.actor!==h.id)continue
      const level=(event.level??1)*(event.actor===h.id?1:Math.max(.06,.6-d*.056))
      const delay=(event.at-batch[0].at)*Math.min(1/HZ,.25/Math.max(1,t-old.t))
      this.cue(event.cue,event.variant??0,{owner:event.instance,level,pan:panAt(event),delay})
    }
    for(const e of f.actions){
      if(e.cue==='timber'&&old.t<=e.at+11&&e.at+11<t)this.cue('land',0,{pan:panAt(e),level:e.actor===h.id?1:.45})
    }
    if(h.hit!==old.me.hit&&h.harm==='潮噬')this.cue('dark')
    if(f.chat.at(-1)?.no!==old.chat.at(-1)?.no){if(!committed)this.tap(true);if(f.chat.at(-1)?.kind==='npc')this.cue('reply')}
    if(!committed&&h.pack.rev!==old.me.pack.rev)this.cue('pack')
    if(!old.fuel&&f.fuel){this.cue('ignite')}
    if(old.fuel&&f.fuel&&dist(h,lamp)<6&&Math.floor(old.t/17)!==Math.floor(t/17))this.cue('spark',Math.floor(t/17))
    if(f.stations.some(q=>q.kind==='chime'&&q.ringUntil&&q.ringUntil>f.t&&(old.stations.find(p=>p.key===q.key)?.ringUntil??0)<q.ringUntil))this.cue('chime')
    for(const b of f.threats){
      const prev=old.threats.find(q=>q.key===b.key)
      if(!prev)continue
      if(b.hit>prev.hit){this.cue('wounded')}
      if(b.wind&&!prev.wind){
        this.cue(b.kind==='bellBeast'?'bell':'windup')
      }
    }
    if(calendar(f.t).phase!==calendar(old.t).phase)this.cue('phase')
  }
}
