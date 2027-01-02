import {C,DAY,HZ,isKey,keys,mmss,type Frame,type PublicActor} from '../../packages/contracts'
import {identity,soloCast} from '../../packages/contracts/roster'
import {weight} from '../../packages/core/items'
import {btn,safe,el,head,boxPanel,kbd,type UI} from './layout'
import {phase,poses,type Side} from './rig'
import {effects,type Effect} from './foley'
import {actions,lengthOf,outfits,sampleFrame,sides,startingActor,type Motion,type Outfit} from './solo-samples'

function option(key:string,name:string,active:string){
  return `<option value="${safe(key)}"${key===active?' selected':''}>${safe(name)}</option>`
}
function select(id:string,label:string,choices:Record<string,string>,value:string){
  return `<label class="inspectSelect">${label}<select id="${id}">${Object.entries(choices).map(([k,v])=>option(k,v,value)).join('')}</select></label>`
}
function draw(canvas:HTMLCanvasElement,card:HTMLCanvasElement){
  const g=canvas.getContext('2d')!
  g.clearRect(0,0,canvas.width,canvas.height)
  g.drawImage(card,0,0)
}
export function castCard(ui:UI){
  const who=identity(ui.soloActor)!,d=C.people[who.base]
  return `<section class="castCard">
    <div class="folio">角色　${String(soloCast.indexOf(who)+1).padStart(2,'0')} / ${soloCast.length}</div>
    <div class="castArt">${btn('cast:prev','‹','text',false,'上一个角色')}
      <canvas id="soloPortrait" width="192" height="192" aria-label="${safe(who.name)}的开局外观"></canvas>
      ${btn('cast:next','›','text',false,'下一个角色')}</div>
    <select id="soloCast" aria-label="测试角色">${soloCast.map(v=>option(v.id,v.name+'　·　'+v.role,who.id)).join('')}</select>
    <p class="castIntro">${safe(d.traits)}。${safe(d.intro)}</p>
    <div class="castValues"><span>生命 <b>${who.hp}</b></span><span>体能 <b>${d.fitness}</b></span><span>心智 <b>${d.mind}</b></span></div>
  </section>`
}
export function drawPortrait(ui:UI){
  draw(el<HTMLCanvasElement>('soloPortrait'),sampleFrame(startingActor(identity(ui.soloActor)!),'idle','E',0,'current'))
}

const liveName:Record<string,string>={idle:'待机',walk:'行走',run:'跑动',work:'作业',fit:'整理装备',throw:'投饵',pour:'倾倒',fell:'砍树',gather:'拾取',dig:'挖掘',mine:'采矿',eat:'进食',wrap:'包扎',hurt:'受击',strike:'攻击',down:'倒地'}
const seconds=(n:number)=>Math.max(0,n/HZ).toFixed(2)
const two=(n:number)=>n.toFixed(2)
export function monitor(f:Frame,last:Effect|undefined,visible:boolean,reduced:boolean,silent:boolean,shown?:PublicActor){
  const h=f.me
  const tools=`<div class="talkkey soloKeys">
    ${btn('monitor',kbd('F2')+' 数值','key'+(visible?' on':''))}
    ${btn('specimen',kbd('F3')+' 动作','key')}
  </div>`
  if(!visible)return tools
  const a=shown??f.actors.find(x=>x.id===h.id)!
  const pose=phase(a,f.t-1,reduced)
  const label=a.felling?'砍树':a.clip==='mine'?'采矿':a.clip==='dig'?'挖掘':h.action?actions[h.action.kind==='carry'?'unload':h.action.kind][0]:liveName[pose.pose]
  const recent=f.actions.findLast(e=>e.actor===h.id&&e.result)
  const detail=recent?recent.frame+' f · '+recent.result!.slice(0,7):'—'
  const sound=silent?'关闭':last?effects[last][0]:'—'
  const hand=h.pack.gear.mainHand
  const hit=h.contact===undefined?'—':(h.impact?'命中':'落空')+' · '+mmss(h.contact%DAY/HZ)
  const load=(weight(h.pack)/1000).toFixed(2)+' kg · 按格'
  return tools+`<aside class="soloWatch" data-actor="${safe(h.id)}" data-state="${pose.pose}" data-step="${f.t}">
    <header>单人 DEBUG <b>${safe(h.name)}</b></header>
    <div>${label} · ${sides[pose.side]} <b>帧 ${pose.f+1}/${poses[pose.pose]}</b></div>
    <div>体能 ${h.fitness} <span>心智 ${h.mind}</span></div>
    <div>生命 ${two(h.hp)} <span>耐力 ${two(h.stamina)}</span></div>
    <div>饱食 ${two(h.food)} <span>寒意 ${two(h.cold)}</span></div>
    <div>迷向 ${two(h.mist)} <span>${h.wet?'淋湿':'干燥'}</span></div>
    <div>负重 <span>${load}</span></div>
    <div>主手 <span>${hand?safe(C.items[hand.id].name)+(hand.uses!=null?' × '+hand.uses:''):'空手'}</span></div>
    <div>动作剩余 <span>${seconds((h.action?.end??f.t)-f.t)} s</span></div>
    <div>再攻冷却 <span>${seconds(h.recovery-f.t)} s</span></div>
    <div>上次出手 <span>${hit}</span></div>
    <div>移动解锁 <span>${seconds((h.freeAt??0)-f.t)} s</span></div>
    <div title="${safe((recent?.instance??'')+' · '+(recent?.target??'')+' · '+(recent?.result??''))}">动作记录 <span>${safe(detail)}</span></div>
    <div>最近音效 <span>${sound}</span></div>
    <footer>${mmss(f.t%DAY/HZ)}　·　模拟 ${f.t} 步</footer>
  </aside>`
}

/** A paused, read-only animation table. The host receives no inventory or movement commands. */
export class Specimen{
  motion:Motion='idle'
  outfit:Outfit='current'
  side:Side='E'
  effect:Effect='step'
  frame=0
  playing=true
  private last=0
  private actor?:PublicActor
  private wet=false
  private cache=new Map<number,HTMLCanvasElement>()
  enter(f:Frame,reduced:boolean,shown?:PublicActor){
    const a=shown??f.actors.find(a=>a.id===f.me.id)!
    const {pose,side,f:index}=phase(a,f.t-1,reduced)
    this.actor=a;this.wet=f.me.wet
    this.motion=a.felling?'fell':a.clip==='mine'||a.clip==='dig'?a.clip:f.me.action?.kind==='carry'?'unload':
      f.me.action?.kind??(pose==='work'||pose==='gather'?'harvest':pose==='wrap'?'heal':pose)
    this.effect=this.suggestion()
    this.side=side;this.outfit='current';this.playing=!reduced
    this.frame=index%lengthOf(this.motion)
    this.last=0;this.cache.clear()
  }
  get length(){return lengthOf(this.motion)}
  private suggestion():Effect{
    const k=this.motion
    if(k==='strike')return this.outfit==='hammer'||this.outfit==='current'&&this.actor?.gear.mainHand==='hammer'?'sweep':'strike'
    const sound:Partial<Record<Motion,Effect>>={down:'hurt',hurt:'hurt',fell:'chop',mine:'mine',dig:'dig',take:'pickup',
      fit:'pack',throw:'strike',pour:'fill',eat:'eat',heal:'wrap',rescue:'wrap',harvest:'pluck',craft:'craft',repair:'repair',salvage:'hammer',unload:'unload'}
    if(k==='run'||k==='walk')return this.wet?'wet':'step'
    return sound[k]??this.effect
  }
  change(id:string,value:string){
    if(id==='soloMotion'&&isKey(actions,value)){
      this.motion=value;this.effect=this.suggestion()
    }
    else if(id==='soloOutfit'&&isKey(outfits,value)){this.outfit=value;this.effect=this.suggestion()}
    else if(id==='soloCue'&&isKey(effects,value)){this.effect=value;return}
    else return
    this.frame=0;this.cache.clear();this.last=0
  }
  control(command:string){
    if(isKey(sides,command)){this.side=command;this.cache.clear()}
    if(command==='play')this.playing=!this.playing
    if(command==='next'||command==='prev'){
      this.playing=false
      this.frame=(this.frame+(command==='next'?1:-1)+this.length)%this.length
    }
    this.last=0
  }
  panel(f:Frame){
    const h=f.me
    const motions=Object.fromEntries(keys(actions).map(k=>[k,actions[k][0]]))
    const voices=Object.fromEntries(keys(effects).filter(k=>k!=='reply').map(k=>[k,effects[k][0]]))
    const direction=keys(sides).map(k=>btn('view:'+k,sides[k],this.side===k?'on':'')).join('')
    return boxPanel(`<div class="folio">SOLO DEBUG　 /　动作检查</div>
      ${head(safe(h.name)+' · '+safe(h.role),'世界已暂停。预览只改变画面，行囊和角色数值保持原样。')}
      <div class="specimenBody">
        <section><div class="posePaper"><canvas id="poseFrame" aria-label="动作帧" width="192" height="192"></canvas>
          <output id="poseCounter"></output></div>
        <div class="specimenSteps">${btn('view:prev','上一帧','',false,'← 上一帧')+btn('view:play',this.playing?'暂停':'播放','gold',false,'空格 播放或暂停')+btn('view:next','下一帧','',false,'→ 下一帧')}</div></section>
        <section class="specimenFields">
          ${select('soloMotion','动作',motions,this.motion)}
          <div class="specimenSides">${direction}</div>
          ${select('soloOutfit','装束',outfits,this.outfit)}
          <div class="soundTest">${select('soloCue','音效',voices,this.effect)}${btn('audition','试听')}</div>
          <p class="hint smaller">${this.motion==='fell'?'自动持片石斧。第 5 帧落斧。回到现场看树木受击与倒下。':this.motion==='strike'?'仅演示潮叉与碎岩锤，非武器装束临时预览潮叉。':'逐帧预览每秒 6 帧，实际时机由现场动作决定。'}</p>
        </section>
      </div>`,'specimen')
  }
  draw(time:number,force=false){
    if(!this.actor)return
    if(!force){
      if(!this.playing||time-this.last<1000/6)return
      this.frame=(this.frame+1)%this.length
    }
    this.last=time
    let card=this.cache.get(this.frame)
    if(!card){
      card=sampleFrame(this.actor,this.motion,this.side,this.frame,this.outfit)
      this.cache.set(this.frame,card)
    }
    draw(el<HTMLCanvasElement>('poseFrame'),card)
    el('poseCounter').textContent=actions[this.motion][0]+'　'+(this.frame+1)+' / '+this.length
  }
}
