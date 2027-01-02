import {Soundscape} from '../../apps/view/sounds'

// The playable clips have one fixed noise realization. Independently check whether the peak
// ranking in the LUX07 sheet is representative at the preview rate and at 48 kHz.
export async function levels(){
  const original=Math.random,report=[]
  try{
    for(const rate of [24000,48000]){
      const pairs=[]
      for(let seed=1;seed<=32;seed++){
        let state=seed
        Math.random=()=>{state=(Math.imul(1664525,state)+1013904223)>>>0;return state/4294967296}
        const wind=new AudioBuffer({numberOfChannels:1,length:rate*5,sampleRate:rate})
        const data=wind.getChannelData(0)
        for(let j=0;j<data.length;j++)data[j]=Math.random()*2-1
        const peak=async key=>{
          const ctx=new OfflineAudioContext(2,rate,rate)
          const sound=new Soundscape({mute:false,fx:100,music:0})
          sound.ctx=ctx
          sound.wind=wind
          sound.output=ctx.createGain()
          sound.output.connect(ctx.destination)
          if(!sound.cue(key))throw Error('No cue for '+key)
          const rendered=await ctx.startRendering()
          let value=0
          for(let i=0;i<2;i++){
            const ch=rendered.getChannelData(i)
            for(let j=0;j<ch.length;j++)value=Math.max(value,Math.abs(ch[j]))
          }
          if(!(value>0&&Number.isFinite(value)))throw Error('Invalid amplitude for '+key)
          return value
        }
        const warning=await peak('warning'),impact=await peak('impact')
        pairs.push(20*Math.log10(warning/impact))
      }
      const sorted=[...pairs].sort((a,b)=>a-b)
      report.push({rate,pairs,high:pairs.filter(v=>v>0).length,median:(sorted[15]+sorted[16])/2})
    }
    return report
  }finally{Math.random=original}
}
