import {clip,waveform,dbfs} from '../keeper-review/player'
import {db,$,$$,ico,button,notify,clamp} from '../keeper-review/base'
export {clip,waveform,dbfs}
export const rate=24000
export const raw=(key,step=0)=>({key,step})
export function recipe(item){return {key:item.id,step:0,rate:item.rate,gain:item.gain,length:item.length,offset:0}}
export function duration(e){
  return Math.min(e.length||Infinity,(clip(e.key).duration-(e.offset||0))/(e.rate||1))
}
export function lengthFor(es,min=0){
  return Math.max(min,...es.map(e=>e.step/db.hz+duration(e)))
}
export function render(es,length=lengthFor(es)){
  const n=Math.max(1,Math.ceil(length*rate)),channels=[new Float32Array(n),new Float32Array(n)]
  for(const e of es){
    const s=clip(e.key),speed=e.rate||1,volume=e.gain??1
    const start=Math.round(e.step/db.hz*rate),skip=Math.round((e.offset||0)*s.rate)
    const frames=Math.min(Math.round(duration(e)*rate),n-start)
    const cropped=frames*speed+skip<s.n-1,blend=Math.round(.013*rate)
    for(let i=0;i<frames;i++){
      const p=skip+i*speed,j=Math.floor(p),f=p-j
      if(j>=s.n)break
      const a=volume*(skip?Math.min(1,i/66):1)*(cropped?Math.min(1,(frames-1-i)/blend):1)
      for(let z=0;z<2;z++){
        const ch=s.channels[z],v=ch[j],b=ch[j+1]??0
        channels[z][i+start]+=(v+(b-v)*f)*a
      }
    }
  }
  let peak=0,last=0
  for(const arr of channels)for(let i=0;i<n;i++){
    const a=Math.abs(arr[i])
    if(a>peak)peak=a
    if(a>.00001&&i>last)last=i
  }
  return {n,rate,duration:n/rate,channels,peak,last:last/rate}
}
export function soundPair(item){
  const original=render([raw(item.id)])
  const proposed=render([recipe(item)])
  return {original,proposed}
}
let ctx,output,muted=false,gain=.85,playing=null
const nodes=new Set()
const time=()=>ctx?ctx.currentTime:performance.now()/1000
export function unlock(){
  try{
    if(!ctx){
      ctx=new AudioContext({latencyHint:'interactive'})
      output=ctx.createGain()
      output.gain.value=muted?0:gain
      output.connect(ctx.destination)
    }
    if(ctx.state==='suspended')ctx.resume().catch(()=>notify('请允许浏览器播放声音。'))
    return true
  }catch{notify('无法启动音频，仍可预览动作。');return false}
}
export function silenced(){
  return muted||gain===0
}
export function setLevel(){
  const value=muted?0:gain
  if(output){
    const p=output.gain
    if(!nodes.size){p.cancelScheduledValues(0);p.value=value}
    else{
      const now=time(),v=p.value
      p.cancelScheduledValues(now);p.setValueAtTime(v,now);p.linearRampToValueAtTime(value,now+.008)
    }
  }
  for(const el of $$('.volControl')){
    const b=$('button',el),r=$('input',el)
    b.title=silenced()?'恢复声音':'静音'
    b.setAttribute('aria-label',b.title)
    b.innerHTML=ico(silenced()?'mute':'volume')
    r.value=String(Math.round(value*100));r.style.setProperty('--gain',r.value+'%')
    r.title='音量 '+r.value+'%'
  }
}
export const volume=()=>`<div class="volControl">${button('mute','volume','静音')}<input type="range" min="0" max="100" aria-label="音量" value="85"></div>`
export function bindVolume(){
  setLevel()
  $('#mute').onclick=()=>{
    if(!gain){gain=.85;muted=false}else muted=!muted
    setLevel()
  }
  $('.volControl input').oninput=e=>{gain=Number(e.target.value)/100;muted=false;setLevel()}
}
function source(mix,when,from,speed){
  if(!ctx||from>=mix.duration||!mix.peak)return
  if(!mix.buffer){
    mix.buffer=ctx.createBuffer(2,mix.n,mix.rate)
    mix.channels.forEach((c,i)=>mix.buffer.copyToChannel(c,i))
  }
  const b=ctx.createBufferSource()
  b.buffer=mix.buffer
  b.playbackRate.value=speed
  b.connect(output)
  nodes.add(b)
  b.onended=()=>{nodes.delete(b);b.disconnect()}
  b.start(when,from)
  return b
}
export function halt(){
  const prev=playing
  playing=null
  if(prev)cancelAnimationFrame(prev.id)
  for(const v of nodes){
    try{v.stop()}catch{}
    v.disconnect()
  }
  nodes.clear()
  prev?.off?.()
}
export function play(mix,from,speed,update,off,complete){
  halt()
  const enabled=unlock()
  const now=time()+(enabled?.02:0)
  const owner=playing={off}
  if(enabled)source(mix,now,from,speed)
  const frame=()=>{
    if(owner!==playing)return
    const t=from+Math.max(0,time()-now)*speed
    update?.(Math.min(mix.duration,t))
    if(t>=mix.duration){halt();complete?.()}
    else owner.id=requestAnimationFrame(frame)
  }
  owner.id=requestAnimationFrame(frame)
}
export function listen(events,b){
  const was=b?.classList.contains('listening')
  halt()
  if(was)return
  b?.classList.add('listening')
  play(render(events),0,1,null,()=>b?.classList.remove('listening'))
}
const singles=new Map()
export function hitSound(event){
  if(silenced()||!ctx)return
  const k=JSON.stringify({...event,step:0})
  if(!singles.has(k))singles.set(k,render([{...event,step:0}]))
  source(singles.get(k),time(),0,1)
}
