import {draw,art,size} from './stage'
import {renderCue,voiceRate,sampleRate} from '../../apps/view/foley'

const $=id=>document.getElementById(id)
const data=JSON.parse($('data').textContent)
const {cues,hz}=data
const cast=[{base:data.base,actor:data.actor,clips:data.clips},...data.others||[]]
let clips=data.clips
const glyph={
  frame:'M4 4h16v16H4Z M8 4v16M16 4v16M4 9h4m8 0h4M4 15h4m8 0h4',
  rows:'M4 6h1m4 0h11M4 12h1m4 0h11M4 18h1m4 0h11',
  wave:'M3 10v4M7 6v12M12 2v20M17 6v12M21 10v4',
  export:'M12 3v12m-5-5 5 5 5-5 M4 15v5h16v-5',
  search:'M17 10.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0ZM15.5 15.5 21 21',
  west:'M20 12H4m7-7-7 7 7 7',east:'M4 12h16m-7-7 7 7-7 7',
  expand:'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6',shrink:'M9 3v6H3m12-6v6h6m-6 12v-6h6M9 21v-6H3',
  prev:'M6 5v14m13-13L9 12l10 6Z',next:'M18 5v14M5 6l10 6-10 6Z',
  repeat:'M20 10V8a2 2 0 0 0-2-2H4m4-4L4 6l4 4M4 14v2a2 2 0 0 0 2 2h14m-4-4 4 4-4 4',
  play:'M6 3.5v17L20 12Z',pause:'M6 4h4v16H6Zm8 0h4v16h-4Z',
  sound:'M3 9h4l5-5v16l-5-5H3ZM16 8q4 4 0 8M19 5q7 7 0 14',
  mute:'M3 9h4l5-5v16l-5-5H3ZM16 9l6 6m0-6-6 6',check:'M4 12l5 5L20 6',
  edit:'M3 21l5-1L21 7l-4-4L4 16ZM14 6l4 4',pin:'M8 4h8l-1 7 3 4H6l3-4Zm4 11v6'
}
const ico=(name,n=16)=>`<svg width="${n}" height="${n}" viewBox="0 0 24 24" aria-hidden="true" fill="${['play','pause'].includes(name)?'currentColor':'none'}" stroke="currentColor" stroke-linejoin="round" stroke-linecap="round" stroke-width="1.8"><path d="${glyph[name]}"/></svg>`
for(const i of document.querySelectorAll('i[data-icon]'))i.innerHTML=ico(i.dataset.icon)
const unique=xs=>[...new Set(xs)]
const bank=Object.entries(cues).map(([id,name],i)=>({
  id,name,group:i<6?'移动':i<20?'作业':i<23||i===29?'日常':i<29||i>=37&&i<40?'战斗':i<37?'环境':'界面',
  pcm:renderCue(id)
}))
const tables={motion:clips,sound:bank}
const scenes=new Map(clips.map(c=>[c.id,c]))
const fx=new Map(bank.map(c=>[c.id,c]))
const groups=[['chop','break','stump','sow'],['mine','salvage'],['bucket','pot'],['craft','craftStop','repair'],
 ['idle','walk','run','cross'],['spear','hammer','miss','blocked'],['hurt','down','rise'],['eat','meal','eatStop'],
 ['heal','rescue'],['drop','store','rack','unload'],['torch','lantern','fire']]
const prefer=matchMedia('(prefers-reduced-motion: reduce)')
let kit,tab='motion',selected,group='',time=0,duration=1,rate=hz,side=1,mix,peaks,marks=[],peak=0
let playing=false,pristine=true,speed=1,repeat=false,muted=false,token=0,handle=0,anchor=0,origin=0
let context,bus,player,sourceButton,timer=0
const last={motion:'chop',sound:'chop'}
const recordName=cast.length>1?'fogtide.cast.motion.v1':'fogtide.keeper.motion.v3'
const noteKey=(tab,id,base=data.base)=>(tab==='motion'&&cast.length>1?base+':':'')+tab+':'+id
let notes={},persist=true
try{notes=JSON.parse(localStorage.getItem(recordName))||{}}catch{persist=false}
const alertUser=s=>{clearTimeout(timer);$('toast').textContent=s;timer=setTimeout(()=>$('toast').textContent='',2450)}
const current=()=>noteKey(tab,selected.id)
const asTime=x=>x.toFixed(2)+' s'
const point=()=>Math.min(selected.frames.length-1,Math.floor(time*hz+1e-6))
const on=(el,flag)=>{el.classList.toggle('on',flag);el.setAttribute('aria-pressed',String(flag))}
function choices(){
  const q=$('query').value.trim().toLowerCase()
  return tables[tab].filter(c=>(!group||c.group===group)&&(!q||[c.name,c.prop,c.group,c.id].join(' ').toLowerCase().includes(q)))
}
function updateProgress(){
  const count=tables[tab].filter(c=>notes[noteKey(tab,c.id)]?.vote).length
  $('progress').textContent='已评 '+count+' / '+tables[tab].length
  for(const row of $('list').querySelectorAll('.row')){
    const v=notes[noteKey(tab,row.dataset.id)]?.vote
    const mark=row.querySelector('em')
    mark.textContent=v==='通过'?'✓':v?'!':''
    mark.className=v==='通过'?'ok':''
    mark.hidden=!v
    row.title=v||'待评审'
  }
}
function list(reveal=false){
  $('reset').hidden=!$('query').value
  const all=tables[tab],shown=choices(),bucket=unique(all.map(c=>c.group))
  $('filters').innerHTML=['',...bucket].map(k=>`<button data-group="${k}">${k||'全部'}</button>`).join('')
  for(const b of $('filters').children)on(b,b.dataset.group===group)
  $('list').innerHTML=bucket.map(k=>{
    const cs=shown.filter(c=>c.group===k)
    if(!cs.length)return ''
    const rows=cs.map(c=>`<button class="row${selected===c?' on':''}" data-id="${c.id}" aria-current="${selected===c}"><small>${String(all.indexOf(c)+1).padStart(2,'0')}</small><b>${c.name}</b><span class="len">${c.frames?((c.frames.length-1)/hz).toFixed(2)+' s':Math.round(c.pcm.length/sampleRate*1000)+' ms'}</span><em></em></button>`).join('')
    return `<div class="groupName">${k}<span>${cs.length}</span></div>`+rows
  }).join('')||'<div class="empty">没有匹配项，请换个关键词</div>'
  updateProgress()
  if(reveal){
    const item=$('list').querySelector('.row.on')
    if(!item)return
    const parent=$('list'),a=parent.getBoundingClientRect(),b=item.getBoundingClientRect()
    if(innerWidth<=760)parent.scrollLeft+=b.left<a.left?b.left-a.left:b.right>a.right?b.right-a.right:0
    else parent.scrollTop+=b.top<a.top?b.top-a.top-40:b.bottom>a.bottom?b.bottom-a.bottom+4:0
  }
}
// Captured transitions come from the game's Soundscape, including loop ownership and cancellations.
function soundtrack(clip){
  const out=new Float32Array(Math.ceil(duration*sampleRate))
  for(const s of clip.sounds){
    const buffer=fx.get(s.cue).pcm,first=Math.round(s.tick/hz*sampleRate)
    const end=Math.min(out.length,Math.round((s.end??clip.frames.length)/hz*sampleRate))
    const step=voiceRate(s.cue,s.variant)
    for(let i=first;i<end;i++){
      const p=(i-first)*step
      if(!s.loop&&p>=buffer.length)break
      const k=Math.floor(p)%buffer.length,r=p%1
      const val=buffer[k]*(1-r)+(buffer[k+1]||0)*r
      const fade=s.loop?Math.min(1,(end-i)/(.018*sampleRate)):1
      out[i]+=val*s.level*fade
    }
  }
  return out
}
function measure(){
  peaks={};peak=0
  let power=0
  for(const v of mix){peak=Math.max(peak,Math.abs(v));power+=v*v}
  let acc=0
  for(let i=0;i<mix.length;i++){
    acc+=mix[i]*mix[i]
    if(acc>=power/2){peaks.mid=i/sampleRate;break}
  }
  peaks.loud=mix.findIndex(v=>Math.abs(v)===peak)/sampleRate
}
function waveform(canvas,full=false){
  const [g,W,H]=size(canvas)
  if(W<2||H<2)return
  const pos=time/duration,pad=full?W*.077:0,width=W-pad*2,cy=H*.5
  const bar=full?3:2,n=Math.max(1,Math.floor(width/bar))
  g.clearRect(0,0,W,H)
  if(full){
    const bg=g.createLinearGradient(0,0,W,H)
    bg.addColorStop(0,'#1b433f');bg.addColorStop(.8,'#112e2c');bg.addColorStop(1,'#143d34')
    g.fillStyle=bg;g.fillRect(0,0,W,H)
    g.fillStyle='#c0e5d21a'
    for(let i=0;i<=16;i++)g.fillRect(pad+width*i/16,H*.2,1,H*.6)
    for(let i=0;i<=6;i++)g.fillRect(pad,H*(.2+i*.1),width,1)
    g.fillStyle='#b6c9ba';g.font='12px monospace';g.textBaseline='middle'
    for(let i=0;i<=4;i++){
      g.textAlign=i===0?'left':i===4?'right':'center'
      g.fillText(Math.round(duration*i*250)+' ms',pad+width*i/4,H*.84)
    }
  }
  const key=String(n)
  if(!peaks[key]){
    const envelope=[]
    for(let k=0;k<n;k++){
      let max=0
      for(let i=Math.floor(mix.length*k/n);i<Math.floor(mix.length*(k+1)/n);i++)max=Math.max(max,Math.abs(mix[i]))
      envelope.push(max)
    }
    peaks[key]=envelope
  }
  for(let i=0;i<n;i++){
    const amp=(full?.298:.435)*H*peaks[key][i]/Math.max(.01,peak)
    g.fillStyle=i/n<pos?(full?'#ffcc7c':'#ffcd77'):(full?'#8fe4c4':'#79b99f')
    g.fillRect(pad+i*width/n,cy-Math.max(.55,amp),bar-.65,Math.max(1.1,amp*2))
  }
  if(full){
    g.fillStyle='#ffe5a1'
    g.fillRect(pad+width*pos,H*.18,1.5,H*.635)
  }
}


function motionMarks(c){
  const hits=c.sounds.filter(s=>['chop','hammer','mine'].includes(s.cue))
  const results=c.events.filter(e=>e.kind==='attempt'&&e.result!=='接触')
  const done=results.at(-1)?.tick
  const exit=c.events.find(e=>e.kind==='exit')
  const end=c.frames.length-1,first=c.sounds[0]?.tick||5
  const a=[[5,'起手']]
  if(c.id==='idle')return [[0,'呼吸'],[22,'抬肩'],[43,'回落']]
  if(c.id==='blocked')return [[5,'尝试攻击'],[10,'保持待机'],[end,'结束']]
  if(c.id==='rest')return [[5,'进入篷下'],[end,'继续待机']]
  if(c.id==='rise')return [[5,'起身'],[15,'抬头'],[end,'站稳']]
  if(c.id==='hurt'||c.id==='down')return [[first,'受击'],[first+4,'后仰'],[end,c.id==='hurt'?'恢复':'倒地']]
  if(c.group==='移动'){
    const steps=c.sounds.filter(s=>s.cue!=='kit')
    const pick=c.id==='cross'?steps.filter((s,i)=>!i||steps[i-1].cue!==s.cue):[...steps.slice(0,3),steps[5]].filter(Boolean)
    return pick.map((s,i)=>[s.tick,c.id==='cross'?cues[s.cue].split(' · ')[1]:['起步','左脚','右脚','衰减'][i]])
  }
  if(c.group==='战斗'){
    if(exit)a.push([exit.tick,exit.result])
    for(const e of c.events.filter(e=>e.kind==='unlock'))a.push([e.tick,e.result])
    return a
  }
  if(hits.length){
    const name=hits[0].cue==='chop'?'斧':'击'
    a.push([hits[0].tick,'第一'+name])
    if(hits.length>1)a.push([hits[1].tick,'第二'+name])
  }else if(results.length>1){
    return [[results[0].tick,'第一次交互'],[done,'第二次交互'],[end,'结束']]
  }else if(c.sounds.some(s=>s.loop))a.push([Math.floor((5+(done||exit?.tick||end))/2),'持续'])
  else if(first>5&&first!==done)a.push([first,'接触'])
  if(done&&done!==5)a.push([done,c.id==='chop'?'树干断裂':c.id==='mine'?'矿石碎裂':'完成'])
  else if(exit&&exit.result!=='完成')a.push([exit.tick,'中断'])
  if(c.id==='chop')a.push([c.sounds.find(s=>s.cue==='land').tick,'倒木落地'])
  else if(a.length<4)a.push([end,'结束'])
  return a
}
function timeline(){
  const motion=tab==='motion'
  marks=motion?motionMarks(selected).map(([i,label])=>[i/hz,label]):[[0,'起音'],[peaks.loud,'最大振幅'],[peaks.mid,'能量中点'],[duration,'尾音']].sort((a,b)=>a[0]-b[0])
  const placed=new Set()
  $('marks').innerHTML=marks.map(([t,label],k)=>{
    if(placed.has(t))return ''
    placed.add(t)
    return `<button data-mark="${k}" title="${asTime(t)}">${label}</button>`
  }).join('')
  $('ticks').innerHTML=Array.from({length:5},(_,i)=>`<span>${motion?asTime(duration*i/4):Math.round(250*duration*i)+' ms'}</span>`).join('')
  const ticks=motion?unique(selected.sounds.map(s=>s.tick/hz)):marks.slice(1,3).map(m=>m[0])
  $('events').innerHTML=ticks.map(t=>`<i style="left:${t/duration*100}%"></i>`).join('')
  $('seek').step=1
  $('seek').max=Math.round(duration*rate)
}
const statList=entries=>entries.map(([label,value])=>`<div class="stat">${label}<b>${value}</b></div>`).join('')
function stats(f,i){
  const c=selected,id=c.id
  const gauge=(a,b)=>a+' / '+b
  const hp=['生命',Math.round(f.hp)],stamina=['耐力',Number(f.stamina.toFixed(1))],food=['饱食',f.food.toFixed(1)]
  const gear=['主手耐久',f.uses==null?'—':gauge(f.uses,c.frames[0].uses??f.uses)]
  const logs=['携带干柴',f.wood+' 捆'],v=[hp,stamina,food]
  const count=cue=>c.sounds.filter(s=>s.cue===cue&&s.tick<=i).length
  const audible=c.sounds.filter(s=>s.loop&&s.tick<=i&&i<s.end)
  const loop=['持续声',audible.length?'播放中':'已停止']
  const progress=['进度',c.events.some(e=>e.kind==='exit'&&e.result==='完成'&&e.tick<=i)?'已完成':Math.round(f.progress*100)+'%']
  if(c.preview)return [['来源','F3 动作预览'],['数值结算','关闭'],['同伴','无']]
  if(['chop','break'].includes(id)){
    const n=count('chop')
    return [['落斧',id==='chop'?gauge(n,c.sounds.filter(s=>s.cue==='chop').length):n+' 次'],gear,logs]
  }
  if(id==='stump'||id==='sow')return [['树根',f.planted===undefined?'保留':f.planted?'已补栽':'已挖出'],logs,stamina]
  if(id==='mine'||id==='salvage')return [['落点',count(id==='mine'?'mine':'hammer')+' 次'],[id==='mine'?'剩余矿石':'草铺',id==='mine'?f.count:f.bed?'保留':'已拆除'],stamina]
  if(id==='pick'||id==='bucket'||id==='pot')return [id==='pick'?['剩余潮菜',f.count]:['木桶',f.full?'装满':'空桶'],stamina,food]
  if(id==='heal')return [hp,loop,stamina]
  if(id==='repair'||id.startsWith('craft'))return [progress,loop,id==='repair'?['桥梁受损',f.broken]:stamina]
  if(id==='meal'||id.startsWith('eat'))return [food,loop,['饥饿消耗',f.task==='eat'?'暂停':'正常']]
  if(['spear','hammer','blocked','miss'].includes(id))return [['盐壳蟹生命',f.bhp],id==='blocked'?['主手','空置']:gear,stamina]
  if(c.group==='移动'&&id!=='idle'){
    const steps=c.sounds.filter(s=>s.cue!=='kit'&&s.tick<=i)
    return [['落脚',steps.length+' 次'],['脚步强度',steps.length?Math.round(steps.at(-1).level*100)+'%':'—'],stamina]
  }
  if(id==='gear')return [['主手',f.gear.mainHand==='spear'?'潮叉':'空置'],stamina,food]
  if(['fire','rack','store'].includes(id))return [logs,['背负',f.load],id==='fire'?['风箱灯',f.lit?'点亮':'熄灭']:stamina]
  if(id==='lantern'||id==='torch')return [[id==='lantern'?'提灯':'火把',(id==='lantern'?f.oil:f.torch)?'点亮':'收起'],stamina,food]
  return v
}
function prompt(c,i){
  const latest=c.sounds.filter(s=>s.tick<=i&&s.cue!=='kit').at(-1)
  const e=c.events.filter(e=>e.tick<=i&&(e.kind==='exit'||e.kind==='attempt'||e.kind==='unlock'&&e.result!=='允许续作')).at(-1)
  if(c.id==='idle')return '待机 · 呼吸'
  if(i<5)return '准备'
  if(c.id==='blocked')return '主手空置 · 禁止攻击'
  if(c.preview)return c.name+' · 仅演示'
  if(e&&e.tick>=(latest?.tick??0)){
    if(e.result==='接触')return c.id==='chop'||c.id==='break'?'落斧 · 树干受击':'接触 · '+c.name
    if(e.kind==='exit'&&e.result?.includes('中止'))return '已中断 · 未结算'
    if(e.result==='完成')return c.id==='chop'?'树干断裂':c.name+' · 完成'
    if(e.result)return e.result
  }
  if(latest&&latest.cue!=='message')return cues[latest.cue]
  return c.name
}
function render(){
  if(!kit)return
  if(tab==='motion'){
    const i=point(),f=selected.frames[i]
    draw($('scene'),kit,selected,Math.min(time*hz+1e-6,selected.frames.length-1),side,prefer.matches)
    $('stats').innerHTML=statList(stats(f,i))
    const hit=selected.events.find(e=>e.tick===i&&e.kind==='attempt')
    $('index').textContent=(hit?hit.frame+' f　·　':'')+'第 '+i+' 步'
    $('prompt').textContent=prompt(selected,i)
  }else{
    waveform($('scene'),true)
    $('prompt').textContent=selected.name+'　·　'+Math.round(time*1000)+' ms'
  }
  $('seek').value=Math.round(time*rate)
  $('track').style.setProperty('--x',100*time/duration+'%')
  $('clock').innerHTML=tab==='motion'?`${time.toFixed(2)}<span> / ${asTime(duration)}</span>`:`${Math.round(time*1000)}<span> / ${Math.round(duration*1000)} ms</span>`
  for(const b of $('marks').children)on(b,Math.abs(time-marks[b.dataset.mark][0])<.51/rate)
  waveform($('wave'))
}

function gain(){
  const level=muted?0:Number($('volume').value)/100
  if(bus)bus.gain.setTargetAtTime(level,context.currentTime,.006)
  $('mute').innerHTML=ico(level?'sound':'mute',19)
  on($('mute'),!level)
}
function unlock(){
  try{
    if(!context){
      context=new AudioContext()
      bus=context.createGain()
      bus.connect(context.destination)
      gain()
    }
    if(context.state==='suspended')context.resume().catch(()=>alertUser('浏览器未允许声音，请点播放重试'))
    return true
  }catch{
    alertUser('当前浏览器无法启动声音')
    return false
  }
}
function halt(){
  if(player){
    player.onended=null
    player.stop()
    player.disconnect()
    player=undefined
  }
  if(sourceButton){on(sourceButton,false);sourceButton=undefined}
}
function startSound(pcm,from,pitch,loop=false,button){
  halt()
  if(!unlock())return
  const b=context.createBuffer(1,pcm.length,sampleRate)
  b.copyToChannel(pcm,0)
  const src=context.createBufferSource()
  src.buffer=b
  src.playbackRate.value=pitch
  src.connect(bus)
  src.loop=loop
  if(button){
    sourceButton=button
    on(button,true)
    src.onended=()=>{if(src===player)halt()}
  }
  player=src
  src.start(0,Math.min(from,b.duration))
}
function ui(){
  $('play').innerHTML=ico(playing?'pause':'play',20)
  $('play').setAttribute('aria-label',playing?'暂停':'播放')
  $('play').setAttribute('aria-pressed',String(playing))
  $('scene').title=playing?'暂停':'播放'
  on($('repeat'),repeat)
  gain()
}
function pause(){
  ++token
  cancelAnimationFrame(handle)
  playing=false
  halt()
  ui()
}
function play(){
  pause()
  if(pristine||time>=duration-.00001)time=0
  pristine=false
  const id=token
  playing=true
  startSound(mix,time,speed,repeat)
  ui()
  const now=()=>context&&context.state!=='closed'?context.currentTime:performance.now()/1000
  anchor=now();origin=time
  function step(){
    if(!playing||id!==token)return
    const pos=origin+(now()-anchor)*speed
    time=repeat?pos%duration:Math.min(duration,pos)
    render()
    if(!repeat&&time>=duration)pause()
    else handle=requestAnimationFrame(step)
  }
  step()
}
function seek(t){
  pause()
  pristine=false
  time=Math.max(0,Math.min(duration,t))
  render()
}
function previewPosition(c){
  if(c.id==='chop'||c.id==='break')return 15
  if(c.id==='idle')return 12
  if(c.group==='移动')return 18
  if(c.group==='战斗')return c.events.find(e=>e.kind==='attempt')?.tick||10
  if(c.preview)return Math.floor(c.frames.length*.46)
  return Math.max(7,Math.min(c.frames.length-1,(c.events.find(e=>e.kind==='exit')?.tick||16)-4))
}
function details(){
  const c=selected,motion=tab==='motion'
  $('group').textContent=c.group
  $('title').textContent=c.name
  $('prop').textContent=motion?c.prop:Math.round(duration*1000)+' ms'
  $('desc').textContent=motion?c.description:'单独播放游戏中的'+c.name+'。波形按本条音效的最大振幅缩放，响度可参考下方峰值。'
  $('mode').textContent=motion?(c.preview?'F3 · 仅姿势预览':'单人 Debug · 动作记录'):'单声道 · '+(sampleRate/1000)+' kHz'
  $('ledger').disabled=!motion
  $('ledger').querySelector('i').hidden=!motion
  $('ledger').title=motion?'打开动作记录':'单次音效波形'
  $('engine').textContent=motion?data.seed+'　·　'+hz+' Hz 记录':'游戏音效　·　原速单次'
  $('index').hidden=$('side').hidden=!motion
  $('kicker').textContent=motion?'动作观察':'声音数据'
  $('listenTitle').textContent=motion?'分层试听':'关联动作'
  $('scene').setAttribute('aria-label',c.name+(motion?' · 动作画面':' · 声音波形'))
  const others=motion?groups.find(g=>g.includes(c.id))?.filter(id=>id!==c.id)||[]:[]
  $('compare').innerHTML=others.map(id=>`<button data-pair="${id}">${scenes.get(id).name}</button>`).join('')
  if(motion){
    $('cues').innerHTML=unique(c.sounds.map(s=>s.cue)).map(id=>{
      const vs=c.sounds.filter(s=>s.cue===id)
      const n=vs[0].loop?'持续':vs.length+' 次'
      return `<button class="cue" data-cue="${id}" title="试听单次 · ${cues[id]}"><i>${ico('play',12)}</i>${cues[id]}<small>${n}</small></button>`
    }).join('')||'<div class="empty">本段没有动作音效</div>'
  }else{
    $('stats').innerHTML=statList([['时长',Math.round(duration*1000)+' ms'],['采样峰值',(20*Math.log10(peak)).toFixed(1)+' dBFS'],['能量中点',Math.round(peaks.mid*1000)+' ms']])
    $('cues').innerHTML=clips.filter(m=>m.sounds.some(s=>s.cue===c.id)).map(m=>`<button class="cue" data-pair="${m.id}"><i>${ico('frame',14)}</i>${m.name}<small>动作回放</small></button>`).join('')||'<div class="empty">此声音未出现在该角色回放中</div>'
  }
  const note=notes[current()]
  $('memo').value=note?.memo||''
  for(const b of $('votes').children)on(b,note?.vote===b.dataset.vote)
  $('saved').textContent=!persist?'请导出留存':note?'已保存在本机':''
  $('cues').scrollTop=0
  $('info').scrollTop=0
}
function select(id,mode=tab,clear=false){
  pause()
  tab=mode
  last[tab]=id
  if(clear){group='';$('query').value=''}
  for(const b of document.querySelectorAll('[data-tab]'))on(b,b.dataset.tab===tab)
  $('query').placeholder=tab==='motion'?'搜索动作或装备':'搜索音效或分类'
  selected=(tab==='motion'?scenes:fx).get(id)
  if(tab==='motion'){
    duration=(selected.frames.length-1)/hz
    rate=hz;time=previewPosition(selected)/hz
    mix=soundtrack(selected)
  }else{
    mix=selected.pcm
    duration=mix.length/sampleRate
    rate=sampleRate;time=0
  }
  pristine=true
  measure();details();list(true);timeline();render()
}
function save(vote){
  const memo=$('memo').value
  if(vote||memo)notes[current()]={vote,memo}
  else delete notes[current()]
  for(const b of $('votes').children)on(b,vote===b.dataset.vote)
  try{localStorage.setItem(recordName,JSON.stringify(notes));persist=true}catch{persist=false}
  $('saved').textContent=persist?'已保存在本机':'请导出留存'
  updateProgress()
}
function exportNotes(){
  const subject=cast.length>1?'五人':data.actor
  const lines=['# 雾潮守灯人 · '+subject+'动作与音效评审','',data.seed+' · '+data.catalog.slice(0,12)+' · '+new Date().toLocaleString('zh-CN')]
  for(const {base,actor,clips:group} of [...cast,{actor:'音效库',clips:bank}]){
    const key=base?'motion':'sound'
    lines.push('','## '+(base?actor+' · 动作回放':'音效库'),'')
    for(const c of group){
      const r=notes[noteKey(key,c.id,base)]
      lines.push('### '+c.name+'　·　'+(r?.vote||'待评审')+(c.preview?'（F3 仅预览）':''),'',r?.memo||'','')
    }
  }
  const a=document.createElement('a')
  const url=URL.createObjectURL(new Blob([lines.join('\n')],{type:'text/markdown;charset=utf-8'}))
  a.href=url;a.download=subject+'动作与音效评审意见.md';a.click()
  setTimeout(()=>URL.revokeObjectURL(url),20000)
}

function showHistory(){
  if(tab!=='motion')return
  pause()
  const c=selected,rows=c.events.slice()
  const tags={enter:'起手',repeat:'续作',attempt:'尝试',unlock:'解锁',exit:'退出',sound:'声音',mixed:'播放'}
  for(const s of c.sounds){
    if(!rows.some(e=>e.cue===s.cue&&e.tick===s.tick))rows.push({tick:s.tick,kind:'mixed',cue:s.cue})
  }
  rows.sort((a,b)=>a.tick-b.tick)
  $('logTitle').textContent=c.name+' · 动作记录'
  const target=c.events.find(e=>e.target)?.target
  const ids=unique(c.events.map(e=>e.id).filter(Boolean))
  $('logActor').textContent=c.preview?'F3 预览，不提交游戏结果':[
    data.actor,target&&'目标 '+target,ids.length===1?'实例 '+ids[0]:ids.length?'动作实例 '+ids.length+' 次':''
  ].filter(Boolean).join('　·　')
  const at=point()
  $('logRows').replaceChildren()
  if(!rows.length)$('logRows').textContent='本段没有派发动作事件。'
  for(const e of rows){
    const b=document.createElement('button')
    b.dataset.tick=String(e.tick)
    b.className='eventLine'+(at===e.tick?' on':'')
    b.title=[e.id,e.target,'第 '+e.tick+' 步'].filter(Boolean).join(' · ')
    const detail=[e.result,e.cue&&cues[e.cue]].filter(Boolean).join(' · ')||c.name
    for(const value of [asTime(e.tick/hz),e.frame==null?'—':e.frame+' f',tags[e.kind],detail]){
      const cell=document.createElement('span')
      cell.textContent=value
      b.append(cell)
    }
    $('logRows').append(b)
  }
  $('history').showModal()
  $('logRows').scrollTop=0
  $('logRows').querySelector('.on')?.scrollIntoView({block:'center'})
}
function bind(){
  if(cast.length>1){
    const box=$('actorSwitch')
    box.hidden=false
    document.documentElement.classList.add('castReview')
    document.title='五人动作与音效评审 | 雾潮守灯人'
    for(const c of cast)box.add(new Option(c.actor,c.base))
    box.onchange=()=>{
      const next=cast.find(q=>q.base===box.value)
      if(!next)return
      const at=time,ratio=time/duration,wasPlaying=playing,change=tab==='motion'&&selected.id==='chop'
      pause()
      data.base=next.base;data.actor=next.actor
      $('actorName').textContent=next.actor
      tables.motion=clips=next.clips
      for(const c of clips)scenes.set(c.id,c)
      select(selected.id)
      seek(change?ratio*duration:at)
      if(wasPlaying)play()
    }
  }
  $('ledger').onclick=showHistory
  $('closeHistory').onclick=()=>$('history').close()
  $('logRows').onclick=e=>{
    const b=e.target.closest('[data-tick]')
    if(!b)return
    $('history').close()
    seek(Number(b.dataset.tick)/hz)
  }
  const toggle=()=>playing?pause():play()
  const nudge=dir=>seek(time+dir*(tab==='motion'?1/hz:.005))
  const expand=()=>{
    const large=document.body.classList.toggle('large')
    $('expand').title=large?'还原画面（Esc）':'放大画面'
    $('expand').setAttribute('aria-label',$('expand').title)
    $('expand').innerHTML=ico(large?'shrink':'expand')
    render()
  }
  for(const b of document.querySelectorAll('[data-tab]'))b.onclick=()=>select(last[b.dataset.tab],b.dataset.tab,true)
  $('filters').onclick=e=>{
    const b=e.target.closest('button')
    if(!b)return
    group=b.dataset.group
    list()
    $('list').scrollTo(0,0)
  }
  $('query').oninput=()=>{list();$('list').scrollTo(0,0)}
  $('reset').onclick=()=>{$('query').value='';list(true);$('query').focus()}
  $('list').onclick=e=>{
    const row=e.target.closest('[data-id]')
    if(row)select(row.dataset.id)
  }
  $('side').onclick=e=>{
    const b=e.target.closest('[data-side]')
    if(!b)return
    side=Number(b.dataset.side)
    for(const v of $('side').children)on(v,v===b)
    render()
  }
  $('compare').onclick=$('cues').onclick=e=>{
    const b=e.target.closest('button')
    if(!b)return
    if(b.dataset.pair)return select(b.dataset.pair,'motion',true)
    const same=b===sourceButton
    pause()
    if(!same)startSound(fx.get(b.dataset.cue).pcm,0,1,false,b)
  }
  $('marks').onclick=e=>{
    const b=e.target.closest('[data-mark]')
    if(b)seek(marks[Number(b.dataset.mark)][0])
  }
  $('play').onclick=$('scene').onclick=toggle
  $('prev').onclick=()=>nudge(-1)
  $('next').onclick=()=>nudge(1)
  $('expand').onclick=expand
  $('repeat').onclick=()=>{repeat=!repeat;if(playing)play();else ui()}
  $('mute').onclick=()=>{
    if(!$('volume').valueAsNumber){$('volume').value=76;muted=false}
    else muted=!muted
    gain()
  }
  $('volume').oninput=()=>{muted=false;gain()}
  $('seek').oninput=()=>seek(Number($('seek').value)/rate)
  $('speed').onchange=()=>{speed=Number($('speed').value);if(playing)play()}
  $('export').onclick=exportNotes
  $('memo').oninput=()=>save(notes[current()]?.vote)
  $('votes').onclick=e=>{
    const v=e.target.closest('button')?.dataset.vote
    if(v)save(notes[current()]?.vote===v?undefined:v)
  }
  $('stamp').onclick=()=>{
    pause()
    const a=$('memo'),label='['+(tab==='motion'?asTime(time)+' · '+point()+' 帧 · '+(side<0?'左':'右'):Math.round(time*1000)+' ms')+'] '
    if(a.value.length+label.length>a.maxLength)return alertUser('评审意见已到字数上限')
    a.setRangeText(label,a.selectionStart,a.selectionEnd,'end')
    a.focus();save(notes[current()]?.vote)
  }
  $('forward').onclick=()=>{
    const cs=choices()
    if(!cs.length)return alertUser('当前筛选没有匹配项')
    select(cs[(cs.indexOf(selected)+1)%cs.length].id)
    if(innerWidth<=1000)$('stage').scrollIntoView({block:'center'})
  }
  document.addEventListener('keydown',e=>{
    if($('history').open)return
    if(e.key==='Escape'&&document.body.classList.contains('large')){expand();return}
    if(e.altKey||e.ctrlKey||e.metaKey||e.target.matches('textarea,input,select,[contenteditable]'))return
    if(e.code==='Space'&&e.target.matches('#ledger'))return
    if(e.code==='Space'){if(!e.repeat)toggle()}
    else if(e.key==='ArrowLeft')nudge(-1)
    else if(e.key==='ArrowRight')nudge(1)
    else if(e.code==='KeyM')$('mute').click()
    else return
    e.preventDefault()
  })
  document.addEventListener('visibilitychange',()=>{if(document.hidden)pause()})
  window.addEventListener('pagehide',pause)
  new ResizeObserver(render).observe($('scene'))
  prefer.addEventListener('change',render)
}
async function init(){
  kit=await art(data.cards)
  select('chop');bind()
  $('waiting').hidden=true
}
init().catch(err=>{
  $('waiting').textContent='画面加载失败，请用新版浏览器重新打开本地文件。'
  console.error(err)
})
