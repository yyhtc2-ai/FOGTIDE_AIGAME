import {DAY,HZ,calendar,clamp,dist,lamp,type Frame} from '../../packages/contracts'

export type Level={mute:boolean;music:number;fx:number}
/** One licensed-for-project original instrumental, plus locally generated non-tonal foley.
 * No audio request goes over the network. A denied AudioContext must not block the game. */
export class Soundscape{
  ctx?:AudioContext
  output?:GainNode
  wave?:GainNode
  wind?:AudioBuffer
  song?:HTMLAudioElement
  active=true
  inside=false
  step=-1
  last=0
  private failed=false
  constructor(public level:Level){}
  unlock(){
    if(this.level.mute||this.failed)return
    try{
      if(!this.ctx){
        const c=this.ctx=new AudioContext({latencyHint:'interactive'})
        const gain=this.output=c.createGain()
        gain.connect(c.destination)
        const buffer=this.wind=c.createBuffer(1,c.sampleRate*5,c.sampleRate)
        const src=buffer.getChannelData(0)
        for(let i=0;i<src.length;i++)src[i]=Math.random()*2-1
        const filter=c.createBiquadFilter()
        filter.type='lowpass';filter.frequency.value=330;filter.Q.value=.12
        const sound=c.createBufferSource()
        sound.buffer=buffer;sound.loop=true
        const swell=this.wave=c.createGain()
        swell.gain.value=.01;sound.connect(filter);filter.connect(swell);swell.connect(gain)
        sound.start()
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
    if(!on){this.song?.pause();this.ctx?.suspend().catch(()=>{})}
    else this.unlock()
    this.refresh()
  }
  refresh(){
    const a=this.song
    if(a){
      const at=a.currentTime,tail=isFinite(a.duration)?a.duration-at:20
      const fade=clamp(Math.min((at+.08)/1.5,tail/5.3),0,1)
      a.muted=this.level.mute||!this.active
      a.volume=clamp(this.level.music/100*(this.inside?.39:.66)*fade,0,1)
    }
    if(this.ctx&&this.output){
      const v=this.active&&!this.level.mute?this.level.fx/100:0
      if(Math.abs(this.output.gain.value-v)>.001)this.output.gain.setTargetAtTime(v,this.ctx.currentTime,.028)
    }
  }
  private grain(freq:number,strength:number,length:number,q=1,delay=0,slow=false,end?:number,pan=0){
    if(!this.ctx||!this.wind||!this.output||this.level.mute||!this.active||!this.level.fx)return
    const c=this.ctx,t=c.currentTime+delay,env=c.createGain(),b=c.createBiquadFilter(),s=c.createBufferSource()
    s.buffer=this.wind
    b.type='bandpass';b.Q.value=q;b.frequency.setValueAtTime(freq,t)
    if(end)b.frequency.exponentialRampToValueAtTime(end,t+length)
    env.gain.setValueAtTime(.00003,t)
    env.gain.exponentialRampToValueAtTime(strength,t+Math.min(length*.46,slow?.18:.009))
    env.gain.exponentialRampToValueAtTime(.00002,t+length)
    s.connect(b);b.connect(env)
    if(pan&&c.createStereoPanner){const p=c.createStereoPanner();p.pan.value=pan;env.connect(p);p.connect(this.output)}else env.connect(this.output)
    s.start(t,Math.random()*2.6);s.stop(t+length+.005)
    s.onended=()=>{s.disconnect();b.disconnect();env.disconnect()}
  }
  tap(soft=false){
    if(soft&&performance.now()-this.last<100)return
    this.last=performance.now()
    this.grain(soft?1840:920,soft?.064:.2,.077,2.7)
    if(!soft)this.grain(1940,.087,.103,1.55,.028)
  }
  tick(time:number,f?:Frame){
    this.inside=!!f
    this.refresh()
    if(!this.ctx||!this.wave||this.level.mute)return
    const v=(f?.paused?.009:.055)*(1+.5*Math.sin(time/1900)+.25*Math.sin(time/630))
    this.wave.gain.setTargetAtTime(v,this.ctx.currentTime,.28)
  }
  transition(f:Frame,old?:Frame){
    if(!old||!this.active||!this.ctx||f.t<=old.t||this.level.mute)return
    const h=f.me,t=f.t
    if(h.warnedFor!==null&&old.me.warnedFor!==h.warnedFor){
      this.grain(440,.75,.44,.98,0,true,1460,-.82)
      this.grain(1330,.7,.51,.8,.24,true,220,.82)
    }
    if(calendar(t).phase==='暮光'&&calendar(old.t).phase==='白昼'){
      this.grain(624,.84,.94,28);this.grain(1430,.43,.81,35,.01)
    }
    if(h.contact!==old.me.contact&&h.impact){this.grain(246,.76,.16);this.grain(1720,.24,.1)}
    if(h.hit!==old.me.hit&&h.harm==='潮噬')this.grain(366,1,.22,.92,0,false,72)
    if(h.moving&&Math.floor((h.stride||0)*2)!==Math.floor((old.me.stride||0)*2)){
      this.grain(h.wet?930:610,.149,.07,1.8,0,false,180)
      this.grain(1720,.055,.17,.93,.04)
      this.step=t
    }
    if(h.dashLeft&&!old.me.dashLeft)this.grain(1800,.27,.32,1.7,0,true,340)
    if(h.action?.kind==='strike'&&old.me.action?.kind!=='strike')this.grain(2240,.21,.21,1.4,0,true,270)
    if(h.action?.kind==='harvest'&&h.action.item==='bundle'&&(t-h.action.start)%20===10){
      this.grain(510,.71,.32,7);this.grain(2020,.31,.14,2)
    }
    if(h.hp<old.me.hp){this.grain(180,.9,.39,3);this.grain(1200,.23,.22,.6)}
    if(f.chat.at(-1)?.no!==old.chat.at(-1)?.no){this.tap(true);if(f.chat.at(-1)?.kind==='npc')this.grain(830,.21,.093,3,.088)}
    if(h.pack.rev!==old.me.pack.rev){this.grain(907,.22,.31,1.8);this.grain(260,.24,.18,2.7,.11)}
    if(!old.fuel&&f.fuel){this.grain(370,.37,.98,1.5,0,true,890);this.grain(2200,.14,.57,1.8,.13,true)}
    if(f.fuel&&dist(h,lamp)<6&&Math.random()<.16)this.grain(1540+Math.random()*850,.049,.115,1.3)
    if(f.stations.some(q=>q.kind==='chime'&&q.ringUntil&&q.ringUntil>f.t&&(old.stations.find(p=>p.key===q.key)?.ringUntil??0)<q.ringUntil))this.grain(2350,.29,.48,19)
    for(const b of f.threats){
      const prev=old.threats.find(q=>q.key===b.key)
      if(!prev)continue
      if(b.hit>prev.hit){this.grain(990,.38,.19);this.grain(290,.54,.25)}
      if(b.wind&&!prev.wind){
        const long=b.kind==='bellBeast'
        for(let i=0;i<(long?3:1);i++)this.grain(long?150:418,.63,.48,3.6,i*.31,true,130)
      }
    }
    if(calendar(f.t).phase!==calendar(old.t).phase)this.grain(670,.14,1.57,.5,0,true,180)
  }
}
