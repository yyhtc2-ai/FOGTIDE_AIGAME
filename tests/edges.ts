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
  test('AT-05 all four clipped edges at four aspect ratios: +/-1mm, real inbox and response projection',()=>{
    const s=scene(),h=s.byId.get('cen')!
    move(s.player,origin)
    for(const ratio of [.65,4/3,16/9,2.45]){
      s.ratio=ratio
      for(const sign of [-1,1])for(const outside of [false,true]){
        const e=outside?.001:-.001
        for(const target of [at(sign*(VIEW_HEIGHT*ratio/2+e),0),at(0,(sign*(VIEW_HEIGHT/2+e)-LIFT)/SCALE_Z)]){
          s.w.chat.length=0;move(h,target)
          assert.equal(s.hears(h),!outside)
          assert.equal(project(s).visible.includes(h.name),!outside)
          ask(s)
          assert.equal(s.queues.length,Number(!outside))
          assert(!heard(s));resolveReplies(s)
          assert.equal(heard(s),!outside)
          assert.equal(s.queues.length,0)
        }
      }
    }
    // The request fit the old camera, but the actual reply must fit the new one.
    s.w.chat.length=0;s.ratio=16/9;move(h,at(12,0));ask(s)
    assert.equal(s.queues.length,1)
    s.ratio=4/3;resolveReplies(s);assert(!heard(s))
    s.ratio=16/9;resolveReplies(s);assert(!heard(s))
    ask(s);resolveReplies(s);assert(heard(s))
  })

  test('AT-05 darkness, light extinguished during a reply and an unconscious person on screen',()=>{
    const s=scene(),p=s.player,h=s.byId.get('cen')!
    s.w.humans=[p,h];move(p,origin);setTime(s,410*HZ)
    assert(s.clock.dark);assert.equal(s.w.fuel,0)
    move(h,at(4.749,0));assert(!s.hears(h))
    move(h,at(4.751,0));assert(s.canSee(h));assert(!s.hears(h))
    ask(s);assert.equal(s.queues.length,0)
    const lamp=s.make('lantern')
    p.pack.gear.waist=lamp;lamp.fuel=HZ;lamp.light=true
    ask(s);assert.equal(s.queues.length,1)
    lamp.light=false;resolveReplies(s);assert(!heard(s))
    lamp.light=true;resolveReplies(s);assert(!heard(s))
    ask(s);h.down=s.t;resolveReplies(s);assert(!heard(s))
    const frame=project(s)
    assert(frame.actors.find(q=>q.id===h.id)?.down)
    assert(!frame.visible.includes(h.name))
    h.down=null;resolveReplies(s);assert(!heard(s))
    ask(s);resolveReplies(s);assert(heard(s))
  })

  test('AT-05/08 a valid trade code cannot authorize a remote exchange; no replay on return',()=>{
    const s=scene(),h=s.byId.get('yan')!,p=s.player
    move(h,origin);move(p,origin)
    assert(insert(p.pack.bag,s.make('soup',2)))
    ask(s,C.intents.barter.sample)
    const code=project(s).confirmation
    assert(code)
    const stock=()=>JSON.stringify([p.pack,h.pack,h.trust,h.memories])
    const initial=stock()
    move(h,at(25,0));assert(!s.hears(h));assert(!project(s).confirmation)
    ask(s,'确认 '+code);assert.equal(stock(),initial)
    move(h,origin);ask(s,'确认 '+code);assert.equal(stock(),initial)
    assert(!s.w.diary.some(q=>q.type==='trade'))
    ask(s,C.intents.barter.sample)
    const again=project(s).confirmation
    assert(again&&again!==code)
    ask(s,'确认 '+again)
    assert.equal(amount(p.pack.bag,'soup'),0);assert.equal(amount(p.pack.bag,'copper'),1)
    const settled=stock();ask(s,'确认 '+again);assert.equal(stock(),settled)
  })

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

  test('AT-08 eastern camp: two shortages, refused trade AND prior visit; only physical arrival debits one meal',()=>{
    for(const knows of [false,true])for(const refused of [false,true]){
      const s=scene(),h=s.byId.get('yan')!,state=s.w.outpost
      assert.equal(h.side,'east')
      // One hungry household, known path, no competing jobs or beasts.
      s.w.humans=[s.player,h];s.w.beasts=[]
      h.pack=blank();s.outpost.bag=empty(s.outpost.bag.length)
      s.camp.bag=empty(s.camp.bag.length);state.knows=knows;state.refused=refused
      setTime(s,DAY);dayStart(s)
      assert.equal(state.short,1);assert.equal(state.raid,0)
      setTime(s,DAY*2);dayStart(s)
      assert.equal(state.short,2);assert.equal(state.raid,knows&&refused?3:0)
      assert(insert(s.camp.bag,s.make('soup',2)))
      move(h,at(-6,0));actorStep(s,h)
      assert.equal(amount(s.camp.bag,'soup'),2)
      assert.equal(amount(h.pack.bag,'soup'),0)
      if(knows&&refused){
        // Test settlement, not pathfinding. Put the actor beside the actual box.
        h.mindState.path=[];h.mindState.next=s.t;move(h,box)
        actorStep(s,h)
        assert.equal(state.raid,0)
        assert.equal(amount(s.camp.bag,'soup'),1)
        assert.equal(amount(h.pack.bag,'soup'),1)
        assert.equal(s.w.diary.filter(x=>x.type==='raid').length,1)
      }
      setTime(s,DAY*3)
      assert(insert(s.outpost.bag,s.make('soup',2)))
      dayStart(s)
      assert.equal(state.short,0);assert(!state.refused);assert.equal(state.raid,0)
    }
  })
}
