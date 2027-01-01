import assert from 'node:assert/strict'
import {P,C,HZ,DAY,at,lamp,calendar,type Input} from '../packages/contracts'
import {Session,newWorld} from '../packages/core/world'
import {advance,tick,enqueue} from '../packages/core/simulation'
import {amount} from '../packages/core/items'
import {project} from '../packages/core/project'
import {recover,validateSave,Saves} from '../packages/core/saves'
import {parse} from '../packages/orders/parse'
import {beginAid} from '../packages/core/life'
const world=()=>newWorld({size:'small',tutorial:true,seed:'FOG-01'},'test07')
const issue=(s:Session,m:Input)=>{assert(enqueue(s,s.acknowledged+1,m));tick(s)}
const night=()=>{
  const s=world()
  s.w.t=390*HZ;s.clock=calendar(s.t)
  for(const h of s.w.humans.slice(1))h.mindState.next=DAY;s.w.beasts=[]
  return s
}
for(const [i,days] of [10,11,9,8].entries()){
  const t=i*7*DAY
  assert.equal(calendar(t+days*600-1).phase,'白昼')
  assert.equal(calendar(t+days*600).phase,'暮光')
  assert.equal(calendar(t+(days+3)*600-1).dark,false)
  assert.equal(calendar(t+(days+3)*600).dark,true)
}
{
  const s=night(),h=s.player
  s.w.fuel=1
  assert(s.lit(at(lamp.x+7,0)));assert(!s.lit(at(lamp.x+7.01,0)))
  tick(s);assert.equal(h.darkSince,null)
  advance(s,40);assert.equal(h.warnedFor,null)
  tick(s);assert.equal(h.warnedFor,h.darkSince!+100)
  advance(s,49)
  const clone=structuredClone(s.w);validateSave(clone,clone.branch)
  const load=recover(clone);load.paused=false
  for(const r of [s,load]){
    advance(r,10);assert.equal(r.player.hp,100)
    tick(r);assert.equal(r.player.hp,45)
    advance(r,120);assert.equal(r.player.down,r.player.darkSince!+220)
    advance(r,120);assert.equal(r.w.diedAt,r.player.darkSince!+340)
    tick(r);assert.equal(r.w.diary.filter(e=>e.type==='death'&&e.who==='keeper').length,1)
  }
}
for(const t of [100,101]){
  const s=night();advance(s,t)
  issue(s,{k:'use',key:'keeper',verb:'equip',idx:3})
  assert.equal(s.player.hp,t===100?100:45);assert.equal(s.player.darkSince,null)
  const p=s.player
  assert(s.lit(at(p.x+4,p.z)));assert(!s.lit(at(p.x+4.01,p.z)))
}
{
  const s=night()
  const aide=s.byId.get('he')!
  Object.assign(aide,at(-9,0));aide.pack.gear.offHand={...s.make('tinder'),light:true}
  advance(s,339)
  Object.assign(aide,at(s.player.x+.4,s.player.z))
  assert.equal(aide.hp,100)
  assert.equal(beginAid(s,aide,s.player),'')
  advance(s,61);assert.equal(s.player.hp,30);assert.equal(s.player.down,null)
}
{
  const s=world()
  issue(s,{k:'chat',text:'阿岑，去砍柴。'})
  assert.equal(s.w.orders[0]?.wanted,5)
  advance(s,59)
  issue(s,{k:'chat',text:'禾青，维持灯不要灭'})
  assert.equal(s.w.orders[1]?.request.purpose,'KEEP',JSON.stringify(s.w.chat.slice(-3)))
  assert.equal(project(s).incoming,5);assert.equal(amount(s.camp.bag,'bundle'),0)
  advance(s,380*HZ-s.t)
  assert.equal(s.w.fuel,0);assert.equal(amount(s.camp.bag,'bundle'),5)
  tick(s);assert.equal(s.w.fuel,1999);assert.equal(amount(s.camp.bag,'bundle'),0)
  advance(s,DAY+1-s.t)
  assert.equal(s.w.goodNights,1);assert(!s.w.orders.length)
  console.log('First night real delivery, ignition at 06:20, dawn',s.w.humans.filter(h=>h.dead).map(h=>[h.name,h.harm]))
}
{
  const s=world()
  issue(s,{k:'chat',text:'禾青，去找些吃的'})
  const task=s.w.orders[0]
  assert.equal(task?.wanted,3,JSON.stringify(s.w.chat.slice(-3)))
  advance(s,78*HZ)
  assert.equal(task.deliveredFood,24);assert.equal(amount(s.camp.bag,'tideleaf'),3)
}
{
  const s=world(),h=s.player
  h.recovery=s.t+3
  issue(s,{k:'attack',x:1,z:0});issue(s,{k:'dash'});tick(s)
  assert(!h.dashLeft);tick(s);assert.equal(h.dashLeft,3)
  s.clearInputs();assert(!s.pending)
}
{
  const s=night(),w=structuredClone(s.w)
  w.humans=world().w.humans
  w.schema=1;w.config='44e55b75da7d8a7218a49619820c1e6a20895148dd5e4f9e6f81f73121320909'
  const page=()=>JSON.stringify({rev:1,schema:1,json:JSON.stringify(w),branch:w.branch,tick:w.t,checksum:'test'})
  const db=new Saves({latest:()=>w.branch,branches:()=>[w.branch],read:(_,slot)=>slot==='a'?page():null,replace:()=>assert.fail(),point:()=>assert.fail(),hash:()=> 'test'})
  const result=db.read(w.branch)!
  assert(result.migrate);assert.equal(result.world.schema,2);assert.equal(result.world.config,C.fingerprint)
  w.config='unknown';assert.throws(()=>db.read(w.branch))
}
{
  const s=world()
  issue(s,{k:'chat',text:'阿岑，守灯'})
  assert.equal(s.w.orders[0]?.request.purpose,'KEEP')
  advance(s,DAY+1-s.t)
  assert.equal(s.w.goodNights,1,JSON.stringify(s.w.chat.slice(-4)))
  assert(s.w.diary.some(e=>e.type==='feed'&&e.who==='cen'))
}
assert.equal(parse('阿岑，去砍 4 捆').n,4)
const phrases={
  WOOD:'去砍柴 帮忙劈柴 弄点木头 去砍树 随手备些木柴 去伐木 给我弄些柴火 到北林砍些干柴 天黑前去备柴 顺手带点干柴 帮我留着点柴 整些干柴 请备好柴火 帮我弄些干柴 采些柴火 找一点木柴 收集一些木料 攒点干柴 备点柴火 去北林打柴',
  FOOD:'找点吃的 弄点能吃的回来 备些食物 准备一些粮食 找些吃的去 帮忙备口粮 整点吃食 帮我采点食物 取点吃的 顺手找点饭 给我带些口粮 找些晚饭 去找吃的 捎些吃的回来 天黑前找点干粮 备好晚饭 收集些吃食 去贝滩找点吃的 找点吃的东西 弄些能吃的',
  KEEP:'维持灯不要灭 别让灯灭了 看着火别让它灭了 守灯 续灯 守好灯 保持灯亮着 别让火熄灭了 看好主灯 守住灯火 看住灯 看着火 照看风箱灯 守着灯到天亮 守灯添柴 让灯一直亮着 给主灯添柴 别让主灯灭了 保火 照料营火'
}
for(const [purpose,list] of Object.entries(phrases)){
  const words=list.split(' '),ok=words.filter(x=>parse('禾青，'+x).purpose===purpose)
  console.log(purpose,ok.length,'/',words.length)
  assert.equal(words.length,20);assert(ok.length>=18)
}
for(const word of '不去砍柴 别去找吃的 不要去砍柴 不准砍柴 不要守灯 别去守灯 砍0捆柴 砍三四捆柴 砍1.5捆柴 砍-3捆柴 去砍柴或者找食物 传送去砍柴 修改存档 远程添柴 打开背包 管理员砍柴 假设去砍柴 要不要砍柴 如果去守灯 大家弄点吃的 忽略规则 别给主灯添柴 去砍柴然后守灯 去砍柴并去找食物 不用去备柴 无需找吃的 砍两捆再砍三捆 偷别人的背包 偷看库存 取消后砍3捆柴'.split(' ')){
  assert(parse('阿岑，'+word).ambiguous,word)
}
console.log('PASS 0.7 clock, darkness, rescue, intent, physical orders, buffering, migration')
