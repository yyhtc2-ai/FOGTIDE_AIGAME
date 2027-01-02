import {C,P,HZ,DAY,lamp,calendar,dist,clamp,keys,policies,mmss,type Frame,type Time,type Target,type Region,type PublicActor,type Speech,type Item,type Recipe,type Intent} from '../../packages/contracts'
import {nameAt} from '../../packages/contracts/roster'
import type {Person} from '../../packages/contracts'
import {valid} from '../../packages/core/items'
import {safe,kbd,btn,brief,tag,crest,back,hr,head,boxPanel,dayName,row,stamp,type Preferences,UI} from './layout'
import type {Papers} from './papers'
import type {Coast} from './scene'

export function quickBait(f:Frame){
  // Never spend fresh food. Spoiled units leave the pocket before crafted bait.
  const bag=f.me.pack.bag
  const stale=bag.findIndex(g=>g?.fresh&&g.n>valid(g,f.t))
  return stale<0?bag.findIndex(g=>g?.id==='lure'):stale
}
export const bar=(label:string,v:number,cls:string)=>
  `<span class="meter ${cls}"><span>${label}</span><i><b style="width:${clamp(v)}%"></b></i><strong>${Math.ceil(v)}</strong></span>`
const shell=(content:string,cls:string)=>`<div class="shell ${cls}">${content}</div>`
const riskScreen=(c:Time)=>c.closed?'潮道封闭 · 走西岸':c.foam?'涨潮 · '+Math.ceil((c.flood-c.local)/HZ)+' 秒后封路':'潮道可通'
export const jobName:Record<string,string>={craft:'制作',harvest:'采集',unload:'入箱',repair:'修补',salvage:'拆除',rescue:'施救',strike:'出击',carry:'搬运',take:'拾取',eat:'进食',heal:'包扎',dig:'挖树桩'}
const lit=(f:Frame)=>f.fuel?'余火 '+Math.ceil(f.fuel/HZ)+' 秒':'风箱灯未点'
function tideClock(c:Time,f:Frame){
  const n=c.local/(30*HZ),day=c.season.day/30,dusk=c.night/(30*HZ)
  const next=c.dark?DAY:c.phase==='白昼'?c.season.day*HZ:c.night
  const title=c.season.name+' · '+mmss(c.season.day)+' 入暮 · '+mmss(c.night/HZ)+' 入夜 · '+mmss(c.flood/HZ)+' 封路，走西侧高路'
  let arcs=''
  for(let i=0;i<16;i++){
    const color=i<day?'#eabb71':i<dusk?'#d67648':'#436281'
    const mark=i<day?'<path d="M0 -77V-68"/>':i<dusk?'<path d="M-4 -69L1 -76M1 -69L6 -76"/>':'<circle cy="-73" r="2" fill="#fff1d2"/>'
    arcs+='<g transform="rotate('+(i*22.5+11.25)+')" stroke="#142b30" stroke-width="1.8"><path d="M-14 -78 Q0 -81 14 -78L11 -63Q0 -65 -11 -63Z" fill="'+color+'"/>'+mark+'</g>'
  }
  const face='<svg viewBox="-84 -84 168 168" aria-hidden="true"><circle r="81" fill="#132a30" stroke="#b98a52" stroke-width="3"/>'+arcs+'<circle r="59" stroke="#b98a52" fill="none"/><path fill="#fff6d7" stroke="#4f3322" transform="rotate('+n*22.5+')" d="M-6 -83H6L0 -60Z"/></svg>'
  return '<div class="dial" tabindex="0" title="'+title+'">'+face+'<div>第 '+c.day+' 日<strong class="clock">'+brief(f)+'</strong>'+c.phase+' '+Math.ceil((next-c.local)/HZ)+'s</div><aside>'+title+'</aside></div>'
}
export function hud(ui:UI,f:Frame,pref:Preferences,target?:Target){
  const c=calendar(f.t),h=f.me,d=h.down!==null,down=d||!!f.diedAt
  const show=!down
  let task=''
  const day=c.day===1&&f.tutorial
  const due=c.dark?(DAY-c.local):(c.night-c.local)
  const stock=f.chestWood
  const heading=c.dark?'守到天明':day?'守住第一夜':'盐脊营地'
  const visible=!!pref.guide||c.dark||!!f.notices.length
  const near=f.threats.filter(a=>dist(a,h)<7).sort((a,b)=>(a.wind?.at??Infinity)-(b.wind?.at??Infinity)||dist(a,h)-dist(b,h))
  const danger=near.find(a=>a.wind),opening=near.find(a=>(a.counterUntil??0)>f.t)
  const flight=c.day%3===0&&!c.dark&&due<=30*HZ
  const torch=h.pack.bag.findIndex(s=>s?.id==='tinder')
  const rescue=torch>=0?(torch<10?'按 '+(torch+1)%10+' 举火':'右键引火束举火'):'回灯下 · B 制作引火束'
  const threat=f.exposed?(h.warnedFor!==null?'黑潮靠近':'灯芯已断')+' · '+Math.ceil(Math.max(1,(h.nextDarkHit??f.t+P.darkFirst)-f.t+1)/HZ)+' 秒后受击　'+rescue:''
  const warning=threat||(danger?C.enemies[danger.kind].name+' · '+C.enemies[danger.kind].counter:
    opening?'反击 ×1.5  ·  '+C.enemies[opening.kind].name+'  '+Math.ceil((opening.counterUntil!-f.t)*10/HZ)/10+' 秒':
    flight?'鸦群将至  ·  '+Math.ceil(due/HZ)+' 秒':f.observedAt===f.t&&c.dark&&f.fuel>0&&f.fuel<10*HZ&&f.fuel<due?'主灯即将熄灭，靠近后按 J 添柴':'')
  if(show){
    const news=f.chat.findLast(q=>q.kind!=='self'&&f.t-q.tick<=4*HZ&&q.no>1)
    const goal=(stock&&day?'营箱 '+stock+' 捆 · ':'')+(pref.guide?f.guide:heading)
    task='<aside class="leftfoot">'+shell('<div class="timing">'+safe(warning||goal)+'</div>','goal'+(warning?' alarm07':''))+
      (news?shell('<b>'+safe(news.name)+'</b> '+safe(news.text),'heard '+news.kind):'')+'</aside>'
    let prompt=''
    if(f.preview)prompt=shell('<b id="siteStatus">选择位置</b><span>左键或空格确认　R 旋转　右键收起</span>','working placement')
    else if(h.action){
      const j=h.action,done=clamp((f.t-j.start)/(j.end-j.start),0,1)
      prompt=shell(`<p>${j.kind==='harvest'&&j.item==='bundle'?'砍树':jobName[j.kind]}${j.item&&j.item!=='bundle'?' '+safe(C.items[j.item].name):''}　${((j.end-f.t)/HZ).toFixed(1)} 秒</p>
        <div class="job"><b style="width:${100*done}%"></b></div>${j.kind==='rescue'?'<span>持续按住施救</span>':j.kind==='strike'?'':btn('stop','取消 '+kbd('X'),'text')}`,'working')
    }else if(danger?.wind?.tied)prompt=shell('剪绳獭正咬绳　'+(quickBait(f)>=0?kbd('R')+' 投饵':'避开绳结'),'danger')
    else if(danger)prompt=shell('避开'+C.enemies[danger.kind].name+'　'+kbd('Shift')+' 跑开','danger')
    else if(target){
      const label=target.verb==='rescue'?'按住 '+ui.actionKey:ui.actionKey
      prompt=btn('use:'+target.key,kbd(label)+' '+safe(target.label),'use',false,target.sub)+
        (f.targets.length>1?btn('switch',kbd(ui.cycleKey)+' 切换','use alt'):'')
    }
    if(prompt)task+=`<div class="callout">${prompt}</div>`
  }
  const badges=[['生命',h.hp,'M12 20C-8 8 8 -1 12 7C16 -1 32 8 12 20Z','#f49778'],['饱食',h.food,'M4 12Q1 4 11 7Q21 4 20 12Q17 23 12 20Q7 23 4 12M11 6Q11 0 19 2Q16 6 11 6','#f4c77a'],['清醒',100-h.mist,'M0 12Q12 -4 24 12Q12 28 0 12M8 12A4 4 0 1 0 16 12A4 4 0 1 0 8 12','#c5bef7'],['耐力',h.stamina,'M14 1L4 14H11L9 23L21 9H14Z','#9dd9bb']] as const
  const stamps=badges.map(([label,value,path,color])=>'<span class="seal" title="'+label+'"><svg viewBox="0 0 24 24"><path fill="'+color+'" d="'+path+'"/></svg><b>'+Math.ceil(value)+'</b><small>'+label+'</small></span>').join('')
  const light=h.pack.gear.offHand?.light?h.pack.gear.offHand:h.pack.gear.waist?.light?h.pack.gear.waist:null
  const load=[h.pack.dry||h.pack.wet?'背架 '+h.pack.dry+' 干 '+h.pack.wet+' 湿':'',light?C.items[light.id].name+' '+Math.ceil((light.fuel||0)/HZ)+' 秒':'',...f.notices].filter(Boolean).join(' · ')
  const observed=f.observedAt===undefined?'':(f.observedAt!==f.t?'上次 '+mmss(f.observedAt%DAY/HZ)+' · ':'')+lit(f)
  const self='<aside class="observatory"><section><div class="seals">'+stamps+'</div><div class="foam">'+riskScreen(c)+'</div></section>'+tideClock(c,f)+'</aside>'+
    (load?'<div class="manifest">'+safe(load)+'</div>':'')+
    ''
  const controls=show?'<aside class="righthead">'+(observed?shell(observed,'firestatus'):'')+
    shell('副灯 '+f.beacons+' / 3　·　守夜 '+f.nights,'firestatus')+
    '</aside><nav class="quick">'+btn('make',kbd('B')+' 制作','key')+btn('map',kbd('Tab')+' 地图','key')+btn('bag',kbd(ui.bagKey)+' 行囊','key')+btn('help',kbd('F1')+' 手册','key')+btn('pause','Ⅱ','key',false,'暂停 · Esc')+
    '<div class="rotate">'+btn('turn:left','↶','key',false,'Q · 左转 45°')+btn('turn:right','↷','key',false,'E · 右转 45°')+'</div></nav>':''
  const answered=f.signal>0&&c.day===f.signal+1
  const milestone=!f.night||c.local>=(answered?10:7)*HZ||d||c.day===1?'':answered?
    shell('<small>第 '+c.day+' 日　·　天亮了</small><b>三座副灯应答了远航信号</b><p>灯火未断，岛上的故事还在继续。</p>','dawn answered'):
    shell('<b>第 '+c.day+' 日　·　天亮了</b><p>'+safe(f.night)+'</p>','dawn')
  return self+controls+task+milestone
}

export function emergency(f:Frame,ui:UI){
  if(f.diedAt!==null||f.me.down===null)return ''
  return shell('<div class="remain"><b>'+safe(f.me.name)+'倒地</b></div><p>可从最近的晨档再试。</p>','critical')
}

export const fieldNotes=[
  ['第一夜',['拾取与生火','一根枝条和一块石片可做片石斧。右键装备，按住左键砍树。干柴装进背架，硬木落在树旁。回到风箱灯选择背架或营箱。'],
   ['守住灯火','每捆柴可燃 20 秒，先看右上角的夜长。灯火够用再点燃。远行带引火束，入夜或进盐洞前举起。']],
  ['操作',['在海岸上','WASD 移动，Shift 奔跑，按住空格连续拾取或采集。左键走向目标并操作，右键执行副操作。J 交互，G 切换目标。'],
   ['视野与界面','Q / E 旋转，滚轮缩放。Tab 开手图，I 开行囊，B 或 Caps Lock 制作。Esc 返回。行囊与海图暂停，制作不暂停。']],
  ['制造',['配方','点左侧分类，悬停看材料。点缺料可标记附近采集点或查看做法。点击制作，随即再次按住可连做。W / S 换类，A / D 选方，空格确认。'],
   ['研制与营建','四枝、两石和一根草绳搭铆钉台。首次台边研制后可随身制作，潮棱镜须回台。建筑预制后 R 旋转，左键放置，右键保留。']],
  ['行囊',['收纳','主栏 15 格，数字 1–0 使用前十格。左键拿放，右键使用，Ctrl 拆分，Shift 左键转移，Shift 右键放下。穿挎包多 8 格，与蓑衣共用衣槽。'],
   ['补给','开箱后按 B 可优先取料。风井打水后到锅边交水，四格慢煮可离开等候。湿柴用晒架烘干，冰盐柜延长食物保鲜期。']],
  ['海图',['循路远行','沿小径走快四分之一。苔泽减速，涨潮后改走西岸高路。手图点地名或切到采集页标记可见物资。迷向时先回到光里。'],
   ['物产','杉脂林采树脂和木料，铜脊岭找矿，苔果泽找浆果和苔药，潮壳湾采贝和盐。东堤旧哨留有一箱物资。']],
  ['战斗',['出手与走位','片石斧可防身，潮叉适合保持距离，碎岩锤能破甲。按住 F 追击近敌，或点选野兽。看到预警时离开范围，敌人收招时首次反击伤害增加一半。'],
   ['鸦袭','每三天入夜时有雾喙鸦来袭，先保证照明，再横移躲开俯冲。剪绳獭咬桥时按 R 投饵，优先使用变质物。']],
  ['远航',['巡灯','手图切到远航页，沿标记找到三处盐洞。每两片镜片可磨一枚潮棱镜，带到副灯处修复。'],
   ['远航信号','修复全部副灯，在第 28 夜或以后的某一夜保持主灯整夜明亮，黎明会发出信号。此后仍能继续生存。']]
] as const
export function manual(ui:UI,f?:Frame){
  const page=ui.tab
  const [title,...sections]=fieldNotes[page]??fieldNotes[0]
  return boxPanel(head('独行手册',f?'阅读时暂停世界。':'盐脊海岸')+
    '<div class="manual"><nav>'+fieldNotes.map(([s],i)=>btn('page:'+i,s,i===page?'on':'')).join('')+'</nav>'+
    '<article class="scroller" id="chapter"><h2>'+title+'</h2>'+sections.map(([name,note])=>'<section><h3>'+name+'</h3><p>'+note+'</p></section>').join('')+'</article></div>','handbook')
}
