import {$,$$,db,all,actions,cues,getCue,esc,ico,button,tag,options,level,voteNames,notify} from './base'
import {cover} from './portrait'
import {motion} from './motion'
import {audio} from './audio'
import {halt,metrics,dbfs,audition,clip,waveform} from './player'

const title='老汀 · 动作与音效评审'
const store='fogtide.keeper-review.v1',signature=db.info.signature
const word={motion:'动作',audio:'音效'}
const group={motion:actions,audio:cues}
const nav=[['motion','film','动作评审',actions.length],['audio','wave','音效评审',cues.length],['overview','grid','评审总览','']]
let mode='',item,view,record={},persistent=true
const last={motion:actions[0],audio:cues[0]}
const key=r=>r.kind+'/'+r.id
const review=r=>record[key(r)]||{}
const marked=r=>Number.isInteger(review(r).vote)
const savedCount=()=>all.filter(marked).length
const match=(a,s)=>[a.code,a.group,a.name,a.headline,a.observation,a.proposal,a.accept,review(a).note].join(' ').toLowerCase().includes(s.trim().toLowerCase())
function valid(data){
  if(data?.schema!==store||!data.entries||typeof data.entries!=='object'||Array.isArray(data.entries))throw Error()
  const entries={}
  for(const [id,e] of Object.entries(data.entries)){
    if(!all.some(a=>key(a)===id)||!e||typeof e!=='object'||(e.vote!=null&&![0,1,2].includes(e.vote))||
      typeof e.note!=='string'||e.note.length>3000)throw Error()
    if(e.vote!=null||e.note.trim())entries[id]={vote:e.vote??null,note:e.note}
  }
  return entries
}
try{
  const data=localStorage.getItem(store)
  if(data)record=valid(JSON.parse(data))
}catch{persistent=false}
const dataFile=()=>JSON.stringify({schema:store,signature,entries:record},null,2)
function save(){
  if(persistent)try{localStorage.setItem(store,dataFile())}catch{persistent=false}
  if($('#saveHint'))$('#saveHint').textContent=persistent?'已存于本机':'仅限本页，请导出'
}
const progress=$('#progress')
function counts(){
  const n=savedCount()
  progress.innerHTML=`<span>已标记 <b>${n}</b> / ${all.length}</span><i><b style="width:${n/all.length*100}%"></b></i>`
  if($('#pending'))$('#pending').textContent=n===all.length?'查看评审总览':'下一项未标记'
}
function updateNav(){
  for(const el of $$('[data-tab]'))el.setAttribute('aria-current',el.dataset.tab===mode?'page':'false')
  counts()
}
$('#nav').innerHTML=nav.map(([k,icon,label,count])=>`<button data-tab="${k}">${ico(icon)}<span>${label}</span>${count?`<small>${count}</small>`:''}</button>`).join('')
for(const el of $$('[data-tab]'))el.onclick=()=>el.dataset.tab==='overview'?overview():open(last[el.dataset.tab])
progress.onclick=()=>overview('unmarked')
$('#export').innerHTML=ico('export',17)+'<span>导出意见</span>'
$('#export').onclick=exportBox
$('#glass').innerHTML=ico('search',16)
$('#close').innerHTML=ico('close')
$('#close').onclick=()=>$('#dialog').close()
$('#dialog').onclick=e=>{if(e.target===$('#dialog')){const r=e.target.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)e.target.close()}}
const query=$('#query'),filter=$('#filter'),items=$('#items')
const choices=[['all','全部'],['2','需修改'],['1','建议优化'],['0','保留'],['unmarked','未标记'],['marked','已标记']]
filter.innerHTML=options(choices,'all')
const byLevel=(a,v)=>v==='all'||(v==='marked'?marked(a):v==='unmarked'?!marked(a):String(a.level)===v)
function miniature(c,a){
  if(a.kind==='motion')cover(c,a)
  else{
    c.width=112;c.height=88
    const g=c.getContext('2d')
    waveform(g,clip(a.id),7,44,98,76,'#16756f',metrics[a.id].peak,0,4)
  }
}
function list(refresh=false){
  const visible=group[mode].filter(a=>byLevel(a,filter.value)&&match(a,query.value))
  const groups=[...new Set(visible.map(a=>a.group))]
  $('.catalog').innerHTML=`<div class="catalogName">${word[mode]}目录 <small>${visible.length}</small></div>${button('hideList','close','收起目录')}`
  $('#hideList').onclick=closeMenu
  items.innerHTML=groups.map(g=>{
    const entries=visible.filter(a=>a.group===g)
    return `<div class="libHead">${g}<small>${entries.length}</small></div>`+entries.map(a=>`<button class="entry lv${a.level} ${item===a?'active':''}" data-item="${a.code}" aria-current="${item===a}" title="${a.code} · ${a.name} · ${level[a.level]}${marked(a)?' · 已标记':''}">
       <canvas aria-hidden="true"></canvas><span>${a.name}${db.traces[a.id]?.preview&&a.kind==='motion'?'<small>预览</small>':''}</span>${marked(a)?ico('check',14):''}<i aria-label="${level[a.level]}"></i></button>`).join('')
  }).join('')||`<p class="empty">没有符合条件的项目</p><button class="clear">清除筛选</button>`
  if($('.clear',items))$('.clear',items).onclick=()=>{query.value='';filter.value='all';list(true)}
  for(const el of $$('.entry',items)){
    const a=all.find(a=>a.code===el.dataset.item)
    miniature($('canvas',el),a)
    el.onclick=()=>open(a)
  }
  if(refresh){
    const el=$('.entry.active')
    if(el){
      const r=el.getBoundingClientRect(),box=items.getBoundingClientRect()
      if(r.bottom>box.bottom||r.top<box.top)items.scrollTop+=r.top-box.top-42
    }else items.scrollTop=0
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
$('#footnote').innerHTML=`<div>${[2,1,0].map(l=>`<span class="lv${l}"><i></i>${l===1?'优化':level[l]}</span>`).join('')}</div><button id="help">${ico('keys',16)} 快捷键与说明</button>`
$('#help').onclick=()=>{closeMenu();help()}
function open(a){
  const swap=mode!==a.kind
  view?.destroy()
  view=null
  mode=a.kind;item=a;last[mode]=item
  document.title=a.name+'  ·  '+title
  $('#app').classList.remove('summary')
  $('#overview').hidden=true
  $('#overview').replaceChildren()
  if(swap||!byLevel(a,filter.value)||!match(a,query.value)){
    query.value='';filter.value='all';items.scrollTop=0
  }
  query.placeholder='搜索'+word[mode]
  updateNav()
  list(true)
  verdict()
  view=mode==='motion'?motion(item,open):audio(item,open)
  const jump=document.createElement('button')
  jump.className='toReview'
  jump.innerHTML=tag(a.level)+'<span>'+a.headline+'</span>'+ico('next',16)
  jump.setAttribute('aria-label','查看评审意见 · '+a.headline)
  jump.onclick=()=>{
    halt()
    $('#verdict').scrollIntoView({block:'start'})
    $('#verdict').focus({preventScroll:true})
  }
  $('.deck,.soundDesk').after(jump)
  $('.showList').onclick=()=>{
    document.body.classList.add('menu');$('#veil').hidden=false
    $('#hideList').focus();list(true)
  }
  closeMenu()
  $('#verdict').scrollTop=0
  $('#workspace').scrollTop=0
  window.scrollTo(0,0)
}

function verdict(){
  const a=item,data=review(a),l=a.level
  $('#verdict').innerHTML=`
  <section class="judgement">
    <div class="sectionHead"><h3>${ico('file',17)} 评审意见</h3>${tag(l)}</div>
    <h2>${a.headline}</h2>
    <div class="finding"><h4>当前表现</h4><p>${a.observation}</p></div>
    <div class="finding"><h4>${l?'修改建议':'保留建议'}</h4><p>${a.proposal}</p></div>
    <div class="criteria"><h4>${ico('target',16)}验收标准</h4><p>${a.accept}</p></div>
    <div id="linkSound" hidden></div>
  </section>
  <section class="opinion">
    <div class="sectionHead"><h3>${ico('note',17)} 我的意见</h3><span id="saveHint">${persistent?'自动保存到本机':'仅限本页，请导出'}</span></div>
    <div class="decisions">${voteNames.map((v,i)=>`<button data-vote="${i}" aria-pressed="${data.vote===i}" title="再次点击取消标记">${v}</button>`).join('')}</div>
    <div class="notes"><textarea id="note" aria-label="我的评审备注" maxlength="3000" rows="3" placeholder="记录你希望调整的动作或声音…"></textarea>
      <button id="stamp" title="在备注中插入当前预览信息">${ico('target',13)}${mode==='motion'?'标注当前帧':'标注试听对照'}</button>
      <span id="noteLen"></span>
    </div>
    <button class="solid" id="nextItem"><span id="pending"></span>${ico('arrow',16)}</button>
  </section>
  <button id="returnToTop">${ico('reset',16)}返回预览</button>`
  $('#returnToTop').onclick=()=>window.scrollTo(0,0)
  const note=$('#note')
  note.value=data.note||''
  const length=()=>$('#noteLen').textContent=note.value.length+'/3000'
  length()
  const write=(vote)=>{
    if(vote==null&&!note.value)delete record[key(a)]
    else record[key(a)]={vote:vote??null,note:note.value}
    save();counts();length()
  }
  note.oninput=()=>write(review(a).vote)
  $('#stamp').onclick=()=>{
    halt()
    const stamp=(note.value&&!note.value.endsWith('\n')?'\n':'')+'【'+view.annotation()+'】'
    if(stamp.length+note.value.length>note.maxLength){notify('备注空间不足，请先精简内容。');return}
    note.value+=stamp
    write(review(a).vote)
    note.focus();note.setSelectionRange(note.value.length,note.value.length)
    note.scrollTop=note.scrollHeight
  }
  for(const el of $$('[data-vote]'))el.onclick=()=>{
    const v=+el.dataset.vote
    write(review(a).vote===v?null:v)
    for(const b of $$('[data-vote]'))b.setAttribute('aria-pressed',String(review(a).vote===+b.dataset.vote))
    list()
  }
  $('#nextItem').onclick=()=>{
    const j=all.indexOf(a)
    const next=[...all.slice(j+1),...all.slice(0,j)].find(t=>!marked(t))
    if(next)open(next)
    else if(marked(a))overview()
    else notify('只剩当前项还未标记。')
  }
  counts()
  if(a.cue){
    const s=getCue(view?.quickCue?.()||a.cue),el=$('#linkSound')
    el.hidden=false
    el.innerHTML=`<button id="listen" title="按原速单独试听">${ico('play',15)}试听 · ${s.name}</button><button id="jump">音效评审 ${ico('next',14)}</button>`
    $('#listen').onclick=e=>audition(s.id,e.currentTarget)
    $('#jump').onclick=()=>open(s)
  }
}
function overview(filterValue='all'){
  view?.destroy()
  view=null;mode='overview'
  document.title='评审总览 · '+title
  closeMenu()
  $('#app').classList.add('summary')
  updateNav()
  const panel=$('#overview')
  panel.hidden=false
  const breakdown=l=>all.filter(a=>a.level===l).length
  panel.innerHTML=`
    <div class="overviewTop"><div><div class="eyebrow">雾潮守灯人<span>/</span>守灯人 · 老汀</div><h1>动作与音效评审总览</h1></div>
      <button id="explain">${ico('info',16)} 数据与方法</button>
    </div>
    <div class="numbers">
      ${[2,1,0].map(l=>`<button class="stat lv${l}" data-stat="${l}"><div><i></i>${level[l]} <b>${breakdown(l)}</b></div><p>动作 ${actions.filter(a=>a.level===l).length} 项　音效 ${cues.filter(a=>a.level===l).length} 项</p></button>`).join('')}
      <button data-stat="unmarked" class="stat remaining"><div>待标记 <b>${all.length-savedCount()}</b></div><p>你的意见已完成 ${savedCount()} / ${all.length}</p></button>
    </div>
    <div class="priority"><strong>建议先看</strong>${['A01','A15','A17','S08','S11'].map(code=>{
      const a=all.find(a=>a.code===code)
      return `<button data-hot="${code}">${a.name} ${ico('next',14)}</button>`
    }).join('')}</div>
    <section class="tableBlock">
     <div class="tableTools">
       <h3>全部条目 <small id="tableNum"></small></h3>
       <label class="search">${ico('search',16)}<input type="search" aria-label="搜索全部评审" id="findAll" placeholder="搜索结论或备注"></label>
       <select id="typeAll" aria-label="分类">${options([['all','动作与音效'],['motion','动作'],['audio','音效']],'all')}</select>
       <select id="levelAll" aria-label="评审状态">${options(choices,filterValue)}</select>
     </div>
     <div class="tableTitle"><span>项目</span><span>结论</span><span>主要发现</span><span>我的意见</span><span></span></div>
     <div id="reviewRows"></div>
    </section>
    <div class="caption">${ico('info',15)}<p>31 项单人模拟，另有 3 项仅展示 F3 姿态。声音包括角色动作及容易与其叠加的灯火、环境、战斗和界面反馈。评审结论与个人标记独立保存。点击条目可返回对应片段。</p></div>`
  const type=$('#typeAll'),lv=$('#levelAll'),q=$('#findAll')
  function refresh(){
    const rows=all.filter(a=>(type.value==='all'||type.value===a.kind)&&byLevel(a,lv.value)&&match(a,q.value))
    $('#tableNum').textContent=rows.length
    $('#reviewRows').innerHTML=rows.map(a=>{
      const r=review(a)
      return `<button data-row="${a.code}"><div><small>${a.code}</small>${a.name}</div><div>${tag(a.level)}</div><div>${a.headline}</div><div class="rowVote">${marked(a)?voteNames[r.vote]:'未标记'}${r.note?`<span>${esc(r.note)}</span>`:''}</div>${ico('next',16)}</button>`
    }).join('')||'<p class="empty">没有符合条件的条目</p>'
    for(const el of $$('[data-row]'))el.onclick=()=>open(all.find(a=>a.code===el.dataset.row))
    for(const el of $$('[data-stat]'))el.setAttribute('aria-pressed',String(lv.value===el.dataset.stat))
  }
  for(const el of $$('[data-stat]'))el.onclick=()=>{
    lv.value=lv.value===el.dataset.stat?'all':el.dataset.stat;refresh()
  }
  for(const el of $$('[data-hot]'))el.onclick=()=>open(all.find(a=>a.code===el.dataset.hot))
  type.onchange=lv.onchange=q.oninput=refresh
  $('#explain').onclick=help
  refresh();window.scrollTo(0,0)
}
function modal(name,html){
  halt()
  $('#modalTitle').textContent=name
  $('#modalBody').innerHTML=html
  if(!$('#dialog').open)$('#dialog').showModal()
}
function help(){
  modal('操作与评审依据',`
    <div class="keys"><p><kbd>空格</kbd> 播放或暂停</p><p><kbd>←</kbd> <kbd>→</kbd> 单步检查或试听 A / B</p>
    <p><kbd>↑</kbd> <kbd>↓</kbd> 切换条目</p><p><kbd>Esc</kbd> 退出放大或目录</p></div>
    <h4>如何回放</h4><p>进入动作时先停在评审关注的姿势，首次播放从头开始。拖动、点时间或点缩略图后从选定位置播放。慢放同步改变声音的速度与音高。砍柴双轨对照落斧和木击，完整音轨包含结算等声音。「试听对齐版」只改本页木击的触发时刻，可随时回听实录。</p>
    <h4>动作取样</h4><p>采用项目单人模式的模拟、角色投影与骨件代码。固定种子 FOG-01，布置装备、资源和敌兽测试条件，每秒记录 20 步。31 项实际模拟，另有 7 个落空或淋湿对照。施救、获救起身与委托卸货仅预览 F3 姿态。固定脚点，不显示战场、镜头或敌兽。单方向可开关攻击弧、撞击火星和受击闪光。四向并排时只显示人物。绘制分辨率提高三倍，坐标和比例不变。</p>
    <p>原尺寸共核对 ${db.info.count.toLocaleString('en-US')} 帧组合，空帧 ${db.info.empty}，裁边 ${db.info.clipped}，持火与腰灯挂点异常 ${db.info.badMount}。这些检查仅验证绘制完整性。姿态自然度、声音可辨性和调整方案属于评审意见。</p>
    <h4>音效取样</h4><p>从项目的 Web Audio 合成代码离线渲染 20 个原始音效各一份，固定噪声种子，保留立体声。按单人模拟事件重放，所以每次触发使用同一份样本。随机变化、连续环境底噪、音乐和同伴应答不在本页。黑潮、暮光等额外声音供混音对照。</p>
    <h4>依据与范围</h4><p>角色与时序依据项目 SPEC、首夜与同伴视听制作单、rig.ts、sounds.ts 和 foley.ts。验收标准是修改后的复查条件。可在备注中插入当前姿态和时刻，或记录正在对照的两段音效。意见保存在当前浏览器，移动文件前请导出备份。页面不访问网络、游戏存档或本地模型。</p>
    <p class="build">FOGTIDE ${db.info.version}　·　老汀　·　资料指纹 ${signature}</p>`)
}
function report(){
  const out=['# 雾潮守灯人 · '+title,'',`项目版本 ${db.info.version}　资料指纹 ${signature}`,'',
    `动作 ${actions.length} 项，音效 ${cues.length} 项。我的标记 ${savedCount()} / ${all.length}。`,'',
    [2,1,0].map(l=>level[l]+' '+all.filter(a=>a.level===l).length+' 项').join('　'),'',
    '动作基于单人模式固定场景，按每秒 20 步回放。3 项协作相关姿态仅作预览。音效为原合成参数的固定样本，保留两声道和相对音量。验收标准是后续复查条件。','']
  for(const [kind,rows] of Object.entries(group)){
    out.push('## '+word[kind]+'评审','')
    for(const a of rows){
      const r=review(a)
      out.push(`### ${a.code} · ${a.name}　${level[a.level]}`,'','**'+a.headline+'**','')
      if(kind==='motion'){
        const t=db.traces[a.id]
        out.push(t.preview?'仅 F3 姿态预览，未进行多人交互。':'单人模拟。'+(t.events.length?'触发音效有'+[...new Set(t.events.map(e=>db.names[e.key]))].join('、')+'。':'没有同步音效。'),'',
          a.marks.map(([i,label])=>`${(i/db.hz).toFixed(2)} 秒 · ${label}`).join('　'),'')
      }else{
        const m=metrics[a.id]
        out.push(`有效时长 ${Math.round(m.duration*1000)} 毫秒，峰值 ${dbfs(m.peak).toFixed(1)} dBFS。建议与「${db.names[a.compare]}」对照。`,'')
      }
      if(a.kind==='audio'&&a.id==='warning'){
        out.push(...db.audio.levels.map(v=>`- ${v.rate/1000} kHz 共 ${v.pairs.length} 组。预告峰值高于命中声 ${v.high} 组，差值中位数 ${v.median.toFixed(1)} dB，范围 ${Math.min(...v.pairs).toFixed(2)} 至 ${Math.max(...v.pairs).toFixed(2)} dB。`),'')
      }
      out.push(a.observation,'','**建议**　'+a.proposal,'','**验收标准**　'+a.accept,'','**我的意见**　'+(marked(a)?voteNames[r.vote]:'未标记'),'')
      if(r.note)out.push(...r.note.split(/\r?\n/).map(s=>'    '+s),'')
    }
  }
  return out.join('\n')
}
function download(ext,content,mime){
  const url=URL.createObjectURL(new Blob([content],{type:mime+';charset=utf-8'}))
  const el=document.createElement('a')
  el.href=url;el.download='老汀动作与音效评审-'+(ext==='json'?'意见备份':'完整报告')+'.'+ext
  document.body.append(el);el.click();el.remove()
  setTimeout(()=>URL.revokeObjectURL(url),5000)
}
function exportBox(){
  modal('导出评审意见',`<p>当前已标记 <b>${savedCount()} / ${all.length}</b> 项，有 ${all.filter(a=>review(a).note?.trim()).length} 条备注。导出包含未标记项的备注。</p>
    <button id="report" class="download">${ico('file',24)}<div>完整报告 · Markdown<small>全部评审结论、调整建议、验收标准和你的意见</small></div>${ico('export')}</button>
    <button id="backup" class="download">${ico('export',24)}<div>意见备份 · JSON<small>用于在另一台设备或浏览器中恢复标记和备注</small></div>${ico('next')}</button>
    <button id="restore" class="download">${ico('load',24)}<div>导入意见<small>先查看条目数，再确认合并。其余条目保持原样。</small></div>${ico('next')}</button>
    <p class="build">数据仅在本机处理。离线文件改名或移动后，本地标记可能不会跟随。</p>`)
  $('#report').onclick=()=>download('md',report(),'text/markdown')
  $('#backup').onclick=()=>download('json',dataFile(),'application/json')
  $('#restore').onclick=()=>$('#import').click()
}
$('#import').onchange=async e=>{
  const file=e.target.files[0]
  if(!file)return
  e.target.value=''
  try{
    if(file.size>2e6)throw Error()
    const json=JSON.parse(await file.text()),entries=valid(json),ids=Object.keys(entries)
    if(!ids.length)throw Error()
    modal('合并意见',`<p>此备份含 ${ids.length} 项意见。其中 ${ids.filter(id=>record[id]).length} 项会替换本机已有的同项记录，其余本机记录保留。${json.signature!==signature?'备份来自另一次构建，请核对内容。':''}</p><div class="modalButtons"><button id="cancel">取消</button><button id="confirm" class="solid">确认合并</button></div>`)
    $('#cancel').onclick=exportBox
    $('#confirm').onclick=()=>{
      Object.assign(record,entries)
      save();$('#dialog').close()
      if(mode==='overview')overview()
      else{list();verdict()}
      notify('已合并 '+ids.length+' 项意见')
    }
  }catch{
    modal('无法导入','<p>请选择本评审页导出的非空 JSON 备份。当前意见保持原样。</p>')
  }
}
document.addEventListener('keydown',e=>{
  if($('#dialog').open||e.altKey||e.ctrlKey||e.metaKey||e.isComposing)return
  if(e.key==='Escape'){closeMenu();view?.escape?.();return}
  if(document.body.classList.contains('menu')||e.target.matches('input,textarea,select,[role=slider]'))return
  if(e.key==='?'||e.key==='/'){e.preventDefault();help();return}
  if(!view)return
  if(e.key===' '){
    if(e.target.matches('button:focus-visible'))return
    e.preventDefault()
    if(!e.repeat)view.toggle()
  }
  if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();view.nudge(e.key==='ArrowLeft'?-1:1)}
  if((e.key==='ArrowUp'||e.key==='ArrowDown')&&!document.body.classList.contains('expanded')){
    e.preventDefault()
    const rows=group[mode].filter(a=>byLevel(a,filter.value)&&match(a,query.value))
    const next=rows[rows.indexOf(item)+(e.key==='ArrowUp'?-1:1)]
    if(next)open(next)
  }
})
document.addEventListener('visibilitychange',()=>{if(document.hidden)halt()})
window.addEventListener('pagehide',halt)
open(actions[0])
