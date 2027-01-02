import {$,$$,db,actions,cues,all,esc,ico,button,options,notify,sec} from '../keeper-review/base'
import {thumb} from './render'
import {clip,waveform,halt,soundPair,dbfs} from './sound'
import {reel} from './reel'
import {audition} from './audition'
import {trial} from './trial'

const title='老汀 · 动作与音效优化评审'
const store='fogtide.keeper-motion.proposal02'
const voteNames=['通过','再调','重做']
const tabNames={motion:'动作',audio:'音效'}
const pages={motion:actions,audio:cues},selected={motion:actions[0],audio:cues[0]}
const tabs=[['motion',ico('film'),'动作',actions.length],['audio',ico('wave'),'音效',cues.length],
  ['trial','<svg viewBox="0 0 24 24" class="ico" fill="none" width="20" height="20" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 6H18Q20 6 21 10L22 17Q22 21 19 19L16 16H8L5 19Q2 21 2 17L3 10Q4 6 6 6ZM6 11H10M8 9V13M15 12H15.2M18 10H18.2"/></svg>','试操作'],['overview',ico('grid'),'总览']]
let current=null,mode='',view=null,record={},persistent=true
const key=a=>a.kind+'/'+a.id
const memo=a=>record[key(a)]||{}
const marked=a=>Number.isInteger(memo(a).vote)
const count=()=>all.filter(marked).length
const label=a=>a.priority===2?'重点复核':a.priority===0?'仅预演':a.untouched?'原样复用':a.kind==='motion'?'动作优化':'调整混音'
const tag=a=>`<span class="tag lv${a.priority}"><i></i>${label(a)}</span>`
const normalise=x=>String(x).trim().toLowerCase()
const matches=(a,s)=>normalise([a.id,a.code,a.group,a.name,a.headline,a.before,a.change,a.check,memo(a).note].join(' ')).includes(normalise(s))
const test=(a,f)=>f==='all'||(f==='marked'?marked(a):f==='pending'?!marked(a):f==='key'?a.priority===2:f==='preview'?a.preview:f==='adjust'?memo(a).vote>0:false)
function validate(d){
  if(d?.schema!==store||!d.entries||typeof d.entries!=='object'||Array.isArray(d.entries))throw Error('format')
  const entries={}
  for(const [id,n] of Object.entries(d.entries)){
    if(!all.some(a=>key(a)===id)||!n||typeof n.note!=='string'||n.note.length>3000||
       (n.vote!=null&&![0,1,2].includes(n.vote)))throw Error('value')
    if(n.vote!=null||n.note.trim())entries[id]={vote:n.vote??null,note:n.note}
  }
  return entries
}
try{
  const saved=localStorage.getItem(store)
  if(saved)record=validate(JSON.parse(saved))
}catch{persistent=false}
const backup=()=>JSON.stringify({schema:store,source:db.source.signature,entries:record},null,2)
function save(){
  if(persistent)try{localStorage.setItem(store,backup())}catch{persistent=false}
  if($('#saveHint'))$('#saveHint').textContent=persistent?'已存于本机':'仅限本页，请导出'
}
function counts(){
  const n=count()
  $('#progress').innerHTML=`<span>已标记 <b>${n}</b> / ${all.length}</span><i><b style="width:${100*n/all.length}%"></b></i>`
  if($('#pending'))$('#pending').textContent=n===all.length?'查看评审总览':'下一项未标记'
}
function nav(){
  for(const b of $$('[data-tab]'))b.setAttribute('aria-current',b.dataset.tab===mode?'page':'false')
  counts()
}
function pause(){
  if(mode==='trial')view?.reset?.()
  halt()
}
$('.brand div div').textContent='FOGTIDE  /  02'
$('#nav').innerHTML=tabs.map(([id,icon,name,n])=>`<button data-tab="${id}">${icon}<span>${name}</span>${n?`<small>${n}</small>`:''}</button>`).join('')
for(const el of $$('[data-tab]'))el.onclick=()=>{const k=el.dataset.tab;pages[k]?open(selected[k]):section(k)}
$('#progress').onclick=()=>section('overview','pending')
$('#export').innerHTML=ico('export',17)+'<span>导出意见</span>'
$('#export').onclick=exportBox
$('#glass').innerHTML=ico('search',16)
$('#close').innerHTML=ico('close')
$('#close').onclick=()=>$('#dialog').close()
$('#dialog').onclick=e=>{
  const d=$('#dialog'),r=d.getBoundingClientRect()
  if(e.target===d&&(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom))d.close()
}
const query=$('#query'),filter=$('#filter'),items=$('#items')
const filters=[['all','全部'],['key','重点'],['pending','未标记'],['marked','已标记'],['adjust','需再改'],['preview','仅预演']]
const visible=()=>pages[mode].filter(a=>matches(a,query.value)&&test(a,filter.value))
function miniature(el,a){
  if(a.kind==='motion')thumb(el,a.id,db.traces[a.id],a.at,{},true)
  else{
    el.width=110;el.height=86
    const s=clip(a.id)
    waveform(el.getContext('2d'),s,7,43,96,75,'#14716b',s.channels[0].reduce((v,z)=>Math.max(v,Math.abs(z)),.001),0,3.8)
  }
}
function list(scroll=false){
  const rows=visible()
  $('.catalog').innerHTML=`<div class="catalogName">${tabNames[mode]}目录 <small>${rows.length}</small></div>${button('hideList','close','收起目录')}`
  $('#hideList').onclick=closeMenu
  items.innerHTML=[...new Set(rows.map(a=>a.group))].map(g=>{
    const part=rows.filter(a=>a.group===g)
    return `<div class="libHead">${g}<small>${part.length}</small></div>`+part.map(a=>`<button class="entry lv${a.priority} ${a===current?'active':''}" data-item="${a.code}" aria-current="${a===current}" title="${a.code} · ${a.name} · ${label(a)}">
        <canvas aria-hidden="true"></canvas><span>${a.name}${a.preview?'<small>预演</small>':''}</span>
        ${marked(a)?ico('check',15):''}<i aria-label="${label(a)}"></i></button>`).join('')
  }).join('')||'<p class="empty">没有符合条件的项目</p><button class="clear">清除筛选</button>'
  if($('.clear',items))$('.clear',items).onclick=()=>{filter.value='all';query.value='';list(true)}
  for(const el of $$('.entry',items)){
    const a=all.find(o=>o.code===el.dataset.item)
    miniature($('canvas',el),a)
    el.onclick=()=>open(a)
  }
  if(scroll){
    const e=$('.entry.active')
    if(!e)items.scrollTop=0
    else{
      const box=items.getBoundingClientRect(),r=e.getBoundingClientRect()
      if(r.top<box.top||r.bottom>box.bottom)items.scrollTop+=r.top-box.top-42
    }
  }
}
query.oninput=()=>{list();items.scrollTop=0}
filter.onchange=query.oninput
function closeMenu(){
  document.body.classList.remove('menu')
  $('#veil').hidden=true
  if(document.activeElement?.closest('#library')&&$('.showList')?.offsetWidth)$('.showList').focus()
}
$('#veil').onclick=closeMenu
$('#footnote').innerHTML=`<div><span class="lv2"><i></i>重点</span><span class="lv1"><i></i>常规</span><span class="lv0"><i></i>预演</span></div><button id="help">${ico('keys',16)} 评审说明与快捷键</button>`
$('#help').onclick=()=>{closeMenu();help()}
function open(a,variant='',at,side){
  const swap=mode!==a.kind
  view?.stop()
  current=a;mode=a.kind;selected[mode]=a
  document.title=a.name+' · '+title
  $('#app').className=''
  $('#overview').hidden=true
  $('#overview').replaceChildren()
  if(swap)filter.innerHTML=options(filters.filter(([k])=>mode==='motion'||k!=='preview'),'all')
  if(swap||!matches(a,query.value)||!test(a,filter.value)){
    query.value='';filter.value='all';items.scrollTop=0
  }
  query.placeholder='搜索'+tabNames[mode]
  nav();list(true);review(a)
  view=mode==='motion'?reel(a,open,settings=>section('trial','all',settings)):audition(a,open)
  if(mode==='motion'&&at!==undefined){
    $('[data-view="draft"]').click()
    if(side)$('[data-side="'+side+'"]').click()
    if(variant){$('#variant').value=variant;$('#variant').dispatchEvent(new Event('change'))}
    if(at!==null)$('#events [data-step="'+at+'"]')?.click()
  }
  const jump=document.createElement('button')
  jump.className='toReview';jump.innerHTML=tag(a)+'<span>'+a.headline+'</span>'+ico('next',16)
  jump.onclick=()=>{pause();$('#verdict').scrollIntoView({block:'start'});$('#verdict').focus({preventScroll:true})}
  $('.deck,.soundDesk').after(jump)
  $('.showList').onclick=()=>{
    pause();document.body.classList.add('menu');$('#veil').hidden=false
    $('#hideList').focus();list(true)
  }
  closeMenu()
  $('#verdict').scrollTop=0
  window.scrollTo(0,0)
}
function review(a){
  const d=memo(a)
  $('#verdict').innerHTML=`
    <section class="judgement">
      <div class="sectionHead"><h3>${ico('file',17)}优化说明</h3>${tag(a)}</div>
      <h2>${a.headline}</h2>
      <div class="finding"><h4>原片表现</h4><p>${a.before}</p></div>
      <div class="finding"><h4>本次调整</h4><p>${a.change}</p></div>
      <div class="criteria"><h4>${ico('target',16)}请重点看</h4><p>${a.check}</p></div>
      <div id="linkSound" hidden></div>
    </section>
    <section class="opinion">
      <div class="sectionHead"><h3>${ico('note',17)}我的意见</h3><span id="saveHint">${persistent?'自动保存到本机':'仅限本页，请导出'}</span></div>
      <div class="decisions">${voteNames.map((v,i)=>`<button data-vote="${i}" aria-pressed="${d.vote===i}" title="再点一次可取消">${v}</button>`).join('')}</div>
      <div class="notes">
        <textarea id="note" aria-label="本项意见" maxlength="3000" rows="3" placeholder="写下希望保留或再调整的地方…"></textarea>
        <button id="stamp">${ico('target',13)}${mode==='motion'?'标注当前帧':'标注当前音效'}</button>
        <span id="noteLen"></span>
      </div>
      <button class="solid" id="nextItem"><span id="pending"></span>${ico('arrow',16)}</button>
    </section>
    <button id="returnToTop">${ico('reset',16)}返回预览</button>`
  const note=$('#note')
  note.value=d.note||''
  const length=()=>$('#noteLen').textContent=note.value.length+'/3000'
  function write(vote){
    if(vote==null&&!note.value)delete record[key(a)]
    else record[key(a)]={note:note.value,vote:vote??null}
    length();save();counts()
  }
  length();counts()
  note.oninput=()=>write(memo(a).vote)
  $('#stamp').onclick=()=>{
    pause()
    const str=(note.value&&!note.value.endsWith('\n')?'\n':'')+'【'+view.note()+'】'
    if(str.length+note.value.length>note.maxLength)return notify('备注空间不足，请先精简内容。')
    note.value+=str;write(memo(a).vote)
    note.focus();note.setSelectionRange(note.value.length,note.value.length)
    note.scrollTop=note.scrollHeight
  }
  for(const el of $$('[data-vote]'))el.onclick=()=>{
    const value=+el.dataset.vote
    write(memo(a).vote===value?null:value)
    for(const b of $$('[data-vote]'))b.setAttribute('aria-pressed',String(memo(a).vote===+b.dataset.vote))
    list()
  }
  $('#returnToTop').onclick=()=>window.scrollTo(0,0)
  $('#nextItem').onclick=()=>{
    const j=all.indexOf(a)
    const next=[...all.slice(j+1),...all.slice(0,j)].find(x=>!marked(x))
    if(next)open(next)
    else if(marked(a))section('overview')
    else notify('只剩当前项未标记。')
  }
}


function section(name,initial='all',settings={}){
  view?.stop();view=null
  mode=name;current=null;nav();closeMenu()
  const panel=$('#overview')
  $('#app').className='summary '+name
  $('#workspace').replaceChildren();$('#verdict').replaceChildren();items.replaceChildren()
  document.title=(name==='trial'?'操作试演':'总览')+' · '+title
  panel.hidden=false;window.scrollTo(0,0)
  if(name==='trial'){view=trial(open,settings);return}
  const n=key=>all.filter(a=>test(a,key)).length
  panel.innerHTML=`<div class="overviewTop"><div><div class="eyebrow">守灯人 · 老汀<span>/</span>第 2 轮网页提案</div><h1>动作与音效评审总览</h1></div>
    <button id="explain">${ico('info',16)}提案说明</button></div>
    <div class="numbers">
    ${[['key','重点复核',2,'接触、受力和声音时机'],['adjust','需要再改',1,'已标记为再调或重做'],['marked','已标记',0,'已通过 '+all.filter(a=>memo(a).vote===0).length+' 项'],['pending','待标记',3,'共 30 项动作和 19 项音效']].map(([k,title,v,sub])=>`<button class="stat lv${v} ${v===3?'remaining':''}" data-stat="${k}"><div>${v===3?'':'<i></i>'}${title}<b>${n(k)}</b></div><p>${sub}</p></button>`).join('')}
    </div>
    <div class="priority"><strong>建议先看</strong><button id="goTrial">空手与持械试操作 ${ico('next',13)}</button>
      ${['chop','spear','hammer','hurt','down'].map(id=>`<button data-hot="${id}">${actions.find(x=>x.id===id).name}${ico('next',13)}</button>`).join('')}
    </div>
    <section class="tableBlock">
      <div class="tableTools"><h3>评审清单 <small id="num"></small></h3>
        <label class="search">${ico('search',16)}<input id="allSearch" type="search" aria-label="搜索评审与备注" placeholder="搜索评审与备注"></label>
        <select id="type" aria-label="分类">${options([['all','动作与音效'],['motion','动作'],['audio','音效']],'all')}</select>
        <select id="filt" aria-label="状态">${options(filters,initial)}</select>
      </div>
      <div class="tableTitle"><span>条目</span><span>类型</span><span>本轮变化</span><span>个人意见</span><span></span></div>
      <div id="reviewRows"></div>
    </section>
    <div class="caption">${ico('info',14)}<p>整页仅用于离线预演，游戏内容未改变。获救起身、委托卸货和施救包扎仅展示姿态与拟音。点击条目可回到预览。</p></div>`
  const search=$('#allSearch'),type=$('#type'),filt=$('#filt')
  function refresh(){
    const rows=all.filter(a=>(a.kind===type.value||type.value==='all')&&test(a,filt.value)&&matches(a,search.value))
    $('#num').textContent=rows.length
    $('#reviewRows').innerHTML=rows.map(a=>`<button data-row="${a.code}">
      <div><small>${a.code}</small>${a.name}</div><div>${tag(a)}</div><div>${a.headline}</div>
      <div class="rowVote">${marked(a)?voteNames[memo(a).vote]:'未标记'}${memo(a).note?`<span>${esc(memo(a).note)}</span>`:''}</div>${ico('next',16)}</button>`).join('')||'<p class="empty">没有符合条件的条目</p>'
    for(const e of $$('[data-row]'))e.onclick=()=>open(all.find(a=>a.code===e.dataset.row))
    for(const e of $$('[data-stat]'))e.setAttribute('aria-pressed',String(filt.value===e.dataset.stat))
  }
  $('#goTrial').onclick=()=>section('trial')
  $('#explain').onclick=help
  type.onchange=filt.onchange=search.oninput=refresh
  for(const b of $$('[data-stat]'))b.onclick=()=>{
    filt.value=filt.value===b.dataset.stat?'all':b.dataset.stat
    refresh()
  }
  for(const b of $$('[data-hot]'))b.onclick=()=>open(actions.find(a=>a.id===b.dataset.hot))
  refresh()
}
function modal(name,html){
  pause()
  $('#modalTitle').textContent=name
  $('#modalBody').innerHTML=html
  if(!$('#dialog').open)$('#dialog').showModal()
}
function help(){
  modal('老汀 · 第二轮提案',`
    <div class="keys"><p><kbd>空格</kbd> 播放或暂停</p><p><kbd>←</kbd> <kbd>→</kbd> 单步或试听 A / B</p>
      <p><kbd>↑</kbd> <kbd>↓</kbd> 切换条目</p><p><kbd>Esc</kbd> 退出放大或目录</p></div>
    <h4>只在网页试演</h4>
    <p>本轮保留左右两个方向。动作、道具和接触位置共用一套坐标，向左时整组水平翻转。回放以每秒 20 步定位，优化版在步与步之间插值。首次播放从头开始，点姿势或时间轴后从所选时刻播放。</p>
    <h4>试操作</h4><p>按 A / D 或左右键试走，按住 Shift 奔跑。数字键 1 为空手，2 为潮叉，3 为碎岩锤。装备武器后按 J 攻击。试演只核对姿势、时序和声音，不进行游戏世界结算。</p>
    <h4>声音全部复用</h4><p>19 个声音均来自上一轮评审的项目样本。只调整片段选择、速度、增益和触发时机。音效页上下对比原始素材和标准用法，“复用场景”可听实际动作中的变化。并排看动作时只播放优化音轨。</p>
    <h4>来源与边界</h4><p>原片基于前次单人场景记录，协作姿态基于 F3 预览。背景、靶、井和箱子用于定位。所有新动作都是提案，不改游戏文件，不启动本地模型，也不连接网络。</p>
    <p class="build">来源 ${db.source.version} · ${db.source.signature}　标记与旧版分开保存，移动网页前请导出备份。</p>`)
}
function report(){
  const out=['# 雾潮守灯人 · 老汀动作与音效优化评审','',
    '第二轮网页提案，沿用左右两向。只有装备潮叉或碎岩锤才能攻击。本页只做交互展示，未写入游戏。','',
    `动作 ${actions.length} 项，沿用音效 ${cues.length} 项，已标记 ${count()} / ${all.length}。`,'']
  for(const [k,rows] of Object.entries(pages)){
    out.push('## '+tabNames[k],'')
    for(const a of rows){
      out.push(`### ${a.code} · ${a.name}　${label(a)}`,'',a.headline,'',a.before,'',a.change,'','**核对内容**　'+a.check,'')
      if(a.kind==='motion'){
        const tr=db.traces[a.id]
        out.push(a.marks.map(([s,n])=>sec(s/20)+' '+n).join('　'),'',
          tr.mix.length?'优化声轨包含 '+tr.mix.map(e=>`${sec(e.step/20)} ${e.label}（${db.names[e.key]}）`).join('、'):'无声。','')
      }else{
        const {original:x,proposed:y}=soundPair(a)
        out.push(`速度 ${a.rate.toFixed(2)}×，增益 ${Math.round(100*a.gain)}%。峰值由 ${dbfs(x.peak).toFixed(1)} 变为 ${dbfs(y.peak).toFixed(1)} dBFS。`,'')
      }
      out.push('**个人意见**　'+(marked(a)?voteNames[memo(a).vote]:'未标记'),'')
      if(memo(a).note)out.push(...memo(a).note.split(/\r?\n/).map(s=>'    '+s),'')
    }
  }
  return out.join('\n')
}
function download(ext,content,mime){
  const url=URL.createObjectURL(new Blob([content],{type:mime+';charset=utf-8'}))
  const a=document.createElement('a')
  a.href=url;a.download='老汀动作与音效优化评审-第二轮.'+ext
  document.body.append(a);a.click();a.remove()
  setTimeout(()=>URL.revokeObjectURL(url),5000)
}
function exportBox(){
  modal('导出第二轮评审',`<p>已标记 <b>${count()} / ${all.length}</b> 项，共 ${all.filter(a=>memo(a).note?.trim()).length} 条备注。未标记项的备注也会导出。</p>
    <button id="report" class="download">${ico('file',24)}<div>完整报告 · Markdown<small>调整内容、核对要点、音效参数和你的意见</small></div>${ico('export')}</button>
    <button id="backup" class="download">${ico('export',24)}<div>意见备份 · JSON<small>保存这一轮的标记和备注，方便换设备评审</small></div>${ico('next')}</button>
    <button id="restore" class="download">${ico('load',24)}<div>导入第二轮备份<small>先核对冲突数量，再选择是否合并。</small></div>${ico('next')}</button>
    <p class="build">文件和意见仅保存在本机，不会覆盖原评审页的标记。</p>`)
  $('#report').onclick=()=>download('md',report(),'text/markdown')
  $('#backup').onclick=()=>download('json',backup(),'application/json')
  $('#restore').onclick=()=>$('#import').click()
}
$('#import').onchange=async e=>{
  const file=e.target.files[0]
  if(!file)return
  e.target.value=''
  try{
    if(file.size>2e6)throw Error()
    const rows=validate(JSON.parse(await file.text())),ids=Object.keys(rows)
    if(!ids.length)throw Error()
    modal('确认合并',`<p>文件包含 ${ids.length} 项意见。其中 ${ids.filter(id=>record[id]).length} 项会覆盖同一条目的当前记录，其余保留。</p>
      <div class="modalButtons"><button id="cancel">取消</button><button id="confirm" class="solid">确认合并</button></div>`)
    $('#cancel').onclick=exportBox
    $('#confirm').onclick=()=>{
      Object.assign(record,rows);save();$('#dialog').close()
      if(current)open(current)
      else if(mode==='overview')section(mode)
      else counts()
      notify('已合并 '+ids.length+' 项意见')
    }
  }catch{modal('无法导入','<p>请使用此页导出的非空第二轮 JSON 备份。没有修改当前意见。</p>')}
}
document.addEventListener('keydown',e=>{
  if($('#dialog').open||e.ctrlKey||e.altKey||e.metaKey||e.isComposing)return
  if(e.key==='Escape'){closeMenu();view?.escape?.();return}
  if(document.body.classList.contains('menu')||e.target.matches('input,textarea,select,[role=slider]'))return
  if(['?','/'].includes(e.key)){e.preventDefault();help();return}
  if(!current||!view)return
  if(e.key===' '){
    if(e.target.matches('button:focus-visible'))return
    e.preventDefault()
    if(!e.repeat)view.toggle()
  }
  if(['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();view.nudge(e.key==='ArrowLeft'?-1:1)}
  if(['ArrowUp','ArrowDown'].includes(e.key)&&!document.body.classList.contains('expanded')){
    e.preventDefault()
    const rows=visible(),a=rows[rows.indexOf(current)+(e.key==='ArrowUp'?-1:1)]
    if(a)open(a)
  }
})
document.addEventListener('visibilitychange',()=>{if(document.hidden)halt()})
window.addEventListener('pagehide',halt)
open(actions[0])
