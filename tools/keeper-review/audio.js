import {$,$$,db,cues,actions,clamp,getCue,sec,fitCanvas,bindSeek,ico,options} from './base'
import {play,halt,clip,dbfs,metrics,volume,bindVolume,waveform} from './player'

const pick=(sel,omit)=>[...new Set(cues.map(c=>c.group))].map(group=>`<optgroup label="${group}">${options(cues.filter(c=>c.id!==omit&&c.group===group).map(c=>[c.id,c.name]),sel)}</optgroup>`).join('')
const fmt=n=>n.toFixed(1).replace('-','−')
const row=(letter,item)=>{
  const k=item.id,m=metrics[k]
  return `<section class="sample ${letter}" data-sample="${letter}">
    <div class="sampleTop">
      <span class="letter">${letter}</span>${letter==='A'?`<h2>${item.name}</h2>`:`<select aria-label="选择对照音效" id="compare"></select>`}
      <button class="audition" id="hear${letter}" aria-label="播放${letter}"><span>${ico('play',15)}</span>试听</button>
    </div>
    <div class="waveBox">
      <div class="ears"><span>L</span><span>R</span></div>
      <div class="seekWave" tabindex="0" role="slider" aria-valuemin="0" aria-valuemax="${clip(k).duration}" aria-valuenow="0" aria-label="${letter} · ${item.name}试听位置">
        <canvas></canvas><div class="needle" hidden></div>
      </div>
    </div>
    <div class="measures">
      <div>有效时长 <b>${Math.round(m.duration*1000)} ms</b></div>
      <div>峰值 <b>${fmt(dbfs(m.peak))} dBFS</b></div>
      <div>均方根 <b>${fmt(dbfs(m.rms))} dBFS</b></div>
    </div>
  </section>`
}

function peakReview(){
  const list=db.audio.levels
  const max=Math.max(1,...list.flatMap(v=>v.pairs.map(Math.abs)))
  return `<section class="stripbox peakCheck">
    <div class="sectionHead"><h3>黑潮预告与命中声的峰值差</h3><span class="muted">每档 ${list[0].pairs.length} 组</span></div>
    <p>正值表示预告峰值更高。制作单要求预告峰值低于命中声。</p>
    ${list.map((v,j)=>`<div class="sampleGrid">
      <div><b>${v.rate/1000} kHz</b><small>中位差 ${v.median.toFixed(1)} dB</small></div>
      <div class="peakBars" data-group="${j}">${v.pairs.map((val,i)=>`<button type="button" data-seed="${i}" aria-label="${v.rate/1000} kHz 第 ${i+1} 组相差 ${val.toFixed(2)} dB" title="第 ${i+1} 组 · ${val.toFixed(2)} dB"><i style="height:${Math.max(3,Math.abs(val)*100/max)}%;background:${val>0?'#c08536':'#13776f'}"></i></button>`).join('')}</div>
    </div>`).join('')}
    <p id="levelRead" aria-live="polite"></p>
    <p>点击柱形可核对同一种子的两次测量。每组使用同一段底噪合成预告和命中，独立测量左右声道中的最大振幅。此处的实测数据与上方固定试听样本相互独立。</p>
  </section>`
}

export function audio(item,go){
  let b=getCue(item.compare),current='',base=0,local=false
  const root=$('#workspace')
  root.innerHTML=`
    <div class="titleRow"><div class="titleGroup"><button class="showList" aria-label="展开目录">${ico('list')}</button>
     <div><div class="eyebrow">老汀<span>/</span>${item.group}</div><h1>${item.name} <small>${item.code}</small></h1></div></div>
     <div class="controls audioTop">${volume()}</div>
    </div>
    <section class="soundDesk">
      <div class="sectionHead"><h3>${ico('phones')} 双声道对照</h3><label><input id="selfScale" type="checkbox">分别放大波形</label></div>
      <div id="ab"></div>
      <div class="abTransport">
        <button id="pair" class="solid">${ico('play',16)}依次试听 A / B</button>
        <button id="mix">${ico('layers',16)}同时试听</button>
        <button id="toB" title="打开对照项的评审">评审 B ${ico('arrow',16)}</button>
      </div>
      <div class="differences" id="diff"></div>
    </section>
    ${['warning','impact'].includes(item.id)?peakReview():''}
    <section class="stripbox attached"><div class="sectionHead"><h3>关联动作</h3><span class="muted">点击回看声画时机</span></div><div id="related"></div></section>
    <div class="caption">${ico('info',14)}<p>原音量比例，24 kHz 双声道。两段共用时间刻度和默认振幅比例。有效时长计至最后一个绝对振幅超过 0.00001 的采样点，试听保留 60 毫秒尾部。均方根使用 2 秒固定窗，峰值不代表主观响度。</p></div>`
  bindVolume()
  if($('#levelRead')){
    const read=i=>{
      $('#levelRead').textContent='第 '+(i+1)+' 组　'+db.audio.levels.map(v=>v.rate/1000+' kHz  '+v.pairs[i].toFixed(2)+' dB').join('　')
      for(const el of $$('[data-seed]')){
        el.setAttribute('aria-pressed',String(+el.dataset.seed===i))
        el.tabIndex=+el.dataset.seed===i?0:-1
      }
    }
    for(const el of $$('[data-seed]')){
      el.onclick=()=>read(+el.dataset.seed)
      el.onkeydown=e=>{
        if(!['ArrowLeft','ArrowRight'].includes(e.key))return
        e.preventDefault();e.stopPropagation()
        const next=e.key==='ArrowLeft'?el.previousElementSibling:el.nextElementSibling
        if(next){next.click();next.focus()}
      }
    }
    read(0)
  }
  const slots=()=>({A:item,B:b})
  const cursor={A:0,B:0}
  const maxTime=()=>Math.max(clip(item.id).duration,clip(b.id).duration)
  function draw(){
    for(const [letter,o] of Object.entries(slots())){
      const el=$('.sample.'+letter),s=clip(o.id)
      const v=fitCanvas($('canvas',el))
      if(!v)continue
      const {g,w,h}=v
      const full=maxTime(),width=w*s.duration/full,peak=local?metrics[o.id].peak:Math.max(metrics[item.id].peak,metrics[b.id].peak)
      const color=letter==='A'?'#3daea1':'#e6ae5d'
      g.fillStyle='#ffffff07';g.fillRect(0,0,width,h-16)
      g.fillStyle='#ffffff25'
      for(const y of [.25,.75])g.fillRect(0,(h-16)*y,w,.8)
      g.font='10px Consolas,monospace'
      for(let n=0;n<full;n+=full<=.4?.05:full<=.9?.1:.2){
        const x=n*w/full
        g.fillStyle='#ffffff16';g.fillRect(x,0,.8,h-15)
        g.fillStyle='#afc9c4'
        if(x<w-36)g.fillText(sec(n),x,h-2)
      }
      for(const ch of [0,1])waveform(g,s,0,(h-16)*(.25+ch*.5),width,(h-16)*.48,color,peak,ch,1.45)
    }
  }
  function mark(letter,val,visible=true){
    const el=$('.sample.'+letter),n=$('.needle',el)
    n.hidden=!visible
    n.style.left=val/maxTime()*100+'%'
    const track=$('.seekWave',el)
    track.setAttribute('aria-valuenow',String(val))
    track.setAttribute('aria-valuetext',sec(val))
  }
  function reset(){
    current=''
    for(const letter of ['A','B']){
      $('#hear'+letter).innerHTML=ico('play',15)+'试听'
      $('.sample.'+letter).classList.remove('sounding')
    }
    $('#pair').innerHTML=ico('play',16)+'依次试听 A / B'
    $('#mix').innerHTML=ico('layers',16)+'同时试听'
  }
  function playMode(mode){
    const repeat=mode===current
    halt()
    if(repeat)return
    current=mode
    const solo=['A','B'].includes(mode)
    const aLen=clip(item.id).duration,bLen=clip(b.id).duration
    const second=mode==='pair'?Math.ceil((aLen+.22)*db.hz):0
    const entries=solo?[{key:slots()[mode].id,step:0}]:[{key:item.id,step:0},{key:b.id,step:second}]
    const dur=solo?clip(slots()[mode].id).duration:Math.max(aLen,bLen+second/db.hz)
    base=solo&&cursor[mode]<dur-.001?cursor[mode]:0
    cursor.A=cursor.B=0
    const btn=solo?$('#hear'+mode):$('#'+mode)
    btn.innerHTML=ico('stop',15)+'停止'
    for(const letter of ['A','B'])mark(letter,0,false)
    play(entries,dur,base,1,t=>{
      for(const [letter,o] of Object.entries(slots())){
        if(solo&&mode!==letter)continue
        const time=t-(letter==='B'?second/db.hz:0),len=clip(o.id).duration
        mark(letter,clamp(time,0,len),time>=0)
        $('.sample.'+letter).classList.toggle('sounding',time>=0&&time<len)
      }
    },null,reset)
  }
  function setup(){
    $('#ab').innerHTML=row('A',item)+row('B',b)
    $('#compare').innerHTML=pick(b.id,item.id)
    $('#compare').onchange=e=>{
      halt();cursor.A=cursor.B=0
      b=getCue(e.target.value)
      setup()
    }
    const diff=dbfs(metrics[item.id].peak)-dbfs(metrics[b.id].peak)
    $('#diff').innerHTML=`A 的峰值比 B ${Math.abs(diff)<.05?'相差不到 0.1 dB':(diff>=0?'高 ':'低 ')+'<b>'+Math.abs(diff).toFixed(1)+' dB</b>'}<span>·</span>${local?'各自放大，仅影响显示':'两段波形共用振幅比例'}`
    for(const [letter,o] of Object.entries(slots())){
      $('#hear'+letter).onclick=()=>playMode(letter)
      const el=$('.sample.'+letter+' .seekWave'),dur=clip(o.id).duration
      el.setAttribute('aria-valuemax',String(dur))
      bindSeek(el,maxTime(),val=>{
        halt();cursor[letter]=clamp(val,0,dur)
        mark(letter,cursor[letter])
      })
    }
    draw()
  }
  $('#selfScale').onchange=e=>{
    local=e.target.checked
    draw()
    $('#diff').lastChild.textContent=local?'各自放大，仅影响显示':'两段波形共用振幅比例'
  }
  $('#pair').onclick=()=>playMode('pair')
  $('#mix').onclick=()=>playMode('mix')
  $('#toB').onclick=()=>go(b)
  const refers=[]
  for(const a of actions){
    const variants=['','-wet','-miss'].filter(t=>db.traces[a.id+t]?.events.some(e=>e.key===item.id))
    if(variants.length)refers.push({a,variant:variants[0]})
  }
  $('#related').innerHTML=refers.length?refers.map(({a,variant},i)=>`<button data-link="${i}">${a.name}${variant==='-wet'?' · 淋湿':''} ${ico('next',14)}</button>`).join(''):'此音效用于环境、威胁或界面对照，当前动作片段中没有触发。'
  for(const el of $$('[data-link]'))el.onclick=()=>{
    const {a,variant}=refers[+el.dataset.link]
    go(a)
    if(variant){$('#variant').value=variant;$('#variant').dispatchEvent(new Event('change'))}
  }
  setup()
  const ro=new ResizeObserver(draw)
  ro.observe($('#ab'))
  const annotation=()=>'A '+item.name+' / B '+b.name
  return {annotation,toggle:()=>playMode(current||'A'),nudge:d=>playMode(d===1?'B':'A'),destroy(){ro.disconnect();halt()}}
}
