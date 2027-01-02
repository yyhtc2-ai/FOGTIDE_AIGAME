// Production inputs and state projection in an isolated Debug world. Item supply and blocking
// are arranged before the first frame, never by the HTML client or against a user's save.
import {C,HZ,at,box,lamp,rope,pos,type Item,type Input,type Deposit,type Frame,type Person} from '../../packages/contracts'
import {cueNames} from '../../packages/contracts/motion'
import {newWorld} from '../../packages/core/world'
import {project} from '../../packages/core/project'
import {tick,manual} from '../../packages/core/simulation'
import {insert} from '../../packages/core/items'
import {damage} from '../../packages/core/life'
import {Tile} from '../../packages/core/terrain'
import {phase} from '../../apps/view/rig'
import {Soundscape} from '../../apps/view/sounds'
import type {Effect} from '../../apps/view/foley'

const catalog=[
  ['chop','砍树','作业','片石斧','每次落斧都能看见树冠回弹、缺口加深和松针落下。最后一击后，树向远离老汀的一侧倒下。'],
  ['break','中断砍树','作业','片石斧','第二斧后按 X。后续落斧、断裂和落地声都应停止，背架和斧头耐久保持原值。'],
  ['stump','挖树桩','作业','留根后的树桩','挖出树根再得一捆干柴，留下空树穴。补栽后才能重新生长。'],
  ['mine','采矿','作业','硫磺矿','抬手、凿击、回收分开计时。石屑在落点扬起，最后一份取尽才播放碎裂声。'],
  ['pick','采摘潮菜','作业','潮菜','弯腰后才伸手，采摘声在动作中段，完成时才收入行囊。'],
  ['bucket','井边打水','作业','木桶','手持空桶靠近水井。完成时汲水声响起，桶仍留在手上。'],
  ['craft','制作草绳','作业','灯心草 × 2','连续制作声跟随本次作业。完成后停止，生成一条草绳。'],
  ['craftStop','中断制作','作业','灯心草 × 2','在制作途中按 X，听持续声是否及时停止，核对材料仍留在行囊。'],
  ['repair','修补绳桥','作业','草绳 × 1','用一条草绳修补受损的桥。固定声持续到绳结收紧，完成后停止。'],
  ['salvage','拆除草铺','作业','营地草铺','沿用锤击动作。对准草铺落锤，结束后只结算一次返料。'],
  ['sow','补栽树根','作业','枝条 × 1','树穴中插入枝条。补栽后需等两个清晨，站在树根上会推迟树木再生。'],
  ['idle','待机','移动','日常装束','帽檐与披风随呼吸微动。待机不循环播放脚步或背包声。'],
  ['walk','行走','移动','土路','手臂与前腿反向摆动，落脚时叠加轻微的装备声。'],
  ['run','奔跑','移动','草地','第 4 帧起步。循环内第 7、15 帧落脚，连续跑动后脚步衰减。'],
  ['cross','跨地面奔跑','移动','五种地面','试验路段从土路经过松林、石地、木桥到浅水。下一次落脚就会换材质。'],
  ['spear','潮叉突刺','战斗','潮叉','起手锁定目标。命中时听硬壳声，再观察允许移动和可再次攻击的时间差。'],
  ['hammer','碎岩锤重击','战斗','碎岩锤','更长的抬锤和恢复时间。实际命中才播放钝击声并扣除耐久。'],
  ['miss','目标躲开','战斗','潮叉','目标在落点前离开范围。只有挥动声，不追打旁边的目标。'],
  ['blocked','未持武器','战斗','主手空置','尝试攻击会被拦下。没有出手动作、挥动声、伤害和耐力消耗。'],
  ['hurt','受击','战斗','受击反应','身体先后仰再回稳。受击中断正在进行的工作，并清除待执行的指令。'],
  ['down','倒地','战斗','生命降至零','重心下沉，屈膝倒地。倒地后不再派发被打断的动作。'],
  ['rise','获救起身','战斗','仅预览','单人模式没有同伴。此处只播放 F3 的起身动作，没有施救结算。'],
  ['gear','装备与卸下','日常','潮叉','同一角色换用主手挂点。换装和卸下的装备声分别触发。'],
  ['eat','吃潮菜','日常','潮菜','进食期间暂停饥饿消耗，接触时才扣除食物并增加饱食。'],
  ['meal','吃炖菜','日常','炖菜','热食比潮菜使用更长的进食动作。听取咀嚼收尾，观察饱食变化。'],
  ['eatStop','中断进食','日常','炖菜','进食提交前按 X。食物保留，咀嚼声停止，饥饿消耗恢复。'],
  ['heal','包扎自救','日常','苔布','手臂交叠、按压伤口，完成包扎后扣一卷苔布并恢复生命。'],
  ['bait','投饵','日常','响壳饵','手臂后撤再甩出，诱饵投到朝向前方。沿用快速挥动的气流声。'],
  ['drop','放下与拾取','日常','枝条','先将枝条放到脚边，再弯腰拾起。拾取前会再次核对物品与距离。'],
  ['store','干柴入箱','日常','营地木箱','卸下木束，背架与箱内库存同步更新。'],
  ['pot','往锅里倒水','日常','盛水木桶','手腕带动桶身倾斜。水转入石臼锅，空桶仍由角色持有。'],
  ['rack','挂柴与取回','日常','晒架','放上湿柴，跳过晾晒等待再取下干柴。两次交互各有一次声音。'],
  ['rest','帐篷避雨','日常','避雨篷','篷下保持普通待机。这里只产生避雨提示，世界继续运行。'],
  ['torch','举火与收起','灯火','引火束','火把跟随副手挂点。举起、收起各有一次装备声。'],
  ['lantern','提灯开关','灯火','腰间提灯','腰灯与主手分离。确认开关动作轻短，光焰随灯芯状态改变。'],
  ['fire','风箱灯添柴','灯火','干柴 × 1','投放一捆干柴。复燃声与卸下木束的声音独立，余火按原规则增加。'],
  ['unload','委托卸货','日常','仅预览','单人模式没有委托对象。此处只演示卸货姿势与对应声音。'],
  ['rescue','施救包扎','日常','仅预览','单人模式不生成同伴。此处只演示双手包扎和布料声。']
] as const

type Id=typeof catalog[number][0]
type Play={tick:number;cue:Effect;variant:number;level:number;loop:boolean;owner?:string;end?:number}
class Recorder extends Soundscape{
  heard:Play[]=[]
  time=0
  owners=new Set<string>()
  override cue(cue:Effect,variant=0,options:{loop?:boolean;level?:number;owner?:string}={}){
    const owner=options.owner
    if(options.loop&&owner&&this.owners.has(owner))return false
    if(options.loop&&owner)this.owners.add(owner)
    this.heard.push({tick:this.time,cue,variant,level:options.level??1,loop:!!options.loop,owner})
    return true
  }
  override tap(soft=false){this.cue(soft?'message':'tap')}
}


function session([id,name,group,prop,description]:typeof catalog[number],base:Person){
  const s=newWorld({soloActor:base,tutorial:true,size:'medium',seed:'FOG-01'},'motion-qa')
  const h=s.player,p=h.pack
  if(base!=='keeper'){
    // Compare equivalent tools without replacing each role's clothes, fitness or appearance.
    p.gear.mainHand=null;p.gear.offHand=null;p.bag.fill(null)
    for(const k of ['hatchet','spear','bandage','tinder','tideleaf'] as const)insert(p.bag,s.make(k,k==='tideleaf'?2:1))
  }
  const start=s.t
  s.w.fauna=[]
  for(const b of s.w.beasts)b.active=false
  Object.assign(h,at(0,0));h.facing=at(1,0)
  const actions=new Map<number,(()=>void)[]>()
  const doAt=(n:number,fn:()=>void)=>actions.set(n,[...actions.get(n)??[],fn])
  const use=(verb:Extract<Input,{k:'use'}>['verb'],key='',idx?:number,n=5)=>doAt(n,()=>manual(s,{k:'use',verb,key,idx}))
  const give=(id:Item,n=1)=>{
    if(!insert(p.bag,s.make(id,n)))throw Error('供给失败 '+id)
    return p.bag.findIndex(g=>g?.id===id)
  }
  const hand=(item:Item)=>{p.gear.mainHand=s.make(item)}
  let ground:Deposit|undefined,scenery='',duration=39
  const nextTo=(key:string)=>{
    ground=s.nodes.get(key)!
    if(!ground)throw Error('Resource '+key)
    Object.assign(h,at(ground.x-.99,ground.z+.065))
    return ground
  }
  const b=s.w.beasts.find(q=>q.kind==='saltCrab')!
  const preview=id==='rise'||id==='unload'||id==='rescue'
  switch(id){
    case 'chop':case 'break':{
      const tree=nextTo('brush-home')
      hand('hatchet');scenery='tree'
      use('pluck',tree.key,0)
      duration=id==='chop'?33+Math.ceil(400/h.fitness)*HZ:54
      if(id==='break')doAt(29,()=>manual(s,{k:'cancel'}))
      break
    }
    case 'stump':case 'sow':{
      const n=nextTo('brush-home')
      n.count=0
      for(const p of n.stems!)p.fall={at:-200,by:'',side:1,remaining:0}
      if(id==='sow'){n.planted=false;give('twig');use('sow',n.key);scenery='hollow'}
      else {use('dig',n.key);scenery='stump'}
      break
    }
    case 'mine':case 'pick':case 'bucket':{
      const key=id==='mine'?'sulfur':id==='pick'?'tideleaf':'water'
      const node=s.w.nodes.find(q=>q.item===key&&s.land.ok(q.x-.99,q.z+.065,false)&&!s.inCave(q))!
      if(!node)throw Error('Site '+key)
      const n=nextTo(node.key);scenery=id==='bucket'?'well':id==='mine'?'rock':'tideleaf'
      if(id==='mine'){hand('hammer');n.count=1}
      if(id==='bucket')hand('bucket')
      use('pluck',n.key);duration=id==='mine'?141:60
      break
    }
    case 'craft':case 'craftStop':
      give('rush',2);doAt(5,()=>manual(s,{k:'craft',id:'cord'}));scenery='rush'
      if(id==='craftStop')doAt(24,()=>manual(s,{k:'cancel'}))
      duration=id==='craft'?62:42;break
    case 'repair':
      Object.assign(h,rope);s.w.ropeHits=1;give('cord');use('repair','rope')
      duration=82;scenery='ropeBack';break
    case 'salvage':{
      hand('hammer')
      const q={kind:'bed' as const,key:'mat',built:'camp' as const,x:.87,z:0}
      s.w.structures.push(q);use('salvage',q.key);scenery='bed';duration=62;break
    }
    case 'walk':case 'run':case 'cross':{
      // Isolated surface strip. Only test cells are changed, after world construction.
      for(let i=0;i<18;i++){
        const tile=id==='walk'?Tile.Trail:id==='run'?Tile.Meadow:
          [Tile.Soil,Tile.PineFloor,Tile.Shale,Tile.Crossing,Tile.Ford][Math.min(4,Math.floor(i/3))]
        s.land.data[s.land.index(i,0)]=tile
      }
      doAt(5,()=>manual(s,{k:'move',x:1,z:0,sprint:id!=='walk'}))
      doAt(70,()=>manual(s,{k:'stop'}));duration=83;break
    }
    case 'spear':case 'hammer':case 'miss':case 'blocked':
      if(id!=='blocked')hand(id==='hammer'?'hammer':'spear')
      Object.assign(b,{active:true,x:1.26,z:0,recovering:s.t+500,hp:60})
      doAt(5,()=>manual(s,{k:'attack',x:1,z:0}))
      if(id==='miss')doAt(8,()=>{b.x=3})
      scenery='saltCrab';duration=id==='hammer'?46:37
      break
    case 'hurt':case 'down':
      doAt(7,()=>damage(s,h,id==='down'?100:12,'演示受击'));break
    case 'gear':use('equip','',1)
      doAt(27,()=>manual(s,{k:'use',verb:'unequip',key:'',slot:'mainHand'}))
      duration=50;break
    case 'eat':case 'meal':case 'eatStop':
      h.food=33;use('eat','',id==='eat'?4:give('stew'))
      if(id==='eatStop')doAt(15,()=>manual(s,{k:'cancel'}))
      duration=46;break
    case 'heal':h.hp=52;use('heal',h.id);duration=42;break
    case 'bait':use('bait','',give('lure'));break
    case 'drop':
      use('drop','',give('twig'));doAt(24,()=>manual(s,{k:'use',verb:'take',key:s.w.ground[0].key}))
      duration=48;break
    case 'store':Object.assign(h,box);p.dry=1;use('stow','camp',15);scenery='crate';break
    case 'pot':{
      const q=s.w.structures.find(p=>p.kind==='pot')!
      Object.assign(h,q);hand('bucket');p.gear.mainHand!.water=true;q.water=false;use('water',q.key);scenery='potCold';break
    }
    case 'rack':{
      const q={kind:'rack' as const,key:'dryer',built:'camp' as const,x:1,z:0,dry:[] as number[]}
      s.w.structures.push(q);p.wet=1;use('hang',q.key)
      doAt(25,()=>{q.dry[0]=0});use('collect',q.key,0,27);duration=51;scenery='rackEmpty';break
    }
    case 'rest':{
      const q=s.w.structures.find(p=>p.kind==='tent')!
      Object.assign(h,q);use('rest',q.key);scenery='tent';break
    }
    case 'torch':use('equip','',3);doAt(31,()=>manual(s,{k:'use',verb:'unequip',key:'',slot:'offHand'}));duration=54;break
    case 'lantern':p.gear.waist={...s.make('lantern'),light:false,fuel:600}
      use('toggle');use('toggle','',undefined,30);duration=54;break
    case 'fire':Object.assign(h,lamp);p.dry=1;doAt(5,()=>manual(s,{k:'use',verb:'fuel',key:'lamp',source:'self'}));scenery='lamp';break
    case 'idle':duration=58;break
    case 'rise':case 'unload':case 'rescue':duration=id==='rescue'?66:32;break
    default:throw Error('No fixture '+id)
  }
  s.visit()
  const initial=pos(h)
  const recorded=new Recorder({mute:false,music:0,fx:100})
  recorded.ctx={} as AudioContext
  const frames=[],events=[]
  let prev=structuredClone(project(s))
  for(let i=0;i<=duration;i++){
    actions.get(i)?.forEach(fn=>fn())
    tick(s)
    const f=project(s)
    recorded.time=i
    recorded.transition(f,prev)
    const a=structuredClone(f.actors[0])
    if(preview){
      if(id==='rise'){a.risen=start+4;a.hit=-999;a.down=i<4;a.rescueLeft=500}
      else {
        a.pose=id;a.progress=Math.min(1,i/duration);a.started=start;a.stops=start+duration
        if(id==='unload')a.carries=i<duration*.72?3:0
      }
    }
    const instant=phase(a,f.t-1,false)
    const tree=ground?.stems?.[0]
    const hand=h.pack.gear.mainHand
    const snapshot={base,pose:instant.pose,k:instant.f,gear:a.gear,torch:a.torch,oil:a.oil,task:a.pose,full:a.full,
      load:a.carries,wet:a.wet,moving:a.moving,side:instant.side,travel:+(a.x-initial.x).toFixed(3),progress:+a.progress.toFixed(3),
      hp:h.hp,uses:hand?.uses,stamina:+h.stamina.toFixed(1),food:+h.food.toFixed(2),wood:h.pack.dry,
      count:ground?.count,bhp:b.hp,bx:b.x,lit:!!s.w.fuel,drops:s.w.ground.length,
      planted:ground?.planted,fall:tree?.fall?.at!==undefined?tree.fall.at-start:undefined,
      plantedSite:s.w.structures.find(p=>p.key==='dryer')?.dry?.length,broken:s.w.ropeHits,
      bed:s.w.structures.some(q=>q.key==='mat'),twigs:h.pack.bag.reduce((acc,q)=>acc+(q?.n??0),0),
      root:a.felling?{...a.felling,start:a.felling.start-start,end:a.felling.end-start}:undefined}
    frames.push(snapshot)
    for(const e of f.actions)if(e.actor===h.id&&e.at===start+i){
      events.push({tick:i,frame:e.frame,kind:e.kind,cue:e.cue,result:e.result,id:e.instance,target:e.target})
      if(e.kind==='exit'){
        for(const p of recorded.heard)if(p.loop&&p.owner===e.instance)p.end=i
      }
    }
    prev=structuredClone(f)
  }
  if(preview&&id!=='rise')recorded.heard.push({tick:3,cue:id==='unload'?'unload':'wrap',variant:0,level:1,loop:id==='rescue',end:duration-3})
  if(!['idle','blocked','rest','rise'].includes(id)&&!recorded.heard.some(p=>p.cue!=='message'))
    throw Error(id+' has no action · '+s.w.chat.at(-1)?.text)
  if(id==='chop'&&(!frames.at(-1)?.wood||!recorded.heard.some(p=>p.cue==='land')))throw Error('chop did not commit')
  if(id==='break'&&frames.at(-1)?.wood)throw Error('cancel failed')
  if(id==='blocked'&&frames.some(v=>v.pose==='strike'))throw Error('unarmed attack')
  return {id,name,group,prop,description:description.replaceAll('老汀',h.name),preview,scenery,frames,events,sounds:recorded.heard,
    tree:scenery==='tree'?{key:ground!.key,x:ground!.x,z:ground!.z}:undefined}
}
export function record(base:Person='keeper'){
  const a=catalog.map(q=>session(q,base))
  return {base,hz:HZ,actor:C.people[base].name,seed:'FOG-01',catalog:C.fingerprint,cues:cueNames,clips:a}
}