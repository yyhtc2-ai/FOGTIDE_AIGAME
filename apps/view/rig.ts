import {clamp,slots,type PublicActor,type Person,type Item} from '../../packages/contracts'
import {fabric,brush,type Ink,type Paper} from './papers'
import {gaitPhase,contactFrame,strokes,toFrame,timing as schedule} from '../../packages/contracts/motion'
import {treeMotion} from '../../packages/contracts/felling'

/** 192 × 192 paper actors. Local coordinates face east; the foot always resolves to (96,166).
 * Pose sample, pivots and layer order are presentation-only: no animation can move a collider. */
export const poses={idle:4,walk:8,run:8,work:6,fell:8,strike:6,gather:8,dig:8,mine:8,eat:7,wrap:7,hurt:5,fit:6,pour:7,throw:7,down:5} as const
export type Pose=keyof typeof poses
export type Side='E'|'W'
type Design=[string,string,string,string,number] // tunic, edge, sash, hair, hair mass
const ink='#38261f',skin='#edaf77',white='#f2e4d2',gold='#ffb83e'
const cast:Record<Person,Design>={
  keeper:['#8d6756','#674836','#df9841','#d6c5b3',1],
  cen:['#8e6c57','#5a3f31','#bd482b','#3d2d22',2],
  he:['#bd9680','#886456','#556c6e',white,3],
  lu:['#55634f','#35473e','#ab7b36','#6c4532',4],
  yan:['#55767b','#375158','#c47a3e','#3e3836',5],
}
const edges=[-1,-.77,0,.77,1,.77,0,-.77]
const timing=[-.6,-1.14,-.82,.49,1.42,.56]
// Lean, weight drop, near grip, absolute shaft angle. Frame 4 is the shared bark contact.
const swingAxe=[
  [.02,1,29,93,.79],[-.06,-1,31,75,.51],[-.135,-2,32,60,.16],[-.04,0,39,64,.54],
  [.305,8,43,100,.94],[.33,10,43,102,.95],[.22,6,39,100,.904],[.09,3,33,95,.83]
] as const
export const phase=(a:PublicActor,t:number,reduce:boolean)=>{
  const side:Side=Math.abs(a.facing.x)>.001?(a.facing.x<0?'W':'E'):a.look===-1?'W':'E'
  if(a.felling&&!a.down){
    const pose:Pose='fell',side:Side=a.felling.side===1?'E':'W'
    return {pose,side,f:treeMotion(a.felling,t).frame}
  }
  if(!a.down&&!a.moving&&a.released!==undefined){
    const pose:Pose=a.clip==='fell'?'fell':a.clip==='dig'?'dig':a.clip==='take'?'gather':'mine'
    return {pose,side,f:4+clamp(Math.floor((t-a.released)/1.75),0,3)}
  }
  const rising=a.risen!==undefined&&t-a.risen<9&&!a.moving&&a.pose==='idle'
  const contact=t-(a.contact??-100),hit=toFrame(t-a.hit)
  const clip=a.clip??a.pose
  const armed=a.gear.mainHand==='hatchet'||a.gear.mainHand==='spear'||a.gear.mainHand==='hammer'
  const pose:Pose=a.down||rising?'down':hit>=0&&hit<schedule.hit.end&&!a.moving&&a.pose==='idle'?'hurt':
    armed&&(clip==='strike'||contact>=0&&contact<4&&!a.moving&&a.pose==='idle')?'strike':
    clip==='fit'||clip==='pour'||clip==='throw'?clip:clip==='drop'?'gather':
    clip==='mine'||clip==='hammer'?'mine':clip==='dig'?'dig':clip==='eat'||clip==='meal'?'eat':
    clip==='heal'?'wrap':clip==='take'||clip==='harvest'||clip==='carry'||clip==='unload'?'gather':
    ['craft','repair','salvage','rescue'].includes(clip)?'work':a.moving?(a.running?'run':'walk'):'idle'
  const n=poses[pose]
  const age=toFrame(Math.max(0,t-(a.started??t)))
  const p=a.started!==undefined&&a.stops!==undefined&&a.stops>a.started?
    clamp((t-a.started)/(a.stops-a.started),0,1):a.progress
  let step=pose==='strike'?(contact>=0&&contact<4?contact<2?4:5:Math.floor(p*4)):
    clip==='take'&&a.instance?Math.floor(p*4):
    pose==='throw'?age<schedule.toss.release?Math.floor(age*4/schedule.toss.release):
      4+Math.floor((age-schedule.toss.release)*3/(schedule.take.end-schedule.toss.release)):
    pose==='hurt'?Math.min(4,Math.floor(Math.sqrt(hit/schedule.hit.end)*5)):
    pose==='work'?Math.floor(Math.max(0,age-schedule.work.pre)*n/schedule.work.loop)%n:
    pose==='gather'||pose==='eat'||pose==='wrap'||pose==='fit'||pose==='pour'?Math.floor(p*n):
    rising?4-Math.floor((t-a.risen!)/2):pose==='down'?Math.floor((900-(a.rescueLeft??0))/2):
    a.gait&&a.moving?gaitPhase(a.gait,t):Math.floor(a.moving?(a.stride??0)*8:t/12)%n
  if((pose==='dig'||pose==='mine')&&a.started!==undefined&&a.stops!==undefined){
    if(pose==='dig'&&!a.instance)return {pose,side,f:clamp(Math.floor(p*n),0,n-1)}
    const id=clip==='hammer'?'hammer':pose
    const span={start:a.started,end:a.stops},q=strokes(id,span)
    let i=0
    while(i<q.count&&contactFrame(id,span,i)<=age)i++
    const before=i?contactFrame(id,span,i-1):0,after=contactFrame(id,span,i)
    step=i?(4+Math.floor(8*(age-before)/Math.max(1,after-before)))%8:Math.floor(4*age/Math.max(1,after))
  }
  const f=reduce&&pose==='idle'?0:clamp(step,0,n-1)
  return {pose,f,side}
}

export class Rig{
  // Keep the shared pose cache bounded across outfits, actions and both directions.
  // Keep headroom for a few work and attack cycles. At 192² RGBA the CPU pixel
  // budget for the pose cache alone is at most 63 MiB (not GPU overhead).
  frames=new Map<string,Paper>()
  private recent=new Set<string>()
  clear(){this.frames.clear();this.recent.clear()}
  get(a:PublicActor,t:number,reduce=false){
    const {side,f,pose}=phase(a,t,reduce)
    const code=[a.base,side,pose,f,a.pose==='rescue',a.pose==='repair',...slots.map(s=>a.gear[s]||'-'),a.full,a.torch,a.oil,Math.ceil(a.carries/2),a.wet].join('/')
    let card=this.frames.get(code)
    if(!card){
      card=paint(a,side,pose,f)
      // Second chance, rather than FIFO: avoid continuously repainting the
      // first actor as a large party enters shot. Sweeps only occur on misses.
      if(this.frames.size>=448){
        for(const [key,frame] of this.frames){
          this.frames.delete(key)
          if(!this.recent.delete(key))break
          this.frames.set(key,frame)
        }
      }
      this.frames.set(code,card)
    }else this.recent.add(code)
    return card
  }
}

// Attachment coordinates stay with the cached frame, including mirroring,
// pose, and gear-specific scale. They never change the foot-centred light zone.
export const wicks=new WeakMap<Paper,{torch?:DOMPoint;lamp?:DOMPoint}>()
function tool(g:Ink,item:Item,lit:boolean,water:boolean,f:number){
  const {path,line,disc,group}=brush(g)
  if(lit&&(item==='tinder'||item==='lantern')){
    const point=g.getTransform().transformPoint(new DOMPoint(0,item==='tinder'?-53:20))
    const current=wicks.get(g.canvas)??{}
    if(item==='tinder')current.torch=point
    else current.lamp=point
    wicks.set(g.canvas,current)
  }
  const shaft=(a:number,b:number)=>{
    line('M0 '+a+'V'+b,ink,9);line('M0 '+a+'V'+b,'#a86a38',4.5)
    line('M-3 '+(a+13)+'h7M-3 '+(a+16)+'h7','#edb46b',1.8)
  }
  if(item==='hatchet'||item==='hammer'){
    shaft(-51,18)
    if(item==='hatchet'){
      path('M-9-51L7-51Q19-46 24-46Q30-35 22-21L11-29L7-34L-9-36Z','#718684',3)
      path('M21-46L25-46Q31-33 22-20L17-24Q25-33 21-46Z','#e6e8d7',1.45)
      line('M8-47L16-44L15-35','#afc5ba',2.45)
      line('M-3-47H3V-35H-3Z','#c58b50',3)
    }else{
      path('M-24-57L17-59L27-51V-31H-20L-26-38Z','#728485',4)
      path('M-25-57L-19-60H20L26-54L-14-51Z','#bdc5b2',2)
      line('M-15-52V-34M14-52V-34',ink,3);line('M-12-49V-36','#aeb9b7',3)
      disc(0,-42,5,5,'#dba255',2)
    }
  }else if(item==='spear'){
    shaft(-62,36)
    path('M0-80L4-60Q13-60 13-77L17-69Q16-53 4-50H-3Q-20-55-14-76Q-10-61-3-61Z','#a6c6be',3)
    path('M-5-52Q-14-52-19-40L-11-44L-7-40L2-50Z','#bf412c',1.9)
  }else if(item==='bucket'){
    line('M-17 20Q-16-13 0-4Q19-6 17 20',ink,5)
    line('M-17 20Q-16-13 0-4Q19-6 17 20','#b88453',2)
    path('M-20 15L-15 47Q0 52 15 47L20 15Z','#ac6735')
    line('M-8 23L-6 46M5 26L4 47','#754427',2)
    path('M-19 30Q0 36 19 30L18 36Q0 42-18 36Z','#697270',2)
    disc(0,16,20,7,water?'#539897':'#4b2b1b',3)
    if(water)line('M-11 17Q-8 14 1 15M5 18H10','#d6f3d9',2.6)
  }else if(item==='tinder'){
    shaft(-36,13)
    path('M-8-45L-3-49L8-45L5-26H-5Z','#854125')
    line('M-6-34L7-36M-7-39L7-41','#e1b66c',3)
    if(lit)group(0,-42,.12*Math.sin(f*4),()=>{
      path('M0 4Q-20 1-9-22Q-9-15-6-15Q3-25-1-35Q7-31 8-19L11-23Q19 0 0 4Z','#ff7b2d',2,'#8f3417')
      path('M0 2Q-10 0-2-15L1-10L4-19Q11-2 0 2','#fff3a8',0)
    })
  }else if(item==='lantern'){
    path('M-8 6V-2Q0-14 8-2V6M-9 6L-13 12L-9 31H9L13 12L8 6Z','#88482b',3)
    path('M-12 12H12L8 26H-8Z',lit?'#fdb536':'#8e9990',2)
    line('M-5 13L-4 26M6 13L5 26','#5f3625',2)
    if(lit)disc(0,20,3.5,6,'#fff3b0')
  }
}

export function paint(a:PublicActor,side:Side,pose:Pose,f:number){
  const [tunic,shade,scarf,hair,hairKind]=cast[a.base]
  const old=a.base==='keeper',medic=a.base==='he',red=a.base==='cen'
  const skirt=medic
  const back=false,sideways=true,flip=side==='W'
  const front=false,armRight=1,gear=a.gear,load=a.carries
  const helping=a.pose==='rescue'&&pose==='work'
  const binding=pose==='work'&&!helping
  const cut=pose==='fell'?swingAxe[f]:undefined
  const run=pose==='run',attack=pose==='strike'
  const swing=pose==='strike'?timing[f]:binding?[.18,.46,.82,1,.69,.32][f]:0
  const stride=pose==='walk'||pose==='run',cycle=stride?edges[f]:0
  const breath=pose==='idle'?[0,1.1,2.5,1.2][f]:stride?-Math.abs(Math.sin(f*Math.PI/4))*4:0
  const down=pose==='down'?f/4:0
  const hands=binding||pose==='fit'||pose==='throw'||pose==='pour'||pose==='gather'||pose==='mine'||pose==='dig'||pose==='eat'||pose==='wrap'
  const bend=pose==='gather'?[0,.19,.52,.86,1,.79,.41,.1][f]:
    pose==='dig'?[.22,.43,.25,.51,1,.94,.63,.35][f]:pose==='mine'?[.18,.1,-.14,.21,.86,.91,.49,.3][f]:0
  const toss=pose==='throw'?[0,-.28,-.6,.1,1,.83,.33][f]:0
  const pour=pose==='pour'?[0,.3,.62,.97,1,.79,.24][f]:0
  const fit=pose==='fit'?[0,.37,.89,1,.67,.2][f]:0
  const recoil=pose==='hurt'?[.67,1,.71,.26,.08][f]:0
  const lift=pose==='eat'||pose==='wrap'?[0,.28,.58,.87,1,.97,.58][f]:0
  const duck=cut?cut[1]:down*31+(helping?9+f*1.36:0)+Math.max(0,swing)*7+bend*18+lift*3+recoil*5
  const lean=cut?cut[0]:(run?.17:helping?.23:.049)+swing*(attack?.158:.12)+down*.74+bend*.45-recoil*.29+lift*.089+toss*.22+pour*.19+fit*.12
  const wave=(run?9:stride?6:3)*Math.sin(f*1.55)+down*12-(run?4:0)
  return fabric(192,192,g=>{
    const {path,line,disc,group}=brush(g)
    g.translate(96,166)
    if(flip)g.scale(-1,1)
    g.scale(gear.mainHand==='spear'?.82:pose==='hurt'?.88:.96,1)
    g.translate(0,-166)
    function leg(d:number){
      const move=cycle*d
      const footX=(sideways?11:15)*d+(sideways?move*(pose==='run'?22:15):move*2)-down*(sideways?36:d*12)
      const footY=158-(stride?Math.max(0,(f>0&&f<4?-1:1)*d)*Math.max(0,1-Math.abs(move))*(run?23:10):0)
      const x=d*9, y=117+down*21, knee=(x+footX)*.5+(sideways?3+down*22:0)
      path(`M${x-13} ${y-9}L${knee-13} ${y+16}L${footX-8} ${footY-1}L${footX+8} ${footY-1}L${knee+14} ${y+14}L${x+13} ${y-11}Z`,d<0?'#50382e':'#735342')
      group(footX,footY,0,()=>{
        if(gear.feet){
          path('M-11-24L11-23L8-5Q21-2 17 6H-11L-9-3Z','#673b2c',3.4)
          path('M-13-25L13-24L12-16L-12-17Z','#98603a',2.6)
          line('M-10-21L10-20','#eab06d',3.2)
        }else{
          path('M-7-10H7L8-3Q16-3 15 6H-10L-8-3Z',d>0?'#986741':'#795038',2.7)
          line('M-7-6H7','#e0b580',2.8)
        }
      },sideways?1:d,1)
    }
    leg(-1);leg(1)
    g.translate(-down*9,119+breath+duck);g.rotate(lean);g.translate(0,-119)
    const bodyWide=a.base==='lu'?.83:1
    function rack(){
      if(!gear.back)return
      const X=sideways?-31:back?0:-16
      group(X,84,sideways?-.12:0,()=>{
        if(medic&&!load){
          path('M-15-15L14-14L12 24Q-6 30-14 22Z','#b67842')
          path('M-5-17Q-13-34-4-39Q-2-26 0-23Q7-41 21-41Q17-27 1-16Z','#77844d',2.2)
        }else{
          path('M-16-14H14V23H-16ZM-12-27V31H-19V-27ZM13-27V31H6V-27Z','#a66c38')
          line('M-18-19H13M-18 14H13','#4d2e1e',5)
        }
        const bundles=Math.ceil(load/2)
        for(let j=0;j<bundles;j++)group(-5+(j%2)*4,-13+j*13,.16,()=>{
          path('M-28-9L20-9L27 5L-22 7Z',a.wet?'#68534a':'#a96a3a',2.3)
          disc(-22,-1,8,8,'#e3b36b',2.4)
          line('M-5-9L0 7','#efcf7b',3.6)
        })
        if(a.wet&&load){
          line('M-15-18L-8 15','#314c54',6);line('M-15-18L-8 15','#71a6a4',2)
          path('M-19 17Q-11 27-18 29Q-25 30-19 17ZM-3 24Q6 36-2 38Q-9 37-3 24Z','#77c9c3',2)
        }
      })
    }
    const face=()=>{
      group(sideways?6:0,45,down*.16,()=>{
        if(!back){
          path('M-18-5Q-12-25 7-17Q18-14 17-1L22 5L16 7L12 16L-6 16L-17 7Z',skin,3.2)
          if(front)path('M-18-4Q-18 16 0 18Q16 17 18-3',skin,2.4)
        }
        const cut=hairKind===0?'M-18-6Q-23-24 1-24L-2-29Q18-26 22-10L8-15L1-12L-12-4L-15 10L-21 3Z':
          hairKind===1?'M-20 3Q-22-19 3-21Q14-20 17-12L5-13Q2-8-6-4L-4 10L-21 17L-16 9L-26 12Z':
          hairKind===2?'M-17 7Q-24 2-19-9L-27-16L-15-15L-17-25L-9-20Q8-28 20-14L12-13L20-9L3-10L-8-4L-7 9Z':
          hairKind===3?'M-17 14Q-29 7-22-8L-28-4Q-21-23-1-23Q14-23 22-9L11-12L19 0L9-4L3-13Q1-7-9-1L-10 15L-16 8Z':
          hairKind===4?'M-25 22L-21-11Q-14-26 4-26Q22-22 24 7L12-7L-9-4L-9 24Z':
          'M-18 11L-20-14Q-20-23-10-24L11-23L17-12L4-14L-9-10L-10 10Z'
        if(hairKind===2)group(-15,-11,.16,()=>{
          path('M0 2Q-24-20-31-6L-39-3Q-26 4-12 3L-19 8L-2 7Z',hair,2.5)
          line('M-5-6L-8 5',scarf,4)
        })
        if(hairKind===0)disc(-3,-26,10,7,hair,3)
        path(cut,hair,2.6)
        if(back){
          disc(0,0,19,17,hair)
          line('M-18-2Q-19 14-9 17M18-3Q19 12 10 16',ink,2.5)
          if(hairKind===2)path('M9-8Q16 4 6 20L-6 24L-4 0Z',hair,2.5)
        }else{
          if(sideways)path('M-6-1Q-14-5-11 5Q-8 9-4 6',skin,2)
          const eye=(d:number)=>{
            const x=sideways?11:d*8
            line(`M${x-3} 0L${x+3} 1`,ink,3)
            if(down<.5)disc(x+1,2,2,2.5,ink)
            if(old)line(`M${x-6} -6L${x+3} -2`,white,4)
          }
          eye(1);if(front)eye(-1)
          if(old){
            path(sideways?'M-5 3L6 8Q13 5 20 9L14 11Q24 16 24 26L15 21L15 26Q-4 19-5 3Z':
              'M-16 3L0 8L16 2Q14 19 4 23L1 27L-5 21Q-15 18-16 3Z',white,2.4)
            line(sideways?'M10 9L15 11':'M-4 10L4 10',ink,1.7)
          }else line(sideways?'M12 10L16 9':'M-3 11H3',ink,1.9)
        }
        if(gear.head)group(0,-13,sideways?-.31:0,()=>{
          path('M-42-2Q-3-36 45-1L18-1Q3-12-14-5Z',gold,3)
          path('M-48 3Q-25-13 3-11Q35-9 47 4Q43 9 22 8Q7-2-17 9Q-34 14-48 3Z',back?'#ef9c35':'#513427',3.4)
          line('M-43 1Q-3-18 40 1','#ffcb60',4.4)
          path('M-18-13Q-33-15-49-9L-60-12Q-39-22-18-17Z','#d9983b',1.8)
        })
      })
    }

    function arm(main:boolean){
      if(binding&&(main||!gear.offHand)){
        // Bring the fibre through the grip, then pull it tight across the anchored hand.
        const repair=a.pose==='repair'
        const pull=[.08,.32,.81,1,.63,.16][f]
        const x=main?(repair?42:32)-pull*(repair?19:13):repair?42:33
        const y=(repair?108:97)+(main?[1,-6,-3,4,7,4][f]:-9)
        const sleeve=`M${main?6:-6} 73Q${main?-8:14} ${y+11} ${x} ${y}`
        line(sleeve,ink,19);line(sleeve,main?tunic:shade,13)
        if(main){
          const tip=repair?55:39
          const fibre=`M${x-4} ${y+11}Q${x+8} ${y-(repair?5:16)} ${tip} ${y-(repair?3:7)}`
          line(fibre,ink,7.6);line(fibre,repair?'#f5c47e':'#97b373',3.7)
          if(repair){
            for(let j=0;j<3;j++)line(`M${tip-6-j*4} ${y-7}l-2 6`,'#96612d',1.5)
          }else{
            line(`M${tip-4} ${y-9}l8 -9M${tip-4} ${y-9}l13 -1`,'#536d38',3)
          }
        }
        disc(x,y,7.3,7.5,skin,2.5)
        line(`M${x-4} ${y-1}l4 3`,ink,1.35)
        return
      }
      if(hands&&(main||!gear.offHand)){
        // Grip coordinates are local to the shoulder plane. Held props follow the hand.
        const rear=!main
        const up=pose==='mine'?[0,.48,1,.52,0,0,.12,.02][f]:0
        const x=pose==='throw'?(rear?-8:21+toss*29):pose==='fit'?(rear?-7:23-fit*22):pose==='pour'?(rear?13:23)+11*pour:(rear?12:28)+(pose==='eat'?-lift*7:pose==='wrap'?-lift*9:bend*14)+up*5
        const y=pose==='throw'?85-(rear?0:Math.abs(toss)*26):pose==='fit'?103-fit*26:pose==='pour'?105-pour*28:pose==='eat'?99-lift*43+(rear?8:0):pose==='wrap'?98-lift*20+(rear?5:0):
          96+bend*21-up*40+(rear?-5:3)-(pose==='gather'&&gear.mainHand==='bucket'?bend*25:0)
        const ex=rear?5:-4+up*18,ey=90+bend*12-up*27
        const limb='M'+(rear?-6:6)+' 73 Q'+(ex-5)+' '+(ey+14)+' '+(ex+6)+' '+(ey+10)+'L'+x+' '+y
        line(limb,ink,18);line(limb,rear?shade:tunic,12.5)
        group(x,y,0,()=>{
          if(main){
            if(pose==='throw'&&f<4){
              disc(1,-8,9,9,'#ae6f3e',2.5)
              line('M-5-10L8-5M-5-14L7-10','#f7d382',2)
            }else if(pose==='pour'){
              group(0,0,-1.44*pour,()=>tool(g,'bucket',false,a.full||f<3,f),.84,.84)
            }else if(pose==='fit'){
              path('M-9-14L6-12L10 1L-6 3Z','#ab6e3e',2.4)
              line('M-3-13L1 1','#ffe09d',2.8)
            }else if(pose==='mine'){
              group(0,0,.45+bend*1.29,()=>{
                if(gear.mainHand==='hammer')tool(g,'hammer',false,false,f)
                else path('M-7-3L-14-14L-8-26L4-31L14-23L16-12L9-6Z','#788d91',3)
              },.68,.68)
            }else if(pose==='eat'){
              group(1,-8,-lift*.27,()=>{
                path('M-15-3Q-12-11 1-8Q12-11 16-3Q11 10 0 8Q-11 9-15-3Z','#ae6537',2.5)
                disc(0,-4,15,4.2,'#ffd883',2);line('M-7-6l5-5M4-5l3-4','#658038',3)
              })
            }else if(pose==='wrap'){
              path('M-17-3L-8-9L10-5L9 4L-7 2L-13 10Z','#e1d6b0',2)
              disc(1,-6,8,6,'#fff4d7',2)
            }else if(pose==='dig'){
              path('M-6 2L9 0L21 11L15 16L3 11Z','#916343',2.3)
            }else if(f>=4&&gear.mainHand==='bucket'){
              group(0,0,-lean,()=>tool(g,'bucket',false,a.full,f),.78,.78)
            }
          }
          disc(0,1,7.3,7.6,skin,2.45)
          line('M-4 0l4 3',ink,1.4)
        })
        return
      }
      if(cut&&main){
        const [angle,drop,x,y,phi]=cut
        g.save()
        g.translate(0,119);g.rotate(-angle);g.translate(0,-119-drop)
        const grip=(back:boolean)=>{
          const sx=Math.sin(angle)*47+(back?-5:6)*bodyWide
          const sy=119+drop-47*Math.cos(angle)
          const gx=back?x-Math.sin(phi)*16:x,gy=back?y+Math.cos(phi)*16:y
          const elbowX=(sx+gx)/2+(back?-4:y<74?14:-8)
          const elbowY=(sy+gy)/2+(back?11:16)
          const armPath=`M${sx} ${sy}L${elbowX} ${elbowY}L${gx} ${gy}`
          line(armPath,ink,back?17:20);line(armPath,back?shade:tunic,back?11:14)
          line(`M${elbowX} ${elbowY}L${gx} ${gy}`,'#77462e',back?10:12)
          disc(gx,gy,7.1,7.3,skin,2.55)
          line(`M${gx-3} ${gy-2}l4 2`,ink,1.1)
        }
        group(x,y,phi,()=>tool(g,'hatchet',false,false,f))
        if(!gear.offHand)grip(true)
        grip(false);g.restore()
        return
      }
      if(cut&&!main&&!gear.offHand)return
      if(!main&&gear.mainHand==='hammer'&&!helping)return
      const d=(main?1:-1)*armRight
      const item=helping?undefined:main?gear.mainHand:gear.offHand
      const heavy=!helping&&gear.mainHand==='hammer'
      const handX=(sideways?main?5:-3:d*18)*bodyWide
      const gripX=helping?(sideways?28+f*3+(main?4:-3):d*(17+f*1.32)):
        heavy?sideways?(main?28:14)+Math.max(0,swing)*2:armRight*(main?25:10):
        sideways?(main?(item==='hammer'?24:26):item?-32:15)+(main?swing*10:0)+cycle*d*6:(main&&swing?.7:1)*d*33
      const gripY=helping?103+(main?8:0)+f*2.2:(heavy?main?95:104:item==='bucket'?94:item?87:104)+(sideways&&item==='tinder'&&run?9:0)+
         (main&&item!=='bucket'?swing*12:0)+down*(item==='bucket'?-37:item?-12:14)
      const elbow=sideways?(helping?13:main?-3:16):d*29
      const curve=`M${handX} 72Q${elbow} ${gripY-3} ${gripX} ${gripY}`
      line(curve,ink,20);line(curve,main?tunic:shade,14.5)
      group(gripX,gripY,0,()=>{
        if(item){
          const tilt=item==='bucket'?-.12:item==='tinder'?.27:item==='spear'?.58:heavy?.88:.54
          const phi=heavy?Math.max(.56,.92+swing*.60)-lean*.7:item==='bucket'?-lean:(item==='tinder'&&sideways?-.32:tilt)+(swing&&main?swing*.78:cycle*.08)-lean*.7
          const m=sideways?1:d
          const size=item==='spear'?.87:item==='hammer'?.94-.16*down:1
          if(heavy){
            const x=-Math.sin(phi*m)*14*size,y=Math.cos(phi*m)*14*size
            const reach='M'+(-handX-gripX)+' '+(76-gripY)+'Q'+(-11-gripX)+' '+(106-gripY)+' '+x+' '+y
            line(reach,ink,18);line(reach,shade,12)
          }
          group(0,0,phi*m,()=>{
            tool(g,item,a.torch,a.full,f)
            if(heavy)disc(0,14,7.7,7.5,skin,2.65)
          },m*size,size)
        }
        if((down>.66||helping)&&!item){
          path('M-7 1L-6 9L-3 15L1 12L5 15L8 8L11 6L8-2L2-6Z',skin,2.4)
          line('M0 7L1 12M4 6L5 11',ink,1.3)
        }else disc(0,1,7.2,7.7,skin,2.7)
        line('M-3-1L1 0',ink,1.25)
      })
    }
    const tails=()=>{
      if(!red)return
      group(-11,68,-.02,()=>{
        path(`M8-7Q-23 3-40 ${-8+wave}Q-62 ${-23+wave}-80 ${-3+wave}Q-64 ${-8+wave}-47 ${6+wave}Q-22 16 8 1Z`,scarf,2.5)
        path(`M0 0Q-19 16-43 17Q-65 19-76 ${36+wave}L-53 ${32+wave}L-59 ${38+wave}Q-18 30 0 8Z`,'#b23d27',2.4)
      })
    }
    function coat(){
      if(gear.body==='satchel'){
        line('M-13 65L16 104',ink,8)
        line('M-13 65L16 104','#dfac64',4)
        group(sideways?-8:15,106,.08-lean*.25,()=>{
          path('M-15-8L13-11L15 12L-13 14Z','#d99546',2.7)
          line('M-12 6L12 4M-10 10L11 8','#fbd485',1.8)
          path('M-16-10L14-12L15-3L1 4L-15 0Z','#316c68',2.5)
          path('M-3-6H3V5H-3Z','#ffd26e',1.4)
        })
        return
      }
      if(!(gear.body||medic||a.base==='lu'))return
      const mantle=gear.body?gold:scarf
      if(a.base==='lu'&&!gear.body){
        path('M-4 60Q-27 55-31 77L-43 118L-28 107L-29 119L-11 87L2 73L22 89L19 67Z',mantle,3.2)
      }else if(front){
        path(`M0 61Q-23 50-31 74L${-44+wave} 125L-28 116L-28 138L-17 123Q-17 102 0 78Q27 113 28 128L29 114L43 124L30 73Q22 56 0 61Z`,mantle,3.5)
      }else if(back){
        path(`M-20 62L20 62Q34 68 45 135L28 125L29 140L8 135L0 142L-30 136L${-40+wave} 144Q-35 82-20 62Z`,mantle,3.4)
      }else{
        path(`M18 63Q-4 49-22 68Q-35 89 ${-59+wave} 129L-40 120L${-49+wave} 144L-32 131L-36 144Q-20 128-13 107L-20 110Q9 88 16 77L33 100Q25 72 18 63Z`,mantle,3.4)
        path('M-20 97Q-5 71 7 70Z',gear.body?'#af551e':'#343f42',0)
      }
      if(medic&&!gear.body){
        path('M-27 109Q-17 81-7 78Q-9 92-20 98Q-8 94-5 96Q-17 104-23 103L-30 117Z',white,0)
      }
    }
    function trade(){
      if(gear.body||back&&gear.back)return
      switch(a.base){
        case 'lu':
          line('M-13 65L20 100',ink,8);line('M-13 65L20 100','#d9ad70',3.8)
          path('M8 84L15 82L19 91L12 93Z','#987450',1.7);break
        case 'yan':
          path('M14 92L33 89L38 112L14 116Z','#915133',3)
          path('M13 91L33 89L36 98L26 104L14 101Z','#c3884f',2.4)
          path('M22 96H28V107H22Z','#eab960',1.7);break
      }
    }

    tails()
    if(!back)rack()
    if(!front&&!back)arm(false)
    group(0,0,0,()=>{
      path(`M-14 59L14 59Q25 61 20 101L27 ${skirt?144:125}Q-2 ${skirt?150:131}-27 ${skirt?144:126}L-20 96Q-31 69-14 59Z`,tunic,3.2)
      path('M-20 72Q-14 104-26 124L-10 124L-3 79Z',shade,0)
      if(skirt)line('M-9 116L-11 140M6 118L10 143',shade,2)
      path('M-21 94Q0 91 21 94L22 102H-23Z',old?'#e89c37':'#bc8652',3)
      if(old)path('M9 101H16L20 122L10 125Z','#c58942',2.5)
      path('M-19 65Q-3 67 21 61L21 70Q-3 74-18 79Z',scarf,2.8)
    },bodyWide)
    if(front||back)arm(false)
    face()
    if(!gear.mainHand&&!hands&&!helping)arm(true)
    coat()
    if(gear.body==='coat'&&!back){
      path('M-9 68L9 66L15 78L3 76L-10 82Z','#a64429',2.3)
      disc(1,71,5,5,'#835731',2);disc(0,70,2,2,'#c39a50')
    }
    trade()
    if(back)rack()
    // Belt lamp hooks over the coat. Mount it behind the hip opposite the
    // bucket; in rear view it hangs below the rack, not underneath the cape.
    if(gear.waist){
      const belt=back?-29:sideways?gear.mainHand==='bucket'?-14:17:19
      group(belt,back?114:106,.06-lean*.5,()=>tool(g,'lantern',a.oil,false,f),.88,.88)
    }
    if(gear.mainHand||hands||helping)arm(true)
  })
}
