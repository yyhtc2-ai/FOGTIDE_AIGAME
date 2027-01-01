// Progressive enhancement only. Every number is also in the static tables.
'use strict'
const all=(selector,node=document)=>Array.from(node.querySelectorAll(selector))
const byId=id=>document.getElementById(id)
for(const table of all('.textual table')){
  const headers=all('thead th',table).map(th=>th.textContent)
  for(const row of all('tbody tr',table)){
    all('td',row).forEach((td,i)=>{td.dataset.key=headers[i]+' ·'})
  }
}
const anchors=all('aside a')
const targets=anchors.map(a=>byId(a.hash.slice(1)))
const jump=byId('go')
jump.addEventListener('change',()=>{location.hash=jump.value})
jump.closest('.jump').hidden=false
let current=-1,queued=false
function highlight(){
  queued=false
  let i=targets.findLastIndex(h=>h.getBoundingClientRect().top<=114)
  if(scrollY+innerHeight>=document.documentElement.scrollHeight-3)i=anchors.length-1
  if(i===current)return
  if(current!==-1)anchors[current].removeAttribute('aria-current')
  current=i
  jump.value=i===-1?'top':targets[i].id
  if(i===-1)return
  const link=anchors[i]
  link.setAttribute('aria-current','location')
  const side=link.closest('aside')
  if(link.offsetTop<side.scrollTop||link.offsetTop+link.offsetHeight>side.scrollTop+side.clientHeight)
    side.scrollTop=link.offsetTop-side.clientHeight*.38
}
function reposition(){
  if(!queued){queued=true;requestAnimationFrame(highlight)}
}
addEventListener('scroll',reposition,{passive:true})
addEventListener('resize',reposition)
addEventListener('load',reposition)
reposition()

const slider=byId('pick')
const rows=all('#daily tbody tr')
const columns=all('#bars .bar')
const numbers=all('#numbers dd')
const back=byId('previous'),forward=byId('next')
function display(index){
  const i=Math.max(0,Math.min(rows.length-1,index))
  slider.value=String(i+1)
  const [day,season,time,step,living,kept,food,mb]=all('th,td',rows[i]).map(c=>c.textContent)
  byId('day').textContent=`第 ${day} 日　${season}`
  byId('moment').textContent=`${time}　/　第 ${step} 步`
  const stats=[food,living,kept,mb]
  numbers.forEach((node,n)=>{node.textContent=stats[n]})
  columns.forEach((bar,n)=>bar.classList.toggle('lit',n===i))
  rows.forEach((row,n)=>row.classList.toggle('lit',n===i))
  slider.setAttribute('aria-valuetext',
    `第 ${day} 日，${season}，${time}，饱食 ${food}，${living} 人在世，守住 ${kept} 夜，工作集 ${mb} MiB`)
  back.disabled=i===0
  forward.disabled=i===rows.length-1
}
slider.addEventListener('input',()=>display(slider.valueAsNumber-1))
back.addEventListener('click',()=>display(slider.valueAsNumber-2))
forward.addEventListener('click',()=>display(slider.valueAsNumber))
byId('bars').addEventListener('click',e=>{
  const b=e.currentTarget.getBoundingClientRect()
  display(Math.floor((e.clientX-b.x)/b.width*rows.length))
  slider.focus({preventScroll:true})
})
display(slider.valueAsNumber-1)
slider.closest('.explorer').hidden=false
