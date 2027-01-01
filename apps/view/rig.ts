import {clamp,slots,type PublicActor,type Person,type Item} from '../../packages/contracts'
import {fabric,brush,type Ink,type Paper} from './papers'

/** 192 × 192 paper actors. Local coordinates face east; the foot always resolves to (96,166).
 * Pose sample, pivots and layer order are presentation-only: no animation can move a collider. */
export const poses={idle:4,walk:8,run:8,work:6,strike:6,carry:8,down:5} as const
export type Pose=keyof typeof poses
export type Side='S'|'N'|'E'|'W'
type Design=[string,string,string,string,number] // tunic, edge, sash, hair, hair mass
const ink='#38261f',skin='#edaf77',white='#f2e4d2',gold='#ffb83e'
const cast:Record<Person,Design>={
  keeper:['#8d6756','#674836','#df9841','#d6c5b3',1],
  cen:['#8e6c57','#5a3f31','#bd482b','#3d2d22',2],
  he:['#bd9680','#886456','#556c6e',white,3],
  lu:['#55634f','#35473e','#ab7b36','#6c4532',4],
  yan:['#55767b','#375158','#c47a3e','#3e3836',5],
  shao:['#7a4b43','#543130','#c27e4f','#382a23',0],
  shi:['#96805d','#675239','#535653','#704437',5],
  bai:['#9b7870','#68473a','#d6ba8c','#42362d',3],
  jiao:['#49686e','#354856','#cd8e3f','#8f5e4a',4],
  du:['#7e6250','#50362b','#475034','#3e3631',2],
  pu:['#ab7858','#6d5142','#608177','#513729',0],
  chi:['#4d6979','#354553','#ae6040','#bbb4a2',1],
  wen:['#af8b57','#615037','#5b7869','#422c22',3]
}
const kin:Design=['#568080','#3b595f','#da9360','#463433',2]
const edges=[-1,-.77,0,.77,1,.77,0,-.77]
const timing=[-.6,-1.14,-.82,.49,1.42,.56]
const phase=(a:PublicActor,t:number,reduce:boolean)=>{
  const work=['harvest','craft','repair','salvage','rescue','unload'].includes(a.pose)
  const rising=a.risen!==undefined&&t-a.risen<9&&!a.moving&&a.pose==='idle'
  const contact=t-(a.contact??-100)
  const pose:Pose=a.down||rising?'down':a.pose==='strike'||contact>=0&&contact<4?'strike':work?'work':
    a.moving?(a.carries?'carry':a.running?'run':'walk'):'idle'
  const n=poses[pose]
  const side:Side=Math.abs(a.facing.z)>.82*Math.abs(a.facing.x)?a.facing.z<0?'N':'S':a.facing.x<0?'W':'E'
  const step=pose==='strike'?(contact>=0&&contact<4?contact<2?4:5:Math.floor(a.progress*4)):pose==='work'?Math.floor(a.progress*6*(a.pose==='harvest'?4:2))%6:
    rising?4-Math.floor((t-a.risen!)/2):pose==='down'?Math.floor((900-(a.rescueLeft??0))/2):
    Math.floor(a.moving?(a.stride??0)*8:t/12)%n
  const f=reduce&&pose==='idle'?0:clamp(step,0,n-1)
  return {pose,f,side}
}

export class Rig{
  // Working set for 25 walkers alternating directions: 25 * 8 * 2.
  // Keep headroom for a few strike/carry cycles. At 192² RGBA the CPU pixel
  // budget for the pose cache alone is at most 63 MiB (not GPU overhead).
  frames=new Map<string,Paper>()
  private recent=new Set<string>()
  clear(){this.frames.clear();this.recent.clear()}
  get(a:PublicActor,t:number,reduce=false){
    const {side,f,pose}=phase(a,t,reduce)
    const code=[a.id==='yan-family'?a.id:a.base,side,pose,f,...slots.map(s=>a.gear[s]||'-'),a.full,a.torch,a.oil,Math.ceil(a.carries/2),a.wet].join('/')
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

function tool(g:Ink,item:Item,lit:boolean,water:boolean,f:number){
  const {path,line,disc,group}=brush(g)
  const shaft=(a:number,b:number)=>{
    line('M0 '+a+'V'+b,ink,9);line('M0 '+a+'V'+b,'#a86a38',4.5)
    line('M-3 '+(a+13)+'h7M-3 '+(a+16)+'h7','#edb46b',1.8)
  }
  if(item==='hatchet'||item==='hammer'){
    shaft(-51,18)
    if(item==='hatchet'){
      path('M-8-50L8-50Q17-40 24-39Q24-25 14-20L6-31L-8-36Z','#899693',3)
      path('M23-38Q22-26 14-21L11-25Q18-29 23-38','#dad9c8',1.4)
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
  const [tunic,shade,scarf,hair,hairKind]=a.id==='yan-family'?kin:cast[a.base]
  const old=a.base==='keeper',medic=a.base==='he',red=a.base==='cen'
  const skirt=medic||a.base==='bai'||a.base==='wen'
  const bulky=a.base==='shi'||a.base==='shao'||a.base==='pu'
  const back=side==='N',sideways=side==='W'||side==='E',flip=side==='W'
  const front=side==='S',armRight=front?-1:1,gear=a.gear,load=a.carries
  const swing=pose==='strike'?timing[f]:pose==='work'?[-.5,-1,.25,1.32,1.08,.42][f]:0
  const stride=pose==='walk'||pose==='run'||pose==='carry',cycle=stride?edges[f]:0
  const breath=pose==='idle'?[0,1.1,2.5,1.2][f]:stride?-Math.abs(Math.sin(f*Math.PI/4))*4:0
  const down=pose==='down'?f/4:0
  const duck=down*28+Math.max(0,swing)*7+(pose==='carry'?4:0)
  const lean=(sideways?.049:0)+(swing*.12+(load?.14:0)+down*.74)*(sideways?1:.56)
  const wave=(stride?6:3)*Math.sin(f*1.55)+down*12
  return fabric(192,192,g=>{
    const {path,line,disc,group}=brush(g)
    g.translate(96,166)
    if(flip)g.scale(-1,1)
    g.scale(gear.mainHand==='spear'?.82:.96,1)
    g.translate(0,-166)
    function leg(d:number){
      const move=cycle*d
      const footX=(sideways?11:15)*d+(sideways?move*(pose==='run'?22:15):move*2)-down*(sideways?36:d*12)
      const footY=158-(stride?Math.max(0,(f>0&&f<4?-1:1)*d)*Math.max(0,1-Math.abs(move))*(pose==='run'?16:10):0)
      const x=d*9, y=117+down*21, knee=(x+footX)*.5+(sideways?3+down*22:0)
      path(`M${x-13} ${y-9}L${knee-13} ${y+16}L${footX-8} ${footY-1}L${footX+8} ${footY-1}L${knee+14} ${y+14}L${x+13} ${y-11}Z`,d<0?'#50382e':'#735342')
      group(footX,footY,0,()=>{
        if(gear.feet){
          path('M-10-20L10-18L8-5Q21-2 17 6H-11L-9-3Z','#693b26',3.4)
          line('M-9-16L9-14','#eab06d',4)
        }else{
          path('M-7-10H7L8-3Q16-3 15 6H-10L-8-3Z',d>0?'#986741':'#795038',2.7)
          line('M-7-6H7','#e0b580',2.8)
        }
      },sideways?1:d,1)
    }
    leg(-1);leg(1)
    g.translate(-down*9,119+breath+duck);g.rotate(lean);g.translate(0,-119)
    const bodyWide=bulky?1.16:1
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
      const d=(main?1:-1)*armRight
      const item=main?gear.mainHand:gear.offHand
      const heavy=gear.mainHand==='hammer'
      const handX=(sideways?main?5:-3:d*18)*bodyWide
      const gripX=heavy?sideways?27+Math.max(0,swing)*2:main?12:-6:
        sideways?(main?(item==='hammer'?24:26):item?-32:15)+(main?swing*10:0)+cycle*d*6:(main&&swing?.7:1)*d*33
      const gripY=(heavy?main?88:85:item==='bucket'?94:item?87:104)+
         (main&&item!=='bucket'?swing*12:0)+down*(item==='bucket'?-37:item?-12:14)
      const elbow=sideways?(main?-3:16):d*29
      const curve=`M${handX} 72Q${elbow} ${gripY-3} ${gripX} ${gripY}`
      line(curve,ink,20);line(curve,main?tunic:shade,14.5)
      group(gripX,gripY,0,()=>{
        if(item){
          const tilt=item==='bucket'?-.12:item==='tinder'?.27:item==='spear'?.58:heavy?.88:.54
          const phi=item==='bucket'?-lean:(item==='tinder'&&sideways?-.32:tilt)+(swing&&main?swing*.78:cycle*.08)-lean*.7
          const m=sideways?1:d
          const size=item==='spear'?.87:item==='hammer'?.94-.16*down:1
          group(0,0,phi*m,()=>tool(g,item,a.torch,a.full,f),m*size,size)
        }
        disc(0,1,7.2,7.7,skin,2.7)
        line('M-3-1L1 0',ink,1.25)
      })
    }
    const tails=()=>{
      if(!red&&a.base!=='chi')return
      group(-11,68,-.02,()=>{
        path(`M8-7Q-23 3-40 ${-8+wave}Q-62 ${-23+wave}-80 ${-3+wave}Q-64 ${-8+wave}-47 ${6+wave}Q-22 16 8 1Z`,scarf,2.5)
        path(`M0 0Q-19 16-43 17Q-65 19-76 ${36+wave}L-53 ${32+wave}L-59 ${38+wave}Q-18 30 0 8Z`,'#b23d27',2.4)
      })
    }
    function coat(){
      if(!(gear.body||medic||a.base==='lu'||a.base==='wen'))return
      const mantle=gear.body?gold:scarf
      if(front){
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
    if(back||sideways&&!gear.mainHand)arm(true)
    coat()
    if(back)rack()
    // Belt lamp hooks over the coat. Mount it behind the hip opposite the
    // bucket; in rear view it hangs below the rack, not underneath the cape.
    if(gear.waist){
      const belt=back?-21:sideways?gear.mainHand==='bucket'?-11:12:14
      group(belt,back?111:103,.06-lean*.5,()=>tool(g,'lantern',a.oil,false,f),.88,.88)
    }
    if(!back&&(!sideways||gear.mainHand))arm(true)
  })
}
