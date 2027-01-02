/** Narrow fixtures for the cases a free-running pilot cannot hit at a precise boundary.
 * Deliberately change camera, clock or inventory; not a survival or visual playtest. */
import assert from 'node:assert/strict'
import {C,DAY,HZ,LIFT,SCALE_Z,VIEW_HEIGHT,at,box,calendar,keys,origin,people,slots,type Position} from '../packages/contracts'
import {newWorld,human,type Session} from '../packages/core/world'
import {actor,project} from '../packages/core/project'
import {rng} from '../packages/core/terrain'
import {blank,empty,equip,insert,invariant,amount,unequip,weight,stack} from '../packages/core/items'
import {dayStart} from '../packages/core/life'
import {hear,say,maintain} from '../packages/orders/ledger'
import {actorStep} from '../packages/actors/plan'

type Register=(name:string,fn:()=>unknown)=>void
const scene=()=>newWorld({size:'small',seed:'FOG-01',tutorial:true},'edge')
const move=(p:Position,q:Position)=>{p.x=q.x;p.z=q.z}
const ask=(s:Session,text='阿岑，汇报进度。')=>say(s,hear(s,text))
const setTime=(s:Session,t:number)=>{s.w.t=t;s.clock=calendar(t)}
const resolveReplies=(s:Session)=>{setTime(s,s.t+2);maintain(s)}
const heard=(s:Session)=>s.w.chat.some(x=>x.kind==='npc')

export function registerEdges(test:Register){
  test('AT-13/14/21 every human template, every wearable: 1280 deterministic swap attempts with UID, mass and appearance conservation',()=>{
    const s=scene(),gear=keys(C.wear)
    assert.equal(people.length,5);assert.equal(gear.length,11)
    for(const base of people){
      const rand=rng('wardrobe/'+base)
      const h=human(base,base,origin,base==='keeper'?'camp':C.people[base].loyalty?'east':'traveller',s.t)
      h.pack=blank()
      gear.slice(0,10).forEach((id,i)=>h.pack.bag[i]=stack(id,1,base+'-'+id,s.t))
      h.pack.cursor=stack('satchel',1,base+'-satchel',s.t)
      const mass=weight(h.pack)
      const check=()=>{
        assert(invariant(h))
        const p=h.pack
        assert.equal(p.bag.length,15)
        assert.equal(weight(p),mass)
        const q=actor(s,h)
        assert(!('pack' in q)&&!('trust' in q)&&!('memories' in q))
        const objects=[...p.bag,...slots.map(slot=>p.gear[slot]),...(p.cursor?[p.cursor]:[])].filter(x=>x!==null)
        assert.deepEqual(objects.map(v=>v.uid).sort(),gear.map(id=>base+'-'+id).sort())
        for(const it of objects)assert.equal(it.uid,base+'-'+it.id)
        for(const slot of slots)assert.equal(q.gear[slot],p.gear[slot]?.id)
        if(q.gear.mainHand==='hammer')assert(!q.gear.offHand)
      }
      check()
      for(const id of gear){
        assert.equal(equip(h,id==='satchel'?-1:h.pack.bag.findIndex(x=>x?.id===id)),'')
        assert(slots.some(k=>h.pack.gear[k]?.id===id))
        check()
        const k=slots.find(k=>h.pack.gear[k]?.id===id)!
        assert.equal(unequip(h,k,id==='satchel'),'');check()
      }
      let accepted=0
      for(let i=0;i<256;i++){
        const before=JSON.stringify(h.pack),rev=h.pack.rev
        const n=Math.floor(rand()*(h.pack.bag.length+slots.length))
        const reason=n<h.pack.bag.length?equip(h,n):unequip(h,slots[n-h.pack.bag.length])
        if(reason)assert.equal(JSON.stringify(h.pack),before)
        else{accepted++;assert.equal(h.pack.rev,rev+1)}
        check()
      }
      assert(accepted>0&&accepted<256)
    }
  })

}
