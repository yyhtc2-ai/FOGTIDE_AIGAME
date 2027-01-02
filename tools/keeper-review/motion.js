import {$,$$,db,clamp,getCue,sec,fitCanvas,bindSeek,ico,button,options} from './base'
import {clip,metrics,play,halt,hz,volume,bindVolume,waveform,audition} from './player'
import {stage,sides,outfits,thumb,keysFor,poseText,signature} from './portrait'

const sceneNames={coast:'海崖',paper:'纸色',ink:'暗底'}
const names={...outfits,bucket:'水桶',tinder:'火把'}
const heading=(m,isWeapon,wet)=>`<div class="titleRow">
  <div class="titleGroup"><button class="showList" aria-label="展开目录">${ico('list')}</button>
  <div><div class="eyebrow">老汀<span>/</span>${m.group}</div><h1>${m.name} <small>${m.code}</small></h1></div></div>
  <div class="controls">
    ${isWeapon||wet?`<select id="variant" aria-label="测试条件">${options(isWeapon?[['','命中'],['-miss','落空']]:[['','干燥'],['-wet','淋湿']],'')}</select>`:''}
    <label class="selectIcon" title="只更换预览外观">${ico('hand',16)}<select id="look" aria-label="预览装备">${options(Object.entries(outfits),'auto')}</select></label>
    <div class="seg directions" aria-label="角色朝向">${Object.entries(sides).map(([k,n])=>`<button data-face="${k}" title="${n}">${n}</button>`).join('')}</div>
  </div></div>`
const transport=()=>`<div class="transport">
  <div class="leftControls">
    ${button('back','prevFrame','上一帧（←）',19)}
    ${button('play','play','播放（空格）',21,'round')}
    ${button('forward','nextFrame','下一帧（→）',19)}
    <div class="counter"><b id="now"></b><span>/</span><span id="end"></span></div>
  </div>
  <div class="rightControls">
    ${button('reset','reset','从头播放',17)}
    ${button('loop','loop','循环播放',17)}
    <select id="speed" aria-label="回放速度" title="慢放时声音随动作变速">${options([['.25','0.25×'],['.5','0.5×'],['1','1.0×'],['1.5','1.5×']],'1')}</select>
    ${volume()}
  </div>
</div>`
const speedDefault='1'
let defaultScene='coast',looped=false

export function motion(m,go){
  const weapon=db.weapons[m.id],wet=!!db.traces[m.id+'-wet']
  const axe=['chop','break'].includes(m.id),fx=!!weapon||m.id==='hurt'||m.id==='down'
  let aligned=false,showFx=fx
  const root=$('#workspace')
  let t=db.traces[m.id],frames=t.frames,keys=[],change='',last=frames.length-1,step=m.at
  let face=m.id==='turn'?null:m.face,look='auto',quad=false,scene=defaultScene
  let live=false,fresh=true,at=step/hz,speed=speedDefault
  root.innerHTML=heading(m,weapon,wet)+`
    <article class="deck" id="deck">
      <div class="stage" id="stage" data-bg="${scene}">
        <canvas id="actor" aria-label="老汀的角色动作"></canvas>
        <div class="stageTools">
          <label class="bgPick">${ico('image',15)}<select aria-label="预览背景" id="scene">${options(Object.entries(sceneNames),scene)}</select></label>
          <button id="quad" title="同时对照四个方向" aria-pressed="false">${ico('grid',14)}四向</button>
          ${button('expand','full','放大预览',17)}
        </div>
        ${fx?`<button id="feedback" aria-pressed="true" title="切换角色受击闪光和武器判定特效">命中特效</button>`:'' }<div id="state"></div><div id="pose"></div>
      </div>
      ${transport()}
      <div id="timeline">
        <div class="tracks"><div class="trackLabel"><span></span><span></span></div>
          <div id="scrub" role="slider" tabindex="0" aria-valuemin="0" aria-label="拖动动作时间轴">
            <canvas id="strip"></canvas><span class="cursor"></span>
          </div>
        </div>
        <div class="markerLine"><div id="marks"></div>${axe?'<button id="align" aria-pressed="false" title="只改变本页木击的播放时刻，完整实录保留">试听对齐版</button>':''}</div>
        <div id="example" hidden></div>
      </div>
    </article>
    <section id="film" class="stripbox"><div class="sectionHead"><h3>关键姿势</h3><span class="muted" id="frameMeta"></span></div><div id="cells"></div></section>
    <section class="stripbox layers"><div class="sectionHead"><h3>同步音效</h3><span class="muted" id="audMeta"></span></div><div id="events"></div></section>
    <div class="stateLine" id="stateLine"></div>
    <div class="caption">${ico('info',14)}<p>${t.preview?'F3 姿态预览，以每秒 6 姿播放。单人局没有同伴，未发生实际交互，也无同步音效。':'按每秒 20 步回放角色，固定脚点。背景用于衬托轮廓，保留人物姿态及命中、受击特效，省略地物与镜头。声音由原参数样本按触发时刻重放。'} 临时换装只改变外观。</p></div>`
  const actor=$('#actor'),scrub=$('#scrub'),pose=$('#pose'),state=$('#state'),stageEl=$('#stage')
  const playBtn=$('#play'),now=$('#now'),cursor=$('.cursor')
  const side=r=>face||r.face
  const timing=()=>Math.max(last/hz,...t.events.map(e=>e.step/hz+clip(e.key).duration))
  let length=timing()
  function draw(){
    const r=frames[step]
    stage(actor,r,side(r),look,quad,scene==='ink',showFx?{step,weapon:m.id}:null)
    const gear=r.gear.mainHand||r.gear.offHand||r.gear.waist
    const label=look!=='auto'?'外观对照 · '+outfits[look]:t.preview?'仅姿态预览':gear?names[gear]:r.wood?(r.wet?'湿柴':'干柴')+' × '+r.wood:'空手'
    pose.textContent=poseText(r)
    state.textContent=label
    actor.setAttribute('aria-label','老汀 · '+m.name+' · '+(quad?'四向':sides[side(r)])+' · '+pose.textContent+' · '+label)
    for(const el of $$('[data-face]'))el.setAttribute('aria-pressed',String(!quad&&el.dataset.face===side(r)))
    for(const el of $$('[data-step]'))el.classList.toggle('here',+el.dataset.step===step)
    const matching=keys.find(i=>signature(frames[i])===signature(r))
    for(const cell of $$('[data-key]')){
      const i=+cell.dataset.key
      cell.classList.toggle('selected',keys.includes(step)?step===i:i===matching)
    }
    $('#frameMeta').textContent=`第 ${step} / ${last} 步  ·  ${t.preview?'6 姿 / 秒':'20 步 / 秒'}`
    const changeText=weapon?'伤害 '+(r.hit?weapon.damage:0)+'　有效距离 '+weapon.rangeM+' m':r.gear.mainHand==='bucket'?(r.full?'桶满':'空桶'):r.gear.waist?(r.oil?'腰灯亮':'腰灯灭'):'背柴 '+r.wood+' 捆'
    $('#stateLine').innerHTML=t.preview?'仅姿态预览 · 无模拟数值':`<strong>实录状态</strong><span>生命 ${r.hp}</span><span>体力 ${+r.sp.toFixed(1)}</span><span>饱食 ${+r.food.toFixed(1)}</span><span>${changeText}</span><span>背包版本 ${r.rev}</span>`
  }
  function position(seconds,force=false){
    at=seconds
    const next=clamp(Math.floor(at*hz+.00001),0,last)
    if(force||step!==next){step=next;draw()}
    now.textContent=sec(at)
    cursor.style.left=at/length*100+'%'
    scrub.setAttribute('aria-valuenow',String(at*hz))
    scrub.setAttribute('aria-valuetext',`${sec(at)}，第 ${step} 步`)
  }
  function playing(value){
    live=value
    playBtn.innerHTML=ico(live?'pause':'play',21)
    playBtn.title=live?'暂停（空格）':'播放（空格）'
    playBtn.setAttribute('aria-label',playBtn.title)
  }
  function start(){
    halt()
    if(fresh||at>=length-.001)position(0)
    fresh=false
    playing(true)
    play(t.events,length,at,+speed,position,()=>{if(looped){position(0);start()}},()=>playing(false))
  }
  function seek(n){
    halt();fresh=false
    position(clamp(Math.round(n)/hz,0,length))
  }
  const toggle=()=>live?halt():start()
  const nudge=d=>seek(clamp(step+d,0,last))
  function paintKeys(){
    $$('#cells canvas').forEach((c,i)=>{
      const r=frames[keys[i]]
      thumb(c,r,side(r),look,178,152)
    })
  }

  function tracks(){
    const v=fitCanvas($('#strip'))
    if(!v)return
    const {g,w,h}=v
    const contacts=axe?db.woodHits.filter(i=>frames[i]?.pose==='work'):m.marks.map(([i])=>i)
    const hit=axe?'落斧':'节点',note=axe?'木击':'声音'
    const events=t.events.filter(e=>!axe||e.key==='chop')
    $('.trackLabel').innerHTML=`<span>${hit} <b>${contacts.length}</b></span><span>${note} <b>${events.length}</b></span>`
    const row=h*.4,row2=h*.80
    const x=i=>w*i/(hz*length)
    g.font='10px Consolas, monospace'
    g.fillStyle='#637775'
    for(let j=0;j<length-.01;j+=length>=4?1:length>=2?.5:.25){
      const a=w*j/length
      if(a>w-26)break
      g.fillStyle='#73817c'
      g.fillText(Number(j.toFixed(2))+'s',a,10)
      g.fillStyle='#e3e6dd'
      g.fillRect(a,15,1,h-15)
    }
    g.fillStyle='#f3ede0'
    g.fillRect(0,row-7,w,14)
    for(const i of contacts){
      const left=clamp(x(i),4,w-4)
      g.save();g.translate(left,row);g.rotate(Math.PI*.25)
      g.fillStyle='#c78b31'
      g.fillRect(-3.65,-3.65,7.3,7.3)
      g.restore()
    }
    g.fillStyle='#e3efea'
    g.fillRect(0,row2-.8,w,1.6)
    const scale=Math.max(.05,...events.map(e=>metrics[e.key].peak))
    for(const {key,step} of events){
      const s=clip(key)
      waveform(g,s,x(step),row2,w*s.duration/length,h*.39,'#16766f',scale)
    }
    scrub.title=axe?'金色菱形是第 4 姿的起点，青色波形只展示木击声。完整音轨包含结算和脚步。':'金色菱形表示评审节点，青色波形为各次声音的触发位置。'
  }
  const quickCue=()=>change==='-wet'&&m.cue==='step'?'wet':change==='-miss'&&m.cue==='impact'?'strike':m.cue
  function annotation(){
    const r=frames[step]
    return [sec(at),poseText(r),quad?'四向':sides[side(r)],weapon||wet?$('#variant').selectedOptions[0].textContent:'',
      aligned?'对齐版':'',look==='auto'?'':'外观 '+outfits[look]].filter(Boolean).join(' · ')
  }
  function loadTrack(){
    t=db.traces[m.id+change]
    if(aligned){
      const hits=db.woodHits.filter(i=>t.frames[i]?.pose==='work').map(step=>({key:'chop',step}))
      t={...t,events:[...hits,...t.events.filter(e=>e.key!=='chop')].sort((a,b)=>a.step-b.step)}
    }
    frames=t.frames;last=frames.length-1;length=timing()
    keys=keysFor(m,t)
    $('#end').textContent=sec(length)
    const points=aligned?(m.id==='chop'?[[15,'首声着木'],[45,'第二次'],[75,'第三次'],[105,'第四次']]:[[15,'首声着木'],[45,'第二次'],[72,'中断']]):m.marks
    $('#marks').innerHTML=points.map(([i,label])=>`<button data-step="${i}"><b>${(i/hz).toFixed(2)}</b>${change==='-miss'&&label.includes('回传')?'落空无撞击':label}</button>`).join('')
    $('#cells').innerHTML=keys.map(i=>`<button data-key="${i}" title="${poseText(frames[i])} · ${sec(i/hz)}"><canvas></canvas><span>${sec(i/hz)}</span></button>`).join('')
    const details=[...new Set(t.events.map(e=>e.key))]
    $('#audMeta').textContent=t.preview?'无实测声音':details.length?`${details.length} 种 · 共触发 ${t.events.length} 次`:'此段无音效触发'
    if(aligned)$('#audMeta').textContent='对齐版 · '+$('#audMeta').textContent
    const quick=$('#linkSound')
    if(quick&&!quick.hidden){
      const a=getCue(quickCue())
      $('#listen').innerHTML=ico('play',15)+'试听 · '+a.name
      $('#listen').onclick=e=>audition(a.id,e.currentTarget)
      $('#jump').onclick=()=>go(a)
    }
    $('#events').innerHTML=details.map(key=>{
      const sounds=t.events.filter(e=>key===e.key)
      const name=getCue(key).name
      return `<div class="mixRow"><button class="preview" data-hear="${key}" title="单独试听${name}" aria-label="单独试听${name}">${ico('play',14)}${name}</button><div class="times">
      ${sounds.map(e=>`<button data-step="${e.step}" title="定位${name}">${sec(e.step/hz)}</button>`).join('')}</div>
      <button class="see" data-sound="${key}">评审 ${ico('next',14)}</button></div>`
    }).join('')
    for(const el of $$('[data-step]'))el.onclick=()=>seek(+el.dataset.step)
    for(const el of $$('[data-key]'))el.onclick=()=>seek(+el.dataset.key)
    for(const el of $$('[data-hear]'))el.onclick=()=>audition(el.dataset.hear,el)
    for(const el of $$('[data-sound]'))el.onclick=()=>go(getCue(el.dataset.sound))
    scrub.setAttribute('aria-valuemax',String(length*hz))
    bindSeek(scrub,length*hz,seek)
    position(at,true)
    paintKeys()
    tracks()
  }
  if(axe)$('#align').onclick=()=>{
    halt();aligned=!aligned
    $('#align').setAttribute('aria-pressed',String(aligned))
    $('#align').textContent=aligned?'回听实录':'试听对齐版'
    const intro=$('#example')
    intro.hidden=!aligned
    intro.textContent='正在试听建议节奏 · 只把木击移到 '+(m.id==='chop'?4:2)+' 次落斧处。评审依据仍为原始记录。'
    at=0;fresh=true
    loadTrack();start()
  }
  if(fx)$('#feedback').onclick=()=>{
    showFx=!showFx
    $('#feedback').setAttribute('aria-pressed',String(showFx))
    draw()
  }
  function changeView(){
    stageEl.dataset.bg=scene
    $('#quad').setAttribute('aria-pressed',String(quad))
    stageEl.classList.toggle('quad',quad)
    if(fx)$('#feedback').hidden=quad
    if($('#follow'))$('#follow').setAttribute('aria-pressed',String(!face&&!quad))
    draw();paintKeys()
  }
  for(const el of $$('[data-face]'))el.onclick=()=>{
    quad=false
    face=el.dataset.face
    changeView()
  }
  if(m.id==='turn'){
    const follow=document.createElement('button')
    follow.id='follow';follow.textContent='跟随'
    follow.onclick=()=>{face=null;quad=false;changeView()}
    $('.directions').append(follow)
    follow.title='跟随实录转向'
    follow.setAttribute('aria-pressed','true')
  }
  $('#scene').onchange=e=>{defaultScene=scene=e.target.value;changeView()}
  $('#look').onchange=e=>{look=e.target.value;changeView()}
  $('#quad').onclick=()=>{quad=!quad;changeView()}
  if($('#variant'))$('#variant').onchange=e=>{
    halt();change=e.target.value;at=m.at/hz;fresh=true;loadTrack()
  }
  $('#play').onclick=toggle
  $('#reset').onclick=()=>{fresh=true;start()}
  $('#back').onclick=()=>nudge(-1)
  $('#forward').onclick=()=>nudge(1)
  const loopBtn=$('#loop')
  loopBtn.setAttribute('aria-pressed',String(looped))
  loopBtn.onclick=()=>{
    looped=!looped
    loopBtn.setAttribute('aria-pressed',String(looped))
  }
  $('#speed').onchange=e=>{speed=e.target.value;if(live)start()}
  const deck=$('#deck')
  function expand(on){
    deck.classList.toggle('enlarged',on)
    document.body.classList.toggle('expanded',on)
    const btn=$('#expand')
    btn.innerHTML=ico(on?'exit':'full',17)
    btn.title=on?'退出放大（Esc）':'放大预览'
    btn.setAttribute('aria-label',btn.title)
    for(const e of [$('.mast'),$('#library'),$('#verdict'),...$$('#workspace > :not(#deck)')])e.inert=on
    if(on)btn.focus()
  }
  $('#expand').onclick=()=>expand(!deck.classList.contains('enlarged'))
  bindVolume()
  loadTrack()
  const ro=new ResizeObserver(()=>{draw();tracks()})
  ro.observe(actor);ro.observe(scrub)
  return {toggle,nudge,annotation,quickCue,escape:()=>expand(false),destroy(){if(deck.classList.contains('enlarged'))expand(false);ro.disconnect();halt()}}
}
