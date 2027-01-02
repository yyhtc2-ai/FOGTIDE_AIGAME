import {C,DAY,FORMAT,MAP_VERSION,isKey,type SaveMeta,type World,type Size,type Cell} from '../contracts'
import {building} from '../contracts/interaction'
import {identity,personAt,residents} from '../contracts/roster'
import {checkRoots} from './forest'
import {Land} from './terrain'
import {accepts,invariant,validCells} from './items'
import {Session} from './world'
import {techFor} from './materials'

export type FileName='a'|'b'|'dawn-a'|'dawn-b'
export type SaveIO={
  branches():string[]
  latest():string
  point(id:string):void
  read(id:string,name:FileName):string|null
  replace(id:string,name:FileName,text:string):void
  /** Integrity only; makes no claim about protection against a malicious user. */
  hash(text:string):string
}
export interface Page {rev:number; branch:string; schema:number; checksum:string; json:string; tick:number}
export const branchOK=(s:unknown):s is string=>typeof s==='string'&&/^[a-zA-Z0-9_-]{6,64}$/.test(s)
const str=(err:unknown)=>err instanceof SyntaxError?'档案正文不完整。':err instanceof Error?err.message:String(err)
class VersionMismatch extends Error {
  constructor(){super('存档版本或配置与当前开发版不符。请开始新旅程，原档已保留。')}
}
function checkVersion(w:World){
  if(w?.schema!==FORMAT||w.config!==C.fingerprint||w.region?.ver!==MAP_VERSION)throw new VersionMismatch()
}
export function validateSave(w:World,branch:string,solo=false){
  checkVersion(w)
  if(!isKey(C.sizes,w.region.size)||w.branch!==branch||!Number.isSafeInteger(w.t)||w.t<0)throw Error('旅程标识或时间错误。')
  if(!Array.isArray(w.humans)||w.solo!==(solo?true:undefined))throw Error('旅程模式与存档目录不符。')
  const player=w.humans[0]
  if(solo){
    const who=identity(player?.id)
    if(!who||w.humans.length!==1||player.base!==who.base||player.name!==who.name||player.role!==who.role||player.side!=='camp'||
      w.outpost.hired||w.outpost.guest||w.outpost.guestSafe||w.outpost.promised||w.outpost.raid||
      w.orders.length||w.offers.length||w.history.length||w.receipts.length||w.chat.some(m=>m.kind==='npc')||
      player.order!==null||player.rescue||player.action?.kind==='rescue'||player.action?.order||
      w.locks.some(l=>l.owner!==player.id))throw Error('单人测试角色或委托记录异常。')
  }else{
    const posts=residents(w.region.size)
    if(!identity(player?.id)||player.side!=='camp'||w.humans.length!==posts.length||
      posts.some((post,i)=>w.humans[i]?.id!==personAt(player.base,post.base)))throw Error('队伍资料不完整。')
  }
  if(!player.slotCarry||w.humans.some((h,i)=>i===0?h.slotCarry!==true:h.slotCarry!==undefined))throw Error('行囊规则与当前旅程不一致。')
  if(!Number.isSafeInteger(w.serial)||w.serial<0)throw Error('物品序列异常。')
  const tx=new Set<string>()
  const newTx=(id:string)=>{
    if(!id||typeof id!=='string'||id.length>48||tx.has(id))throw Error('重复或缺失的建造凭证。')
    tx.add(id)
  }
  if(w.prepared){
    if(!Array.isArray(w.prepared)||new Set(w.prepared.map(q=>q.id)).size!==w.prepared.length)throw Error('预制件记录异常。')
    for(const q of w.prepared){
      if(!building(q.id)||!Number.isSafeInteger(q.paidAt)||q.paidAt<0||q.paidAt>w.t)throw Error('预制件记录异常。')
      newTx(q.tx)
    }
  }
  for(const q of w.completed??[]){
    if(!building(q.id)||q.key!==q.id+'-'+q.tx)throw Error('建造回执异常。')
    newTx(q.tx)
  }
  const ids=new Set<string>()
  for(const h of w.humans){
    if(!h||ids.has(h.id)||!identity(h.id)||h.base!==h.id||!isKey(C.people,h.base)||h.name!==C.people[h.base].name||!invariant(h)||![h.hp,h.x,h.z,h.food,h.stamina,h.mist,h.cold].every(Number.isFinite)||
      h.hp<0||h.hp>100||!['camp','east','traveller'].includes(h.side))throw Error('角色或背包数据损坏。')
    if([h.darkSince,h.nextDarkHit,h.warnedFor].some(t=>t!==null&&(!Number.isSafeInteger(t)||t<0))||
        (h.darkSince===null)!==(h.nextDarkHit===null)||h.warnedFor!==null&&h.warnedFor!==h.nextDarkHit)throw Error('无光计时损坏。')
    if(h.learned&&(!Array.isArray(h.learned)||h.learned.some(id=>!isKey(C.recipes,id)||techFor(id).temporary)||new Set(h.learned).size!==h.learned.length))throw Error('已学配方异常。')
    if(h.ingredientMod!==undefined&&(!Number.isFinite(h.ingredientMod)||h.ingredientMod<=0))throw Error('配方成本异常。')
    if(h.personalTech&&Object.entries(h.personalTech).some(([d,n])=>!['wood','optics','kitchen','lost'].includes(d)||!Number.isInteger(n)||n<0))throw Error('技能等级异常。')
    const j=h.action
    if(j?.kind==='harvest'&&j.item==='bundle'&&(!Number.isSafeInteger(j.stem)||j.stem!<0||!j.tool))throw Error('伐木动作记录不完整。')
    if(j?.kind==='craft'){
      if(!isKey(C.recipes,j.target)||!Number.isSafeInteger(j.end)||j.start>j.end)throw Error('制作动作异常。')
      if(j.buffered&&(h!==player||!j.tx||!w.prepared?.some(v=>v.tx===j.tx&&v.id===j.target)))throw Error('预制件与动作不符。')
      const cost=j.payment
      if(cost&&(cost.actor!==h.id||cost.id!==j.target||cost.packRev!==j.before||!Array.isArray(cost.picks)||cost.picks.some(a=>
        !a.owner||!a.uid||!isKey(C.items,a.id)||!Number.isSafeInteger(a.n)||a.n<=0||!Number.isSafeInteger(a.idx)||a.idx<0||
        !Number.isSafeInteger(a.rev)||a.rev<0)))throw Error('取料记录无效。')
    }
    ids.add(h.id)
  }
  if(!solo&&w.outpost.hired&&(!w.outpost.guestSafe||!w.outpost.promised||w.humans.find(h=>h.id===personAt(player.base,'yan'))?.side!=='camp'))
    throw Error('安置记录不完整。')
  if(!!w.humans[0].dead!==(w.diedAt!==null)||!Number.isInteger(w.fuel)||w.fuel<0||w.fuel>3200)throw Error('生存状态损坏。')
  if(w.crates[0]?.id!=='camp'||w.crates[1]?.id!=='east'||new Set(w.crates.map(b=>b.id)).size!==w.crates.length)throw Error('营箱记录损坏。')
  for(const b of w.crates){
    const main=b.id==='camp'||b.id==='east',kettle=b.storage==='kettle'
    const size=main?20:kettle?4:b.storage?9:6
    if(!Number.isSafeInteger(b.rev)||b.rev<0||!Array.isArray(b.bag)||b.bag.length!==size||!validCells(b.bag,true)||b.bag.some(a=>a&&(!accepts(b,a)||kettle&&a.n!==1)))throw Error('容器内容损坏。')
    if(b.storage){
      const q=w.structures.find(q=>kettle?'kettle-'+q.key===b.id:q.key===b.id)
      if(main||!q||!['kettle','locker','cooler'].includes(b.storage)||q.kind!==(kettle?'pot':b.storage)||
        b.x!==q.x||b.z!==q.z||b.faction!==(q.built??'camp')||kettle&&(!b.excludeFromCrafting||q.batch&&b.bag.some(Boolean)))throw Error('容器归属损坏。')
    }
  }
  for(const q of w.structures){
    if((q.kind==='locker'||q.kind==='cooler')&&!w.crates.some(b=>b.id===q.key&&b.storage===q.kind))throw Error('缺少储物格。')
    const batch=q.batch
    if(batch&&(q.kind!=='pot'||!['fruit','chowder','soup','stew','mash'].includes(batch.product)||!Number.isSafeInteger(batch.ready)||
      batch.ready<0||!Number.isFinite(batch.ratio)||batch.ratio<.5||batch.ratio>1))throw Error('慢煮记录损坏。')
  }
  if(!Array.isArray(w.orders)||w.orders.some(o=>!ids.has(o.actor)||o.wanted<o.received||o.cargo<0)||new Set(w.receipts).size!==w.receipts.length)throw Error('委托进度异常。')
  if(!Array.isArray(w.structures)||w.structures.some(p=>p.water!==undefined&&(p.kind!=='pot'||typeof p.water!=='boolean')))throw Error('工位存水异常。')
  if(w.nodes.some(n=>!isKey(C.items,n.item)||!Number.isSafeInteger(n.count)||n.count<0||n.count>n.cap))throw Error('资源记录异常。')
  const keys=new Set<string>()
  for(const n of w.nodes){
    if(keys.has(n.key)||!Number.isSafeInteger(n.cap)||n.cap<1)throw Error('资源标识或容量异常。')
    keys.add(n.key)
    if(n.trunk!==undefined&&n.key!=='tree-'+n.trunk||n.landmarkTree!==undefined&&n.key!=='woodlot-'+n.landmarkTree)
      throw Error('树木标识与位置不符。')
    if(n.item==='brush'&&n.cap>1&&!n.stems)throw Error('林地缺少树干记录。')
    if(n.stems&&(!Array.isArray(n.stems)||n.stems.length!==n.cap||n.stems.filter(p=>!p.fall).length!==n.count))
      throw Error('林木数量异常。')
    if((n.stems||n.fall||n.trunk!==undefined||n.landmarkTree!==undefined)&&n.item!=='brush')
      throw Error('资源与树木记录不符。')
    for(const p of n.stems??[n]){
      const f=p.fall
      if(!Number.isFinite(p.x)||!Number.isFinite(p.z)||Math.hypot(p.x-n.x,p.z-n.z)>1.5||
        f&&(!Number.isSafeInteger(f.at)||f.at>w.t||![-1,1].includes(f.side)||typeof f.by!=='string'))
        throw Error('树木记录不完整。')
    }
  }
  if(w.beasts.some(b=>!isKey(C.enemies,b.kind)))throw Error('未知巢点。')
  const physical=new Set<string>()
  const checkId=(thing:Cell)=>{
    if(!thing)return
    if(typeof thing.uid!=='string'||!thing.uid||physical.has(thing.uid))throw Error('物品实例缺失或重复。')
    physical.add(thing.uid)
    thing.contents?.forEach(checkId)
  }
  for(const h of w.humans){if(h.pack.cursor)checkId(h.pack.cursor);h.pack.bag.forEach(checkId);Object.values(h.pack.gear).forEach(checkId)}
  for(const box of w.crates)box.bag.forEach(checkId)
  if(new Set(w.ground.map(d=>d.key)).size!==w.ground.length)throw Error('掉落标识重复。')
  for(const drop of w.ground){
    if(drop.launch&&(![drop.launch.x,drop.launch.z].every(Number.isFinite)||!Number.isSafeInteger(drop.launch.at)||drop.launch.at>w.t))throw Error('掉落起点损坏。')
    if(!drop.stack||!validCells([drop.stack],true)||![drop.x,drop.z].every(Number.isFinite))throw Error('掉落物损坏。')
    checkId(drop.stack)
  }
  if(w.known.some(k=>!w.region.marks.some(m=>m.id===k)))throw Error('未知位置。')
}
export function recover(w:World){
  checkVersion(w)
  const land=Land.restore(w.region)
  checkRoots(w,land)
  w.auto=false;w.offers=[]
  for(const h of w.humans){
    delete h.gait
    if(h.action?.kind==='strike'&&!['spear','hammer'].includes(h.pack.gear.mainHand?.id??''))h.action=null
    h.moving=false;h.running=false;h.aidConsent=-1;delete h.aidTarget}
  const s=new Session(w,land)
  s.paused=true
  return s
}
/** Two replaceable generations per channel. New expeditions/retries never overwrite old branches. */
export class Saves {
  private generations=new Map<string,number>()
  private newest=new Map<string,FileName>()
  constructor(public readonly io:SaveIO,readonly solo=false){}
  private key(id:string,dawn:boolean){return id+(dawn?'/dawn':'/live')}
  read(id:string,dawn=false){
    if(!branchOK(id))throw Error('未找到旅程。')
    const names:FileName[]=dawn?['dawn-a','dawn-b']:['a','b']
    const valid:{w:World;rev:number;slot:FileName}[]=[]
    const failures:string[]=[]
    for(const slot of names){
      try{
        const raw=this.io.read(id,slot)
        if(raw===null)continue
        if(raw.length>20000000)throw Error('档案超出安全大小。')
        const p=JSON.parse(raw) as Page
        if(Number.isInteger(p.schema)&&p.schema!==FORMAT)throw new VersionMismatch()
        if(p.schema!==FORMAT||!Number.isSafeInteger(p.rev)||p.rev<=0||p.branch!==id||this.io.hash(p.rev+':'+p.json)!==p.checksum)throw Error('存档校验不符。')
        const w:World=JSON.parse(p.json)
        if(w.t!==p.tick)throw Error('存档步不一致。')
        validateSave(w,id,this.solo)
        checkRoots(w,Land.restore(w.region))
        valid.push({w,rev:p.rev,slot})
      }catch(e){
        // A broken write may fall back to its sibling. Never overwrite a different format or ruleset.
        if(e instanceof VersionMismatch)throw e
        failures.push(str(e))
      }
    }
    if(!valid.length){
      if(failures.length)throw Error('没有完整的'+(dawn?'晨档':'存档')+'。原件已保留。'+failures[0])
      return null
    }
    const chosen=valid.sort((a,b)=>b.rev-a.rev)[0]
    const key=this.key(id,dawn)
    this.generations.set(key,chosen.rev);this.newest.set(key,chosen.slot)
    return {world:chosen.w,recovered:failures.length>0,rev:chosen.rev}
  }
  save(s:Session,dawn=false){
    const w=s.w,id=w.branch,key=this.key(id,dawn)
    if(!branchOK(id))throw Error('旅程标识不合法。')
    if(!this.generations.has(key))this.read(id,dawn)
    if(dawn&&w.diedAt!==null)throw Error('不能覆盖有效晨档。')
    validateSave(w,id,this.solo)
    const rev=(this.generations.get(key)||0)+1
    const slot:FileName=dawn?(this.newest.get(key)==='dawn-a'?'dawn-b':'dawn-a'):(this.newest.get(key)==='a'?'b':'a')
    const json=JSON.stringify(w)
    const page:Page={schema:FORMAT,rev,branch:id,json,tick:w.t,checksum:this.io.hash(rev+':'+json)}
    this.io.replace(id,slot,JSON.stringify(page))
    this.generations.set(key,rev);this.newest.set(key,slot)
    if(!dawn&&this.io.latest()!==id)this.io.point(id)
    return {id,rev,slot,bytes:json.length}
  }
  meta(id=this.io.latest()):SaveMeta{
    if(!id)return {ready:false,dawn:false}
    let dawn=false,backup:Partial<SaveMeta>={}
    try{
      const w=this.read(id,true)?.world
      if(w){dawn=true;backup={...(w.solo?{soloActor:w.humans[0].id}:{playerActor:w.humans[0].id}),day:Math.floor(w.t/DAY)+1,size:w.region.size,seed:w.region.seed,tick:w.t}}
    }catch{}
    try{
      const rec=this.read(id)
      if(!rec)return {ready:false,dawn,branch:id,...backup}
      const w=rec.world
      return {ready:true,...(w.solo?{soloActor:w.humans[0].id}:{playerActor:w.humans[0].id}),dead:w.diedAt!==null,day:Math.floor(w.t/DAY)+1,size:w.region.size,seed:w.region.seed,
        tick:w.t,branch:w.branch,recovered:rec.recovered,dawn}
    }catch(e){return {ready:false,dawn,problem:str(e),branch:id,...backup}}
  }
  history(max=32){
    const latest=this.io.latest()
    return this.io.branches().filter(n=>n!==latest&&branchOK(n)).sort().reverse().slice(0,max).map(id=>this.meta(id)).filter(m=>m.ready||m.dawn)
  }
}
