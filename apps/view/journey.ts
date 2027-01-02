import {C,keys,type Person,type Size} from '../../packages/contracts'
import {soloCast} from '../../packages/contracts/roster'
import {back,boxPanel,btn,crest,safe,type UI} from './layout'
import {sampleFrame,startingActor} from './solo-samples'

const coasts:Record<Size,string>={
  small:'相邻海湾，往返更快。适合练习首夜和短途补给。',
  medium:'推荐初次远行。沿小径修复副灯，拓展采集路线。',
  large:'岛屿纵深最长，出发前要备足口粮。'
}

// Five shorelines cut from the same layers of paper. The figure above them is
// the actual rig with this survivor's starting gear.
const landmark:Record<Person,string>={
  keeper:'M185 124L192 76H206L214 124ZM188 72H210L199 60ZM192 74V88H206V74Z',
  cen:'M-4 135L15 99H7L22 75H15L32 41L49 75H42L56 99H48L72 135ZM34 128L56 94H49L64 67L78 94H71L91 128Z',
  he:'M182 143Q182 109 163 88Q186 97 191 126Q190 85 209 69Q199 104 198 126Q208 102 234 96Q211 112 205 143Z',
  lu:'M0 139V80L29 89L45 116L83 127V136ZM41 125L53 89L60 105L58 125Z',
  yan:'M153 129V103L178 90L201 103V81H211V101L224 90L242 105V129ZM187 97V54H194V97Z'
}
function landscape(id:Person,i:number){
  const x=i%2?169:71
  return `<svg aria-hidden="true" viewBox="0 0 240 180" preserveAspectRatio="xMidYMax slice">
    <circle fill="#fff4c4" opacity=".87" cx="${x}" cy="66" r="41"/>
    <path fill="none" stroke="#284246" stroke-width="1.8" opacity=".7" d="M${x-38} 46q7 -2 10 4q4 -7 10 -6m5 -9q4 -1 7 3q2 -5 7 -4"/>
    <path fill="currentColor" opacity=".29" d="M0 64L27 76L58 65L132 111L172 86L190 93L240 56V149H0Z"/>
    <path fill="currentColor" opacity=".53" fill-rule="evenodd" d="${landmark[id]}"/>
    <path fill="currentColor" opacity=".68" d="M0 105L41 115L64 112L157 131L213 107L240 104V180H0Z"/>
    <path fill="#fff6da" opacity=".48" d="M10 126h44v2H10zm144 6h62v2h-62zm-129 7h58v2H25zm165 8h44v2h-44z"/>
    <path fill="var(--shore)" d="M0 149L37 154L68 148L126 154L167 149L190 154L240 141V180H0Z"/>
    <ellipse fill="currentColor" cx="121" cy="157" rx="58" ry="7" opacity=".36"/>
  </svg>`
}
function choices(ui:UI){
  return soloCast.map(({id},i)=>{
    const d=C.people[id],selected=ui.playerActor===id
    return `<button type="button" class="survivor" data-act="survivor:${id}" aria-pressed="${selected}" aria-keyshortcuts="${i+1}">
      <span class="coastArt">${landscape(id,i)}<canvas width="192" height="192" aria-hidden="true"></canvas>
        <span class="index" aria-hidden="true">0${i+1}</span><span class="chosen" aria-hidden="true">✓</span>
      </span>
      <span class="signature"><b>${safe(d.name)}</b><span>${safe(d.role)}</span></span>
      <span class="temper">${safe(d.traits)}</span>
      <span class="bio">${safe(d.intro)}</span>
      <span class="abilities"><span>体能 <b>${d.fitness}</b></span><span>心智 <b>${d.mind}</b></span></span>
    </button>`
  }).join('')
}
export function journey(ui:UI){
  const size=keys(C.sizes).map(k=>btn('size:'+k,C.sizes[k].name+' <b>'+C.sizes[k].size+' m</b>',ui.size===k?'on':'',false,coasts[k])).join('')
  const selected=C.people[ui.playerActor]
  return boxPanel(`<header><div class="journeyTitle">${crest()}<h2>选择角色</h2><span>新的旅程</span></div>
    <span class="pickHint hint">点击角色，或按 1–${soloCast.length} 选择</span>${back()}</header>
    <div class="party" role="group" aria-label="选择你的角色">${choices(ui)}</div>
    <div class="journeyOptions">
      <section><h3>海岸范围</h3><div class="sizes">${size}</div></section>
      <section><h3>开始时间</h3><div class="modes">${btn('tutorial:yes','教学首夜 <b>05:00</b>',ui.teaching?'on':'')}${btn('tutorial:no','自由生存 <b>00:00</b>',ui.teaching?'':'on')}</div></section>
      <label for="seed">地图种子<input id="seed" value="${safe(ui.seed)}" maxlength="40" autocomplete="off" spellcheck="false" placeholder="${ui.teaching?'FOG-01':'留空随机生成'}"></label>
    </div>
    <footer><div><div class="lead" aria-live="polite">你将扮演 <b>${safe(selected.name)}</b>　·　其余 ${soloCast.length-1} 人留在岛上</div>
      <p class="hint">${ui.teaching?'06:30 入夜，主灯至少需要 5 捆干柴。':coasts[ui.size]}${ui.user.ready?'已有旅程会保留。':''}</p></div>
      ${btn('embark','进入营地　→','gold')}</footer>`,'newgame')
}

export function drawCrew(board:HTMLElement){
  for(const [i,who] of soloCast.entries()){
    const canvas=board.querySelector<HTMLCanvasElement>('[data-act="survivor:'+who.id+'"] canvas')
    if(!canvas||canvas.dataset.cache===who.id)continue
    const image=sampleFrame(startingActor(who),'idle',i<3?'E':'W',0,'current')
    canvas.getContext('2d')!.drawImage(image,0,0)
    canvas.dataset.cache=who.id
  }
}
