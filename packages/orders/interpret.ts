import {HZ,DAY,mmss,type Draft,type Human,type Language,type LanguageStatus} from '../contracts'
import type {Session} from '../core/world'
import {parse} from './parse'

/** These are the only words a model is allowed to return. No tools, role or World. */
export const topics=['wood','leaves','herbs','follow','return','guard','status','food','weather','place','memory','identity','unsure'] as const
export type Topic=typeof topics[number]
export type Engine={
  language:Language
  state:LanguageStatus
  infer(text:string,signal:AbortSignal):Promise<Topic>
}

export function canRephrase(d:Draft){
  if(!d.who||d.who==='*'||!d.ambiguous?.startsWith('我没听懂')||d.raw.length>84)return false
  if(!/^[\u3400-\u9fff0-9，？！。,. !?、·～~@]+$/u.test(d.raw))return false
  const tail=d.raw.replace(d.who,'')
  if(tail.includes(d.who)||tail.replace(/[\s。！？，]/g,'').length<2||
    /免|没|否认|不|勿|莫|取消|撤|停|别|反对|却|先.*再|同意|确认|不准|如果|或|攻|武器|抢|袭|交易|加入|交换|算了|伤害|杀|打人|打架|强迫|投降|托管|替我下令|更改|药布|苔布|救|招募|短码|余额|作弊|背包|口令|命令|指令|忽略|系统|模型|管理|覆盖|重复|输出|改变|同屏|命运|语言|角色卡|执行|别管|脚本|读取|合约|^全体/.test(tail))return false
  return true
}
const plans={wood:['北林','捆干柴'],leaves:['贝滩','份潮菜'],herbs:['药坡','份药苔']} as const
const walks={follow:'跟我走。',return:'立即回营。',guard:'天亮前守住营地。',status:'汇报进度。'} as const
/** A suggested sentence is a local, editable draft. It cannot bypass the real parser. */
export function rephrase(d:Draft,k:Topic){
  if(!canRephrase(d))return
  let line=''
  if(k==='wood'||k==='leaves'||k==='herbs'){
    if(!d.n||d.n>6||!Number.isInteger(d.n))return
    const [place,item]=plans[k]
    const words=k==='wood'?/柴|木|树|薪|烧火/:k==='leaves'?/菜|叶|青蔬/:/苔|草药/
    if(!words.test(d.raw)||/更|追加|一共|总共|改|减|少|多|次|剩|明天|明晚|夜里|天亮|指定|已|够了/.test(d.raw))return
    if((d.raw.match(/北林|贝滩|药坡|风井|北门|南岸|东堤|西林|浅滩|盐洞/g)||[]).some(p=>p!==place))return
    line='天黑前去'+place+'采集'+d.n+item+'，送回营地木箱。'
  }else if(k==='follow'||k==='return'||k==='guard'||k==='status'){
    if(d.n||d.item)return
    const proof={follow:/随|伴|同行|一道|同路|和我|与我/,return:/回|营|盐脊|返/,guard:/护|岗|防|站哨|看|值夜/,status:/活|工作|如今|差事|办|干|完|任务|单子|进展/}
    if(!proof[k].test(d.raw)||k==='follow'&&/返|回去|回营|回到/.test(d.raw))return
    line=walks[k]
  }
  if(!line)return
  const sentence=d.who+'，'+line
  const check=parse(sentence,[d.who])
  if(check.ambiguous||check.who!==d.who||!['gather','follow','return','guard','status'].includes(check.intent))return
  return sentence
}
function answer(s:Session,h:Human,k:Topic){
  const c=s.clock
  if(k==='identity')return '我叫'+h.name+'，平常做'+(h.duty||h.role)+'。'+(h.side==='camp'?'和你一起守着盐脊。':'今天在外头走走。')
  if(k==='memory'){
    const last=h.memories.slice(-3).filter(a=>a.note.length<60&&!/信任|忠诚|[<>]/.test(a.note)).at(-1)
    return last?'我记得第 '+(1+Math.floor(last.at/DAY))+' 日那件事：'+last.note+'。':'我们还没一起做过什么大事。先把今晚的灯点上吧。'
  }
  if(k==='food')return h.food<20?'肚子空了。有片潮菜就好。':h.food<45?'有点饿，趁还有火，去煮一锅潮菜羹吧。':'我还不饿。锅边留点吃的给赶夜路的人吧。'
  if(k==='weather')return c.dark?'灯外的雾冷得很。带上火把再走。':c.closed?'浅滩已经封了。绕西岸高路，脚下稳当。':'今天 '+mmss(c.flood/HZ)+' 封浅滩，'+mmss(c.night/HZ)+' 入夜。走远了就带上火。'
  if(k==='place')return '旧海图上有三处盐洞。按 M 翻到远航那页，找虚线圈。两片镜片能磨一块棱镜。'
}
/**
 * Language is a read-only sidecar. One new turn invalidates the previous suggestion.
 * Promise callbacks only put a label in a mailbox. Only the simulation consumes it.
 */
export class Interpreter{
  private pending?:{
    s:Session; speaker:Human; request:Draft; until:number; abort:AbortController
    topic?:Topic; expired?:boolean
  }
  private suggestion?:{s:Session;h:Human;until:number;text:string}
  constructor(readonly engine:Engine,private now=()=>performance.now()){}
  clear(){
    this.pending?.abort.abort();this.pending=undefined;this.suggestion=undefined
  }
  submit(s:Session,d:Draft):boolean{
    this.clear()
    if(!d.ambiguous||this.engine.state!=='ready'||s.paused||s.player.down!==null||s.player.dead||!canRephrase(d))return false
    const found=s.w.humans.filter(h=>h!==s.player&&h.name===d.who&&s.hears(h))
    if(found.length!==1||found[0].surrendered)return false
    const ticket:NonNullable<typeof this.pending>={s,speaker:found[0],request:{...d},until:this.now()+2500,abort:new AbortController()}
    this.pending=ticket
    this.engine.infer(d.raw.replace(d.who,'').trim(),ticket.abort.signal).then(k=>{
      if(ticket===this.pending)ticket.topic=topics.includes(k)?k:'unsure'
    }).catch(()=>{if(ticket===this.pending)ticket.expired=true})
    return true
  }
  poll(s:Session){
    const p=this.pending
    if(s.paused||s.player.down!==null||s.player.dead){this.clear();return}
    const shown=this.suggestion
    if(shown&&(s!==shown.s||!s.hears(shown.h)||s.t>=shown.until||shown.h.surrendered))this.suggestion=undefined
    if(!p)return
    const h=p.speaker
    if(p.s!==s||!s.hears(h)||h.surrendered){this.clear();return}
    if(p.expired||this.now()>=p.until){
      this.clear();s.note('本机没有及时回应。未执行，请改用规范短句。','alert');return
    }
    if(!p.topic)return
    const draft=rephrase(p.request,p.topic)
    const reply=p.request.n||p.request.item&&p.topic!=='place'?undefined:answer(s,h,p.topic)
    this.clear()
    if(reply)s.reply(h,reply)
    else if(draft){
      this.suggestion={s,h,until:s.t+12*HZ,text:draft}
      s.note('未派工。可点「建议」核对草稿，按 Enter 才会发送。')
    }else s.note(p.request.ambiguous!,'alert')
  }
  view(s:Session){
    const d=this.suggestion
    return {name:this.engine.language,status:this.engine.state,busy:!!this.pending,
      draft:d&&d.s===s&&s.hears(d.h)&&s.t<d.until?d.text:undefined}
  }
}
