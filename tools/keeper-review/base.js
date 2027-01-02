export const $=(s,root=document)=>root.querySelector(s)
export const $$=(s,root=document)=>[...root.querySelectorAll(s)]
export const db=JSON.parse($('#data').textContent)
$('#data').remove()
export const actions=db.motions.map((a,i)=>({...a,kind:'motion',code:'A'+String(i+1).padStart(2,'0')}))
export const cues=db.sounds.map((a,i)=>({...a,kind:'audio',code:'S'+String(i+1).padStart(2,'0')}))
export const all=[...actions,...cues]
export const getCue=id=>cues.find(s=>s.id===id)
export const level=['保留','建议优化','需修改']
export const voteNames=['保留','优化','重做']
export const clamp=(n,min,max)=>Math.max(min,Math.min(max,n))
export const sec=n=>Number(n).toFixed(2)+' s'
export const esc=s=>String(s).replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]))
export const tag=v=>`<span class="tag lv${v}"><i></i>${level[v]}</span>`
export const options=(list,sel)=>list.map(([k,v])=>`<option value="${esc(k)}" ${sel===k?'selected':''}>${esc(v)}</option>`).join('')
export function fitCanvas(c,density=1.5){
  const r=c.getBoundingClientRect(),d=Math.min(3,Math.max(density,devicePixelRatio||1))
  if(r.width<1||r.height<1)return
  const w=Math.round(r.width*d),h=Math.round(r.height*d)
  if(c.width!==w)c.width=w
  if(c.height!==h)c.height=h
  const g=c.getContext('2d')
  g.setTransform(w/r.width,0,0,h/r.height,0,0)
  g.clearRect(0,0,r.width,r.height)
  return {g,w:r.width,h:r.height}
}
const glyphs={
  film:'M3 6Q3 4 5 4H19Q21 4 21 6V18Q21 20 19 20H5Q3 20 3 18ZM7 4V20M17 4V20M3 9H7M17 9H21M3 15H7M17 15H21M7 12H17',
  wave:'M2 10V14M6 6V18M10 3V21M14 8V16M18 5V19M22 10V14',
  grid:'M3 3H10V10H3ZM14 3H21V10H14ZM3 14H10V21H3ZM14 14H21V21H14Z',
  list:'M4 6H5M4 12H5M4 18H5M9 6H20M9 12H20M9 18H20',
  file:'M5 3H14L19 8V21H5ZM14 3V8H19M8 12H16M8 16H14',
  check:'M4 12L9 17L20 6',
  export:'M12 3V15M7 10L12 15L17 10M4 15V20H20V15',
  load:'M12 16V4M7 9L12 4L17 9M4 15V20H20V15',
  search:'M17 10A7 7 0 1 1 3 10A7 7 0 1 1 17 10M15 15L21 21',
  arrow:'M4 12H20M14 6L20 12L14 18',
  past:'M14 6L8 12L14 18',
  next:'M10 6L16 12L10 18',
  play:'M6 4L20 12L6 20Z',
  pause:'M7 5H10V19H7ZM14 5H17V19H14Z',
  stop:'M6 6H18V18H6Z',
  prevFrame:'M6 5V19M18 6L9 12L18 18Z',
  nextFrame:'M18 5V19M6 6L15 12L6 18Z',
  reset:'M4 12A8 8 0 1 0 6 6L4 8M4 3V8H9',
  loop:'M17 2L21 6L17 10M21 6H8Q3 6 3 11M7 22L3 18L7 14M3 18H16Q21 18 21 13',
  volume:'M3 9H7L12 5V19L7 15H3ZM16 9Q19 12 16 15M19 6Q25 12 19 18',
  mute:'M3 9H7L12 5V19L7 15H3ZM16 9L22 15M22 9L16 15',
  close:'M6 6L18 18M18 6L6 18',
  keys:'M2 5H22V19H2ZM6 9H6.1M10 9H10.1M14 9H14.1M18 9H18.1M6 12H6.1M10 12H10.1M14 12H14.1M18 12H18.1M8 15H16',
  info:'M21 12A9 9 0 1 1 3 12A9 9 0 1 1 21 12M12 11V16M12 7.5V8',
  note:'M15 5H5Q3 5 3 7V19Q3 21 5 21H17Q19 21 19 19V13M18 3L21 6L12 15L8 16L9 12Z',
  target:'M20 12A8 8 0 1 1 12 4M16 12A4 4 0 1 1 12 8M12 12L21 3M17 7V3M17 7H21',
  image:'M3 4H21V20H3ZM3 17L8 12L12 16L16 11L21 16M10 8.5A1.5 1.5 0 1 1 7 8.5A1.5 1.5 0 0 1 10 8.5',
  full:'M9 4H4V9M15 4H20V9M20 15V20H15M9 20H4V15',
  exit:'M4 9H9V4M20 9H15V4M15 20V15H20M4 15H9V20',
  hand:'M8 4L3 7L1 12L6 14L7 12V20H17V12L18 14L23 12L21 7L16 4Q12 10 8 4Z',
  layers:'M2 7L12 2L22 7L12 12ZM3 12L12 17L21 12M3 17L12 22L21 17',
  zoom:'M17 10A7 7 0 1 1 3 10A7 7 0 1 1 17 10M15 15L21 21M7 10H13M10 7V13',
  phones:'M3 15V12A9 9 0 0 1 21 12V15M3 13H7V20H5Q3 20 3 18ZM21 13H17V20H19Q21 20 21 18Z'
}
export const ico=(name,size=18)=>`<svg class="ico" aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="${['play','pause','stop'].includes(name)?'currentColor':'none'}" stroke="currentColor" stroke-linejoin="round" stroke-linecap="round" stroke-width="1.85"><path d="${glyphs[name]}"/></svg>`
export const button=(id,icon,label,size=18,extra='')=>`<button id="${id}" class="icon-btn ${extra}" aria-label="${label}" title="${label}">${ico(icon,size)}</button>`
let timer
export function notify(msg){
  const toast=$('#toast')
  toast.textContent=msg
  toast.hidden=false
  clearTimeout(timer)
  timer=setTimeout(()=>toast.hidden=true,3200)
}
export function bindSeek(el,max,set){
  let held=false
  const seek=e=>{const r=el.getBoundingClientRect();set(clamp((e.clientX-r.left)/r.width,0,1)*max)}
  el.onpointerdown=e=>{if(e.button!==0)return;held=true;el.setPointerCapture(e.pointerId);seek(e)}
  el.onpointermove=e=>{if(held)seek(e)}
  el.onlostpointercapture=el.onpointercancel=()=>held=false
  el.onkeydown=e=>{
    const x=Number(el.getAttribute('aria-valuenow')),step=max>10?1:.01
    const v={ArrowLeft:x-step,ArrowRight:x+step,Home:0,End:max}[e.key]
    if(v!==undefined){e.preventDefault();e.stopPropagation();set(clamp(v,0,max))}
  }
}
