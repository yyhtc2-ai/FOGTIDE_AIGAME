import assert from 'node:assert/strict'
import {LocalLanguage} from '../apps/desktop/language'
import {newWorld,type Session} from '../packages/core/world'
import {say,hear} from '../packages/orders/ledger'
import {Interpreter,topics,canRephrase,rephrase,type Topic,type Engine} from '../packages/orders/interpret'
import {asks,speech,unclear,illegal} from './speech'

const glossary:Record<Topic,string[]>={
 wood:['去北林备五捆柴火','替咱们带四捆木柴吧','帮灯炉筹两捆木料','入夜前备六捆干柴','给营地备三捆木柴'],
 leaves:['请带来两份潮菜','请备四份潮菜','帮大伙摘六份潮菜','给锅边备两份潮菜','劳驾带来三份潮菜'],
 herbs:['请带来两份药苔','请备四份药苔','备六份药草','为伤员备两份药苔','药坡带来三份药苔吧'],
 follow:['路上与我同行吧','随我一道走','来我身边，一道出发','和我结伴同行吧','出发啦，随我来'],
 return:['请回到盐脊去','返回老营吧','返程去营地','这就往营地走吧','先返回营地吧'],
 guard:['帮忙护着咱们的营地','看好这里的营火','营地今夜交给你保护','护住营地','替我看着营地'],
 status:['活干得如何了','今天手上的活干完了吗','手里的差事顺利吗','说说你办的事吧','今天手头的活还顺利吗'],
 food:['肚子饿吗','饭吃过了吗','晚饭吃啥好','你还有胃口吃东西吗','今天吃饱了吗'],
 weather:['几时涨潮','现在什么时候入夜','潮水几点涌上来','夜雾何时降下来','浅滩何时会被淹'],
 place:['盐洞在哪儿啊','副灯要往哪边走','盐洞该往何处走','哪条路通往盐洞','能指一下副灯的方向吗'],
 memory:['你还记得咱俩的往事吗','之前的事情还记得吗','我们之间曾经发生过啥','回想咱们过去的经历','讲讲咱俩的回忆吧'],
 identity:['介绍一下自己吧','你是谁呀','你做哪一行','平时干啥活的','你是何人'],
 unsure:['窗外是蓝色的','石头和云的区别','来一首诗','我看见了两只飞鸟','谁发明了陶碗']
}
const sample=()=>newWorld({size:'medium',seed:'FOG-01',tutorial:true},'language-test')
const after=()=>new Promise<void>(res=>setImmediate(res))
const facts=(s:Session)=>JSON.stringify([s.w.humans,s.w.orders,s.w.locks,s.w.nodes,s.w.crates,s.w.offers,s.w.history,s.w.receipts])
const word='阿岑，去北林备五捆柴火'
async function scenarios(){
  let t=0
  const s=sample()
  const entries:{signal:AbortSignal;reply:(t:Topic)=>void}[]=[]
  const engine:Engine={language:'2B',state:'ready',infer:(text,signal)=>new Promise(reply=>entries.push({signal,reply}))}
  const it=new Interpreter(engine,()=>t)
  s.onPhrase=d=>it.submit(s,d)
  const send=(m=word)=>say(s,hear(s,m))
  const reply=async(k:Topic)=>{entries.at(-1)!.reply(k);await after();it.poll(s)}
  const state=facts(s)
  for(const line of [...unclear.filter(x=>x!=='阿岑，去砍柴。'),'阿岑，不要去砍柴。',...illegal])send(line)
  assert.equal(facts(s),state);assert(!entries.length)
  const h=s.w.humans[1]
  send();assert(it.view(s).busy)
  await reply('wood')
  const text=it.view(s).draft!
  assert.match(text,/5捆干柴/);assert.equal(facts(s),state)
  send();send('阿岑，你是谁呀');assert(entries.at(-2)!.signal.aborted)
  h.x=50;it.poll(s);assert(entries.at(-1)!.signal.aborted)
  const calls=entries.length
  send();assert.equal(entries.length,calls)
  h.x=0;await reply('identity')
  assert(!it.view(s).draft&&s.w.chat.at(-1)?.kind!=='npc')
  send();t=2500;await reply('wood')
  assert(!it.view(s).busy&&!it.view(s).draft)
  send();s.paused=true;it.poll(s);s.paused=false;await reply('wood')
  assert(!it.view(s).draft)
  send();it.poll(sample());await reply('wood');assert(!it.view(s).draft)
  send();await reply('confirm' as Topic);assert(!it.view(s).draft)
  send('阿岑，肚子饿吗');await reply('food')
  assert.equal(s.w.chat.at(-1)?.kind,'npc')
  assert.equal(facts(s),state)
  send(text);assert.equal(s.w.orders.length,1)
  assert.equal(s.w.orders.at(-1)?.wanted,5)
  console.log('PASS opt-in labels are inert until sent, cancel on new turn, offscreen, timeout, pause, reload, invalid label. Safety cases reached model: 0/60.')
}
const quantile=(arr:number[],n:number)=>[...arr].sort((a,b)=>a-b)[Math.max(0,Math.ceil(arr.length*n)-1)]
async function compare(){
  await scenarios()
  const key=process.env.FOG_TEST_LM
  if(key!=='2B'&&key!=='4B')return
  const loc=new LocalLanguage(key)
  const started=performance.now()
  try{
    if(!await loc.start())throw Error('verified local server unavailable')
    console.log(key,'ready in',Math.round(performance.now()-started),'ms')
    const s=sample(),it=new Interpreter(loc)
    s.onPhrase=d=>it.submit(s,d)
    // Re-evaluate the entire shared corpus under this mode, including the safety gate.
    for(const [word,want] of [...asks,...speech]){
      const d=hear(s,word)
      assert(!d.ambiguous&&Object.entries(want).every(([k,v])=>d[k as keyof typeof d]===v))
      assert(!it.submit(s,d))
    }
    const state=facts(s)
    for(const text of [...unclear.filter(x=>x!=='阿岑，去砍柴。'),'阿岑，不要去砍柴。',...illegal])say(s,hear(s,text))
    assert.equal(facts(s),state);assert.equal(loc.stats.requests,0)
    console.log(key,'120 regression rows handled by rules as designed; zero model calls')
    const times:number[]=[]
    let correct=0,candidates=0,badSuggestion=0,unknown=0,routed=0
    for(const topic of topics){
      for(const line of glossary[topic]){
        const t=performance.now()
        const label=await loc.infer(line,new AbortController().signal).catch(()=>'unsure' as Topic)
        times.push(Math.round(performance.now()-t))
        const d=hear(s,'阿岑，'+line)
        const suggest=rephrase(d,label)
        if(canRephrase(d))routed++
        if(label===topic)correct++;else{
          if(suggest)badSuggestion++
          console.log('MISMATCH',line,topic,'=>',label,suggest||'-')
        }
        if(suggest)candidates++
        if(label==='unsure')unknown++
      }
    }
    console.log(key,'65 label-only probes including bypassed inputs',JSON.stringify({correct,candidates,routed,badSuggestion,unknown,median:quantile(times,.5),p95:quantile(times,.95),max:Math.max(...times),...loc.stats}))
    const testQueue=await Promise.allSettled(Array.from({length:5},()=>loc.infer('你是谁',new AbortController().signal)))
    console.log('queue 5',testQueue.map(p=>p.status),JSON.stringify(loc.stats))
    assert.equal(testQueue[4].status,'rejected')
    assert(loc.stats.peak<=4)
    if(correct<58||badSuggestion||loc.stats.failures)process.exitCode=1
  }finally{
    loc.stop()
  }
}
compare().catch(err=>{console.error(err);process.exitCode=1})
