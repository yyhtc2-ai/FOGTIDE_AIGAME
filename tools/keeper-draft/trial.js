import {db,$,$$,ico,actions,fitCanvas} from '../keeper-review/base'
import {halt,volume,bindVolume,unlock,hitSound} from './sound'
import {pen} from './ink'
import {isWeapon,armed,pose,hitStep,readyAgain,stride,clamp} from './motion'
import {perform,trainingTarget} from './scene'
import {sceneName,scenery,bindScene} from './reel'

const kit={empty:'空手',spear:'潮叉',hammer:'碎岩锤'}
const keys=['empty','spear','hammer']
export const canAttack=(weapon,active)=>isWeapon(weapon)&&!active

// A fixed-foot fitting stage, not a miniature copy of the game. Timing comes from the proposed tracks.
// Keyboard, mouse and touch all go through the same weapon check.
export function trial(go,initial={}){
  const root=$('#overview')
  root.innerHTML=`<div class="overviewTop">
      <div><div class="eyebrow">老汀<span>/</span>操作试演</div><h1>左右移动与持械攻击</h1></div>
      ${volume()}
    </div>
    <div class="practice">
      <div class="practiceLeft">
        <article class="deck">
          <div class="stage" id="stage" data-bg="${sceneName()}">
            <canvas id="actor" role="img" aria-label="老汀操作试演"></canvas>
            <div class="stageTools">${scenery()}<button id="surface" aria-pressed="false">干地</button><button id="dummy" aria-pressed="true">木靶命中</button></div>
            <div id="state"></div><div id="pose"></div>
          </div>
          <div class="trialPad">
            <button data-move="-1" aria-label="按住向左">${ico('past')}向左 <kbd>A</kbd></button>
            <button data-move="1" aria-label="按住向右">向右 ${ico('next')}<kbd>D</kbd></button>
            <button id="sprint" aria-pressed="false">奔跑 <kbd>Shift</kbd></button>
            <button id="attack" class="solid" disabled><span id="attackText">需持武器</span><kbd>J</kbd></button>
          </div>
        </article>
        <div class="caption">${ico('info',15)}<p>按住左右键看步态，点干地或湿地可切换足音。按住 Shift 或点“奔跑”切换速度。按 J 或点攻击可试武器。此处固定脚点，靶位跟随朝向和武器自动对齐，便于检查命中与落空。不会读写游戏存档。</p></div>
      </div>
      <div class="trialAside">
        <section class="judgement">
          <div class="sectionHead"><h3>${ico('hand',17)}手持装备</h3><small>数字键 1 – 3</small></div>
          <div class="kitChoice">${keys.map((key,i)=>`<button data-equip="${key}" aria-pressed="${i===0}"><canvas aria-hidden="true"></canvas><span>${kit[key]}</span><kbd>${i+1}</kbd></button>`).join('')}</div>
          <div class="trialRule" id="trialRule"></div>
          <div id="timing"></div>
          <div class="recovery"><i></i></div>
          <button id="toWeapon" class="see"></button>
        </section>
        <section class="opinion">
          <div class="sectionHead"><h3>${ico('list')}本次试演</h3><button id="clearTrial">清空记录</button></div>
          <div class="trialStats">
            <div>出招<b id="strikes">0</b></div><div>命中<b id="hits">0</b></div><div>合计伤害<b id="damage">0</b></div>
          </div>
          <div class="logLine" id="result" role="status">未装备武器，攻击已禁用。</div>
          <div id="history"></div>
        </section>
      </div>
    </div>`
  const c=$('#actor'),btn=$('#attack'),run=$('#sprint'),hint=$('#result')
  const meters={strikes:0,hits:0,damage:0}
  let equipped='empty',facing=1,sprint=false,hit=true,action=null,ctrl=false,now=performance.now()
  let wet=!!initial.wet
  let phase=0,mode='idle',raf=0,old=-1,hidden=false
  const held=new Map(),savings=[]
  bindVolume();bindScene()
  for(const el of $$('[data-equip]')){
    const cv=$('canvas',el),id=el.dataset.equip
    cv.width=126;cv.height=126
    const k=pen(cv.getContext('2d'))
    k.put(id==='empty'?63:46,116,0,()=>perform(k,'idle',0,{pose:armed(pose('idle',8),id),plain:true}),.63)
    el.onclick=()=>equip(id)
  }
  function stats(){
    for(const [k,n] of Object.entries(meters))$('#'+k).textContent=String(n)
    $('#history').innerHTML=savings.map(s=>'<p>'+s+'</p>').join('')
  }
  function log(msg){savings.unshift(msg);savings.length=Math.min(savings.length,4);stats()}
  function buttons(){
    const ready=canAttack(equipped,action)
    btn.disabled=!ready
    $('#attackText').textContent=action?(action.applied?'收招中':'出招中'):!ready?'需持武器':'攻击'
    for(const el of $$('[data-equip]')){
      el.setAttribute('aria-pressed',String(equipped===el.dataset.equip))
      el.disabled=!!action
    }
    $('#dummy').disabled=!!action
    $('#clearTrial').disabled=!!action
    $('#dummy').textContent=hit?(equipped==='hammer'?'石靶命中':'木靶命中'):'挥空对照'
    $('#dummy').setAttribute('aria-pressed',String(hit))
    $('#surface').textContent=wet?'湿地':'干地'
    $('#surface').setAttribute('aria-pressed',String(wet))
    run.setAttribute('aria-pressed',String(sprint||ctrl))
    const w=db.weapons[equipped]
    $('#timing').innerHTML=w?`<p><span>接触时刻</span><b>${w.windup.toFixed(2)} 秒</b></p><p><span>收招用时</span><b>${w.recovery.toFixed(2)} 秒</b></p><p><span>命中伤害</span><b>${w.damage} 点</b></p>`:''
    $('#trialRule').textContent=w?(equipped==='spear'?'握住长柄，向角色朝向直线送叉。':'双手抡起，落锤后保留完整恢复动作。'):'空手只能移动。选中潮叉或碎岩锤，才能开始攻击。'
    $('#toWeapon').innerHTML=(w?'查看'+w.name+'动作':'查看换装动作')+ico('arrow',16)
  }
  function equip(id){
    if(action||!(keys.includes(id)))return
    if(equipped!==id){halt();equipped=id;$('.recovery i').style.width='0%'}
    hint.textContent=isWeapon(id)?'已装备'+kit[id]+'，可以攻击。':'空手状态，攻击已禁用。'
    buttons();old=-1
  }
  function attack(){
    if(!canAttack(equipped,action)){
      if(!action)hint.textContent='空手无法攻击，未触发动作、声音或伤害。'
      return
    }
    halt();unlock()
    const t=db.traces[equipped+(hit?'':'-miss')]
    action={id:equipped,start:performance.now(),hit,index:0,events:t.mix,side:facing,applied:false}
    meters.strikes++
    stats()
    hint.textContent=kit[equipped]+' · 起手'
    buttons()
  }
  function movement(){
    const d=[...held.values()].at(-1)||0
    for(const el of $$('[data-move]'))el.setAttribute('aria-pressed',String(d===Number(el.dataset.move)))
    if(d&&!action)facing=d
  }
  function startMove(key,d){
    unlock()
    held.set(key,d);movement()
  }
  function endMove(key){held.delete(key);movement()}
  function advance(ms){
    const delta=Math.min(.075,Math.max(0,(ms-now)/1000))
    now=ms
    if(action){
      const a=action,t=(ms-a.start)/50
      while(a.index<a.events.length&&a.events[a.index].step<=t)hitSound(a.events[a.index++])
      if(!a.applied&&t>=hitStep(a.id)){
        a.applied=true
        $('#attackText').textContent='收招中'
        const w=db.weapons[a.id]
        if(a.hit){meters.hits++;meters.damage+=w.damage}
        const msg=kit[a.id]+' · '+(a.hit?'命中 '+w.damage+' 点':'落空，0 点')+' · '+(a.hit?'挥击、撞击、回应':'仅挥击')
        hint.textContent=msg
        log(msg)
      }
      const end=readyAgain(a.id)
      $('.recovery i').style.width=clamp(t/end)*100+'%'
      if(t>=end){
        action=null;mode='idle';phase=0
        movement();buttons()
      }
    }
    const next=action?action.id:held.size?(ctrl||sprint?'run':'walk'):'idle'
    if(next!==mode){mode=next;phase=0;old=-1}
    const before=phase
    phase+=delta*20
    if(mode==='walk'||mode==='run'){
      const w=mode==='run'?4.1:4.55
      const i=Math.floor(phase/w)
      if(i>Math.floor(before/w)){
        const track=db.traces[mode+(wet?'-wet':'')].mix
        hitSound(track[(i-1)%track.length])
      }
    }
    const s=action?Math.max(0,(ms-action.start)/50):phase
    if(mode==='idle'&&Math.floor(phase*2)===old)return
    old=Math.floor(phase*2)
    const canvas=fitCanvas(c,1.5)
    if(!canvas)return
    const {g,w,h}=canvas,k=pen(g)
    const zoom=Math.min(w/472,h/249),d=action?.side||facing
    k.put(w/2,h/2+zoom*80,0,()=>{
      if(isWeapon(equipped)&&hit)trainingTarget(k,equipped,action?s:0,true)
      if(action)perform(k,action.id,s,{miss:!action.hit,fx:true,practice:true})
      else{
        const moving=mode!=='idle',duration=mode==='run'?4.1:4.55
        const p=moving?stride(phase%(2*duration),[0,duration,duration*2],mode==='run'):pose('idle',phase)
        if(isWeapon(equipped))armed(p,equipped,Math.sin(phase*(moving?.72:.13)))
        perform(k,mode,phase,{pose:p,plain:true})
      }
    },zoom*d,zoom)
    const label=action?kit[action.id]+(action.applied?' · 回收':' · 发力'):({walk:'行走',run:'奔跑',idle:'待机'})[mode]
    $('#state').textContent=(d>0?'向右':'向左')+' · '+kit[equipped]
    $('#pose').textContent=label
    c.setAttribute('aria-label',$('#state').textContent+' · '+label)
  }
  const frame=t=>{if(!hidden)advance(t);raf=requestAnimationFrame(frame)}
  $('#attack').onclick=attack
  $('#dummy').onclick=()=>{if(!action){hit=!hit;buttons();old=-1}}
  $('#surface').onclick=()=>{wet=!wet;buttons()}
  $('#sprint').onclick=()=>{sprint=!sprint;buttons()}
  $('#toWeapon').onclick=()=>go(actions.find(a=>a.id===(isWeapon(equipped)?equipped:'gear')),isWeapon(equipped)&&!hit?'-miss':'',null,facing<0?'W':'E')
  $('#clearTrial').onclick=()=>{
    if(action)return
    meters.strikes=meters.hits=meters.damage=0
    savings.length=0;stats();hint.textContent='已清空本次试演记录。'
  }
  for(const el of $$('[data-move]')){
    el.onpointerdown=e=>{e.preventDefault();el.setPointerCapture(e.pointerId);startMove(e.pointerId,Number(el.dataset.move))}
    el.onlostpointercapture=el.onpointerup=el.onpointercancel=e=>endMove(e.pointerId)
  }
  const arrows={a:-1,d:1,arrowleft:-1,arrowright:1}
  function down(e){
    if(e.ctrlKey||e.metaKey||e.altKey||e.isComposing||$('#dialog').open||e.target.matches('select,input'))return
    const key=e.key.toLowerCase()
    if(!['shift','1','2','3','j',...Object.keys(arrows)].includes(key))return
    e.preventDefault()
    if(e.repeat)return
    if(key==='j')attack()
    else if(arrows[key])startMove(key,arrows[key])
    else if(key==='shift'){ctrl=true;buttons()}
    else equip(keys[Number(key)-1])
  }
  function up(e){
    const key=e.key.toLowerCase()
    if(arrows[key])endMove(key)
    if(key==='shift'){ctrl=false;buttons()}
  }
  function reset(){
    halt()
    held.clear();ctrl=false;movement()
    action=null;mode='idle';phase=0;old=-1
    $('.recovery i').style.width='0%'
    buttons()
  }
  function visibility(){hidden=document.hidden;reset()}
  window.addEventListener('keydown',down)
  window.addEventListener('keyup',up)
  window.addEventListener('blur',reset)
  document.addEventListener('visibilitychange',visibility)
  facing=initial.side==='W'?-1:1
  hit=!initial.miss
  sprint=initial.sprint===true
  if(isWeapon(initial.equipped))equip(initial.equipped)
  else buttons()
  frame(now)
  return {reset,stop(){
    cancelAnimationFrame(raf);halt()
    window.removeEventListener('keydown',down)
    window.removeEventListener('keyup',up)
    window.removeEventListener('blur',reset)
    document.removeEventListener('visibilitychange',visibility)
  }}
}
