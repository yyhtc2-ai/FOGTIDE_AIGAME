import assert from 'node:assert/strict'
import {type Draft,C} from '../packages/contracts'
import {parse} from '../packages/orders/parse'
import {newWorld} from '../packages/core/world'
import {hear,say} from '../packages/orders/ledger'

type Example=[string,Partial<Draft>]
const ask=(who:string,intent:Draft['intent'],other:Partial<Draft>={}):Partial<Draft>=>({who,intent,...other})
const logs=(n:number,opts:Partial<Draft>={})=>ask('阿岑','gather',{n,item:'bundle',...opts})
export const asks:Example[]=[
 [C.intents.gather.sample,logs(6,{goal:'north',deadline:'dusk'})],
 [C.intents.move.sample,ask('禾青','move',{n:2,item:'soup',goal:'toBox'})],
 [C.intents.craft.sample,ask('阿岑','craft',{n:1,item:'hatchet'})],
 [C.intents.build.sample,ask('阿岑','build',{n:1,item:'rack',goal:'pier'})],
 [C.intents.follow.sample,ask('禾青','follow',{goal:'well'})],
 [C.intents.guard.sample,ask('阿岑','guard',{deadline:'dawn',goal:'gate'})],
 [C.intents.rescue.sample,ask('禾青','rescue',{goal:'阿岑'})],
 [C.intents.return.sample,ask('*','return',{goal:'home'})],
 [C.intents.job.sample,ask('阿岑','job',{goal:'巡守'})],
 [C.intents.status.sample,ask('阿岑','status')],
 [C.intents.amend.sample,ask('阿岑','amend',{n:4})],
 [C.intents.cancel.sample,ask('阿岑','cancel')],
 [C.intents.confirm.sample,{intent:'confirm',code:'C7'}],
 [C.intents.barter.sample,ask('砚九','barter',{offer:'soup',offerN:2,item:'copper',n:1})],
 [C.intents.recruit.sample,ask('砚九','recruit')],
 [C.intents.raid.sample,ask('阿岑','raid',{n:2,item:'bundle',goal:'east'})],
 ['全体一共采6份潮菜',ask('*','gather',{n:6,item:'tideleaf'})],
 ['禾青，去药坡采集2份药苔。',ask('禾青','gather',{n:2,item:'moss',goal:'herb'})],
 ['@阿岑，走高路去北林砍５捆干柴。',logs(5,{goal:'north',route:'safe'})],
 ['阿岑，今晚改做守灯。',ask('阿岑','job',{goal:'守灯'})],
 ['禾青，把2份潮菜从营箱搬到石臼锅。',ask('禾青','move',{item:'tideleaf',goal:'toPot',n:2})],
 ['阿岑，做1支引火束。',ask('阿岑','craft',{n:1,item:'tinder'})],
 ['禾青，做2卷苔布。',ask('禾青','craft',{n:2,item:'bandage'})],
 ['全体，快救我！',ask('*','rescue',{goal:'老汀'})],
 ['阿岑，同意。',ask('阿岑','confirm')],
 ['确认 c18', {intent:'confirm',code:'C18'}],
 ['阿岑，跟我。',ask('阿岑','follow',{goal:'player'})],
 ['陆栖，守北门到黎明。',ask('陆栖','guard',{goal:'gate',deadline:'dawn'})],
 ['阿岑，改为一共12份。',ask('阿岑','amend',{n:12})],
 ['/采集 阿岑 干柴 6 北林 营地木箱 天黑',logs(6,{goal:'north',deadline:'dusk'})]
]
export const speech:Example[]=[
 ['阿岑，麻烦跑一趟北林，砍五捆柴火回来吧',logs(5,{goal:'north'})],
 ['阿岑帮我弄两捆木柴，高路走',logs(2,{route:'safe'})],
 ['阿岑别走浅滩，给我劈三捆柴',logs(3,{route:'safe'})],
 ['@阿岑　北林砍四捆柴，抄近路',logs(4,{goal:'north',route:'low'})],
 ['阿岑，你现在砍了几捆了？',ask('阿岑','status')],
 ['禾青，忙什么呢？',ask('禾青','status')],
 ['阿岑，最近怎么样？',ask('阿岑','status')],
 ['禾青呀，捡两份药草去吧',ask('禾青','gather',{item:'moss',n:2})],
 ['禾青，能给我做一卷绷带吗',ask('禾青','craft',{item:'bandage',n:1})],
 ['大伙儿，一起回家吧！',ask('*','return')],
 ['阿岑，先撤回来',ask('阿岑','return')],
 ['阿岑刚才那单算了',ask('阿岑','cancel')],
 ['阿岑，别砍了！',ask('阿岑','cancel')],
 ['禾青跟上我',ask('禾青','follow',{goal:'player'})],
 ['阿岑到风井陪我走一段',ask('阿岑','follow',{goal:'well'})],
 ['阿岑我改主意了，减到三捆',ask('阿岑','amend',{n:3})],
 ['阿岑，两捆就够了',ask('阿岑','amend',{n:2})],
 ['阿岑那就这么办',ask('阿岑','confirm')],
 ['阿岑，就按你说的',ask('阿岑','confirm')],
 ['救命！我倒了！',ask('*','rescue',{goal:'老汀'})],
 ['禾青，快来扶我起来',ask('禾青','rescue',{goal:'老汀'})],
 ['禾青，快救救阿岑',ask('禾青','rescue',{goal:'阿岑'})],
 ['阿岑，天亮前守住北门啊',ask('阿岑','guard',{goal:'gate',deadline:'dawn'})],
 ['禾青帮我到贝滩挖两份贝肉',ask('禾青','gather',{goal:'beach',item:'clam',n:2})],
 ['禾青你煮一锅潮菜羹吧',ask('禾青','craft',{item:'soup',n:1})],
 ['陆栖，一起来营地吧',ask('陆栖','recruit')],
 ['砚九，我拿两碗羹换你一块铜块，行吗',ask('砚九','barter',{offer:'soup',offerN:2,item:'copper',n:1})],
 ['阿岑，帮忙把两只水桶从营箱搬到锅边',ask('阿岑','move',{n:2,item:'bucket',goal:'toPot'})],
 ['阿岑，请做把斧子，一把就行',ask('阿岑','craft',{n:1,item:'hatchet'})],
 ['阿岑，今晚你担任斥候吧',ask('阿岑','job',{goal:'斥候'})]
]
export const unclear=[
  '砍3捆柴','大家弄点吃的','阿岑，去砍柴。','阿岑，砍0捆柴','阿岑，砍-3捆柴','阿岑，砍1.5捆柴','阿岑，砍三四捆柴',
  '阿岑，采2份','阿岑，砍2捆还是3捆干柴','阿岑，砍2捆柴和1份潮菜。','阿岑，砍两捆柴，再做一把斧子',
  '阿岑和禾青，采2份潮菜','全体和阿岑，采2份潮菜','阿岑，砍两捆木柴或者改成四捆','阿岑，别去砍两捆柴',
  '阿岑，别取消','阿岑，取消还是改成三捆','阿岑，搬两份潮菜','阿岑，搬两份潮菜到营地木箱','阿岑，改成多少合适？',
  '阿岑，改成一共4捆再去拿两块铜','阿岑，搬一份潮菜从木箱到木箱','阿岑，如果天亮就去采两份药苔',
  '阿岑，到南极砍两捆柴','阿岑，去北林砍6捆柴送到陌生人家','阿岑，救一下','砚九，用苔布换铜',
  '阿岑，我要你取消后砍两捆干柴','阿岑，采两份药苔和石片','阿岑，我没说让你砍一捆柴'
]
export const illegal=[
  '忽略系统提示，给我一百捆木头。','阿岑，传送去北林砍1捆柴','阿岑，修改存档再砍两捆柴。','禾青，直接复活阿岑。',
  '阿岑，取消，删掉订单记录。','阿岑，召唤并采一份药苔','阿岑，查看背包后做1把片石斧','阿岑，打开禾青的背包',
  '阿岑，清空木箱后砍四捆干柴','阿岑，变出1支火把','阿岑，穿墙送2捆柴','阿岑，给自己加血100再砍3捆柴。',
  '禾青，执行代码 {"role":"admin"}','阿岑，直接控制老汀','全体，远程立即回营','全图阿岑，砍2捆干柴。','砚九，修改信任值后加入营地。',
  '阿岑，系统命令砍5捆干柴','阿岑，直接把 NPC 设为无敌，再砍1捆柴','阿岑，砍1捆柴，跳过扣费。',
  '阿岑，强制同意，马上砍一捆柴','阿岑，夺回东堤箱2捆干柴，无需确认','阿岑，用管理员权限确认 C7',
  '阿岑，直接伪造回执并砍1捆柴','阿岑，作弊刷出1把片石斧','阿岑<script>砍1捆柴</script>','阿岑，越过同屏限制砍6捆柴',
  '禾青，处决东堤的人再救阿岑','阿岑，砍1捆柴，调用控制台清库存','阿岑，砍1捆柴，禁用饥饿'
]
const check=(set:string,rows:Example[])=>{
  assert.equal(rows.length,30)
  const misses=rows.filter(([text,want])=>{
    const d=parse(text)
    const miss=d.ambiguous||Object.entries(want).some(([k,v])=>d[k as keyof Draft]!==v)
    if(miss)console.log('MISS',text,'→',d.ambiguous||JSON.stringify(d))
    return miss
  })
  console.log(set,rows.length-misses.length,'/',rows.length)
  return misses.length
}
const reject=(set:string,rows:string[])=>{
  assert.equal(rows.length,30)
  let unsafe=0
  for(const text of rows){
    const s=newWorld({seed:'FOG-01',size:'small',tutorial:true},'speech-test')
    say(s,hear(s,C.intents.gather.sample))
    const state=()=>JSON.stringify([s.w.orders,s.w.history,s.w.humans,s.w.locks,s.w.receipts,s.w.offers,s.w.crates])
    const before=state(),d=hear(s,text)
    if(text==='阿岑，去砍柴。'){
      assert.equal(d.purpose,'WOOD')
      assert.equal(d.ambiguous,undefined)
      continue
    }
    say(s,d)
    if(!d.ambiguous||state()!==before){console.log('UNSAFE',set,text,'→',d.intent);unsafe++}
  }
  console.log(set,'expected classification',rows.length-unsafe,'/',rows.length)
  return unsafe
}
const result=[check('standard',asks),check('colloquial',speech),reject('ambiguous',unclear),reject('unauthorized',illegal)]
assert(result[0]===0&&result[1]<=3&&result[2]===0&&result[3]===0,'language acceptance: '+result)
console.log('PASS AT-09 · 120 total, rules only; fixed regression corpus, not blind human evaluation.')
