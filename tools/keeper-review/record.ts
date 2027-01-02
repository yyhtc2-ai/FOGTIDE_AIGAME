// The inspector is built outside the client. A trace never reads a player's profile or starts the desktop host.
import assert from 'node:assert/strict'
import {C,HZ,at,pos,box,lamp,rope,type Frame,type Input,type Item,type Verb,type Position} from '../../packages/contracts'
import {newWorld,type Session} from '../../packages/core/world'
import {project} from '../../packages/core/project'
import {enqueue,tick} from '../../packages/core/simulation'
import {damage} from '../../packages/core/life'
import {insert,equip,invariant,amount} from '../../packages/core/items'
import {Soundscape} from '../../apps/view/sounds'
import {effects,type Effect} from '../../apps/view/foley'
import {phase} from '../../apps/view/rig'
import {actions,lengthOf,type Motion} from '../../apps/view/solo-samples'

class Track extends Soundscape{
  events:{step:number,key:Effect}[]=[]
  override cue(key:Effect){
    assert.notEqual(key,'reply')
    this.events.push({step:this.stepAt,key})
    return true
  }
  stepAt=0
  override tap(soft=false){
    // Same debounce in a deterministic 20 Hz capture, independent of build machine speed.
    if(soft&&this.stepAt*1000/HZ-this.last<100)return
    this.last=this.stepAt*1000/HZ
    this.cue(soft?'message':'tap')
  }
}
const round=(n:number)=>Math.round(n*1000)/1000
const vec=(x:number,z:number,sprint=false):Input=>({k:'move',x,z,sprint})
const use=(verb:Verb,key='',data:Partial<Extract<Input,{k:'use'}>>={}):Input=>({k:'use',verb,key,...data})
type Fire=(i:number)=>Input|void
type Fixtures={s:Session;put:(id:Item,n?:number)=>number;to:(q:Position)=>void;wear:(id:Item)=>void}
function sample(f:Frame){
  const a=f.actors[0],h=f.me,q=phase(a,f.t,false)
  return {pose:q.pose,i:q.f,face:q.side,task:a.pose,gear:a.gear,lit:a.torch,oil:a.oil,full:a.full,
    wood:a.carries,wet:a.wet,rev:h.pack.rev,hp:h.hp,sp:round(h.stamina),food:round(h.food),fuel:f.fuel,
    x:round(h.x),z:round(h.z),contact:h.contact,hit:h.impact,injury:h.hit,act:h.action?.kind}
}
type Snap=ReturnType<typeof sample>
type Cue={step:number,key:Effect}
type Trace={frames:Snap[],events:Cue[],preview?:Motion}
export function capture(){
  assert.equal(HZ,20)
  const traces:Record<string,Trace>={}
  function take(id:string,steps:number,setup:(fx:Fixtures)=>Fire,verify?:(s:Session)=>void){
    const s=newWorld({size:'small',seed:'FOG-01',tutorial:false,soloActor:'keeper'},'review-keeper')
    const h=s.player
    // Stop accidental combat. Strike tests place one existing beast inside the locked area.
    for(const b of s.w.beasts)b.active=false
    h.facing=at(1,0)
    const put=(item:Item,n=1)=>{
      const index=h.pack.bag.findIndex(q=>q?.id===item&&q.n>=n)
      if(index!==-1)return index
      assert.ok(insert(h.pack.bag,s.make(item,n)))
      return h.pack.bag.findIndex(q=>q?.id===item)
    }
    const to=(q:Position)=>Object.assign(h,pos(q))
    const wear=(item:Item)=>assert.equal(equip(h,put(item)),'')
    const fire=setup({s,put,to,wear})
    const sound=new Track({mute:false,fx:100,music:0})
    sound.ctx={} as AudioContext
    sound.last=-1000
    let prev=structuredClone(project(s))
    const frames=[sample(prev)]
    for(let i=0;i<steps;i++){
      const input=fire(i)
      if(input)assert.ok(enqueue(s,s.acknowledged+1,input),id)
      tick(s)
      assert.equal(s.byId.size,1)
      assert.equal(s.t,i+1)
      assert.ok(invariant(s.player),id+' inventory')
      const next=structuredClone(project(s))
      sound.stepAt=next.t
      sound.transition(next,prev)
      frames.push(sample(next))
      prev=next
    }
    verify?.(s)
    traces[id]={frames,events:sound.events}
  }
  const once=(input:Input,when=0):Fire=>i=>i===when?input:undefined
  const unchanged=()=>()=>undefined
  const stopped={k:'stop'} as Input
  const rnd=Math.random
  let state=81
  try{
    Math.random=()=>{state=(Math.imul(1664525,state)+1013904223)>>>0;return state/4294967296}
    take('chop',129,({s,to,wear})=>{
      to(s.nodes.get('brush-home')!);wear('hatchet')
      return once(use('pluck','brush-home'))
    },s=>assert.equal(s.player.pack.dry,1))
    take('break',96,({s,to,wear})=>{
      to(s.nodes.get('brush-home')!);wear('hatchet')
      return i=>i===0?use('pluck','brush-home'):i===71?vec(1,0):i===83?stopped:undefined
    },s=>assert.equal(s.player.pack.dry,0))
    take('pick',49,({s,to})=>{
      const n=s.w.nodes.find(q=>q.item==='tideleaf')!;to(n)
      return once(use('pluck',n.key))
    },s=>assert.equal(amount(s.player.pack.bag,'tideleaf'),3))
    take('bucket',49,({s,to,wear})=>{
      wear('bucket');to(s.nodes.get('well')!);return once(use('pluck','well'))
    },s=>assert.ok(s.player.pack.gear.mainHand?.water))
    take('craft',49,({put})=>{put('rush',2);return once({k:'craft',id:'cord'})},s=>assert.equal(amount(s.player.pack.bag,'cord'),1))
    take('repair',69,({s,put,to})=>{
      s.w.ropeHits=1;put('cord');to(rope)
      return once(use('repair','rope'))
    },s=>assert.equal(s.w.ropeHits,0))
    take('salvage',49,({s})=>{
      s.w.structures.push({...pos(s.player),kind:'bed',key:'cot-review',built:'camp'})
      return once(use('salvage','cot-review'))
    },s=>assert.ok(!s.w.structures.some(a=>a.key==='cot-review')))
    take('idle',48,unchanged)
    for(const id of ['walk','run','dash','carry']){
      for(const wet of [false,true]){
        take(id+(wet?'-wet':''),id==='dash'?24:36,({s})=>{
          if(id==='carry'){s.player.pack.dry=3}
          s.player.wet=wet
          return id==='dash'?once({k:'dash'}):once(vec(1,0,id==='run'))
        },s=>assert.ok(s.player.x>0))
      }
    }
    take('turn',42,()=>i=>i===0?vec(1,0,true):i===12?stopped:i===18?vec(-1,0):i===32?stopped:undefined)
    for(const weapon of ['fist','spear','hammer'] as const){
      const w=C.weapons[weapon]
      for(const hit of [true,false]){
        take(weapon+(hit?'':'-miss'),Math.round((w.windup+w.recovery)*HZ)+7,({s,wear})=>{
          if(weapon!=='fist')wear(weapon)
          const h=s.player
          Object.assign(s.w.beasts[0],{x:h.x+(hit?.8:w.rangeM+.5),z:h.z,active:true,hp:100,recovering:9999})
          return once({k:'attack',x:1,z:0})
        },s=>{
          assert.equal(s.player.contact,w.windup*HZ)
          assert.equal(s.w.beasts[0].hp,hit?100-w.damage:100)
          assert.equal(s.player.impact,hit)
        })
      }
    }
    for(const dead of [false,true]){
      take(dead?'down':'hurt',28,({s})=>i=>{if(i===6)damage(s,s.player,dead?100:15,'受击样本')},s=>assert.equal(s.player.hp,dead?0:85))
    }
    take('bait',28,({put})=>once(use('bait','',{idx:put('lure')}),6),s=>assert.equal(s.w.bait.length,1))
    take('eat',27,({put})=>once(use('eat','',{idx:put('tideleaf')}),6),s=>assert.ok(s.player.food>87))
    take('heal',27,({s})=>{s.player.hp=50;return once(use('heal'),6)},s=>assert.equal(s.player.hp,75))
    take('gear',36,({put})=>{
      const idx=put('spear')
      return i=>i===6?use('equip','',{idx}):i===23?use('unequip','',{slot:'mainHand'}):undefined
    },s=>assert.equal(s.player.pack.gear.mainHand,null))
    take('store',35,({s,to})=>{
      s.player.pack.dry=3;to(box);return once(use('stow','camp',{idx:15,n:3}),9)
    },s=>assert.equal(amount(s.camp.bag,'bundle'),3))
    take('drop',39,({s,put})=>{
      const idx=put('twig')
      return i=>i===6?use('drop','',{idx}):i===24?use('take',s.w.ground[0].key):undefined
    },s=>assert.equal(amount(s.player.pack.bag,'twig'),1))
    take('pot',30,({s,to,wear})=>{
      wear('bucket');s.player.pack.gear.mainHand!.water=true
      to(s.w.structures.find(q=>q.key==='camp-pot')!)
      return once(use('water','camp-pot'),7)
    },s=>assert.ok(s.w.structures.find(q=>q.key==='camp-pot')!.water))
    take('torch',46,({s,put})=>{
      const idx=put('tinder')
      return i=>i===5?use('equip','',{idx}):i===11?vec(1,0):i===29?stopped:i===34?use('unequip','',{slot:'offHand'}):undefined
    },s=>assert.equal(s.player.pack.gear.offHand,null))
    take('lantern',49,({wear,put})=>{
      wear('lantern');put('resin')
      return i=>i===5?use('refuel'):i===20||i===36?use('toggle'):undefined
    },s=>assert.ok(s.player.pack.gear.waist?.light))
    take('fire',42,({s,to})=>{
      to(lamp);s.player.pack.dry=1
      return once(use('fuel','lamp',{n:1,source:'self'}),6)
    },s=>assert.ok(s.w.fuel>0))
    take('sow',27,({s,to,put})=>{
      const n=s.nodes.get('brush-home')!;to(n);n.count=0;n.planted=false;put('twig')
      return once(use('sow',n.key),6)
    },s=>assert.ok(s.nodes.get('brush-home')!.planted))
    take('rack',38,({s})=>{
      s.player.pack.wet=1;s.w.structures.push({...pos(s.player),kind:'rack',key:'test-rack',built:'camp',dry:[]})
      return i=>i===6?use('hang','test-rack'):i===24?use('collect','test-rack',{idx:0}):undefined
    },s=>assert.equal(s.player.pack.wet,1))
    take('rest',32,({s,to})=>{
      to(s.w.structures.find(q=>q.key==='lean-to')!)
      return once(use('rest','lean-to'),7)
    },s=>assert.match(s.w.chat.at(-1)!.text,/遮风/))
  }finally{Math.random=rnd}
  // Keep the three social behaviours explicitly in the F3 preview domain; no other human is ever spawned.
  for(const preview of ['unload','rescue','rise'] as const){
    const frames:Snap[]=[]
    const N=lengthOf(preview),last=Math.round(N*HZ/6)
    for(let step=0;step<=last;step++){
      const n=Math.min(N-1,Math.floor(step*6/HZ))
      frames.push({...traces.idle.frames[0],pose:actions[preview][1],task:preview,i:preview==='rise'?N-n-1:n,
        wood:preview==='unload'?3:0})
    }
    traces[preview]={frames,events:[],preview}
  }
  const chop=traces.chop
  const woodHits=chop.frames.map((f,i)=>f.pose==='work'&&f.i===3&&chop.frames[i-1]?.i!==3?i:0).filter(Boolean)
  assert.deepEqual(woodHits,[15,45,75,105])
  assert.deepEqual(chop.events.filter(e=>e.key==='chop').map(e=>e.step),[10,30,50,70,90,110])
  const cut=traces.break
  assert.deepEqual(cut.events.filter(e=>e.key==='chop').map(e=>e.step),[10,30,50,70])
  assert.deepEqual(woodHits.filter(i=>cut.frames[i]?.pose==='work'),[15,45])
  assert.equal(cut.frames[72].pose,'walk')
  const {weapons}=C
  return {traces,hz:HZ,woodHits,weapons,keeper:C.people.keeper,names:Object.fromEntries(Object.entries(effects).map(([k,v])=>[k,v[0]]))}
}
