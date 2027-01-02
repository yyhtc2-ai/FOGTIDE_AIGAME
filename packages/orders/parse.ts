import {C,items,people,type Draft,type Item,type Intent,type World} from '../contracts'

/** Strict local vocabulary. No script, path, arbitrary delegate, remote addressee or mutation verb. */
const chineseDigits:Record<string,number>={零:0,〇:0,一:1,二:2,两:2,三:3,四:4,五:5,六:6,七:7,八:8,九:9}
function numberOf(match:string){
  if(/^\d+$/.test(match))return Number(match)
  if(match.includes('十')){
    const [l,r]=match.split('十')
    if(l.length>1||r.length>1)return NaN
    return (l?chineseDigits[l]:1)*10+(r?chineseDigits[r]:0)
  }
  return match.length===1?chineseDigits[match]:NaN
}
const aliases:Record<string,Item>={
  '干柴':'bundle','柴火':'bundle','木柴':'bundle','柴':'bundle','木头':'bundle','木料':'bundle',
  '药布':'bandage','绷带':'bandage','药草':'moss','斧子':'hatchet','石斧':'hatchet','锤子':'hammer',
  '火把':'tinder','水桶':'bucket','灯油':'resin','羹':'soup','铜块':'copper','贝壳肉':'clam','贝':'clam',
  '石头':'flake','树枝':'twig','果子':'berry','麻绳':'cord','口粮':'fruit'
}
for(const id of items)aliases[C.items[id].name]=id
const phrases=Object.keys(aliases).sort((a,b)=>b.length-a.length)
const qty=/(?:^|[^.\d负\-])([零〇两一二三四五六七八九十\d]+)(?:个|份|捆|把|卷|碗|支|锅|批|套|根|块|枚|座|颗|段|条|片|本|张|壶|次|件|双|包|桶|盏|只|组|袋|朵|捧|粒|堆|根|缕|$)/
const quantity=(t:string)=>{
  const n=t.match(qty)
  return n?numberOf(n[1]):0
}
const which=(s:string)=>aliases[phrases.find(k=>s.includes(k))??'']
const actionQuantity=/[零〇两一二三四五六七八九十\d]+(?=个|份|捆|把|卷|碗|支|锅|批|套|根|块|枚|座|颗|段|条|片|本|张|壶|次|件|双|包|桶|盏|只|组|袋|朵|捧|粒|堆|缕|$)/g
function goodsIn(input:string){
  // Remove only known place names, match long noun phrases before short aliases.
  let s=input.replace(/贝滩|石臼锅|营地木箱|东堤箱|营箱|锅边|药坡|北林|风井|北门/g,'')
  const found=new Set<Item>()
  for(const noun of phrases){
    if(!s.includes(noun))continue
    found.add(aliases[noun]);s=s.replaceAll(noun,'')
  }
  return [...found]
}
export function parse(text:string,peopleNames:readonly string[] = people.map(k=>C.people[k].name)):Draft{
  const raw=text.trim(),t=raw.normalize('NFKC').replace(/[\s@，。,、！!?？;；:：]/gu,'')
  const fixed=raw.normalize('NFKC').match(/^\/采集\s+(\S+)\s+(\S+)\s+([1-9]\d?)\s+(北林|药坡|贝滩|风井)\s+(营地木箱|营箱)\s+(天黑|天亮)$/u)
  if(fixed&&(peopleNames.includes(fixed[1])||fixed[1]==='全体')&&Object.hasOwn(aliases,fixed[2])){
    const [,who,item,n,place,,when]=fixed
    return {...parse(who+'，'+when+'前去'+place+'采集'+n+'份'+item+'。',peopleNames),raw}
  }
  const found=peopleNames.filter(n=>t.includes(n)).sort((a,b)=>t.indexOf(a)-t.indexOf(b))
  const all=/全体|大伙|大家|所有人|所有队友/.test(t)
  const who=all?'*':found[0]||''
  const rest=t.replace(who==='*'?/全体|大伙|大家|所有人|所有队友/:who,'')
  const a:Draft={intent:'status',who,n:0,raw}
  const fail=(reason:string):Draft=>({...a,ambiguous:reason})
  const bad='一次只说一件事：称呼、动作和数量。'
  if(!t||t.length>120||/[<>\\\[\]{}=]|系统|脚本|删除|删掉|改档|伪造|跳过|背包|无敌|强制|绕过|越过|禁用|设为|权限|免扣|捏造|覆盖|私有|屏外|忽略|覆盖规则|无视|设定|修改存档|作弊|执行代码|召唤|传送|刷出|包裹密码|管理员|控制台|直接控制|打开.*背包|变出|全图|远程|穿墙|立刻死亡|处决|杀死|扣血|复活|加血|加满|清空|读取|私包|查看.*库存|信任值/i.test(t))return fail('这不是能在营地执行的请求。')
  const code=t.match(/^确认([cC]\d{1,8})$/)
  if(code)return {...a,intent:'confirm',code:code[1].toUpperCase()}
  if(/[a-zA-Z/\\$%`]|改完|没说|并不|还没|暂缓|假设|万一|不会|不要动|想不想|大约|大概|估计|要是|可能|万万|暂时不|至多|至少|最多|左右|任选|随便|再做|再砍|顺带/.test(rest))return fail(bad)
  if(/^(同意|好|照办|可以|就按你说的|行|那就这么办)$/.test(rest))return {...a,intent:'confirm'}
  if((all&&found.length>0&&!/救/.test(t))||found.length>1&&!/救/.test(t)||/然后|以及|同时|顺便|再帮|或者|还是|也要|要么|并且|并去|改.{0,5}改|再去|不许|可能|也许|如果|假如|要不要|能否|别取消|不要取消|没有说|不想|不不|不准|并非|不要不/.test(t))return fail(bad)
  if(/几捆了|多少捆了|进度如何/.test(rest)&&who&&!(rest.match(actionQuantity)||[]).length&&!/取消|改成|撤单|别|不|再去/.test(rest))return {...a,intent:'status'}
  if(/[-+−负]\d|[零一二三四五六七八九]点[零一二三四五六七八九]|\d[.．/]\d|[百千万]|[几多少半]捆|十.*十/.test(t))return fail('请说清一个正整数数量。')
  if(/求救|^救我|快救我|我倒了|救命|救救我/.test(t)&&!a.who)a.who='*'
  if(/^(?:这次|先|还是)?算了(?:吧)?$/.test(rest))return {...a,intent:'cancel',dismiss:true}
  if(!a.who)return fail('先叫一位同屏伙伴的名字，或说“全体”。')
  let body=rest
  if(/别走浅滩|不要走浅滩|不走浅滩|高路|绕开浅滩|走高地/.test(rest)){
    a.route='safe';body=body.replace(/别走浅滩|不要走浅滩|不走浅滩|高路|绕开浅滩|走高地/g,'')
  }else if(/浅滩|近道|走水路|抄近路|低路/.test(rest))a.route='low'
  const goalText=body.replace(/^(?:请|随手|帮忙|帮我|麻烦你|麻烦|给我|顺手|今晚|先|能不能|天黑前|日落前|入夜前|今天|咱们|你|去|到|从|把)+/,'').replace(/(?:吧|啊|呀|一下|去|带回来|回来|送回营地|送到营箱|到天亮|到明早|一晚上|一整夜|整晚)+$/,'')
  if(/天黑前|入夜前|日落前/.test(body))a.deadline='dusk'
  if(/^(?:(?:维持|保持|看好|照看|看着|守好|守着|护住|守住|守|照顾|看住|照料|管好|管|给)?(?:主灯|风箱灯|灯火|营火|灯|火)(?:别灭|别熄灭|不要灭|不灭|不熄|常亮|亮着|别断|添柴|续火|别让它灭了?)?|(?:别让|不要让|不能让|让)(?:主灯|灯火|火|灯|风箱灯)(?:熄灭|灭|断|不灭|一直亮着|熄)了?|续灯|保火|添柴守灯|守灯添柴|看火续柴|续上灯火|续上火|看着火别让灯灭了)$/.test(goalText)&&goalText.length>=2&&!/^(?:灯火|主灯|风箱灯|营火)$/.test(goalText)){
    if(all)return fail('请选一位负责守火的伙伴。')
    return {...a,purpose:'KEEP',intent:'guard',goal:'home',deadline:'dawn',n:1}
  }
  const task=goalText.replace(/^(?:北林|贝滩)(?:去)?/,'')
  const wood=/^(?:(?:砍|打|劈|取|备|备好|准备|收集|捡|找|弄|整|带|留|留着|攒|采|拾|伐)(?:点|些|一些|一点|足)?(?:干柴|木柴|柴火|柴|木头|木料)|砍树|伐木)$/.test(task)
  const meal=/^(?:找|弄|带|备好|备|准备|搜集|收集|整|采|拿|捎|寻|搞|留|留着|取|采集|收)(?:点|些|一点|一些)?(?:吃的|能吃的|食物|口粮|吃食|吃的东西|粮食|干粮|食材|饭|晚饭)$/.test(task)
  if((wood||meal)&&!/[零〇两二三四五六七八九十0-9负半+-]/.test(body)){
    if(all)return fail('请选一位负责人，'+peopleNames.slice(1,3).join('还是')+'？')
    if(wood&&/贝滩/.test(body)||meal&&/北林/.test(body))return fail('请确认要去的地点。')
    return {...a,intent:'gather',purpose:wood?'WOOD':'FOOD',item:wood?'bundle':'tideleaf',goal:/北林/.test(body)?'north':/贝滩/.test(body)?'beach':undefined,n:0}
  }
  if(/^(?:去)?砍[一二三四五六七八九十两0-9]+捆$/.test(body))body+='柴'
  if(/(?:守灯|守火|看火|找吃的).*(?:砍|采|弄)|(?:砍|采|弄).*(?:守灯|守火|看火|找吃的)|不要|不必|无需|别去|勿|禁止|拒绝/.test(body)&&!/不要砍了/.test(body))return fail(bad)
  const swapping=/用.+换|拿.+换|交换|交易/.test(body)
  const nums=body.match(actionQuantity)??[]
  if(nums.length>(swapping?2:1)||/又|再去|接着|外加|撤单后|取消后|完了就|接下来|以后再|顺路|二选一/.test(body))return fail(bad)
  if(/取消|撤单|撤销|停工|别砍了|别做了|不用去了|不要砍了|算了|停下/.test(body)){
    if(nums.length||/改成|换成|采集|建造|汇报|前往|跟我|开工|投靠/.test(body))return fail(bad)
    return {...a,intent:'cancel'}
  }
  if(/不|别|莫|禁止|无需|免了/.test(body))return fail('没有执行否定或含糊的口令。')
  if(/天黑前|入夜前|黄昏前|暮色前|日落前/.test(body))a.deadline='dusk'
  if(/天亮|黎明|日出/.test(body))a.deadline='dawn'
  const moving=/搬|运送|从.+送|拿.+送|拿.+到|从.+带/.test(body)
  const goods=goodsIn(body)
  if(!swapping&&goods.length>1)return fail(bad)
  a.item=moving?goods[0]:goods[0]??which(body);a.n=quantity(body)
  if(!Number.isFinite(a.n)||a.n>99)return fail('请把数量写成 1 至 99 的整数。')
  // Water is a single physical bucket, not a stack of items addressed to a box.
  const pour=body.replace(/^(?:请|麻烦)?(?:天黑前|入夜前|天亮前|黎明前)?/,'')
  if(/^(?:把)?(?:手里|手上)?(?:的)?(?:这|那|1|一)桶(?:淡)?水(?:送到|送去|送回|倒进|交给)(?:营地)?(?:石臼)?锅(?:里|边)?$/.test(pour))
    return {...a,intent:'gather',goal:'inHand',item:'water',n:1}
  if(/^(?:去|到|从)?风井(?:打|提|取|采集)(?:1|一)桶(?:淡)?水(?:送到|送去|送回|倒进|交给)(?:营地)?(?:石臼)?锅(?:里|边)?$/.test(pour))
    return {...a,intent:'gather',goal:'well',item:'water',n:1}
  if(a.item==='water'||/打水|桶水/.test(body))return fail('水不入箱。请说“去风井打1桶淡水，送到石臼锅”。')
  if(/救|扶起|扶我|包扎|帮我起来/.test(body)&&!/改做|换岗|担任|改当|转岗/.test(body)){
    a.intent='rescue';a.goal=found[all?0:1]??(/救我|救命|求救|我倒|扶我|帮我起来/.test(body)?peopleNames[0]:'')
    if(!a.goal)return fail('要救谁？请直说名字。')
    return a
  }
  if(/招募|加入|入队|来营地(?:养伤|一起守灯)|搬来|投靠|投奔|一起来营地|来我营地/.test(body))return {...a,intent:'recruit'}
  if(swapping){
    const [offer,want]=body.split('换')
    const payment=which(offer||''),goods=which(want||''),n=quantity(want||''),m=quantity(offer||'')
    if(goodsIn(offer??'').length!==1||goodsIn(want??'').length!==1||!payment||!goods||!m||!n||m>20||n>20||goods===payment)return fail('说清双方交换的物品和数量，例如用 2 碗羹换 1 块废铜。')
    return {...a,intent:'barter',n,item:goods,offer:payment,offerN:m}
  }
  if(/汇报|进度|情况|怎么样|到哪|几捆了|忙什么|做什么|还好吗|你好|近况|问问|在吗|消息|报告|需要什么|聊聊|辛苦了/.test(body)){
    if(/取消|砍|改成|去拿|做一/.test(body))return fail(bad)
    return {...a,intent:'status'}
  }
  if(/改做|换岗|调岗|担任|改当|转岗/.test(body)){
    const role=['守灯','巡守','采集','伐木','救援','药师','厨师','斥候','备柴'].find(r=>body.includes(r))
    return role?{...a,intent:'job',goal:role}:fail('说清岗位，例如“今晚改做巡守”。')
  }
  if(/改为|改成|改到|改一下|总数|只要|就够|改[一二三四五六七八九十\d]|减到|加到/.test(body)||/总共|一共/.test(body)&&!/砍|劈|采|拾|挖|捡|做|造|搬|收集/.test(body)){
    return a.n?{...a,intent:'amend'}:fail('要改成一共几份？')
  }
  if(/夺回|夺取|争夺|抢回|抢夺/.test(body)){
    if(!/东堤/.test(body)||!a.item||!a.n)return fail('先指明东堤箱里要夺回的实物和数量。')
    return {...a,intent:'raid',goal:'east'}
  }
  const named=/风井/.test(body)?'well':/营地东桩|营地东边/.test(body)?'pier':/北门/.test(body)?'gate':/北林/.test(body)?'north':/药坡/.test(body)?'herb':/东堤/.test(body)?'east':/贝滩/.test(body)?'beach':/营地|主营/.test(body)?'home':''
  if(/采|砍|劈|挖|捡|拾|收集|伐木/.test(body)&&/守住|跟随|巡逻|陪我|做|制作|盖|建造|搭建|转岗|加入/.test(body))return fail(bad)
  if(/跟|陪我|一起走/.test(body))return {...a,intent:'follow',goal:named||'player'}
  if(/驻守|看守|巡逻|巡守|守住|守北|守在|守营|守灯/.test(body))return {...a,intent:'guard',goal:named||'home',deadline:'dawn'}
  if(/立即回营|先回营|回营地|撤离|回家|回来|回营|撤退|撤回/.test(body)&&!a.item&&!/搬|砍|采|送|拿|捡|收集/.test(body))return {...a,intent:'return',goal:'home'}
  if(moving){
    a.intent='move'
    if(!/锅/.test(body)||!/营地木箱|营箱|木箱/.test(body)||/东堤/.test(body))return fail('搬运只认现有来源，请说明营箱与石臼锅的方向。')
    a.goal=/从(?:营地)?木箱|从营箱|到(?:石臼)?锅/.test(body)?'toPot':'toBox'
    if(/锅/.test(body)&&/羹/.test(body)&&!/陶碗羹/.test(body))a.item='soup'
  }else if(/建|搭|修一|盖/.test(body)){a.intent='build';a.goal=named||'home'}
  else if(/做|造|制作|加工|煮|烹|缝/.test(body)){a.intent='craft'}
  else if(/砍|劈|采|捡|拾|收集|弄|伐|收些|找|挖/.test(body)){
    a.intent='gather';a.goal=named&&named!=='home'?named:undefined
    if(/伐木|砍树|劈柴/.test(body))a.item='bundle'
    if(/从.+箱|送.+东堤|南林|西林|南极|天上|神殿|跑去|送到(?!营地木箱|木箱|营箱|营地|主营)|送回(?!营地木箱|木箱|营箱|营地|主营)/.test(body))return fail('无法确认来源或交付地点。')
  }else return fail('我没听懂。试试“'+(peopleNames[1]||'全体')+'，去北林砍 5 捆干柴”。')
  if(!a.n)return fail(a.item?'要几份'+C.items[a.item].name+'？请连称呼和数量一起说。':'说清物品和数量再出发。')
  if(!a.item)return fail('要找哪种材料？')
  return a
}
