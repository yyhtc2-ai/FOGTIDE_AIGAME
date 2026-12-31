import {C,P,HZ,DAY,lamp,calendar,dist,clamp,keys,policies,mmss,type Frame,type Time,type Target,type Region,type PublicActor,type Speech,type Item,type Recipe,type Intent} from '../../packages/contracts'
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
const riskScreen=(c:Time)=>c.closed?'×　潮道封闭':c.foam?'白泡 · '+Math.ceil((c.flood-c.local)/HZ)+' 秒后封路':'≈　潮道可通'
export const jobName:Record<string,string>={craft:'制作',harvest:'采集',unload:'入箱',repair:'修补',salvage:'拆除',rescue:'施救',strike:'出击',carry:'搬运'}
const lit=(f:Frame)=>f.fuel?'余火 '+Math.ceil(f.fuel/HZ)+' 秒':'风箱灯未点'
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
  if(show){
    const timing=`<b>${heading}</b><span>距${c.dark?'天明':'入夜'} ${Math.ceil(due/HZ)} 秒</span>`
    const item=stock===null?'营箱不在视野内':'营箱 '+stock+' 捆'
    const news=f.chat.filter(q=>q.kind!=='self'&&f.t-q.tick<=4*HZ&&q.no>1).slice(-1)[0]
    task=`<aside class="leftfoot">${news?shell(`<b>${safe(news.name)}</b> ${safe(news.text)}`,'heard '+news.kind):''}
      ${shell(`${visible?`<div class="timing">${timing}</div>
        <p>${intro?'备足 '+Math.ceil(c.season.night/P.fuelSec)+' 捆干柴':item}　·　${lit(f)}</p>
        ${pref.guide?'<p class="hint">'+safe(f.guide)+'</p>':''}`:''}
        ${btn('chat',kbd('Enter')+' 与同伴交谈','text')}${btn('help',kbd('F1')+' 手册','text')}`,'goal')}</aside>`
    let prompt=''
    if(h.action){
      const j=h.action,done=clamp((f.t-j.start)/(j.end-j.start),0,1)
      prompt=shell(`<p>${jobName[j.kind]}${j.item?' '+safe(C.items[j.item].name):''}　${((j.end-f.t)/HZ).toFixed(1)} 秒</p>
        <div class="job"><b style="width:${100*done}%"></b></div>${j.kind==='rescue'?'<span>继续按住 E</span>':j.kind==='strike'?'':btn('stop','取消 '+kbd('X'),'text')}`,'working')
    }else if(danger?.wind?.tied)prompt=shell('剪绳獭正咬绳　'+(quickBait(f)>=0?kbd('R')+' 投饵':'避开绳结'),'danger')
    else if(danger)prompt=shell('避开'+C.enemies[danger.kind].name+'　'+kbd('Space')+' 闪步','danger')
    else if(target){
      const label=target.verb==='rescue'?'按住 E': 'E'
      prompt=btn('use:'+target.key,kbd(label)+' '+safe(target.label),'use',false,target.sub)+
        (f.targets.length>1?btn('switch',kbd('Q')+' 切换','use alt'):'')
    }
    if(prompt)task+=`<div class="callout">${prompt}</div>`
  }
  const bars=bar('生命',h.hp,'hp')+bar('耐力',h.stamina,'sta')+bar('饱食',h.food,'food')
  const avatar='<span id="bust" aria-hidden="true"></span>'
  const name=`<div class="portrait">${avatar}<div><div class="name"><strong>老汀</strong><span>守灯人</span></div>${bars}</div></div>`
  const status=h.pack.dry||h.pack.wet?`<span class="cargo">架上 ${h.pack.dry} 干${h.pack.wet?' / '+h.pack.wet+' 湿':''}</span>`:''
  const light=h.pack.gear.offHand?.light?h.pack.gear.offHand:h.pack.gear.waist?.light?h.pack.gear.waist:null
  const alert=f.notices.length?'<p class="coral">'+safe(f.notices.join(' · '))+'</p>':''
  const b=`<div class="phase">${crest(c.dark)}<div><div>第 ${c.day} 日　·　${c.season.name}</div>
   <div class="clock"><strong>${brief(f)}</strong>${c.phase}${c.rain?' · 雨':c.sun?' · 晒':''}</div></div></div>`
  const auto=f.auto?'托管 · '+policies[f.policy]:'手动 · 托管老汀'
  const self=`<aside class="lefthead">${shell(name+alert,'vitals')}
    ${status||light?shell(status+(light?'　'+C.items[light.id].name+' '+Math.ceil((light.fuel||0)/HZ)+' 秒':''),'load'):''}
    </aside>${shell(b,'almanac')}`
  const controls=show?`<aside class="righthead">
    ${shell(btn('control',kbd('T')+' '+auto,'text')+btn('duty','⌄','text cover',''===auto,'选择托管方式'),'controller')}
    ${shell(riskScreen(c),'tide'+(c.closed||c.foam?' warning':''))}
    ${f.auto?shell('移动即可接管','load'):''}</aside>
    <nav class="quick">
    ${btn('bag',kbd('Tab')+' 行囊','key')+btn('make',kbd('B')+' 制作','key')+btn('map',kbd('M')+' 地图','key')}
    ${btn('pause','<span class="pause-icon">Ⅱ</span>','key',''===auto,'暂停 · Esc')}</nav>`:''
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
  const status=f.me.rescue?'正在救援'+(a?' · '+a.name:''):allowed?'尚可施救 · 需要苔布与 3 秒':'此刻开始已来不及'
  return shell(`<div class="remain"><b>老汀倒地</b><strong>${(Math.max(0,n)/HZ).toFixed(2)} 秒</strong></div>
    <p>${status}</p>${!ui.talk&&!ui.held?btn('mayday',kbd('Enter')+' 求救','gold')+btn('pause','暂停 '+kbd('Esc'),'text'):''}`,'critical')
}

export function line(q:Speech){
  return `<p data-msg="${q.no}" class="utterance ${q.kind}"><time>${mmss(q.tick%DAY/HZ)}</time> <b>${safe(q.name)}</b>　${safe(q.text)}</p>`
}
export function examples(f:Frame,ui:UI):[string,string][]{
  const down=f.me.down!==null
  const who=ui.recipient||'阿岑'
  const cast=(k:Intent)=>C.intents[k].sample.replace('阿岑',who)
  const out:[string,string][]=down?[['向同屏求救','全体，快救我！'],['问情况',who+'，汇报进度。']]:
    [['备柴 5 捆',cast('gather').replace('6','5')],['备柴 6 捆',cast('gather')],['改为 4 捆',cast('amend')],
      ['查进度',cast('status')],['撤单',cast('cancel')],['同意','同意']]
  const code=f.confirmation
  if(code)out.unshift(['确认 '+code,'确认 '+code])
  if(ui.more&&!down){
    out.push(['打水入锅',who+'，去风井打1桶淡水，送到石臼锅。'],['送手里的水',who+'，把这桶水送到石臼锅。'],['放弃提议',who+'，算了。'])
    for(const k of ['follow','return','guard','move','craft','build','rescue','job','barter','recruit','raid'] as Intent[]){
      out.push([C.intents[k].name,C.intents[k].sample])
    }
  }
  if(f.assistant?.draft&&!down)out.unshift(['建议 · '+f.assistant.draft,f.assistant.draft])
  return out
}
export function talk(f:Frame,ui:UI){
  const speak=examples(f,ui).map(([label,text])=>btn('write:'+text,label,'phrase')).join('')
  const faces=f.visible.map(a=>btn('who:'+a,safe(a),'listener'+(ui.recipient===a?' called':''))).join(' ')
  return `<div class="panel speaking">
   <header><div><h3>同屏交谈</h3><span class="hint smaller">时间 × 0.25　${f.assistant?.status==='ready'?f.assistant.busy?'正在辨意…':f.assistant.name+' 本机辅助':'规范聊天'}</span></div>${back('离开')}</header>
   <div class="who">${faces||'<span class="coral">没人能听见，重逢后需重新说。</span>'}</div>
   <div class="messages scroller" id="messages" aria-live="polite" role="log">${f.chat.map(line).join('')}</div>
   <div class="phrases">${speak}${f.me.down===null?btn('more',ui.more?'收起':'更多…','phrase'):''}</div>
   <div class="entry"><input id="say" type="text" maxlength="120" autocomplete="off" spellcheck="false" aria-label="聊天草稿" placeholder="点短句写草稿，Enter 发送">
    ${btn('speak','发送 ↵','gold')}</div></div>`
}
const guides=['第一夜','操作','交谈','补给','海岸','应战','远航']
const hintCard=(title:string,body:string)=>`<section><h3>${title}</h3><p>${body}</p></section>`
export function manual(ui:UI,f?:Frame){
  let body=''
  const page=ui.tab
  if(page===0){
    body=hintCard('05:00　·　先准备 5 捆干柴','按 Enter，点“备柴 5 捆”写进草稿，再按 Enter 发送。听到阿岑应下后，用 Esc 回到正常速度。他会走西侧高路，取柴后送回营箱。')+
      hintCard('等他回来时，自己也能动手','Tab 打开行囊，点 01 片石斧再装备。营地北边的枯枝堆可砍两捆；北林更多。走近按 E 开始。带柴回灯旁可直接添，或在箱旁存入。')+
      hintCard('06:20–06:30　·　才是点灯的时候','营箱里的柴不会自己燃烧。出生点左上方的风箱灯旁按 E，选择“营箱”，投 5 捆。每捆 20 秒；太早投入会在 08:00 天明前燃尽。')+
      hintCard('走出灯圈之前','夜雾里冷和迷向都会加重。回到暖区，或装备引火束并点亮。第一夜没有守住也不会结束，活着就还有明天。')
  }else if(page===1){
    body='<dl class="controls">'+[
      ['W A S D','移动。按住 Shift 奔跑，松开稍候恢复耐力。'],['右键','走到屏内落点。点同伴可以叫名字。'],
      ['E / Q','靠近交互 / 切换附近目标。按住 E 三秒施救。'],['鼠标左键','朝指针攻击。空手、潮叉、碎岩锤可战斗，斧头只砍柴。'],
      ['Space / X / R','按移动方向闪步，没有无敌时间。X 中止工作，R 向前投饵。'],['T','只托管老汀，右上箭头切守营、觅食、探索。手动操作接管。'],
      ['Tab / B / M','行囊与装备 / 制作 / 海图与路标。打开时世界仍在运行。'],['Enter','写草稿、发送。聊天只降速，不暂停。'],['Esc / F1 / F11','逐层返回或暂停 / 守灯手册 / 全屏。失焦自动暂停。']
    ].map(([k,t])=>'<dt>'+kbd(k)+'</dt><dd>'+t+'</dd>').join('')+'</dl>'
  }else if(page===2){
    body=hintCard('同屏才听得见','独立的本机口令解析支持下面 16 种意图。一次只说一件事；对方可以拒绝或还价。屏外不补发、也不隔空更新进度。短码以实际收到为准。“算了”只放弃待定提议；已接的工作要说“撤单”。本机语意辅助只答复或建议草稿，不会自动发送。')+
      hintCard('东堤的两个铺位','同屏问砚九“汇报进度”。拿至少两卷苔布去风井，按 E 交一卷，余下一卷自保。在营地附近搭两张空草铺，请砚九带同伴来养伤；收到短码后原样回复“确认 C…”才算约定。砚宁会从风井自己走回来。')+
      '<div class="commands">'+keys(C.intents).map(k=>btn('sample:'+k,'<b>'+C.intents[k].name+'</b>'+C.intents[k].sample,'sample',!f||!!f.diedAt)).join('')+'</div>'
  }else if(page===3){
    body=hintCard('每天至少消耗 45 点饱食','东南贝滩有潮菜，可直接吃。羹需靠近有火的锅，2 潮菜与 1 贝肉一锅出两碗；鲜食先用。吃不了的坏食可做饵。没有食物会失血。')+
      hintCard('配方、工位和背架','B 看配方。背包固定十格，随身与装备都算重量。干柴、湿柴共用背架六捆，晒架最多放两捆。锤占双手，换装前留出足够空格。')+
      hintCard('提水入锅','装备木桶，在风井打水。到石臼锅按 E 交水，木桶留手、淡水入锅；再用黏土和贝肉煮陶碗羹。也可把空桶交给阿岑，在交谈“更多”里请他打水。')+
      hintCard('拆除自建设施','靠近按 E，选择拆除，再确认。各种原料分别返还一半、向下取整。先取走存货；有人住的草铺不能拆，桥面需等退潮。')+
      hintCard('一份储备，三种去处','营箱供近处制作；风箱灯能直接接收营箱或背架的干柴。刀斧的耐久随实际工作扣减，留一点材料补做。主角不能打开同伴私包，近旁可赠物。')
  }else if(page===4){
    body=hintCard('每个季节 7 日，每日 8 分钟','离入夜 60 秒，潮道起白泡；再过 30 秒封路。绕走西侧高路，或修栈道。地图可标记方向，不能远程发令。')+
      C.seasons.map(s=>hintCard(s.name+'　'+mmss(s.day+s.dusk)+' 入夜 · 需 '+Math.ceil(s.night/P.fuelSec)+' 捆',s.risk+'。'+s.tip+'。')).join('')
  }else if(page===5){
    body=hintCard('起手看到轮廓，命中才计伤害','剪绳獭咬桥时，朝它按 R 快速投饵，先用变质物，再用响壳饵。离开扇形、直道或圆圈。闪步消耗 18 耐力，横移躲避。倒地有 45 秒，施救须在剩余大于三秒时开始。自己倒地可按 Enter 向同屏求救。')+
      keys(C.enemies).map(id=>{const q=C.enemies[id];return hintCard(q.name+'　'+q.shape+' · '+q.windup+' 秒',q.warn+'。'+q.counter+'。')}).join('')
  }else{
    body=hintCard('从盐洞到三座副灯','按 M，切到“远航”，标记盐洞的大致方向。每洞 2 片镜片，加 2 废铜、1 树脂，在铆钉台制成潮棱镜。东北、西北和南边都有副灯，尽量在路上留好补给。修好一座，就多一处夜间落脚点。')+
       hintCard('东堤旧哨','沿东边绳桥或北岸高路去旧哨，当面向砚九问近况。用汤换铜，帮伤者备好苔布和住处。人有自己的判断，交易和招募需要明确确认。')+
       hintCard('第 28 夜不是终点','守住第 28 夜、续亮三座副灯并清醒迎来天明，可以发出远航信号。错过还能再试。季节循环，只有老汀死亡才结束。')
  }
  return boxPanel(head('守灯手册',f?'阅读时暂停世界。':'盐脊营地的随行记录。')+
    '<div class="manual"><nav>'+guides.map((s,i)=>btn('page:'+i,s,i===page?'on':'')).join('')+'</nav>'+
    '<article class="scroller" id="chapter">'+body+'</article></div>','handbook')
}
