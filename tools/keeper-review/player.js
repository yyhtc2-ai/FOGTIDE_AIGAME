import {db,$,$$,clamp,notify,ico,button} from './base'
export const hz=db.hz, metrics=db.audio.metrics
const pcm=new Map()
export function clip(id){
  if(!pcm.has(id)){
    const raw=Uint8Array.from(atob(db.audio.samples[id]),s=>s.charCodeAt(0))
    const v=new DataView(raw.buffer),rate=v.getUint32(24,true),n=v.getUint32(40,true)/4
    const channels=[new Float32Array(n),new Float32Array(n)]
    for(let j=0;j<n;j++)for(let i=0;i<2;i++)channels[i][j]=v.getInt16(44+j*4+i*2,true)/32768
    pcm.set(id,{rate,n,channels,duration:n/rate})
  }
  return pcm.get(id)
}
export const dbfs=n=>20*Math.log10(Math.max(n,.000001))
let ctx,bus,active=[],serial=0,callback=0,onStop
let vol=.8,muted=false
function connect(){
  if(!ctx){
    ctx=new AudioContext({latencyHint:'interactive'})
    bus=ctx.createGain()
    bus.connect(ctx.destination)
    volumeChange()
  }
  if(ctx.state==='suspended')ctx.resume().catch(()=>notify('浏览器未允许声音，请再点一次播放。'))
  return ctx
}
export function halt(){
  serial++
  cancelAnimationFrame(callback)
  for(const src of active){
    try{src.stop()}catch{}
    src.disconnect()
  }
  active=[]
  const fn=onStop
  onStop=null
  fn?.()
}
// The Web Audio clock controls both the rig frame and every scheduled sample, including seeks into a tail.
export function play(events,duration,from,speed,update,done,cleanup){
  halt()
  const token=serial
  onStop=cleanup
  const buffers=events.map(({key,step})=>({s:clip(key),at:step/hz}))
  let c
  try{if(buffers.length)c=connect()}catch{notify('当前浏览器无法播放声音，仍可查看动作和波形。')}
  const clock=()=>c?c.currentTime:performance.now()/1000
  const start=clock()+(c ? .024 : 0)
  for(const {s,at} of buffers){
    if(!c||from-at>=s.duration)continue
    if(!s.buffer){
      s.buffer=c.createBuffer(2,s.n,s.rate)
      s.channels.forEach((channel,j)=>s.buffer.copyToChannel(channel,j))
    }
    const src=c.createBufferSource()
    src.buffer=s.buffer
    src.playbackRate.value=speed
    src.connect(bus)
    src.start(start+Math.max(0,at-from)/speed,Math.max(0,from-at))
    active.push(src)
  }
  const tick=()=>{
    if(token!==serial)return
    const t=from+Math.max(0,clock()-start)*speed
    update(Math.min(duration,t))
    if(t>=duration){halt();done?.()}
    else callback=requestAnimationFrame(tick)
  }
  callback=requestAnimationFrame(tick)
}
function volumeChange(){
  if(bus){
    const gain=bus.gain,target=muted?0:vol
    // A disconnected Web Audio graph can defer automation. Initialize gain before the very first sample.
    if(!active.length){gain.cancelScheduledValues(0);gain.value=target}
    else{
      const now=ctx.currentTime,value=gain.value
      gain.cancelScheduledValues(now)
      gain.setValueAtTime(value,now)
      gain.linearRampToValueAtTime(target,now+.009)
    }
  }
  for(const slider of $$('.volControl')){
    const b=$('button',slider)
    b.innerHTML=ico(muted||!vol?'mute':'volume')
    b.title=muted||!vol?'恢复声音':'静音'
    b.setAttribute('aria-label',b.title)
    const range=$('input',slider)
    range.value=muted?0:Math.round(vol*100)
    range.style.setProperty('--gain',range.value+'%')
    range.title='音量 '+range.value+'%'
  }
}
export const volume=()=>`<div class="volControl">${button('mute','volume','静音')}<input type="range" aria-label="音量" min="0" max="100" value="80"></div>`
export function bindVolume(){
  volumeChange()
  $('#mute').onclick=()=>{
    if(!vol){vol=.8;muted=false}else muted=!muted
    volumeChange()
  }
  $('.volControl input').oninput=e=>{vol=e.target.value/100;muted=false;volumeChange()}
}
// Display the extrema of all samples in each pixel without throwing away short transients.
export function waveform(g,s,x,y,w,h,color,scale,channel=0,spacing=1){
  const a=s.channels[channel],n=Math.max(1,Math.ceil(w/spacing))
  g.fillStyle=color
  for(let j=0;j<n;j++){
    let low=0,high=0
    const end=Math.min(s.n,Math.ceil((j+1)*s.n/n))
    for(let k=Math.floor(j*s.n/n);k<end;k++){low=Math.min(low,a[k]);high=Math.max(high,a[k])}
    const top=y-clamp(high/scale,0,1)*h/2
    const bottom=y-clamp(low/scale,-1,0)*h/2
    g.fillRect(x+w*j/n,top,Math.max(1,w/n-(spacing>1?1:0)),Math.max(.55,bottom-top))
  }
}
export function audition(key,el){
  const stop=el.classList.contains('listening')
  halt()
  if(stop)return
  const html=el.innerHTML
  el.classList.add('listening')
  el.setAttribute('aria-pressed','true')
  $('svg',el).outerHTML=ico('stop',15)
  play([{key,step:0}],clip(key).duration,0,1,()=>{},null,()=>{
    el.classList.remove('listening')
    el.setAttribute('aria-pressed','false')
    el.innerHTML=html
  })
}
