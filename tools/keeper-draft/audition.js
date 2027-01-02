import {db,$,$$,actions,getCue,ico,sec,fitCanvas,bindSeek,clamp} from '../keeper-review/base'
import {volume,bindVolume,play,halt,dbfs,listen,waveform,soundPair,duration} from './sound'
import {heading} from './reel'

const fixed=n=>n.toFixed(1).replace('-','−')
const row=(id,title,s)=>`<section class="sample ${id}">
  <div class="sampleTop"><span class="letter">${id}</span><h2>${title}</h2>
    <button class="audition" id="hear${id}" aria-label="试听${title}">${ico('play',15)}试听</button>
  </div>
  <div class="waveBox">
    <div class="ears"><span>L</span><span>R</span></div>
    <div class="seekWave" tabindex="0" role="slider" aria-label="${title}定位" aria-valuenow="0" aria-valuemin="0" aria-valuemax="${s.duration}"><canvas></canvas><div class="needle" hidden></div></div>
  </div>
  <div class="measures"><div>有效时长 <b>${Math.round(s.last*1000)} ms</b></div><div>峰值 <b>${fixed(dbfs(s.peak))} dBFS</b></div><div>采样率 <b>24 kHz</b></div></div>
</section>`
function warning(item){
  if(item.id!=='warning')return ''
  const gain=dbfs(item.gain/getCue('impact').gain)
  return `<div class="stripbox peakCheck"><div class="sectionHead"><h3>预告和命中的峰值顺序</h3><span class="muted">64 组对照</span></div>
    <p>每档独立测试 32 组。用优化版增益折算后，检查预告峰值是否低于命中。</p>
    ${db.audio.levels.map(q=>{
      const count=q.pairs.filter(v=>v+gain<0).length
      return `<div class="testLine"><strong>${q.rate/1000} kHz</strong><span>中位差 ${fixed(q.median)} → ${fixed(q.median+gain)} dB</span><b>${count} / ${q.pairs.length} 达标</b></div>`
    }).join('')}
    <p>估算依据为上一轮的 32 组噪声种子，比较预告与标准潮叉撞击的最大采样振幅。实际响度还需结合播放设备判断。</p>
  </div>`
}
export function audition(a,go){
  const {original:A,proposed:B}=soundPair(a)
  const longest=Math.max(A.duration,B.duration),gap=.24
  const both={rate:A.rate,n:A.n+B.n+gap*A.rate,duration:A.duration+gap+B.duration,peak:Math.max(A.peak,B.peak),
    channels:A.channels.map((v,i)=>{
      const out=new Float32Array(A.n+B.n+gap*A.rate)
      out.set(v);out.set(B.channels[i],A.n+gap*A.rate)
      return out
    })}
  const samples={A,B,pair:both}
  const uses=[]
  for(const m of actions)for(const variant of ['','-wet','-miss']){
    const mix=db.traces[m.id+variant]?.mix
    if(!mix)continue
    for(const e of mix.filter(e=>e.key===a.id)){
      if(uses.some(v=>v.m===m&&v.e.label===e.label))continue
      uses.push({m,e,variant})
    }
  }
  const useHTML=uses.map(({m,e,variant},j)=>`<div class="useRow"><button data-use="${j}" class="preview">${ico('play',14)}${e.label}</button>
    <span>${e.rate.toFixed(2)}×　${Math.round(e.gain*100)}%　${Math.round(duration(e)*1000)} ms</span>
    <button data-jump="${j}">${m.name}${variant==='-wet'?' · 湿':''}${ico('next',14)}</button>
  </div>`).join('')
  const same=a.untouched
  $('#workspace').innerHTML=heading(a,volume())+`
    <section class="soundDesk">
    <div class="sectionHead"><h3>${ico('phones')} 原声与优化声</h3><label><input type="checkbox" id="scale">分别放大波形</label></div>
    ${row('A','原始素材',A)}
    ${row('B',same?'原样复用':'优化版',B)}
    <div class="abTransport">
      <button id="pair" class="solid">${ico('play',16)}依次试听 A / B</button>
      <div class="mixValue">${a.rate.toFixed(2)}× 速度<span>·</span>${Math.round(a.gain*100)}% 增益</div>
    </div>
    <div class="differences">${same?'标准音保留原始样本。':`优化版时长 ${Math.round(B.last*1000)} ms<span>·</span>峰值变化 ${fixed(dbfs(B.peak/A.peak))} dB`}</div>
    </section>
    ${warning(a)}
    <section class="stripbox attached"><div class="sectionHead"><h3>复用场景</h3><span class="muted">${uses.length?'速度 · 增益 · 片段时长':'对照素材'}</span></div>
      <div id="uses">${useHTML||'<p>保留为环境或战斗参照，本轮没有分配给其他动作。</p>'}</div>
    </section>
    <div class="caption">${ico('info',14)}<p>上下两段默认共用时轴和振幅比例。分开放大只影响波形。点下方播放键可听该动作的实际截取片段，各动作可使用不同参数。有效时长截止到振幅最后一次超过 0.00001 的位置。</p></div>`
  let active='',cursors={A:0,B:0},stamp='原声 / 优化声'
  const mark=(k,t)=>{stamp=(k==='A'?'A 原声':same?'B 原样复用':'B 优化声')+' · '+Math.round(t*1000)+' ms'}
  const ctl={A:$('#hearA'),B:$('#hearB'),pair:$('#pair')}
  const orig=Object.fromEntries(Object.entries(ctl).map(([key,el])=>[key,el.innerHTML]))
  function cursor(k,t,show=true){
    const el=$('.'+k+' .seekWave'),n=$('.needle',el)
    n.hidden=!show;n.style.left=t/longest*100+'%'
    el.setAttribute('aria-valuenow',String(t))
    el.setAttribute('aria-valuetext',sec(t))
  }
  function reset(){
    active=''
    for(const [key,el] of Object.entries(ctl))el.innerHTML=orig[key]
    for(const c of $$('.sample'))c.classList.remove('sounding')
  }
  function start(which){
    const stop=active===which
    halt()
    if(stop)return
    const from=cursors[which]&&cursors[which]<samples[which].duration-.001?cursors[which]:0
    cursors={A:0,B:0}
    active=which
    mark(which==='pair'?'A':which,from)
    ctl[which].innerHTML=ico('stop',15)+'停止'
    for(const k of ['A','B'])cursor(k,0,false)
    play(samples[which],from,1,t=>{
      for(const k of ['A','B']){
        if(which!=='pair'&&which!==k)continue
        const pos=t-(which==='pair'&&k==='B'?A.duration+gap:0)
        $('.'+k).classList.toggle('sounding',pos>=0&&pos<samples[k].duration)
        cursor(k,clamp(pos,0,samples[k].duration),pos>=0)
        if(pos>=0&&pos<=samples[k].duration)mark(k,pos)
      }
    },reset)
  }
  function paint(){
    for(const key of ['A','B']){
      const s=samples[key],v=fitCanvas($('.'+key+' .seekWave canvas'))
      if(!v)continue
      const {g,w,h}=v,n=w*s.duration/longest
      g.fillStyle='#ffffff0c';g.fillRect(0,0,n,h-16)
      g.font='10px Consolas,monospace'
      let interval=longest<.26?.05:longest<.65?.1:longest<1.1?.2:.25
      if(w<355&&longest/interval>5)interval*=2
      for(let i=0;i<longest;i+=interval){
        const x=w*i/longest
        g.fillStyle='#ffffff20';g.fillRect(x,0,1,h-14)
        if(w-x>30){g.fillStyle='#b4d2cc';g.fillText(sec(i),x,h-2)}
      }
      for(let ch=0;ch<2;ch++){
        const y=(h-16)*(.25+ch*.5)
        g.fillStyle='#ffffff30';g.fillRect(0,y,w,1)
        waveform(g,s,0,y,n,(h-16)*.47,key==='A'?'#68cbb7':'#f3bf6c',$('#scale').checked?s.peak:both.peak,ch,1.5)
      }
    }
  }
  for(const [k,el] of Object.entries(ctl))el.onclick=()=>start(k)
  for(const k of ['A','B'])bindSeek($('.'+k+' .seekWave'),longest,t=>{
    halt()
    cursors[k]=Math.min(t,samples[k].duration)
    cursor(k,cursors[k]);mark(k,cursors[k])
  })
  for(const el of $$('[data-use]'))el.onclick=()=>{
    const {m,variant,e}=uses[+el.dataset.use]
    stamp=m.name+(variant==='-wet'?' · 湿':'')+' · '+e.label+' · '+sec(e.step/db.hz)
    listen([{...e,step:0}],el)
  }
  for(const el of $$('[data-jump]'))el.onclick=()=>{
    const {m,variant,e}=uses[+el.dataset.jump]
    go(m,variant,e.step)
  }
  $('#scale').onchange=paint
  bindVolume()
  const ro=new ResizeObserver(paint)
  ro.observe($('.soundDesk'));paint()
  return {toggle:()=>start(active||'pair'),nudge:d=>start(d<0?'A':'B'),note:()=>a.name+' · '+stamp,stop(){ro.disconnect();halt()}}
}
