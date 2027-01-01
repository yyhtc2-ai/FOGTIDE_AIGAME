import {C,DAY,FORMAT,MAP_VERSION,isKey,type SaveMeta,type World,type Size} from '../contracts'
import {Land} from './terrain'
import {invariant,validCells} from './items'
import {Session} from './world'

const legacy='44e55b75da7d8a7218a49619820c1e6a20895148dd5e4f9e6f81f73121320909'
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
export function validateSave(w:World,branch:string){
  if(!w||w.schema!==FORMAT||w.config!==C.fingerprint)throw Error('需要与存档匹配的程序和内容版本。')
  if(!w.region||w.region.ver!==MAP_VERSION||!isKey(C.sizes,w.region.size)||w.branch!==branch||!Number.isSafeInteger(w.t)||w.t<0)throw Error('旅程标识或时间错误。')
  if(!Array.isArray(w.humans)||w.humans[0]?.id!=='keeper'||w.humans.length!==1+C.sizes[w.region.size].npc+Number(w.outpost.hired))throw Error('队伍资料不完整。')
  const ids=new Set<string>()
  for(const h of w.humans){
    if(!h||ids.has(h.id)||!isKey(C.people,h.base)||!invariant(h)||![h.hp,h.x,h.z,h.food,h.stamina,h.mist,h.cold].every(Number.isFinite)||
      h.hp<0||h.hp>100||!['camp','east','traveller'].includes(h.side))throw Error('角色或背包数据损坏。')
    if([h.darkSince,h.nextDarkHit,h.warnedFor].some(t=>t!==null&&(!Number.isSafeInteger(t)||t<0))||
        (h.darkSince===null)!==(h.nextDarkHit===null)||h.warnedFor!==null&&h.warnedFor!==h.nextDarkHit)throw Error('无光计时损坏。')
    ids.add(h.id)
  }
  if(ids.has('yan-family')!==w.outpost.hired||w.outpost.hired&&(!w.outpost.guestSafe||!w.outpost.promised))
    throw Error('安置记录不完整。')
  if(!!w.humans[0].dead!==(w.diedAt!==null)||!Number.isInteger(w.fuel)||w.fuel<0||w.fuel>3200)throw Error('生存状态损坏。')
  if(w.crates[0]?.id!=='camp'||w.crates[1]?.id!=='east'||w.crates.some(b=>b.bag.length!==(b.id==='camp'||b.id==='east'?20:6)||!validCells(b.bag,true)))throw Error('营箱记录损坏。')
  if(!Array.isArray(w.orders)||w.orders.some(o=>!ids.has(o.actor)||o.wanted<o.received||o.cargo<0)||new Set(w.receipts).size!==w.receipts.length)throw Error('委托进度异常。')
  if(!Array.isArray(w.structures)||w.structures.some(p=>p.water!==undefined&&(p.kind!=='pot'||typeof p.water!=='boolean')))throw Error('工位存水异常。')
  if(w.nodes.some(n=>!isKey(C.items,n.item)||!Number.isSafeInteger(n.count)||n.count<0||n.count>n.cap))throw Error('资源记录异常。')
  if(w.beasts.some(b=>!isKey(C.enemies,b.kind)))throw Error('未知巢点。')
  const physical=new Set<string>()
  const checkId=(thing:{uid:string}|null)=>{
    if(!thing)return
    if(typeof thing.uid!=='string'||!thing.uid||physical.has(thing.uid))throw Error('物品实例缺失或重复。')
    physical.add(thing.uid)
  }
  for(const h of w.humans){h.pack.bag.forEach(checkId);Object.values(h.pack.gear).forEach(checkId)}
  for(const box of w.crates)box.bag.forEach(checkId)
  for(const drop of w.ground)checkId(drop.stack)
  if(w.known.some(k=>!w.region.marks.some(m=>m.id===k)))throw Error('未知位置。')
}
export function recover(w:World){
  const land=Land.restore(w.region)
  w.auto=false;w.offers=[]
  for(const h of w.humans){h.moving=false;h.running=false;h.aidConsent=-1;delete h.aidTarget}
  const s=new Session(w,land)
  s.paused=true
  return s
}
/** Two replaceable generations per channel. New expeditions/retries never overwrite old branches. */
export class Saves {
  private generations=new Map<string,number>()
  private newest=new Map<string,FileName>()
  constructor(public readonly io:SaveIO){}
  private key(id:string,dawn:boolean){return id+(dawn?'/dawn':'/live')}
  read(id:string,dawn=false){
    if(!branchOK(id))throw Error('未找到旅程。')
    const names:FileName[]=dawn?['dawn-a','dawn-b']:['a','b']
    const valid:{w:World;rev:number;slot:FileName;migrate:boolean}[]=[]
    const failures:string[]=[]
    let unsupported=false
    for(const slot of names){
      try{
        const raw=this.io.read(id,slot)
        if(raw===null)continue
        if(raw.length>20000000)throw Error('档案超出安全大小。')
        const p=JSON.parse(raw) as Page
        if(Number.isInteger(p.schema)&&p.schema!==1&&p.schema!==FORMAT)unsupported=true
        if(p.schema!==1&&p.schema!==FORMAT||!Number.isSafeInteger(p.rev)||p.rev<=0||p.branch!==id||this.io.hash(p.rev+':'+p.json)!==p.checksum)throw Error('存档校验不符。')
        const w:World=JSON.parse(p.json)
        const migrate=p.schema===1&&w.schema===1&&w.config===legacy
        if(migrate){
          w.schema=FORMAT;w.config=C.fingerprint
          for(const h of w.humans){h.darkSince=h.nextDarkHit=h.warnedFor=null;h.mistTicks=0}
        }else if(p.schema!==w.schema)unsupported=true
        if(w?.schema!==FORMAT||w.config!==C.fingerprint||w.region?.ver!==MAP_VERSION)unsupported=true
        if(w.t!==p.tick)throw Error('存档步不一致。')
        validateSave(w,id);Land.restore(w.region)
        valid.push({w,rev:p.rev,slot,migrate})
      }catch(e){failures.push(str(e))}
    }
    if(unsupported)throw Error('旅程使用了不同版本，请用匹配的版本打开。原件未改动。')
    if(!valid.length){
      if(failures.length)throw Error('没有完整的'+(dawn?'晨档':'存档')+'。原件已保留。'+failures[0])
      return null
    }
    const chosen=valid.sort((a,b)=>b.rev-a.rev)[0]
    const key=this.key(id,dawn)
    this.generations.set(key,chosen.rev);this.newest.set(key,chosen.slot)
    return {migrate:chosen.migrate,world:chosen.w,recovered:failures.length>0,rev:chosen.rev}
  }
  save(s:Session,dawn=false){
    const w=s.w,id=w.branch,key=this.key(id,dawn)
    if(!branchOK(id))throw Error('旅程标识不合法。')
    if(!this.generations.has(key))this.read(id,dawn)
    if(dawn&&w.diedAt!==null)throw Error('不能覆盖有效晨档。')
    validateSave(w,id)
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
      if(w){dawn=true;backup={day:Math.floor(w.t/DAY)+1,size:w.region.size,seed:w.region.seed,tick:w.t}}
    }catch{}
    try{
      const rec=this.read(id)
      if(!rec)return {ready:false,dawn,branch:id,...backup}
      const w=rec.world
      return {ready:true,dead:w.diedAt!==null,day:Math.floor(w.t/DAY)+1,size:w.region.size,seed:w.region.seed,
        tick:w.t,branch:w.branch,recovered:rec.recovered,dawn}
    }catch(e){return {ready:false,dawn,problem:str(e),branch:id,...backup}}
  }
  history(max=32){
    const latest=this.io.latest()
    return this.io.branches().filter(n=>n!==latest&&branchOK(n)).sort().reverse().slice(0,max).map(id=>this.meta(id)).filter(m=>m.ready||m.dawn)
  }
}
