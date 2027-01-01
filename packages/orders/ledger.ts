import {
  C,P,HZ,DAY,lamp,origin,box,well,pier,east,north,at,clamp,dist,dist2,keys,pos,mmss,isKey,
  type Position,type Order,type Human,type Draft,type Item,type Box,type Deposit,type Proposal,type Job,type Recipe
} from '../contracts'
import {Session,human,planAt,standing,follow,stopJob,still} from '../core/world'
import {swapGear,cap,weight,room,woodRoom,transfer,amount,consume,fork,insert,receive,takeAt,valid,food,nameOf,copyStack} from '../core/items'
import {feed,deliverWater,beginCraft,craftCheck,finishWork,gatherSeconds,startHarvest} from '../core/work'
import {retireOrder,beginAid,canReachPatient} from '../core/life'
import {parse} from './parse'

export const WALK=1.5
const actionLabel:Record<string,string>={gather:'采集',move:'搬运',guard:'值守',follow:'跟随',return:'返回营地',rescue:'施救',craft:'制作',build:'建造',raid:'取回物资'}
const material=(d:Draft)=>d.item==='bundle'?'brush':d.item!
const isMaker=(d:Draft)=>d.intent==='build'||d.intent==='craft'
const sorted=(a:Human,b:Human)=>a.id<b.id?-1:a.id>b.id?1:0
export const nowOrder=(s:Session,h:Human)=>s.w.orders.find(o=>o.actor===h.id)
const defaultDue=(s:Session,d:Draft)=>{
  const dawn=(s.clock.day)*DAY
  return d.deadline==='dawn'?dawn:d.deadline==='dusk'||(!s.clock.dark&&d.intent==='gather')?dawn-DAY+s.clock.night:dawn
}
export function acceptScore(s:Session,h:Human,d:Draft,risk=0,conflict=false){
  const role=h.duty||h.role
  const expert=(d.purpose==='KEEP'&&(h.base==='he'||h.base==='cen'))||
    (d.intent==='gather'&&d.item==='water'&&(h.pack.gear.mainHand?.id==='bucket'||amount(h.pack.bag,'bucket')>0))||
    (d.intent==='gather'&&d.item==='bundle'&&/伐木|炭工|采集|备柴/.test(role))||
    (d.intent==='gather'&&/药师|渔人|采石|拾荒|采集/.test(role))||
    (isMaker(d)&&/修械|厨师|制衣|伐木|炭/.test(role))||
    (d.intent==='rescue'&&/药师|救援/.test(role))||
    (d.intent==='guard'&&/巡守|守灯|斥候/.test(role))||
    ['return','move','follow','job'].includes(d.intent)
  const trait=d.route==='low'&&h.base==='cen'?-10:expert||d.intent==='rescue'||d.intent==='guard'?10:0
  const urgent=s.clock.phase!=='白昼'||d.intent==='rescue'||d.intent==='return'
  return h.trust*.5+(expert?20:0)+trait+(urgent?10:0)-risk-(conflict?20:0)
}
function availablePatches(s:Session,h:Human,d:Draft){
  const item=material(d),center=d.goal?s.marks.get(d.goal):h
  if(!center)return []
  const prefer=item==='brush'&&(d.goal==='north'||!d.goal&&h.base==='cen')
  const ring=d.goal?9:prefer?24:18
  return s.w.nodes.filter(n=>n.item===item&&s.available(n.key,h.id,n.count)>0&&dist2(n,center)<ring*ring)
   .sort((a,b)=>Number(prefer&&b.key==='brush-north')-Number(prefer&&a.key==='brush-north')||
      dist2(a,center)-dist2(b,center)||a.key.localeCompare(b.key,'en'))
}
export function getNode(s:Session,h:Human,d:Draft){
  return availablePatches(s,h,d)[0]
}
function containers(s:Session,d:Draft){
  const dish=s.w.crates.find(c=>c.id==='camp-pot')
  if(d.item==='water')return {src:undefined,dst:dish}
  return d.intent==='raid'?{src:s.outpost,dst:s.camp}:d.intent==='move'?
    d.goal==='toPot'?{src:s.camp,dst:dish}:{src:dish,dst:s.camp}:{src:undefined,dst:s.camp}
}
function path(s:Session,h:Position,goal:Position,low:boolean){
  return low?s.land.path(h,goal,false):s.land.highPath(h,goal)
}
function takeQty(h:Human,item:Item){
  if(item==='bundle')return woodRoom(h)
  const w=C.items[item].grams
  return w?Math.min(room(h.pack.bag,item),Math.floor((cap(h)-weight(h.pack))/w)):0
}
function prepareHands(h:Human,d:Draft){
  const tool=d.intent==='gather'?(d.item==='bundle'?'hatchet':d.item==='water'?'bucket':null):null
  if(!tool)return {pack:h.pack,why:''}
  if(h.pack.gear.mainHand?.water&&tool!=='bucket')
    return {pack:h.pack,why:'手里是满桶，先让我把这桶水送到石臼锅。'}
  // Quotes, group bidding and counteroffers must not equip or evict anything.
  const trial={...h,pack:fork(h.pack)}
  const ready=swapGear(trial,tool)
  return {pack:trial.pack,why:ready?'':tool==='hatchet'?'我需要能换上片石斧。':'请先给我一只空木桶。'}
}
export type Estimate={n:number;due:number;end:number;seconds:number;steps:number;why:string;key:string;goal:Position;route:Position[];low:boolean;stops?:Order['stops']}
export function estimate(s:Session,h:Human,d:Draft):Estimate{
  const due=defaultDue(s,d),low=d.route==='low'
  const result:Estimate={n:0,due,end:due,seconds:0,steps:0,why:'',key:'',goal:origin,route:[],low}
  const fail=(why:string)=>({...result,why})
  if(due<=s.t)return fail('已经过了约定时限。')
  if(low&&s.clock.closed)return fail('浅滩已封，不能走低路。')
  let available=d.n,goal:Position=origin,key='',work=0,baseCost=0
  if(d.intent==='gather'){
    const equip=prepareHands(h,d)
    if(equip.why)return fail(equip.why)
    h={...h,pack:equip.pack}
    let depot:Position=origin
    const water=d.item==='water'
    if(water){
      if(d.n!==1)return fail('一趟只能交一桶水。')
      const pot=s.w.structures.find(q=>q.key==='camp-pot'&&q.kind==='pot')
      if(!pot||!containers(s,d).dst)return fail('没有可交水的石臼锅。')
      if(pot.water)return fail('锅里还有淡水，用完再打。')
      if(!s.available('water:'+pot.key,h.id))return fail('已经有人在送水。')
      if(h.pack.gear.mainHand?.water){
        const route=path(s,h,pot,low)
        if(!route)return fail('去锅边的路断了。')
        const steps=Math.max(1,Math.ceil(s.land.pathLength(h,route)/WALK*HZ-1e-7))+P.unload*HZ
        if(s.t+steps>due)return fail('送不及了。')
        return {...result,key:pot.key,goal:pos(pot),route,n:1,end:s.t+steps,steps,seconds:Math.ceil(steps/HZ)}
      }
      if(d.goal==='inHand')return fail('桶里没水，先让我去风井打水吧。')
      if(weight(h.pack)+C.items.water.grams>cap(h))return fail('还差 1 kg 余重，打不了水。')
      depot=pot
    }
    const patches=availablePatches(s,h,d)
    if(!patches.length)return fail('附近没有可用的采集点。')
    if(d.item==='bundle'&&(h.pack.gear.mainHand?.id!=='hatchet'||!h.pack.gear.back))return fail('我需要片石斧和空的背架位置。')
    const max=water?1:Math.min(d.n,takeQty(h,d.item!),room(s.camp.bag,d.item!,true),
      d.item==='bundle'?h.pack.gear.mainHand?.uses??0:99)
    if(!max)return fail('没有足够的格位、余重或耐久。')
    const stops:{key:string;n:number}[]=[]
    const latest=low?Math.min(due,s.clock.day*DAY-DAY+s.clock.flood-1+P.unload*HZ):due
    const travel=(p:Position,route:Position[])=>Math.ceil(s.land.pathLength(p,route)/WALK*HZ-1e-7)
    let here:Position=h
    // A single journey may visit more than one real patch. Include travel,
    // the work at each source, the way back and one unloading time.
    while(patches.length&&result.n<max){
      if(stops.length)patches.sort((a,b)=>dist2(a,here)-dist2(b,here))
      const node=patches.shift()!
      const trip=path(s,here,node,low),back=path(s,node,depot,low)
      if(!trip||!back)continue
      const there=travel(here,trip),remaining=travel(node,back)+P.unload*HZ
      const interval=Math.round(gatherSeconds(h,node.item)*HZ)
      const n=Math.min(s.available(node.key,h.id,node.count),max-result.n,
        Math.floor((latest-s.t-work-there-remaining)/interval))
      if(n<1){if(stops.length)continue;break}
      if(!stops.length){result.route=trip;result.key=node.key;result.goal=pos(node)}
      work+=there+n*interval;result.n+=n;result.steps=work+remaining
      stops.push({key:node.key,n});here=node
      // If time, not stock, capped this stop, keep the quoted return path.
      if(n<s.available(node.key,h.id,node.count))break
    }
    if(!stops.length)return fail(low?'回程会遇上封路，改走西侧高路吧。':'连一份也赶不上约定时限。')
    result.end=s.t+result.steps;result.seconds=Math.ceil(result.steps/HZ);result.stops=stops
    return result
  }else if(d.intent==='move'||d.intent==='raid'){
    const {src,dst}=containers(s,d)
    if(!src||!dst)return fail('没有可用的石臼锅和餐盘。')
    const id=d.item!,count=amount(src.bag,id,s.t)
    available=Math.min(available,s.available(src.id+':'+id,h.id,count),takeQty(h,id))
    goal=pos(src);key=src.id;work=HZ
  }else return fail('这不是运货委托。')
  const {dst}=containers(s,d)
  if(!dst||!room(dst.bag,d.item!,true))return fail('目的地放不下。')
  available=Math.min(available,room(dst.bag,d.item!,true))
  if(!available)return fail('没有可交的货，或没有足够的背架、余重和工具。')
  const there=path(s,h,goal,low)
  const back=path(s,goal,dst.id==='camp'?origin:dst,low)
  if(!there||!back)return fail('没有安全的往返路线。')
  const outgoing=Math.ceil(s.land.pathLength(h,there)/WALK*HZ-1e-7)
  const incoming=Math.ceil(s.land.pathLength(goal,back)/WALK*HZ-1e-7)
  baseCost=outgoing+incoming+P.unload*HZ
  const latest=low?Math.min(due,s.clock.day*DAY-DAY+s.clock.flood-1+P.unload*HZ):due
  const n=Math.min(available,Math.floor((latest-s.t-baseCost)/work))
  if(n<1)return fail(low?'回程会遇上封路，改走西侧高路吧。':'连一份也赶不上约定时限。')
  const steps=baseCost+work*n
  return {n,key,goal,route:there,low,due,steps,seconds:Math.ceil(steps/HZ),end:s.t+steps,why:''}
}
function propose(s:Session,h:Human,d:Draft,n:number,clause:string){
  s.w.offers=s.w.offers.filter(q=>q.by!==h.id)
  const next={...d,n}
  s.w.offers.push({by:h.id,draft:next,version:'offer',until:s.t+P.confirm*HZ})
  s.reply(h,clause+'同意就说“'+h.name+'，同意”。')
}
function freshOrder(s:Session,h:Human,d:Draft,due:number,p:Position,target:string,eta:number):Order{
  const old=nowOrder(s,h)
  if(old)retireOrder(s,h,'改为紧急行动')
  stopJob(s,h)
  const id=s.w.nextOrder++
  const o:Order={id,rev:1,at:s.t,actor:h.id,request:{...d},due,target,goal:pos(p),wanted:d.n||1,cargo:0,received:0,retry:0,
    eta,phase:'going',deliveries:0,last:s.t,promised:d.raw}
  h.order=id;s.w.orders.push(o)
  s.w.offers=s.w.offers.filter(q=>q.by!==h.id)
  s.event('accept',h.id,'#'+id+' '+d.intent+' '+o.wanted,true);s.observe('order')
  return o
}
function planRoute(h:Human,o:Order,route:Position[],label:string){
  h.mindState={mode:o.phase==='returning'?'deliver':'go',goal:pos(o.goal),path:route,label,score:25,next:0}
}
const cargoKey=(o:Order)=>o.request.intent==='gather'?o.target:o.target+':'+o.request.item
function reserveRemainder(s:Session,h:Human,o:Order){
  s.release(h,o.id)
  if(o.request.item==='water')s.reserve('water:camp-pot',h,1,o.id)
  const left=o.wanted-o.received-o.cargo
  if(left<=0){o.stops=undefined;return}
  if(!o.stops){s.reserve(cargoKey(o),h,left,o.id);return}
  let need=left
  for(const stop of o.stops){
    stop.n=Math.min(stop.n,need)
    if(stop.n)s.reserve(stop.key,h,stop.n,o.id)
    need-=stop.n
  }
  o.stops=o.stops.filter(n=>n.n>0)
}
function startCargo(s:Session,h:Human,d:Draft,confirmed=false){
  const e=estimate(s,h,d)
  if(e.why){s.reply(h,e.why);return}
  const score=acceptScore(s,h,d,e.low?15:0,!!h.order)
  if(e.low&&h.base==='cen'&&score>=P.counter&&score<P.accept){
    const high=estimate(s,h,{...d,route:'safe'})
    if(!high.n){s.reply(h,'我不下深水，高路也来不及。');return}
    propose(s,h,{...d,route:'safe'},high.n,'水太深，我改走高路，最多带 '+high.n+' 捆。');return
  }
  if(score<P.counter&&!confirmed){s.reply(h,'我没把握办成，换个人问问吧。');return}
  if(e.n<d.n||score<P.accept&&!confirmed){
    propose(s,h,d,e.n,'算上回程，最多能交 '+e.n+(d.item==='bundle'?' 捆。':d.item==='water'?' 桶。':' 份。'));return
  }
  const eq=prepareHands(h,d)
  if(eq.why){s.reply(h,eq.why);return}
  const o=freshOrder(s,h,d,e.due,e.goal,e.key,e.end)
  if(eq.pack.rev!==h.pack.rev){
    h.pack=eq.pack
    s.event('equip',h.id,'mainHand '+eq.pack.gear.mainHand!.id,true)
  }
  const carrying=d.item==='water'&&h.pack.gear.mainHand?.water
  if(carrying){o.cargo=1;o.phase='returning'}
  o.stops=e.stops
  reserveRemainder(s,h,o);planRoute(h,o,e.route,carrying?'送水到石臼锅':'去取'+nameOf(d.item!))
  const time=mmss((e.end-o.at+s.clock.local)/HZ)
  if(d.purpose==='FOOD'){s.reply(h,'#'+o.id+' 我去采 '+o.wanted+' 份潮菜，约 '+time+' 送到营箱。');return}
  s.reply(h,'#'+o.id+' 收到，'+(e.low?'趁退潮':'走高路')+'。'+nameOf(d.item!)+' ×'+o.wanted+'，预计 '+time+' 送到。')
}
export function failOrder(s:Session,h:Human,reason:string){
  const o=nowOrder(s,h)
  if(!o)return
  s.reply(h,'#'+o.id+' '+reason+(o.cargo?' 在途物仍由我带着。':''))
  retireOrder(s,h,reason)
}
export function cancelOrder(s:Session,h:Human){
  const o=nowOrder(s,h)
  if(!o){
    s.w.offers=s.w.offers.filter(a=>a.by!==h.id)
    s.reply(h,'手上没有未完的委托。');return
  }
  const text='撤了 #'+o.id+'。已交 '+o.received+'，'+(o.cargo?o.cargo+' 份还在我身上。':'没拿走别的东西。')
  retireOrder(s,h,'主动撤单')
  s.reply(h,text)
}
function amend(s:Session,h:Human,d:Draft){
  const o=nowOrder(s,h)
  if(!o||!['gather','move','raid'].includes(o.request.intent)){s.reply(h,'没有能改数量的在途货。');return}
  if(d.item&&d.item!==o.request.item){s.reply(h,'物品变了。要换活，请先撤单。');return}
  if(d.n<o.received){s.reply(h,'已经收到 '+o.received+'，总数不能更少。');return}
  if(d.n===o.wanted){s.reply(h,'总数没变。');return}
  if(d.n>o.wanted){
    if(o.phase==='returning'||o.phase==='unloading'){s.reply(h,'已经返程了。多的等下一趟。');return}
    const e=estimate(s,h,{...o.request,n:d.n-o.received-o.cargo})
    if(e.n<d.n-o.received-o.cargo||e.key!==o.target){s.reply(h,'按现在的路程，加不了这么多。原单不变。');return}
    o.stops=e.stops;o.eta=e.end
  }
  o.wanted=d.n;o.request.n=d.n;o.rev++
  if(o.wanted===o.received){retireOrder(s,h,'按实收结清',4);s.reply(h,'按实收结清，剩下的还留在架上。');return}
  const todo=Math.max(0,o.wanted-o.received-o.cargo)
  reserveRemainder(s,h,o)
  if(todo===0&&!['returning','unloading'].includes(o.phase)){
    stopJob(s,h);returnCargo(s,h,o)
  }
  s.event('amend',h.id,'#'+o.id+' v'+o.rev+' '+o.wanted,true);s.observe('amend')
  s.reply(h,'#'+o.id+' 改成共 '+d.n+'。身上有 '+o.cargo+'，'+(todo?'再取 '+todo+' 份。':'这就回去。'))
}
const tradeTalk:Partial<Record<Human['base'],string>>={
  lu:'看见西北的白牙盐洞了吗？两片镜片能磨一枚潮棱镜，独自去要带灯。',
  yan:'铆钉台旁边留些空地。不然凑够料，桥也搭不出去。',
  shao:'我守的是一仓人的口粮。退到桩子外面，咱们还好商量。',
  shi:'落石不响了再动锤。出去找铜，先腾一个背包格。',
  bai:'伤员先穿。六把灯草、三份绒羽、两条草绳，去铆钉台找我缝。',
  jiao:'潮水一漫上沙脊就收网。滩上那一只贝，不值得折回去。',
  du:'最后一捆柴照样能砍。只要不拔根，林子就还能养人。',
  pu:'潮菜两份，贝肉一份。今晚吃的先下锅，存不住的别等明早。',
  chi:'潮口封了就回高路。要是有人还没上岸，先救人。',
  wen:'破船舱里还有能用的，我只捡没主的。想换点东西吗？'
}
export function status(s:Session,h:Human){
  const o=nowOrder(s,h)
  if(o){
    const what=actionLabel[o.request.intent]||'办事'
    const action=o.phase==='returning'?'在回程':o.phase==='avoiding'?'先避险':o.phase==='unloading'?'正在卸货':what+'中'
    return '#'+o.id+' '+action+'。'+(o.request.item?'已交 '+o.received+'/'+o.wanted+'，在途 '+o.cargo+'。':'')
  }
  if(h.id==='yan'&&h.side!=='camp'){
    s.w.outpost.guest=true
    return !s.w.outpost.guestSafe?'妹妹在风井等药。能帮我送一卷苔布去吗？':!s.w.outpost.promised?'谢谢你救了她。我还得找两张草铺安顿她。':'愿意接我们来营地吗？'
  }
  if(h.side!=='camp'){
    if(h.side==='east'&&s.w.outpost.short)return amount(h.pack.bag,'copper',s.t)?
      '最近缺粮。两碗潮菜羹换一块废铜，怎么样？':'东堤缺粮。你有多余的潮菜羹吗？'
    return tradeTalk[h.base]||'我是'+h.role+'。有余粮我们可以谈生意。'
  }
  const last=s.w.history.findLast(a=>a.who===h.id)
  if(last)return '#'+last.id+' '+last.reason+'，实收 '+last.done+'/'+last.wanted+'。现在'+h.mindState.label+'。'
  if(h.food>=20&&h.id==='yan-family')return h.settling?'我把东西放好，等会儿就去找药苔。':'去药坡采两份药苔，再加一把灯草，就能包扎伤口。'
  return h.food<20?'我快饿坏了。':h.base==='cen'?'我能砍柴。说清几捆，天黑前走高路送到营箱。':h.base==='he'?'灯火能暖身，火把只能照明。人倒下以后，还有 45 秒可以救。':'我在'+h.mindState.label+'。'
}


function sign(s:Session,h:Human,d:Draft){
  const target=s.w.humans.find(q=>q.name===d.goal)
  return [s.player.pack.rev,h.pack.rev,h.side,h.trust,h.loyalty,h.order,h.surrendered,target?.down??'-',
    d.intent==='raid'?s.outpost.rev:0,freeBeds(s).map(p=>p.key).join('/'),s.w.outpost.guestSafe].join(':')
}
function askCode(s:Session,h:Human,d:Draft,question:string){
  const code='C'+(++s.w.serial+6)
  s.w.offers=s.w.offers.filter(o=>o.by!==h.id)
  s.w.offers.push({by:h.id,draft:{...d},until:s.t+P.confirm*HZ,version:sign(s,h,d),code})
  s.reply(h,question+' 20 秒内说“确认 '+code+'”。')
}
const freeBeds=(s:Session)=>s.w.structures.filter(q=>q.kind==='bed'&&!q.owner&&dist(q,origin)<=9)
function barter(s:Session,h:Human,d:Draft,yes:boolean){
  const own=s.player,give=d.offer!,a=d.offerN!,get=d.item!,b=d.n
  if(!s.near(h,own)){s.reply(h,'走近一点，才能交换。');return}
  if(!C.items[give]?.stack||!C.items[get]?.stack||!a||!b||a>4||b>4||!food[give]&&give!=='bandage'&&give!=='copper'){
    s.reply(h,'我更想换食物、苔布或铜。');return
  }
  if(amount(own.pack.bag,give,s.t)<a){s.reply(h,'你带的筹码不够。');return}
  const rate=give==='soup'?2:give==='bandage'?1:give==='fruit'?3:give==='copper'?2:5
  if(a<Math.ceil(rate*b*(get==='copper'?1:1.2))||amount(h.pack.bag,get,s.t)<b){
    if(h.side==='east')s.w.outpost.refused=true
    s.reply(h,'这笔做不成，我只能换身上现有的东西。')
    return
  }
  if(!yes){askCode(s,h,d,'用 '+a+' 份'+nameOf(give)+'换 '+b+' 份'+nameOf(get)+'？');return}
  const bag1=fork(own.pack),bag2=fork(h.pack)
  const cut=(p:typeof bag1,id:Item,n:number)=>{
    const groups=[]
    for(let i=0;i<p.bag.length&&n>0;i++){
      const v=p.bag[i]
      if(v?.id!==id)continue
      const m=Math.min(n,valid(v,s.t))
      if(m){groups.push(takeAt(p.bag,i,m,s.uid(),s.t)!);n-=m}
    }
    return groups
  }
  const outgoing=cut(bag1,give,a),incoming=cut(bag2,get,b)
  if(outgoing.some(x=>receive(h,bag2,x))||incoming.some(x=>receive(own,bag1,x))){s.reply(h,'装不下，东西都不动。');return}
  bag1.rev++;bag2.rev++;own.pack=bag1;h.pack=bag2
  if(h.side==='east')s.w.outpost.refused=false
  s.record(h,'trade'+s.clock.day,'做了一笔公平交易',4)
  s.reply(h,'成交。东西已经交清了。');s.event('trade',h.id,d.raw,true)
}
function recruit(s:Session,h:Human,d:Draft,yes:boolean){
  if(h.side==='camp'){s.reply(h,'我已经在营地了。');return}
  const beds=freeBeds(s),yan=h.id==='yan',n=yan?2:1,o=s.w.outpost
  if((h.talkUntil??0)>s.t){s.reply(h,'等过完这一天再谈吧。');return}
  if(yan&&!o.guestSafe){o.guest=true;h.talkUntil=s.t+DAY;s.reply(h,'妹妹在风井，得先送苔布救她。');return}
  if(beds.length<n){s.reply(h,'营地还需要 '+n+' 张空着的草铺。');return}
  const pledge=yan&&!o.promised?16:0
  if(h.trust+pledge<C.tuning.trust||h.loyalty>C.tuning.loyal||h.fightUntil>s.t){
    h.talkUntil=s.t+DAY;s.reply(h,h.loyalty>C.tuning.loyal?'旧约还没了结，不能随你走。':'我们还没熟到那个地步。过一天再谈。');return
  }
  if(!yes){askCode(s,h,d,'要留出 '+n+' 张草铺，今后一起过夜吗？');return}
  for(let i=0;i<n;i++)beds[i].owner=i?h.id+'-family':h.id
  if(yan){
    o.promised=true;o.hired=true;s.record(h,'pledge','如约准备两张草铺',pledge)
    // Before the pact the patient is sheltered at the well, not an invulnerable
    // follower. At the hand-off, create a full independent villager exactly once.
    const kin=human('yan-family','he',well,'camp',s.t)
    kin.name='砚宁';kin.role='采药学徒';kin.settling=0;kin.home=pos(beds[1]);kin.hp=P.aidHp;kin.trust=C.tuning.trust
    s.w.humans.push(kin);s.byId.set(kin.id,kin)
    s.record(kin,'medicine','在风井收到老汀的苔布')
    planAt(s,kin,kin.home,'home','从风井回营')
    s.event('join',kin.id,beds[1].key,true)
  }
  h.side='camp';h.settling=0;h.home=pos(beds[0]);h.loyalty=0;h.surrendered=false
  planAt(s,h,h.home,'home','安顿行李')
  s.reply(h,yan?'那就一起守下去。砚宁从风井出发，我也这就过去。':'那就一起守下去。');s.event('recruit',h.id,'beds '+n,true)
}
function rescueRequest(s:Session,h:Human,d:Draft,yes:boolean){
  const p=s.w.humans.find(a=>a.name===d.goal)
  if(!p||p.down===null||p.dead){s.reply(h,'这里没有需要救起的人。');return}
  if(!s.revealed(p)||p.side!==h.side){s.reply(h,'我看不清伤者。');return}
  if(h.action?.kind==='rescue'&&h.action.target===p.id){s.reply(h,'我正在救，别挪动。');return}
  const route=s.land.highPath(h,p)
  if(!amount(h.pack.bag,'bandage')){s.reply(h,'我没有苔布，请叫别人。');return}
  if(!route||!canReachPatient(s,h,p,s.land.pathLength(h,route))){s.reply(h,'来不及起救，或已经有人在救。');return}
  if(!yes&&amount(h.pack.bag,'bandage')===1){askCode(s,h,d,'这是最后一卷，给'+p.name+'用吗？');return}
  const o=freshOrder(s,h,d,p.down+P.down*HZ,p,p.id,p.down+P.down*HZ)
  p.rescue=h.id;planRoute(h,o,route,'救起'+p.name)
  if(s.near(h,p))beginAid(s,h,p,false,o.id)
  s.reply(h,'我来救'+(p===s.player?'你':p.name)+'！')
}
function assign(s:Session,h:Human,d:Draft,yes=false){
  if(!s.hears(h))return
  if(d.intent==='status'){s.reply(h,status(s,h),2);return}
  if(d.intent==='barter'){barter(s,h,d,yes);return}
  if(d.intent==='recruit'){recruit(s,h,d,yes);return}
  if(h.side!=='camp'){s.reply(h,'我不在你的队伍里。可以先谈谈。');return}
  if(d.intent==='cancel'){cancelOrder(s,h);return}
  if(d.intent==='amend'){amend(s,h,d);return}
  if(d.intent==='rescue'){rescueRequest(s,h,d,yes);return}
  if(d.intent==='job'){
    if(acceptScore(s,h,d)<P.accept){s.reply(h,'今天我还不能换岗。');return}
    h.duty=d.goal!;h.dutyUntil=s.clock.day*DAY
    s.reply(h,'天亮前我改做'+d.goal+'。');return
  }
  if(h.order&&d.intent!=='return'){s.reply(h,'先等我办完 #'+h.order+'，或告诉我撤单。');return}
  if(h.action?.kind==='rescue'){s.reply(h,'我正在救人。');return}
  if(h.hp<=P.retreat&&d.intent!=='return'){s.reply(h,'我受伤了，先得退到安全处。');return}
  if(d.purpose==='KEEP'){
    if(s.w.orders.some(o=>o.request.purpose==='KEEP')){s.reply(h,'已经有人负责守火了。');return}
    if(acceptScore(s,h,d)<P.accept&&!yes){s.reply(h,'现在还不能答应守灯。');return}
    const path=s.land.highPath(h,lamp)
    if(!path){s.reply(h,'通往风箱灯的路断了。');return}
    const due=s.clock.day*DAY,o=freshOrder(s,h,d,due,lamp,'lamp',due)
    o.watchFrom=s.w.fuel||s.clock.dark?s.t:due-DAY+s.clock.night
    planRoute(h,o,path,'去守风箱灯')
    const promise=s.w.orders.find(q=>q.request.item==='bundle'&&q.request.intent==='gather')
    s.reply(h,(promise?s.byId.get(promise.actor)!.name+'答应送柴，我等实收入箱。':'我去核对箱里的干柴。')+'我会守到天亮。')
    return
  }
  if(d.purpose==='FOOD'&&!d.n)d.n=Math.ceil(P.mealGoal/food.tideleaf!)
  if(d.purpose==='WOOD'&&!d.n){
    const transit=s.w.orders.reduce((n,o)=>n+(o.request.intent==='gather'&&o.request.item==='bundle'?o.wanted-o.received:0),0)
    const ticks=s.w.fuel||s.clock.dark?DAY-s.clock.local:s.clock.season.night*HZ
    const shortage=Math.ceil((ticks-s.w.fuel)/(HZ*P.fuelSec))-amount(s.camp.bag,'bundle')-transit
    d.n=shortage>0?Math.min(P.frameCap,shortage):P.extraWood
    if(shortage>P.frameCap)s.reply(h,'这一趟最多六捆，还差 '+(shortage-P.frameCap)+' 捆。')
    if(shortage<=0)s.reply(h,'按已有承诺今晚够了，我再备 '+d.n+' 捆。')
  }
  if(d.intent==='gather'||d.intent==='move'){startCargo(s,h,d,yes);return}
  if(d.intent==='raid'){
    if(!s.w.humans.some(q=>q.side==='east'&&!q.dead&&!q.surrendered)){s.reply(h,'对方已经放下武器，不再动手。');return}
    if(!yes){askCode(s,h,d,'要取东堤箱的 '+d.n+' 份'+nameOf(d.item!)+'？可能引起冲突。');return}
    startCargo(s,h,d,true);return
  }
  if(d.intent==='craft'||d.intent==='build'){
    const k=d.item
    if(!isKey(C.recipes,k)||k==='bundle'){s.reply(h,'我不会这样做。');return}
    if(d.n>1){propose(s,h,d,1,'一次先做一批。');return}
    const chosen=d.goal==='pier'?pier:undefined
    // Bring the builder to a real standing point between the east post and the camp box.
    const staging=chosen?at(2.26,.5):pos(h)
    const travel=chosen&&!s.near(h,chosen,1.9)
    const lane=travel?s.land.highPath(h,staging):[]
    if(!lane){s.reply(h,'到东桩的路不通。');return}
    const walk=travel?Math.ceil(s.land.pathLength(h,lane)*HZ/WALK):0
    const eta=s.t+walk+C.recipes[k].seconds*HZ
    const info=craftCheck(s,travel?{...h,...staging}:h,k,eta,chosen)
    if(info.info.reason){s.reply(h,info.info.reason);return}
    if(acceptScore(s,h,d)<P.counter){s.reply(h,'我不擅长这个。');return}
    if(eta>defaultDue(s,d)){s.reply(h,'算上赶路，天色太晚了。');return}
    const o=freshOrder(s,h,d,defaultDue(s,d),travel?staging:h,k,eta)
    if(travel){
      for(const a of info.claims)s.reserve(a.key,h,a.n,o.id)
      if(info.place)s.reserve('site:'+s.land.index(info.place.x,info.place.z),h,1,o.id)
      planRoute(h,o,lane,'前往营地东桩')
      s.reply(h,'#'+o.id+' 我去东桩搭'+nameOf(k)+'。')
      return
    }
    o.phase='working';h.mindState=still(o.eta,'制作'+nameOf(k))
    const why=beginCraft(s,h,k,o.id,chosen)
    if(why){failOrder(s,h,why);return}
    s.reply(h,'#'+o.id+' 我来做'+nameOf(k)+'。');return
  }
  const target=d.intent==='return'?origin:d.goal==='keeper'?s.player:s.marks.get(d.goal??'home')
  if(!target){s.reply(h,'找不到那个地方。');return}
  const route=s.land.highPath(h,target)
  if(!route){s.reply(h,'这会儿没路。');return}
  const o=freshOrder(s,h,d,defaultDue(s,d),target,d.goal??'home',s.t+Math.ceil(s.land.pathLength(h,route)*HZ/WALK))
  planRoute(h,o,route,actionLabel[d.intent]??'上路')
  s.reply(h,'#'+o.id+' 好，'+(d.intent==='return'?'我这就回营。':d.intent==='guard'?'我会守到天亮。':'我跟上。'))
}
function confirm(s:Session,d:Draft){
  const w=s.w,p=s.player
  const found=w.offers.filter(o=>o.until>s.t&&(d.code?d.code===o.code:!o.code&&(!d.who||d.who===s.byId.get(o.by)?.name)))
  if(found.length!==1){s.note('没有唯一可用的提议，或确认已经失效。','alert');return}
  const offer=found[0],h=s.byId.get(offer.by)
  w.offers=w.offers.filter(a=>a!==offer)
  if(h===p){
    const patient=s.byId.get(offer.draft.who)
    if(!patient||patient.down===null||patient.dead||!s.revealed(patient)||!s.near(p,patient)||p.pack.rev+':'+patient.down!==offer.version){
      s.note('伤者或物资情况已经变了。','alert');return
    }
    p.aidConsent=offer.until;p.aidTarget=patient.id;s.note('已确认向'+patient.name+'用最后一卷苔布。请按住 E。','good')
    return
  }
  if(!h||!s.hears(h)){s.note('对方不在屏幕内，未确认。','alert');return}
  if(offer.code&&sign(s,h,offer.draft)!==offer.version){s.note('条款或物资已变，请重新商量。','alert');return}
  assign(s,h,offer.draft,true)
}
export function hear(s:Session,text:string){
  const names=s.w.humans.map(h=>h.name),d=parse(text,names)
  if(!d.who&&d.ambiguous?.startsWith('先叫')){
    const team=s.w.humans.filter(h=>h!==s.player&&h.side==='camp'&&s.hears(h))
    if(team.length===1){
      const single=parse(team[0].name+'，'+text,names)
      if(single.purpose||single.intent==='gather')return {...single,raw:text}
    }else if(team.length>1)d.ambiguous='请选一位负责人 · '+team.slice(0,2).map(h=>h.name).join(' 或 ')
  }
  return d
}
/** Called only by the fixed-step inbox. Calling from view code would defeat the bilateral gate. */
export function say(s:Session,d:Draft){
  const p=s.player
  if(p.dead)return
  s.log('self',d.raw.slice(0,120),p)
  if(s.onPhrase?.(d)&&d.ambiguous)return
  if(d.ambiguous){s.note(d.ambiguous,'alert');return}
  if(p.down!==null&&!['rescue','status'].includes(d.intent)&&!(d.intent==='confirm'&&s.w.offers.some(q=>q.code===d.code&&q.draft.intent==='rescue'))){
    s.note('倒地时只能求救或询问进度。','alert');return
  }
  if(d.dismiss){
    const list=s.w.offers.filter(v=>{
      const h=s.byId.get(v.by)
      return h&&s.hears(h)&&(!d.who||d.who==='*'||d.who===h.name)
    })
    if(list.length!==1){s.note(list.length?'请指名要放弃谁的提议。':'没有待定提议；已接工作要明确说“撤单”。');return}
    s.w.offers=s.w.offers.filter(v=>v!==list[0])
    s.note('已放弃待定提议。已接的工作不变。')
    return
  }
  if(d.intent==='confirm'){confirm(s,d);return}
  const listeners=s.w.humans.filter(h=>h!==p&&s.hears(h)&&(d.who==='*'?h.side==='camp':h.name===d.who)).sort(sorted)
  if(!listeners.length){s.note('对方不在屏幕内，没能听到。','alert');return}
  if(d.who!=='*'&&listeners.length!==1){s.note('同屏有重名的伙伴，请只对一位说话。','alert');return}
  if(d.who==='*'){
    if(['barter','recruit','raid','amend','move','build','craft'].includes(d.intent)){s.note('这件事要指名一位伙伴。');return}
    if(d.intent==='rescue'){
      const patient=s.w.humans.find(h=>h.name===d.goal)
      const medics=listeners.filter(h=>amount(h.pack.bag,'bandage')>0)
      if(medics.length&&patient){
        medics.sort((a,b)=>dist(a,patient)-dist(b,patient)||sorted(a,b))
        assign(s,medics[0],{...d,who:medics[0].name})
      }else s.note('同屏没有能施救的伙伴。','alert')
      return
    }
    if(d.intent==='gather'){
      // One group quantity, apportioned by earliest simulated delivery, never N copies of it.
      const ledger=new Map<Human,number>()
      for(let j=0;j<d.n;j++){
        let best:Human|undefined,time=Infinity
        for(const h of listeners){
          if(h.order||acceptScore(s,h,d)<P.accept)continue
          const n=1+(ledger.get(h)||0),e=estimate(s,h,{...d,n})
          if(e.n===n&&e.end<time){best=h;time=e.end}
        }
        if(!best)break
        ledger.set(best,1+(ledger.get(best)||0))
      }
      if(!ledger.size)s.note('没有人能按时办到。','alert')
      for(const [h,n] of ledger)assign(s,h,{...d,n,who:h.name})
      return
    }
  }
  for(const h of listeners)assign(s,h,d)
}


function returnCargo(s:Session,h:Human,o:Order){
  const dst=containers(s,o.request).dst
  if(!dst){failOrder(s,h,'没有交接箱。');return}
  const target=dst.id==='camp'?origin:dst
  const route=path(s,h,target,o.request.route==='low'&&!s.clock.closed)
  if(!route){failOrder(s,h,'没有安全退路。');return}
  o.goal=pos(target);o.phase='returning';o.last=s.t
  planRoute(h,o,route,'把货送回'+dst.name)
}
function nextItem(s:Session,h:Human,o:Order){
  const item=o.request.item!
  if(o.cargo+o.received>=o.wanted){returnCargo(s,h,o);return}
  o.phase='working';h.mindState.label='采集'+nameOf(item)
  if(o.request.intent==='gather'){
    const n=s.nodes.get(o.target)
    const why=n?startHarvest(s,h,n,o.id):'采集点已失效。'
    if(why){if(o.cargo)returnCargo(s,h,o);else failOrder(s,h,why)}
  }else{
    h.mindState.label='搬运'+nameOf(item)
    h.action={kind:'carry',target:o.target,start:s.t,end:s.t+HZ,p:pos(h),order:o.id,before:h.pack.rev,item}
  }
}
function progress(s:Session,h:Human,o:Order){
  o.last=s.t
  for(const lease of s.w.locks)if(lease.owner===h.id&&lease.order===o.id)lease.changed=s.t
}
function receiveCargo(s:Session,h:Human,o:Order){
  const d=o.request,item=d.item!,dst=containers(s,d).dst
  if(!dst||!s.near(h,dst)){failOrder(s,h,'交接点不在身边。');return}
  const key=o.id+':'+o.rev+':'+(o.deliveries+1)
  if(s.w.receipts.includes(key)){failOrder(s,h,'交货回执已存在。');return}
  if(item==='water'){
    if(o.cargo!==1||o.received||o.wanted!==1){failOrder(s,h,'送水记录对不上。');return}
    const why=deliverWater(s,h,dst.id)
    if(why){failOrder(s,h,why);return}
    receipt(s,h,o,key,item,1,'石臼锅')
    return
  }
  const stored=item==='bundle'?h.pack.dry:amount(h.pack.bag,item,s.t)
  const n=Math.min(o.wanted-o.received,o.cargo,stored,room(dst.bag,item,true))
  if(n<=0){failOrder(s,h,stored?'箱子满了。':'没有可以交付的干货。');return}
  const p=fork(h.pack),bag=dst.bag.map(copyStack)
  if(item==='bundle'){
    if(!insert(bag,s.make('bundle',n),true)){failOrder(s,h,'木箱放不下。');return}
    p.dry-=n
  }else{
    for(let j=0;j<n;j++){
      const i=p.bag.findIndex(c=>c?.id===item&&valid(c,s.t)>0)
      const part=takeAt(p.bag,i,1,s.uid(),s.t)
      if(!part||!insert(bag,part,true)){failOrder(s,h,'货物发生变化。');return}
    }
  }
  h.pack=p;h.pack.rev++
  dst.bag=bag;dst.rev++
  receipt(s,h,o,key,item,n,dst.name)
}
function receipt(s:Session,h:Human,o:Order,key:string,item:Item,n:number,destination:string){
  o.deliveries++;o.received+=n;o.cargo-=n
  if(o.request.purpose==='FOOD')o.deliveredFood=(o.deliveredFood||0)+(food[item]||0)*n
  s.w.receipts.push(key)
  if(s.w.receipts.length>128)s.w.receipts.shift()
  s.event('deliver',h.id,key+' '+item+' '+n,true)
  if(item==='bundle')s.observe('wood')
  const full=o.received>=o.wanted
  s.reply(h,'#'+o.id+' '+o.received+' '+(item==='bundle'?'捆':'份')+nameOf(item)+'进了'+destination+'。'+(item==='bundle'&&s.w.fuel===0?'灯还没添。':''))
  retireOrder(s,h,full?'已交付':'部分交付',full?4:0)
}
function stepCargo(s:Session,h:Human,o:Order,j:Job){
  const {src}=containers(s,o.request)
  const item=o.request.item!
  if(!src||!s.near(h,src)||o.request.intent==='raid'&&!s.w.humans.some(p=>p.side==='east'&&!p.dead&&!p.surrendered))return '已经不能取这批东西。'
  const i=src.bag.findIndex(c=>c?.id===item&&!c.wet&&valid(c,s.t)>0)
  if(i<0)return '原来的东西不在了。'
  const reason=transfer(h,src,'box',i,1,s.uid())
  if(!reason&&o.request.intent==='raid'){
    for(const q of s.w.humans)if(q.side==='east'&&!q.surrendered&&standing(q)&&dist(q,h)<=8&&s.sight(q,h)){
      q.fightUntil=s.t+HZ*30
      s.record(q,'witness:'+o.id,'亲眼见到营地来人取走东堤物资',-8)
    }
  }
  return reason
}
export function completeContractWork(s:Session,h:Human,j:Job){
  if(h.action!==j)return
  const o=nowOrder(s,h)
  if(!o||j.order!==o.id){stopJob(s,h);return}
  if(j.kind==='unload'){
    stopJob(s,h);receiveCargo(s,h,o);return
  }
  if(j.kind!=='craft'&&!s.w.locks.some(l=>l.owner===h.id&&l.order===o.id&&l.id===cargoKey(o)&&l.until>s.t)){
    stopJob(s,h);failOrder(s,h,'预留失效，先停工。');return
  }
  const error=j.kind==='carry'?stepCargo(s,h,o,j):finishWork(s,h,j)
  if(j.kind==='carry')stopJob(s,h)
  if(error){failOrder(s,h,error);return}
  if(j.kind==='craft'){
    o.received=1;s.reply(h,'#'+o.id+' '+nameOf(j.item!)+'做好了。');retireOrder(s,h,'制作完毕',4);return
  }
  o.cargo++
  if(o.stops?.length&&--o.stops[0].n===0)o.stops.shift()
  progress(s,h,o);reserveRemainder(s,h,o)
  if(o.stops?.length&&o.stops[0].key!==o.target){
    const n=s.nodes.get(o.stops[0].key)
    const route=n&&path(s,h,n,o.request.route==='low'&&!s.clock.closed)
    if(!n||!route){returnCargo(s,h,o);return}
    o.target=n.key;o.goal=pos(n);o.phase='going'
    planRoute(h,o,route,'去下一处取'+nameOf(o.request.item!))
    return
  }
  nextItem(s,h,o)
}
/** Move in the closed interval (acceptTick, arrivalTick]. Work starts exactly on arrival. */
export function driveOrder(s:Session,h:Human){
  const o=nowOrder(s,h)
  if(!o||!standing(h)||h.action||o.at===s.t)return
  const d=o.request,a=d.intent
  if(d.purpose==='KEEP'){
    if(s.t>=o.due)return
    const unit=P.fuelSec*HZ,remaining=o.due-s.t
    const stock=s.available('camp:bundle',h.id,amount(s.camp.bag,'bundle'))
    const goal=Math.ceil((s.clock.season.night*HZ-s.w.fuel)/unit)
    // A keeper with a real axe may fetch fuel only if the entire return trip fits.
    if(o.fuelSource){
      const n=s.nodes.get(o.fuelSource)
      const back=n&&s.land.highPath(n,lamp)
      const spare=back?o.watchFrom!-s.t-Math.ceil(s.land.pathLength(n!,back)*HZ/WALK)-HZ:0
      if(n&&n.count&&h.pack.dry+stock<goal&&spare>=gatherSeconds(h,'brush')*HZ&&!s.w.fuel&&!s.clock.rain){
        if(!s.near(h,n)&&h.mindState.path.length&&follow(s,h,h.mindState.path,WALK)==='walking')return
        if(s.near(h,n)&&!startHarvest(s,h,n))return
      }
      o.fuelSource=undefined
      h.mindState=still(s.t)
    }
    if(!s.near(h,lamp)){
      if(!h.mindState.path.length)planAt(s,h,lamp,'watch','返回风箱灯')
      if(h.mindState.path.length)follow(s,h,h.mindState.path,WALK)
      return
    }
    o.phase='hold';h.mindState.label='照看灯火'
    if(!s.w.fuel&&s.t<o.watchFrom!&&!s.clock.rain&&stock+h.pack.dry<goal&&s.t>=(o.wake??0)){
      o.wake=s.t+HZ
      const incoming=s.w.orders.filter(q=>q.request.intent==='gather'&&q.request.item==='bundle'&&q.eta<=o.watchFrom!)
        .reduce((n,q)=>n+q.wanted-q.received,0)
      const need=goal-stock-h.pack.dry-incoming
      if(need>0){
        const quote=estimate(s,h,{who:h.name,raw:'备灯柴',intent:'gather',item:'bundle',n:need,deadline:'dusk',route:'safe'})
        if(quote.n&&quote.end+2*HZ<=o.watchFrom!&&swapGear(h,'hatchet')){
          o.fuelSource=quote.key;h.mindState={mode:'seek',path:quote.route,next:0,score:50,label:'补齐守灯柴'}
          s.reply(h,'我去备柴，入夜前带回灯边。');return
        }
        if(!o.blocked){o.blocked='还差 '+need+' 捆干柴';s.reply(h,o.blocked+'，请安排送柴。')}
      }
    }
    const time=remaining<=Math.ceil(s.clock.season.night/P.fuelSec)*unit||s.t>=o.watchFrom!
    const need=Math.ceil((remaining-s.w.fuel)/unit)
    if(time&&need>0&&s.w.fuel<=unit){
      if(stock||h.pack.dry){
        const why=feed(s,h,stock?'box':'self',need)
        if(!why)o.blocked=undefined
      }else if(o.blocked!=='缺干柴'){o.blocked='缺干柴';s.reply(h,'灯边缺干柴，快送到营箱！')}
    }
    return
  }
  if(a==='raid'&&!s.w.humans.some(p=>p.side==='east'&&!p.dead&&!p.surrendered)){failOrder(s,h,'对方已停止抵抗。');return}
  if(o.phase==='avoiding'){
    if(h.hp<=P.retreat||s.t<o.last+HZ*2){
      if(h.mindState.path.length)follow(s,h,h.mindState.path,WALK)
      return
    }
    const route=s.land.highPath(h,o.goal)
    if(!route||o.retry++>0){failOrder(s,h,'绕路仍不安全。');return}
    o.phase=o.saved??'going';planRoute(h,o,route,'继续上路')
    if(['gather','move','raid'].includes(a))reserveRemainder(s,h,o)
  }
  if((h.hp<=P.retreat||h.hit===s.t||s.clock.closed&&d.route==='low')&&a!=='rescue'&&a!=='return'){
    if(o.retry>0){failOrder(s,h,'危险没有解除。');return}
    o.saved=o.phase==='returning'||o.phase==='unloading'?'returning':'going'
    o.phase='avoiding';o.last=s.t;d.route='safe';s.release(h,o.id)
    planAt(s,h,h.home,'escape','避险')
    s.reply(h,'我先避一避，再走高路。');return
  }
  if(a==='rescue'){
    const p=s.byId.get(o.target)
    if(!p||p.dead||p.down===null){failOrder(s,h,'不再需要施救。');return}
    if(s.near(h,p)){
      const e=beginAid(s,h,p,false,o.id);if(e)failOrder(s,h,e)
      return
    }
  }
  if(a==='follow'&&d.goal==='keeper'){
    if(dist(h,s.player)<=2){h.mindState.label='跟随老汀';return}
    if(!h.mindState.path.length||s.t%10===0){
      const v=s.land.highPath(h,s.player)
      if(!v){failOrder(s,h,'跟丢了。');return}
      h.mindState.path=v
    }
  }
  if(o.phase==='hold'){
    if(s.t>=o.due){o.received=1;s.reply(h,'换班了。');retireOrder(s,h,'守到天亮',4)}
    return
  }
  const moved=follow(s,h,h.mindState.path,WALK)
  if(moved==='stuck'){
    if(o.retry++<1){const v=s.land.highPath(h,o.goal);if(v){planRoute(h,o,v,'绕行');return}}
    failOrder(s,h,'路被截断了。');return
  }
  progress(s,h,o)
  if(a==='rescue'){
    const p=s.byId.get(o.target)!
    if(s.near(h,p)){const e=beginAid(s,h,p,false,o.id);if(e)failOrder(s,h,e)}
    return
  }
  if(moved!=='arrived')return
  if(a==='follow'&&d.goal==='keeper')return
  if(a==='guard'){o.phase='hold';h.mindState.label='驻守';return}
  if(a==='return'||a==='follow'){o.received=1;retireOrder(s,h,'已到达',4);s.reply(h,'到地方了。');return}
  if(o.phase==='returning'||o.phase==='unloading'){
    o.phase='unloading';h.mindState.label='正在卸货'
    h.action={kind:'unload',start:s.t,end:s.t+P.unload*HZ,p:pos(h),target:'camp',before:h.pack.rev,order:o.id}
    return
  }
  if(isMaker(d)){
    if(o.phase==='going'&&d.goal==='pier'&&isKey(C.recipes,d.item)){
      s.release(h,o.id)
      const why=beginCraft(s,h,d.item,o.id,pier)
      if(why){failOrder(s,h,why);return}
      o.phase='working';h.mindState=still(o.eta,'搭建'+nameOf(d.item))
      return
    }
    failOrder(s,h,'工序被打断，没有扣材料。');return
  }
  nextItem(s,h,o)
}
export function maintain(s:Session){
  const w=s.w
  for(const o of [...w.orders]){
    const h=s.byId.get(o.actor)
    if(!h||h.dead)continue
    if(s.t>=o.due){
      if(o.request.purpose==='KEEP'){
        const ok=o.brokenAt===undefined
        o.received=ok?1:0
        const report=ok?'守到天明，灯火未断。':'守灯中断于 '+mmss((o.brokenAt!%DAY)/HZ)
        s.reply(h,report);retireOrder(s,h,report,ok?4:0)
      }else if(o.request.intent==='guard'&&o.phase==='hold'||o.request.intent==='follow'&&o.request.goal==='keeper'){
        o.received=1;retireOrder(s,h,'完成值守',4)
      }else failOrder(s,h,'时限已到，实收 '+o.received+'。')
      continue
    }
    if(h.action?.order===o.id)progress(s,h,o)
  }
  for(const l of w.locks){
    const h=s.byId.get(l.owner)
    if(!h||!standing(h))continue
    if(!l.order&&h.action)l.changed=s.t
    if(s.t-l.renewed>=P.renew*HZ&&l.changed>l.renewed){
      l.renewed=s.t;l.until=s.t+P.reserve*HZ
    }
  }
  if(w.locks.length)w.locks=w.locks.filter(l=>l.until>s.t)
  if(w.offers.length)w.offers=w.offers.filter(q=>q.until>s.t)
  if(w.bait.length)w.bait=w.bait.filter(a=>a.until>s.t)
  if(s.queues.length){
    for(const q of s.queues)if(q.when<=s.t){
      const h=s.byId.get(q.speaker);if(h)s.reply(h,q.text)
    }
    s.queues=s.queues.filter(q=>q.when>s.t)
  }
}
