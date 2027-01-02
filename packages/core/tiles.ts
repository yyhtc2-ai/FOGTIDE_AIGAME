import {DRY_CARGO,WET_CARGO} from '../contracts'
import {C,HZ,P,type Verb,type Cell,type Box} from '../contracts'
import type {TileAction} from '../contracts/interaction'
import {Session,standing} from './world'
import {fork,weight,carryLimit,invariant,wearSlot,receive,takeAt,stackLimit,copyStack,fromCursor,
  countWood,insert,amount,equip,unequip,canEat,nameOf,transfer,tradeLimit,overflow,accepts,compatible} from './items'
import {availableBox} from './kitchen'
import {playerUse} from './work'

/** All tile mutations run on the simulation side. A rejected swap cannot partially debit a box. */
export function tileAction(s:Session,m:TileAction){
  const h=s.player,p=h.pack,{area,idx:i,slot,op,ctrl}=m
  if(!standing(h)||h.action||s.t<(h.busyUntil??h.recovery))return '手头动作尚未完成。'
  if(p.rev!==m.selfRev||p.cursor?.uid!==m.cursor)return '行囊已变动，请重选。'
  const done=(verb:Verb,key=h.id)=>{
    if(!h.action)s.activity.immediate(s,h,verb,key)
    s.event('tile',h.id,op+' '+area+' '+(slot??i),true)
    return ''
  }
  if(op==='return'){
    const a=fork(p),item=a.cursor
    if(!item)return '手边没有物品。'
    delete a.cursor
    const origin=s.cursorOrigin
    const slots=origin?.owner==='bag'?a.bag:origin&&origin.owner===a.gear.body?.uid?overflow(a):undefined
    let why=''
    if(origin&&origin.uid===item.uid&&slots?.[origin.idx]===null)slots[origin.idx]=item
    else why=receive(h,a,item)
    s.cursorOrigin=undefined
    if(why){
      // Never delete overflow or touch the source container after walking away.
      s.dropped(h,item);s.note('行囊已满，'+nameOf(item.id)+'放在脚边。')
    }
    a.rev++;h.pack=a
    return done(why?'drop':'swap')
  }
  let b:Box|undefined
  if(area==='box'||op==='trade'){
    b=availableBox(s,h,m.key)
    if(!b||s.openBox!==b.id)return '请先打开身边的营箱或餐盘。'
    if(b.rev!==m.rev)return '容器内容有变化，未移动物品。'
  }
  const fromBox=area==='box',extra=area==='overflow'
  if(extra&&i>=(overflow(p)?.length??0))return '未装备挎包或格位无效。'
  if(area==='bag'&&i>=p.bag.length||fromBox&&i>=b!.bag.length||area==='self'&&i!==DRY_CARGO&&i!==WET_CARGO||area==='gear'&&!slot)return '格位无效。'
  const rack=area==='self',wet=i===WET_CARGO
  const cell=rack?null:area==='gear'?p.gear[slot!]:fromBox?b!.bag[i]:extra?overflow(p)![i]:p.bag[i]
  const n=rack?(wet?p.wet:p.dry):cell?.n??0
  if(m.uid!==cell?.uid)return '物品已被移走。'
  const unlocked=(num:number)=>!fromBox||!cell||s.available(b!.id+':'+cell.id,h.id,amount(b!.bag,cell.id,0,!!cell.wet))>=num
  const reserved='材料已预留，不能移动。'
  if(op==='trade'){
    if(area==='gear'||!n)return '请选择可转移的物品。'
    const requested=ctrl?Math.max(1,Math.floor(n/2)):n
    const part=cell??{id:'bundle',n,uid:'frame',wet}
    const num=Math.min(requested,tradeLimit(h,b!,fromBox,part))
    if(!num)return !fromBox&&!accepts(b!,part)?'这件东西不符合容器要求。':'接收方没有可用空间。'
    if(!unlocked(num))return reserved
    const why=transfer(h,b!,fromBox?'box':extra?'overflow':'self',i,num,s.uid())
    if(why)return why
    if(num<requested&&b!.storage!=='kettle')s.note('已转移 '+num+' 件，其余物品留在原处。')
    if(rack&&b!.id==='camp')s.observe('wood')
    return done(fromBox?'withdraw':'stow',b!.id)
  }
  if(op==='use'){
    if(p.cursor){
      if(p.cursor.id==='resin'&&cell?.id==='lantern'&&!cell.fuel&&!fromBox){
        fromCursor(p,1,'spent')
        cell.fuel=P.lanternSec*HZ;cell.light=area==='gear';p.rev++
        return done('refuel')
      }
      return '这两件物品不能一起使用。'
    }
    if(!cell)return '请选择随身物品或装备。'
    if(area==='gear'){
      const why=unequip(h,slot!)
      return why||done('unequip')
    }
    const verb=cell.id==='drawing'?'study':wearSlot(cell.id)?'equip':cell.id==='bandage'?'heal':canEat(cell,s.t)?'eat':undefined
    if(!verb)return nameOf(cell.id)+' · '+C.items[cell.id].detail
    if(fromBox||extra){
      if(!unlocked(1))return reserved
      // Keep the exact item instance through equip or a timed meal. No other stack can be charged.
      const a=fork(p),copy=extra?overflow(a)!:b!.bag.map(copyStack)
      const part=takeAt(copy,i,1,s.uid(),s.t)
      if(!part)return '物品已变质。'
      a.cursor=part;a.rev++
      if(!invariant({...h,pack:a}))return '负重不足。'
      h.pack=a
      const why=playerUse(s,{k:'use',key:h.id,verb,source:'cursor',uid:part.uid})
      if(why){h.pack=p;return why}
      if(fromBox){b!.bag=copy;b!.rev++}
    }else{
      const why=playerUse(s,{k:'use',key:h.id,verb,idx:i,uid:cell.uid})
      if(why)return why
    }
    return done(verb)
  }
  if(area==='gear'){
    if(op==='drop'){
      if(p.cursor)return '请先放下手边物品。'
      const why=unequip(h,slot!,true)
      if(why)return why
      s.dropped(h,h.pack.cursor!);delete h.pack.cursor
      return done('drop')
    }
    if(p.cursor&&wearSlot(p.cursor.id)!==slot)return '与这个装备槽不匹配。'
    const why=p.cursor?equip(h,-1):unequip(h,slot!,true)
    if(why)return why
    s.observe('gear')
    return done(p.cursor?'equip':'unequip')
  }
  const a=fork(p),bag=fromBox?b!.bag.map(copyStack):extra?overflow(a)!:a.bag
  const remove=(num:number):Cell=>{
    if(!rack)return takeAt(bag,i,num,s.uid())
    if(wet)a.wet-=num
    else a.dry-=num
    return s.make('bundle',num,wet)
  }
  let drop:Cell=null
  if(op==='drop'||!a.cursor){
    if(!n)return '格子里没有物品。'
    const num=!ctrl?n:op==='drop'?1:Math.max(1,Math.floor(n/2))
    if(!unlocked(num))return reserved
    const item=remove(num)
    if(!item)return '数量已变动。'
    if(op==='drop')drop=item
    else a.cursor=item
  }else if(rack){
    if(a.cursor.id!=='bundle'||!!a.cursor.wet!==wet)return '请选择相同干湿状态的背架格。'
    const num=ctrl?1:a.cursor.n
    fromCursor(a,num,'rack')
    if(wet)a.wet+=num
    else a.dry+=num
  }else{
    const item=a.cursor,single=fromBox&&b?.storage==='kettle'
    if(extra&&item.contents||fromBox&&!accepts(b!,item))return '容器不接受这件物品。'
    const limit=single?1:stackLimit(item.id,fromBox)
    if(!limit||item.water)return '这个格子装不下，干湿柴请放入背架。'
    if(!cell||compatible(cell,item)&&limit>1){
      const num=Math.min(ctrl?1:item.n,limit-n)
      if(num<1)return '这一格已满。'
      const part=fromCursor(a,num,s.uid())!
      const target=[bag[i]]
      if(!insert(target,part,fromBox))return '这一格装不下。'
      bag[i]=target[0]
    }else{
      if(ctrl)return '请向空格或同类未满堆放入一件。'
      if(!unlocked(n))return reserved
      if(item.n>limit)return '这格容纳不下整叠物品。'
      a.cursor=bag[i]!;bag[i]=item
    }
  }
  if(weight(a)>carryLimit(h))return '超出负重上限。'
  if(countWood(a)>P.frameCap||countWood(a)&&!a.gear.back)return '需要木背架，干湿柴合计最多六捆。'
  if(!invariant({...h,pack:a}))return '格位或数量不符合要求。'
  if(fromBox){
    b!.bag=bag;b!.rev++
    if(b!.id==='camp'&&p.cursor?.id==='bundle'&&op==='move')s.observe('wood')
  }
  if(a.cursor?.uid!==p.cursor?.uid){
    s.cursorOrigin=a.cursor&&(extra||area==='bag')?{uid:a.cursor.uid,owner:extra?a.gear.body!.uid:'bag',idx:i}:undefined
  }
  a.rev++;h.pack=a
  if(drop)s.dropped(h,drop)
  return done(drop?'drop':fromBox?p.cursor?'stow':'withdraw':'swap',m.key)
}
