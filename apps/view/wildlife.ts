// Combat cutouts. Pose selection is driven by the simulation's attack record;
// no strike time, target or collision shape is inferred from the animation.
import {type Beast,HZ,C,clamp} from '../../packages/contracts'
import {brush,fabric,type Papers,type Paper} from './papers'

function crab(raised:number){
  return fabric(240,204,g=>{
    const {path,line,disc,group}=brush(g)
    const ink='#321f1c'
    const side=(d:number,fn:()=>void)=>group(120,0,0,fn,d,1)
    for(const d of [-1,1])side(d,()=>{
      for(let j=0;j<3;j++){
        const x=104-j*13
        path(`M26 133L${x-14} ${115+j*16}L${x} ${157+j*16}L${x-18} ${130+j*15}L28 154Z`,'#603627',4,ink)
      }
    })
    path('M54 118L80 97L120 104L161 99L188 118L170 152L137 167L119 165L96 171L67 151Z','#67392b',5,ink)
    path('M71 128L111 137L131 138L169 126L155 157L125 176L95 163Z','#392526',3)
    for(const d of [-1,1])side(d,()=>{
      path('M10 145L33 136Q27 157 10 150Z','#ffce52',2.4)
      path('M25 120L18 95L34 73L51 90L50 113Z','#e2c3ab',4)
      line('M32 81L32 103L44 111','#fdf0d5',3)
    })
    path('M93 118L94 89L119 57L143 86L144 119L118 131Z','#f6ddc3',5)
    path('M119 61L117 111L140 93L141 86Z','#fff7dc',0)
    path('M117 111L144 92L144 115L117 126Z','#c7a994',0)
    for(const d of [-1,1])side(d,()=>{
      // The right claw is the attack side in local coordinates. Scene mirroring
      // reflects the whole pose once, so only the forward claw winds up.
      const p=d>0?raised:0
      const x=77+p*8,y=111-p*42
      line(`M50 131Q61 ${139-p*14} ${x} ${y}`,ink,22)
      line(`M50 131Q61 ${139-p*14} ${x} ${y}`,'#a74e2f',13)
      disc(x,y,10,10,'#c05b2d',3.3)
      group(x,y,.22-p*.5,()=>{
        path('M-9 9Q-41-5-35-35L-23-50L-21-37Q-12-21-2-26Q11-35-13-65Q35-56 28-21L9 10Z','#cf532b',4.7)
        path('M12-44Q27-30 9 0L-4 2Q18-22 12-44Z','#a23526',0)
        line('M-4-56Q9-49 11-39M-29-31Q-29-21-22-17',d>0&&raised?'#ffe38a':'#f29650',4)
        if(p>0)disc(14+4*Math.sin(p*2.6),-34+15*p,4,4,'#ffdc62',1.8)
      })
    })
  })
}

function otter(){
  return fabric(292,146,g=>{
    const {path,line,disc}=brush(g)
    path('M115 63Q155 6 198 47Q225 69 239 85Q256 104 285 91Q260 123 215 101L178 93L176 121L141 119L146 91Z','#694232',4)
    path('M30 91Q55 37 101 54Q151 11 184 42Q211 64 193 101L210 119L179 126L157 98Q126 106 106 98L99 121L73 120L83 100Q33 111 30 91Z','#956044',4.6)
    path('M147 94L177 68L172 99L192 118L178 124L156 101Z','#694433',0)
    path('M22 84Q53 75 83 83Q108 91 119 101L97 99Q59 96 42 105Q24 104 22 84Z','#f4dfb9',3)
    disc(52,73,6.6,5.5,'#392622');disc(50,72,2,2,'#fff6d8')
    disc(91,59,10,8,'#73472e',3);disc(90,60,5,4,'#c28b5e')
    path('M21 85L33 82L31 90L22 91Z','#3a2724',3)
    line('M28 96Q37 102 47 96L57 101','#432822',3)
    path('M43 101L52 99L48 114L43 111Z','#ffefd2',2.5)
    line('M58 89L14 98M56 93L19 107M58 86L10 84','#efc18c',1.8)
    line('M164 49Q185 51 188 67M103 66L111 61','#b9875c',3.5)
    line('M80 117L84 113M89 117L92 113M187 121L191 117M196 120L199 116','#44332b',2.1)
  })
}

function roots(plant:Paper){
  return fabric(plant.width,plant.height,g=>{
    g.scale(plant.width/200,plant.height/200)
    const {path,line}=brush(g)
    path('M22 191Q58 162 93 171Q136 155 174 190L130 186L107 196L73 191L48 196Z','#3f2825',4)
    line('M52 184Q63 169 91 180L135 173M109 184L131 182','#8a583b',4)
    g.drawImage(plant,0,0,200,200)
  })
}
function moths(group:Paper){
  return fabric(group.width,group.height,g=>{
    g.scale(group.width/200,group.height/200)
    const {path,disc,group:place}=brush(g)
    g.drawImage(group,0,0,200,200)
    for(const d of [-1,1])place(99,137,0,()=>{
      path('M3-4Q33-54 91-33L75-20L83-16L63-7L68 1L54 7L66 28L49 26L40 43L18 26Z','#ad4829',3.4)
      path('M6-2Q44-45 72-30L45-13L55-7L28-1L38 3L20 7Z','#f29f29',1.4)
      path('M11 9Q26 23 45 13L37 34Z','#e78b27',1.6)
      disc(44,-17,13,12,'#482542',2.2);disc(45,-18,6,6,'#fbc547');disc(48,-19,2.5,3,'#2e253b')
    },d,1)
  })
}
function bell(body:Paper,beat:number){
  // The legs keep their baseline. The shell pitches about the forward foot
  // and compresses the shoulder as each of the three beats falls.
  return fabric(460,420,g=>{
    const {path,line,group}=brush(g)
    const depth=beat*9
    for(const x of [140,296])group(x,368,0,()=>{
      path('M-41 4L-27-84L-3-99L34-85L44-13L53 10H-41Z','#263532',7)
      line('M-27-28L-13-66','#415951',7)
    })
    group(213,360,-beat*.036,()=>{
      // Pin the feet below the articulated shoulder.
      g.drawImage(body,-178,-323+depth,359,336-depth)
    })
  })
}
export function wildlife(p:Papers){
  p.cards.set('ropeOtter',otter())
  p.cards.set('saltCrab',crab(0))
  for(let i=1;i<=4;i++)p.cards.set('claw'+i,crab(i/4))
  p.cards.set('rootVine',roots(p.get('rootVine')))
  p.cards.set('lampMoth',moths(p.get('lampMoth')))
  for(let i=0;i<=3;i++)p.cards.set('bellBeat'+i,bell(p.get('bellBeast'),i))
}
export function threatPose(b:Beast,t:number,reduced:boolean){
  const end=b.wind?.at??0
  const pct=b.wind?(reduced?1:clamp(1-(end-t)/(C.enemies[b.kind].windup*HZ),0,1)):0
  if(b.kind==='saltCrab'&&b.wind)return 'claw'+Math.min(4,1+Math.floor(pct*5))
  if(b.kind==='ropeOtter'&&b.wind?.tied)return 'ropeBite'
  if(b.kind==='bellBeast')return 'bellBeat'+(b.wind?Math.min(3,1+Math.floor(pct*3)):0)
  return b.kind
}
