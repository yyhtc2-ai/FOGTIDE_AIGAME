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
  const show=!ui.talk&&!down
  let task=''
  const day=c.day===1&&f.tutorial
  const due=c.dark?(DAY-c.local):(c.night-c.local)
  const stock=f.chestWood
  const heading=c.dark?'守到天明':day?'守住第一夜':'盐脊营地'
  const intro=day&&!f.tutorialDone.includes('order')&&!f.tutorialDone.includes('wood')&&!f.fuel&&!h.pack.dry
  const visible=!!pref.guide||c.dark||!!f.notices.length
  const danger=f.threats.filter(a=>dist(a,h)<4&&a.wind)[0]
  const torch=h.pack.bag.findIndex(s=>s?.id==='tinder')
  const rescue=torch>=0?(torch<10?'按 '+(torch+1)%10+' 举火':'右键引火束举火'):'回灯下 · B 制作引火束'
  const threat=f.exposed?(h.warnedFor!==null?'黑潮靠近':'灯芯已断')+' · '+Math.ceil(Math.max(1,(h.nextDarkHit??f.t+P.darkFirst)-f.t+1)/HZ)+' 秒后受击　'+rescue:''
  const warning=threat|| (danger?'避开'+C.enemies[danger.kind].name+' · 横移避开':f.observedAt===f.t&&c.dark&&f.fuel>0&&f.fuel<10*HZ&&f.fuel<due?'主灯将灭 · '+ui.actionKey+' 添柴':'')
  if(show){
    const news=f.chat.findLast(q=>q.kind!=='self'&&f.t-q.tick<=4*HZ&&q.no>1)
    const goal=(stock&&day?'营箱 '+stock+' 捆 · ':'')+(pref.guide?f.guide.replace(/按 E(?=[ 。])/g,'按 '+ui.actionKey).replace('按 Tab','按 '+ui.bagKey):heading)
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
  const badges=[['生命',h.hp,'M12 20C-8 8 8 -1 12 7C16 -1 32 8 12 20Z','#f49778'],['饱食',h.food,'M4 12Q1 4 11 7Q21 4 20 12Q17 23 12 20Q7 23 4 12M11 6Q11 0 19 2Q16 6 11 6','#f4c77a'],['耐力',h.stamina,'M14 1L4 14H11L9 23L21 9H14Z','#9dd9bb']] as const
  const stamps=badges.map(([label,value,path,color])=>'<span class="seal" title="'+label+'"><svg viewBox="0 0 24 24"><path fill="'+color+'" d="'+path+'"/></svg><b>'+Math.ceil(value)+'</b><small>'+label+'</small></span>').join('')
  const light=h.pack.gear.offHand?.light?h.pack.gear.offHand:h.pack.gear.waist?.light?h.pack.gear.waist:null
  const load=[h.pack.dry||h.pack.wet?'背架 '+h.pack.dry+' 干 '+h.pack.wet+' 湿':'',light?C.items[light.id].name+' '+Math.ceil((light.fuel||0)/HZ)+' 秒':'',...f.notices].filter(Boolean).join(' · ')
  const observed=f.observedAt===undefined?'':(f.observedAt!==f.t?'上次 '+mmss(f.observedAt%DAY/HZ)+' · ':'')+lit(f)
  const self='<aside class="observatory"><section><div class="seals">'+stamps+'</div><div class="foam">'+riskScreen(c)+'</div></section>'+tideClock(c,f)+'</aside>'+
    (load?'<div class="manifest">'+safe(load)+'</div>':'')+
    (warning&&ui.talk?'<div class="leftfoot"><div class="shell alarm07">'+warning+'</div></div>':'')
  const controls=show?'<aside class="righthead">'+(f.auto?shell('移动即可接管','firestatus'):observed?shell(observed,'firestatus'):'')+
    shell(btn('control',kbd('T')+' '+(f.auto?'托管 · '+policies[f.policy]:'手动'),'text')+btn('duty','⌄','text cover',false,'选择托管方式'),'controller')+
    '</aside><nav class="quick">'+btn('make',kbd('B')+' 制作','key')+btn('map',kbd('M')+' 地图','key')+btn('bag',kbd(ui.bagKey)+' 行囊','key')+btn('help',kbd('F1')+' 手册','key')+btn('pause','Ⅱ','key',false,'暂停 · Esc')+
    '<div class="rotate">'+btn('turn:left','↶','key',false,(ui.classic?'Q':'Z')+' · 左转 45°')+btn('turn:right','↷','key',false,(ui.classic?'E':'C')+' · 右转 45°')+'</div></nav>'+
    (f.solo?'':'<div class="talkkey">'+btn('chat',kbd('Enter')+' 交谈','key')+(intro?'<small>'+rescue+'</small>':'')+'</div>'):''
  // Ordinary dawn and the first signal arrive in the same step. The chat
  // preview only shows the latest line; the signal needs its own HUD state.
  const answered=f.signal>0&&c.day===f.signal+1
  const milestone=!f.night||c.local>=(answered?10:7)*HZ||d||c.day===1?'':answered?
    shell('<small>第 '+c.day+' 日　·　天亮了</small><b>三座副灯应答了远航信号</b><p>灯火未断，岛上的故事还在继续。</p>','dawn answered'):
    shell('<b>第 '+c.day+' 日　·　天亮了</b><p>'+safe(f.night)+'</p>','dawn')
  return self+controls+task+milestone
}

export function emergency(f:Frame,ui:UI){
  if(f.diedAt!==null||f.me.down===null)return ''
  const n=P.down*HZ+f.me.down-f.t
  const allowed=n>P.aidTime*HZ
  const a=f.me.rescue?f.actors.find(q=>q.id===f.me.rescue):null
  const dark=f.exposed&&f.me.nextDarkHit!==null?'黑潮再袭 '+Math.max(1,Math.ceil((f.me.nextDarkHit-f.t+1)/HZ))+' 秒 · ':''
  const status=f.solo?'单人旅程中无人施救':f.me.rescue?'正在救援'+(a?' · '+a.name:''):allowed?'尚可施救 · 需要苔布与 3 秒':'此刻开始已来不及'
  return shell(`<div class="remain"><b>${safe(f.me.name)}倒地</b><strong>${(Math.max(0,n)/HZ).toFixed(2)} 秒</strong></div>
    <p>${dark}${status}</p>${!ui.talk&&!ui.held?(f.solo?'':btn('mayday',kbd('Enter')+' 求救','gold'))+btn('pause','暂停 '+kbd('Esc'),'text'):''}`,'critical')
}

export function line(q:Speech){
  return `<p data-msg="${q.no}" class="utterance ${q.kind}"><time>${mmss(q.tick%DAY/HZ)}</time> <b>${safe(q.name)}</b>　${safe(q.text)}</p>`
}
/** The catalog's examples use the default crew. Address the relief worker after a swap. */
export function exampleFor(lead:Person,k:Intent){
  return C.intents[k].sample.replaceAll(C.people[lead].name,C.people.keeper.name)
}
export function examples(f:Frame,ui:UI):[string,string][]{
  const down=f.me.down!==null
  const who=ui.recipient||nameAt(f.me.base,'cen')
  const cast=(k:Intent)=>C.intents[k].sample.replace(C.people.cen.name,who)
  const out:[string,string][]=down?[['向同屏求救','全体，快救我！'],['问情况',who+'，汇报进度。']]:
    [['备柴 5 捆',cast('gather').replace('6','5')],['备柴 6 捆',cast('gather')],['改为 4 捆',cast('amend')],
      ['查进度',cast('status')],['撤单',cast('cancel')],['同意','同意']]
  const code=f.confirmation
  if(code)out.unshift(['确认 '+code,'确认 '+code])
  if(ui.more&&!down){
    out.push(['打水入锅',who+'，去风井打1桶淡水，送到石臼锅。'],['送手里的水',who+'，把这桶水送到石臼锅。'],['放弃提议',who+'，算了。'])
    for(const k of ['follow','return','guard','move','craft','build','rescue','job','barter','recruit','raid'] as Intent[]){
      out.push([C.intents[k].name,exampleFor(f.me.base,k)])
    }
  }
  if(f.assistant?.draft&&!down)out.unshift(['建议 · '+f.assistant.draft,f.assistant.draft])
  return out
}
export function talk(f:Frame,ui:UI){
  const speak=examples(f,ui).map(([label,text])=>btn('write:'+text,label,'phrase')).join('')
  const faces=f.visible.map(a=>btn('who:'+a,safe(a),'listener'+(ui.recipient===a?' called':''))).join(' ')
  return `<div class="panel speaking">
   <header><div><h3>同屏交谈 ${safe(ui.recipient)}</h3><span class="hint smaller">时间 × 0.25　${f.assistant?.status==='ready'?f.assistant.busy?'正在辨意…':f.assistant.name+' 本机辅助':'离线指令'}</span></div>${back('离开')}</header>
   <div class="who">${faces||'<span class="coral">没人能听见，重逢后需重新说。</span>'}</div>
   <div class="messages scroller" id="messages" aria-live="polite" role="log">${f.chat.map(line).join('')}</div>
   <div class="phrases">${speak}${f.me.down===null?btn('more',ui.more?'收起':'更多…','phrase'):''}</div>
   <div class="entry"><input id="say" type="text" maxlength="120" autocomplete="off" spellcheck="false" aria-label="聊天草稿" placeholder="选伙伴，说“去砍树”“找些吃的”或“别让灯灭了”">
    ${btn('speak','发送 ↵','gold')}</div></div>`
}
const guides=['第一夜','操作','交谈','补给','海岸','应战','远航']
const hintCard=(title:string,body:string)=>`<section><h3>${title}</h3><p>${body}</p></section>`
export function manual(ui:UI,f?:Frame){
  let body=''
  const lead=f?.me.base??ui.playerActor
  const wood=nameAt(lead,'cen'),watch=nameAt(lead,'he'),east=nameAt(lead,'yan')
  const page=ui.tab,use=ui.actionKey,bag=ui.bagKey,cycle=ui.cycleKey,rotate=ui.classic?'Q / E':'Z / C'
  const hands=hintCard('物品与装备','左键拿放，右键或 1–0 使用。Ctrl + 左键拿半叠或放 1 件。Shift + 左键转移到已打开的容器，Shift + 右键丢下。Alt + 左键检查。持物时点自己使用，右键空地收回，点可部署位置插火把。')
  const view=hintCard('制作与地图','点左侧分类图标或按 B 打开制作，悬停查看、左键制作，1 秒内再次按住可连做。W / S 选分类，A / D 选配方，松开 Enter 或空格确认。建筑预制后按 R 旋转，左键或空格放置，右键收起后可继续放置。M 打开地图，WASD 或拖动平移，Q / E 旋转，滚轮缩放。')
  if(ui.solo&&page<3){
    const cards=[
      hintCard('一个角色，一份独立存档','选择海岸、时间和角色。按 '+bag+' 查看装备，靠近资源按 '+use+' 采集，按 B 制作。首夜至少需要五捆干柴，06:20 后在主灯旁按 '+use+' 添柴。')+
      hintCard('测试规则','保留敌兽、野生动物、潮汐与季节。单人没有其他人，不可派工、赠物、组队或求救。T 仅托管当前角色。'),
      hintCard('移动与战斗','WASD 移动，Shift 跑。左键点地寻路，长按拖行。装备潮叉或碎岩锤后，按 F 找敌、点敌兽攻击，Ctrl + 左键指定目标或朝空地挥击。R 投饵，X 停手。')+
      hintCard('交互与视角','空格自动寻找物资或工作。'+use+' 交互，'+cycle+' 切目标，'+bag+' 行囊，'+rotate+' 转视角。滚轮缩放，Esc 返回或暂停。')+hands+view,
      hintCard('F2　观察实机','实时查看动作、方向、帧号、生命、耐力、饱食、寒意、迷向、负重、攻击结果、冷却和最近的音效。再按一次收起。')+
      hintCard('F3　动作检查','暂停后可换方向、装备或动作，播放、逐帧查看和试听。焦点在下拉框外时，左右键逐帧，空格播放或暂停。预览不改变旅程。施救、起身和委托卸货只作动画检查。按 Esc 或 F3 回到现场。')+
      hintCard('换一个角色','Esc 保存并回到标题，选择测试角色并开新档。旧档保留在单人旅程记录中。')
    ]
    body=cards[page]
  }else if(page===0){
    body=hintCard('05:00　·　先准备 5 捆干柴','按 Enter 发“'+wood+'，去砍树”，再发“'+watch+'，别让灯灭了”。听到答复后，用 Esc 回到正常速度。'+wood+'会走西侧高路，取柴后送回营箱。')+
      hintCard('自己动手备柴',bag+' 打开行囊，右键装备片石斧。没有斧头时可按 B 查看配方。营地西北有两棵树，北林更多。靠近树按 '+use+'，或左键点树走近砍伐。每棵得一捆干柴。带柴回灯旁可直接添，或在箱旁存入。')+
      hintCard('06:20–06:30　·　才是点灯的时候','营箱里的柴不会自己燃烧。出生点左上方的风箱灯旁按 '+use+'，选择“营箱”，投 5 捆。每捆 20 秒；太早投入会在 08:00 天明前燃尽。')+
      hintCard('走出灯圈之前','无光 5 秒受击，满血持续无光 11 秒倒地、17 秒死亡。备好引火束，按 1–0 对应格举火。见光止袭，倒地仍需救援。')
  }else if(page===1){
    body='<dl class="controls">'+[
      ['W A S D','移动。按住 Shift 奔跑，松开稍候恢复耐力。'],['左键 / 右键','左键点地寻路，按住拖行。点树砍伐，点人交谈。右键用副动作或收物。'],
      [use+' / '+cycle,'靠近交互 / 切换目标。按住 '+use+' 三秒施救。'],['F / Ctrl + F','持潮叉或碎岩锤找敌，Ctrl 可选中立目标并需确认。Ctrl + 左键指定目标或挥击，Alt + 左键查看。'],[rotate,'转动视角。滚轮缩放。'],
      ['Space / X / R','空格交互。X 中止工作，R 向前投饵。'],['T','只托管当前角色，右下箭头切守营、觅食、探索。手动操作接管。'],
      [bag+' / B / M','行囊与装备 / 制作 / 海图与路标。行囊与海图暂停时间，浏览制作时世界照常运行。'],['Enter','写草稿、发送。聊天只降速，不暂停。'],['Esc / F1 / F11','逐层返回或暂停 / 守灯手册 / 全屏。失焦自动暂停。']
    ].map(([k,t])=>'<dt>'+kbd(k)+'</dt><dd>'+t+'</dd>').join('')+'</dl>'+hands+view
  }else if(page===2){
    body=hintCard('同屏才听得见','左键选人，说“去砍树”“找些吃的”或“维持灯不要灭”。也可发下列精确指令。一次只说一件事；对方可以拒绝或还价。屏外不补发、也不隔空更新进度。短码以实际收到为准。“算了”只放弃待定提议；已接的工作要说“撤单”。本机语意辅助只答复或建议草稿，不会自动发送。')+
      hintCard('东堤的两个铺位','同屏问'+east+'“汇报进度”。拿至少两卷苔布去风井，按 '+use+' 交一卷，余下一卷自保。在营地附近搭两张空草铺，一张供'+east+'休息，一张应急。邀请'+east+'加入后，按短码回复“确认 C…”，他就会从东堤步行回营。')+
      '<div class="commands">'+keys(C.intents).map(k=>btn('sample:'+k,'<b>'+C.intents[k].name+'</b>'+exampleFor(lead,k),'sample',!f||!!f.diedAt)).join('')+'</div>'
  }else if(page===3){
    body=hintCard('每天至少消耗 45 点饱食','东南贝滩有潮菜，可直接吃。羹需靠近有火的锅，2 潮菜与 1 贝肉一锅出两碗；鲜食先用。吃不了的坏食可做饵。没有食物会失血。')+
      hintCard('配方、工位和背架','按 B 查看配方。点缺少的材料可查做法或标记附近采集点。主栏十五格，穿上苇编挎包多八格，重量仅供参考。背架放六捆干湿柴。打开箱子或餐盘后按 B，制作时优先用其中的材料。')+
      hintCard('木工与图纸','砍树后拾起硬木，在铆钉台用四份硬木刨一块板，三块板能预制榫木箱。成功研制或读过图纸后可以离台制作。右键取消选址，预制件可保留。')+
      hintCard('四格慢煮','点燃主灯，在锅边选「四格慢煮」，每格放一件食材。贝肉、潮菜、海盐配另一件食材可煮海湾杂烩。煮好后回锅边盛取。')+
      hintCard('提水入锅','装备木桶，在风井打水。到石臼锅按 '+use+' 交水，木桶留手、淡水入锅；再用黏土和贝肉煮陶碗羹。'+(ui.solo?'':'也可把空桶交给'+wood+'，在交谈“更多”里请他打水。'))+
      hintCard('拆除自建设施','靠近按 '+use+'，选择拆除，再确认。按原配方返还一半材料，各自向上取整。箱柜内物品会落地。有人住的草铺不能拆，桥面需等退潮。')+
      hintCard('一份储备，三种去处','冰盐柜能让易腐食物的腐坏速度减半。风箱灯能直接接收营箱或背架的干柴。刀斧的耐久随实际工作扣减，留一点材料补做。'+(ui.solo?'':'主角不能打开同伴私包，近旁可赠物。'))
  }else if(page===4){
    body=hintCard('每个季节 7 日，每日 8 分钟','入夜前 60 秒浅滩变暗、积水增多，30 秒后封路。绕走西侧高路，或修栈道。地图可标记方向，不能远程发令。')+
      C.seasons.map(s=>hintCard(s.name+'　'+mmss(s.day+s.dusk)+' 入夜 · 需 '+Math.ceil(s.night/P.fuelSec)+' 捆',s.risk+'。'+s.tip+'。')).join('')
  }else if(page===5){
    body=hintCard('起手看到轮廓，命中才计伤害','剪绳獭咬桥时，朝它按 R 快速投饵，先用变质物，再用响壳饵。离开扇形、直道或圆圈。按住 Shift 横移跑开。'+(ui.solo?'倒地后无人施救，留意光照和血量。':'倒地有 45 秒，施救须在剩余大于三秒时开始。自己倒地可按 Enter 向同屏求救。'))+
      keys(C.enemies).map(id=>{const q=C.enemies[id];return hintCard(q.name+'　'+q.shape+' · '+q.windup+' 秒',q.warn+'。'+q.counter+'。')}).join('')
  }else{
    body=hintCard('从盐洞到三座副灯','按 M，切到“远航”，标记盐洞的大致方向。每洞 2 片镜片，加 2 废铜、1 树脂，在铆钉台制成潮棱镜。东北、西北和南边都有副灯，尽量在路上留好补给。修好一座，就多一处夜间落脚点。')+
       hintCard('东堤旧哨',ui.solo?'可从东侧绳桥或北岸高路抵达旧哨。单人模式不触发交易与招募。':'沿东边绳桥或北岸高路去旧哨，当面向'+east+'问近况。用汤换铜，为风井备好苔布，为'+east+'准备铺位。人有自己的判断，交易和招募需要明确确认。')+
       hintCard('第 28 夜不是终点','守住第 28 夜、续亮三座副灯并清醒迎来天明，可以发出远航信号。错过还能再试。季节循环，只有当前角色死亡才结束。')
  }
  const title=ui.solo?head('单人 Debug 手册','测试档与正常旅程分开。'):head('守灯手册',f?'阅读时暂停世界。':'盐脊营地的随行记录。')
  return boxPanel(title+
    '<div class="manual"><nav>'+(ui.solo?['开局','操作','观测',...guides.slice(3)]:guides).map((s,i)=>btn('page:'+i,s,i===page?'on':'')).join('')+'</nav>'+
    '<article class="scroller" id="chapter">'+body+'</article></div>','handbook')
}
