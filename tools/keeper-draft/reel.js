import {db,$,$$,ico,button,options,bindSeek,fitCanvas,sec,clamp,getCue} from '../keeper-review/base'
import {render,lengthFor,volume,bindVolume,play,halt,listen,waveform} from './sound'
import {stage,thumb} from './render'
import {isWeapon} from './motion'

const modes={draft:'优化版',original:'原片',both:'并排'}
const sides={W:'向左',E:'向右'}
function previousMarks(id,trace){
  if(id==='chop'||id==='break')return (id==='chop'?[15,45,75,105]:[15,45]).map((s,i)=>[s,'第'+(i+1)+'斧'])
  return trace.frames.flatMap((r,i,frames)=>i&&frames[i-1].pose===r.pose?[]:[[i,previousPose[r.pose]]])
}
const previousPose={idle:'待机',work:'作业',walk:'行走',run:'奔跑',strike:'持械挥击',down:'倒地'}
const bg={coast:'海崖',paper:'纸色',ink:'暗底'}
const prefs={side:'E',view:'draft',fx:true,bg:'coast',speed:'1',loop:false}
export const seg=(values,key,selected)=>`<div class="seg">${Object.entries(values).map(([id,label])=>`<button data-${key}="${id}" aria-pressed="${id===selected}">${label}</button>`).join('')}</div>`
export const heading=(item,tools)=>`<div class="titleRow"><div class="titleGroup"><button class="showList" aria-label="展开目录">${ico('list')}</button>
  <div><div class="eyebrow">老汀<span>/</span>${item.group}</div><h1>${item.name}<small>${item.code}</small></h1></div></div><div class="controls">${tools}</div></div>`
export function scenery(){
  return `<label class="bgPick">${ico('image',15)}<select aria-label="预览背景" id="scene">${options(Object.entries(bg),prefs.bg)}</select></label>`
}
export const sceneName=()=>prefs.bg
export function bindScene(){
  $('#scene').onchange=e=>{$('#stage').dataset.bg=prefs.bg=e.target.value}
}
const variants=id=>isWeapon(id)?[['','命中'],['-miss','落空']]:db.traces[id+'-wet']?[['','干燥'],['-wet','淋湿']]:null
const transport=()=>`<div class="transport">
    <div class="leftControls">
      ${button('back','prevFrame','上一步（←）',19)}
      ${button('play','play','播放（空格）',21,'round')}
      ${button('forward','nextFrame','下一步（→）',19)}
      <div class="counter"><b id="now"></b><span>/</span><span id="end"></span></div>
    </div>
    <div class="rightControls">
      ${button('reset','reset','从头播放',17)}
      ${button('loop','loop','循环播放',17)}
      <select id="speed" aria-label="回放速度" title="音画同步变速">${options([['.25','0.25×'],['.5','0.5×'],['1','1.0×'],['1.5','1.5×']],prefs.speed)}</select>
      ${volume()}
    </div>
  </div>`
const spot=(a,s)=>[...a.marks].reverse().find(v=>v[0]<=s)?.[1]||'准备'
const primary=a=>({chop:'chop',break:'chop',hammer:'impact',spear:'impact',down:'hurt',torch:'spark',fire:'ignite',bait:'strike'}[a.id])
export function reel(a,go,practice){
  const id=a.id,choice=variants(id)
  const root=$('#workspace')
  const param={...prefs,miss:false}
  let trace=db.traces[id],events=[],variant='',step=a.at,duration=0,track,fresh=true,live=false,last=-1
  const filters=(choice?`<select aria-label="测试条件" id="variant">${options(choice,'')}</select>`:'')+seg(modes,'view',prefs.view)+seg(sides,'side',prefs.side)
  root.innerHTML=heading(a,filters)+`<article class="deck" id="deck">
    <div class="stage" id="stage" data-bg="${prefs.bg}">
      <canvas id="actor" role="img" aria-label="老汀的动作预览"></canvas>
      <div class="stageTools">${scenery()}<button id="fx" title="开关接触粒子、光晕和受击闪光">特效</button>${button('expand','full','放大预览',17)}</div>
      <span id="state"></span><span id="pose"></span>
    </div>
    ${transport()}
    <div id="timeline">
      <div class="tracks">
        <div class="trackLabel"></div>
        <div id="scrub" role="slider" tabindex="0" aria-valuemin="0" aria-label="拖动动作时间轴">
          <canvas id="strip"></canvas><span class="cursor"></span>
        </div>
      </div>
      <div class="markerLine"><div id="marks"></div><span id="soundVersion"></span></div>
    </div>
  </article>
  <section id="film" class="stripbox"><div class="sectionHead"><h3>关键姿势</h3>${choice||id==='gear'?`<button class="see" id="practice">试操作 ${ico('arrow',15)}</button>`:''}<span class="muted" id="frameMeta"></span></div><div id="cells"></div></section>
  <section class="stripbox layers"><div class="sectionHead"><h3>声音与触发时刻</h3><span class="muted" id="audMeta"></span></div><div id="events"></div></section>
  <div class="caption">${ico('info',14)}<p>${a.preview?'协作项目是姿态和拟音预演，原片来自 F3 动作检查，不涉及其他角色的结算。':'原片按上一轮单人样本重绘角色和声音，优化版按同一时钟预演。示意道具只用于检查接触位置。'} 并排时左侧为原片，右侧为优化版，只播放优化版声音。每步 0.05 秒。</p></div>`
  const actor=$('#actor'),now=$('#now'),scrub=$('#scrub'),cursor=$('.cursor'),deck=$('#deck'),playButton=$('#play')
  const loop=$('#loop'),fx=$('#fx')
  function pic(){
    const f=Math.min(step,trace.frames.length-1)
    stage(actor,id,trace,f,param)
    const name=modes[param.view]
    const old=param.view==='original'
    const action=old?previousPose[trace.frames[Math.floor(f+.000001)].pose]:(param.miss?spot(a,step).replace('接触','挥空'):spot(a,step))
    const label=param.view==='original'?'原片':a.preview?'姿态预演':'优化版'
    $('#state').textContent=param.view==='both'?'原片':label+' · '+sides[param.side]
    $('#pose').textContent=param.view==='both'?'优化版 · 有声轨':action
    if(!events.length&&param.view==='both')$('#pose').textContent='优化版'
    actor.setAttribute('aria-label',a.name+' · '+name+' · '+sides[param.side]+' · '+action)
  }
  function show(s,force=false){
    step=clamp(s,0,duration*20)
    const index=Math.floor(step+.0001)
    pic()
    now.textContent=sec(step/20)
    cursor.style.left=step/(20*duration)*100+'%'
    scrub.setAttribute('aria-valuenow',step.toFixed(2))
    scrub.setAttribute('aria-valuetext',sec(step/20))
    if(last!==index||force){
      const k=a.keys.reduce((u,v)=>Math.abs(index-u)<=Math.abs(index-v)?u:v)
      for(const el of $$('[data-k]'))el.classList.toggle('selected',Number(el.dataset.k)===k)
      for(const el of $$('[data-step]'))el.classList.toggle('here',Number(el.dataset.step)===index)
      $('#frameMeta').textContent=`第 ${index} 步 · ${a.keys.length} 个关键姿势`
      last=index
    }
  }
  function paintKeys(){
    $$('#cells canvas').forEach((el,i)=>thumb(el,id,trace,a.keys[i],param))
  }
  function status(value){
    live=value
    playButton.title=value?'暂停（空格）':'播放（空格）'
    playButton.setAttribute('aria-label',playButton.title)
    playButton.innerHTML=ico(value?'pause':'play',20)
  }
  function start(){
    halt()
    if(fresh||step>=duration*20-.02)show(0)
    fresh=false
    status(true)
    play(track,step/20,Number(prefs.speed),seconds=>show(seconds*20),()=>status(false),()=>{
      if(prefs.loop){step=0;start()}
    })
  }
  function seek(s){halt();fresh=false;show(Math.round(s))}
  function toggle(){live?halt():start()}
  function nudge(d){seek(Math.round(step)+d)}
  function timeline(){
    const v=fitCanvas($('#strip'))
    if(!v)return
    const {g,w,h}=v
    const wood=['chop','break'].includes(id)
    const hits=wood?id==='chop'?[15,45,75,105]:[15,45]:$$('#marks [data-step]').map(el=>+el.dataset.step)
    const sounds=events.filter(e=>!wood||e.key==='chop')
    const wave=wood?render(sounds,duration):track
    $('.trackLabel').innerHTML=`<span>${wood?'落斧':'节点'} <b>${hits.length}</b></span><span>${wood?'木击':'声音'} <b>${sounds.length}</b></span>`
    g.font='10px Consolas,monospace'
    const interval=duration>4?1:duration>=2?.5:w<400?.4:.25
    for(let t=0;t<duration-.01;t+=interval){
      const x=w*t/duration
      if(x>w-25)break
      g.fillStyle='#637875';g.fillText(+t.toFixed(2)+'s',x,10)
      g.fillStyle='#e0e5da';g.fillRect(x,15,1,h-15)
    }
    g.fillStyle='#f6ecda';g.fillRect(0,h*.4-7,w,14)
    for(const m of hits){
      const x=clamp(w*m/(duration*20),4,w-4)
      g.save();g.fillStyle='#c68b38';g.translate(x,h*.4);g.rotate(Math.PI/4);g.fillRect(-3.5,-3.5,7,7);g.restore()
    }
    g.fillStyle='#e4eeea';g.fillRect(0,h*.8-1,w,2)
    waveform(g,wave,0,h*.8,w,h*.4,'#0b746c',Math.max(wave.peak,.012))
    scrub.title=wood?'金色是落斧，青色只显示木击。其他声部在下方列出。':'金色是动作节点，青色是同步声音。'
  }
  function build(){
    const old=param.view==='original'
    trace=db.traces[id+variant]
    events=old?trace.events:trace.mix
    duration=lengthFor(events,(trace.frames.length-1)/20)
    track=render(events,duration)
    duration=track.duration
    $('#end').textContent=sec(duration)
    $('#marks').innerHTML=(old?previousMarks(id,trace):a.marks).map(([s,name])=>`<button data-step="${s}"><b>${(s/20).toFixed(2)}</b>${param.miss?name.replace('接触','挥空'):name}</button>`).join('')
    $('#soundVersion').textContent=events.length?(old?'原片音轨':'优化音轨'):'无拟音'
    $('#cells').innerHTML=a.keys.map(s=>`<button data-k="${s}" title="定位到 ${sec(s/20)}"><canvas></canvas><span>${sec(s/20)}</span></button>`).join('')
    const ids=[...new Set(events.map(e=>e.key))]
    $('#audMeta').textContent=events.length?`${ids.length} 种素材 · ${events.length} 次触发`:'此段保持安静'
    $('#events').innerHTML=ids.map(key=>{
      const group=events.filter(e=>e.key===key)
      return `<div class="mixRow"><button class="preview" data-hear="${key}" title="试听此处用法">${ico('play',14)}${db.names[key]}</button>
      <div class="times">${group.map(e=>`<button data-step="${e.step}" title="定位到这里">${e.label?e.label+' ':''}${sec(e.step/20)}</button>`).join('')}</div><button class="see" data-cue="${key}">对照 ${ico('next',15)}</button></div>`
    }).join('')
    for(const b of $$('[data-k]'))b.onclick=()=>seek(+b.dataset.k)
    for(const b of $$('[data-step]'))b.onclick=()=>seek(+b.dataset.step)
    for(const b of $$('[data-hear]'))b.onclick=()=>listen([{...events.find(e=>e.key===b.dataset.hear),step:0}],b)
    for(const b of $$('[data-cue]'))b.onclick=()=>go(getCue(b.dataset.cue))
    const main=events.find(e=>e.key===primary(a))||events[0]
    const quick=$('#linkSound')
    quick.hidden=!main
    if(main){
      const cue=getCue(main.key)
      quick.innerHTML=`<button id="listen">${ico('play',14)}试听 · ${cue.name}</button><button id="jump">音效对照 ${ico('next',14)}</button>`
      $('#listen').onclick=e=>listen([{...main,step:0}],e.currentTarget)
      $('#jump').onclick=()=>go(cue)
    }
    scrub.setAttribute('aria-valuemax',String(duration*20))
    bindSeek(scrub,duration*20,seek)
    $('#stage').classList.toggle('compare',param.view==='both')
    fx.hidden=old
    fx.setAttribute('aria-pressed',String(param.fx))
    show(step,true);timeline();paintKeys()
  }
  for(const el of $$('[data-view]'))el.onclick=()=>{
    const resume=live
    halt()
    prefs.view=param.view=el.dataset.view
    for(const b of $$('[data-view]'))b.setAttribute('aria-pressed',String(el===b))
    build()
    if(resume)start()
  }
  for(const el of $$('[data-side]'))el.onclick=()=>{
    prefs.side=param.side=el.dataset.side
    for(const b of $$('[data-side]'))b.setAttribute('aria-pressed',String(el===b))
    paintKeys();pic()
  }
  if(choice)$('#variant').onchange=e=>{halt();variant=e.target.value;param.miss=variant==='-miss';fresh=true;step=a.at;build()}
  $('#speed').onchange=e=>{prefs.speed=e.target.value;if(live)start()}
  const jumpToTrial=$('#practice')
  if(jumpToTrial)jumpToTrial.onclick=()=>practice({
    equipped:isWeapon(id)?id:'empty',side:param.side,miss:param.miss,sprint:id==='run',wet:variant==='-wet'
  })
  playButton.onclick=toggle
  $('#back').onclick=()=>nudge(-1)
  $('#forward').onclick=()=>nudge(1)
  $('#reset').onclick=()=>{fresh=true;start()}
  loop.setAttribute('aria-pressed',String(prefs.loop))
  loop.onclick=()=>{prefs.loop=!prefs.loop;loop.setAttribute('aria-pressed',String(prefs.loop))}
  fx.onclick=()=>{prefs.fx=param.fx=!param.fx;fx.setAttribute('aria-pressed',String(prefs.fx));pic();paintKeys()}
  function expand(enable){
    deck.classList.toggle('enlarged',enable)
    document.body.classList.toggle('expanded',enable)
    const b=$('#expand')
    b.title=enable?'退出放大（Esc）':'放大预览'
    b.setAttribute('aria-label',b.title)
    b.innerHTML=ico(enable?'exit':'full',17)
    for(const el of [$('.mast'),$('#library'),$('#verdict'),...$$('#workspace > :not(#deck)')])el.inert=enable
    if(enable)b.focus()
  }
  $('#expand').onclick=()=>expand(!deck.classList.contains('enlarged'))
  bindScene();bindVolume();build()
  const observer=new ResizeObserver(()=>{pic();timeline()})
  observer.observe(actor);observer.observe(scrub)
  return {toggle,nudge,escape:()=>expand(false),
    note:()=>[modes[param.view],sides[param.side],choice?$('#variant').selectedOptions[0].textContent:'',sec(step/20)].filter(Boolean).join(' · '),
    stop:()=>{if(deck.classList.contains('enlarged'))expand(false);observer.disconnect();halt()}}
}
