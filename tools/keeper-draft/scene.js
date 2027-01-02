import {at,pose,poseStep,clamp,ramp,pulse,rad,mix,between,pi,target,isWeapon,hitStep} from './motion'
import {drawKeeper} from './actor'
import {ink,straw,ivory,sea,rust,rope,log,bundle,twig,herb,flame,lamp,strap} from './ink'

export function burst(k,x,y,age,material='wood',force=1){
  if(age<0||age>=8)return
  const u=age/8
  const wet=material==='water',stone=material==='stone',soil=material==='soil'
  const colors=wet?['#bff7e3','#569eab']:stone?['#fff0a0','#ef8935']:soil?['#a36c39','#6e4424']:['#f3bc67','#b16a2d']
  const edge=wet?'#426967':stone?'#9d592c':'#663921'
  k.fade(1-u*u,()=>{
    for(let i=0;i<(soil?6:10);i++){
      const spin=i*.732+u*(i%2?-2.7:3.5)
      const dx=(i%2?-1:1)*(4+((i*31)%38)*u)*force
      const dy=(-u*(34+((i*23)%54))+52*u*u)*force
      k.put(x+dx,Math.min(-2,y+dy),spin/rad,()=>{
        if(wet||soil)k.disc(0,0,1.3,2.1,colors[i%2],.72,edge)
        else k.path(i%3?'M-4 0L1-1.5L4 1L-2 2Z':'M-2-2L4 2L1 3Z',colors[i%2],.8,edge)
      },(.78+(i%3)*.15)*(1-u*.5))
    }
  })
}
function stump(k,x,y,step,cancel,heavy=false){
  const {put,path,grad,disc,line}=k
  const split=!cancel&&!heavy?ramp(step,105,112):0
  const hits=heavy?0:Math.min(cancel?2:4,Math.floor((step+15)/30))
  put(x,y,0,()=>{
    const lo=-y
    disc(0,lo-1,49,7,'#4730223b')
    put(0,lo-30,0,()=>{
      path('M-29 0L29 0Q28 17 36 26Q21 33-3 31L-38 28Q-29 16-29 0Z',grad(-29,0,20,10,'#683820','#ba6833','#7d4326'),2.5)
      path('M-25 13L-21 18L-25 29L-34 27ZM0 5L7 25L4 30L-1 27Z','#623620',0)
      line('M-15 10L-17 24M-10 18L-9 28M14 10L19 27M23 21L24 28','#e29851',1.9)
      disc(0,1,30,9,'#ecb86d',2.4)
      disc(0,1,23,6,'#dc9251',1.4,'#9b5933')
      disc(0,1,13,3,'#f4c385',1.5,'#ae6632')
      line('M-34 28L-39 31M28 22L35 29','#613720',2.2)
    })
    if(!heavy){
      const height=lo-28
      k.fade(1-ramp(step,115,121)*(cancel?0:1),()=>{
        for(const dir of [-1,1])put(dir*(7+split*15),height,dir*split*41,()=>{
          path(`M-8 0L-8 ${-height}H8L8 0Q0 5-8 0Z`,dir<0?'#96603b':'#c5783f',1.75)
          disc(0,-height,8.15,4.1,'#ffcf79',1.6)
          line([[dir*2,1],[dir*4,-height*.74]],'#70391d',1.1)
          line([[-dir*4,-2],[-dir*3,-height*.8]],'#eca455',1.2)
        })
        if(hits&&split===0)line([[0,-3],[-1,2],[2,4],[-1,5+hits*2]],'#42291e',1.8)
      })
    }else{
      put(0,-y-30,0,()=>{
        path('M-23 2L-19-14L14-15L26-6L23 4L11 9L-16 8Z','#657a77',2.45)
        path('M-19-13L14-15L22-9L-14-5Z','#b7c4ac',1.5)
        line('M-12-3L-6 0L-8 6M10 3L16 2L20-4','#394847',1.4)
      })
    }
  })
}
function practicePost(k,x,y,recoil=0){
  const {line,disc,put,path}=k
  disc(x+13,1,31,5,'#2c151735')
  put(x+13,-1,recoil,()=>{
    strap(k,[0,-3],[0,-107],11)
    path('M-6-16L-17-1H-7L0-8L7-1H16L7-19Z','#99542e',2)
    put(0,y,0,()=>{
      path('M-10-25L5-29L17-22L18 17L7 26L-10 24Z','#95502b',2.5)
      disc(-6,0,12,27,'#deb466',2.2)
      disc(-8,0,8,21,'#d68e42',1.6,'#895526')
      disc(-9,0,5,14,'#f8ce83',1.75,'#a45727')
      disc(-10,0,3.5,7.4,'#8c4126',1.6)
      for(const d of [-1,1]){
        line([[2,d*14],[15,d*16]],ink,6);line([[2,d*14],[15,d*16]],'#ead596',3)
      }
    })
  })
}
export function trainingTarget(k,id,s,hit=true){
  const [x,y]=target(id),age=s-hitStep(id)
  const j=hit?pulse(age,0,.85,4):0
  if(id==='spear')practicePost(k,x+3,y,j*5)
  else stump(k,x,y+3*j,s,true,true)
}
function objectBefore(k,p,id,s,opt){
  const {line,disc,put,path,grad}=k
  if(['chop','break'].includes(id)){
    const age=(s+15)%30
    const [x,y]=target('hatchet')
    stump(k,x-(p.retreat||0),y+(id==='break'&&s>70?0:pulse(age,0,.8,3)*1.3),s,id==='break')
  }
  if(isWeapon(id)&&!opt.miss&&!opt.practice)trainingTarget(k,id,s,true)
  if(id==='bucket'){
    put(66,0,0,()=>{
      disc(0,0,54,6,'#3a251f37')
      path('M-35 0V-31L36-29V0Q-3 5-35 0Z','#778880',2.5)
      line('M-34-15L36-12M-18 0L-18-14M-5-14V-27M17 0V-13','#3f4440',2)
      path('M28-27V-112H36V-26Z','#945435',2.5)
      path('M36-109H-2L-7-120L41-117Z','#bd773f',2.6)
      disc(2,-112,7,7,'#987342',2)
      disc(2,-112,2,2,'#412e24')
      disc(0,-29,40,11,'#b9b99a',2.5)
      disc(0,-28,30,7.8,'#254a4f',1.85)
      disc(0,-26,23,4,'#548e94')
      line('M-16-27L-4-26M9-25H17','#9bd1c8',1.15)
    })
  }
  if(id==='repair'){
    put(80,0,0,()=>{
      disc(16,0,51,6,'#47271837')
      for(let i=0;i<4;i++)put(7+i*17,0,i%2?6:-3,()=>{
        path('M-8-13L4-14L6-3H-7Z','#b26a36',1.85)
        line('M-5-10H2','#f4c17b',1.3)
      })
      strap(k,[-13,-2],[-13,-77],11);strap(k,[57,-2],[57,-61],7)
      rope(k,[-15,-57],[28,-21-15*ramp(s,37,45)],[56,-50],3.3)
      line('M-19-65L-5-62M-20-59L-5-55','#e6c68d',3)
    })
  }
  if(id==='pot'){
    put(92,0,0,()=>{
      disc(-1,-1,41,5,'#3a271f44')
      strap(k,[-25,-1],[-18,-20],5);strap(k,[23,-1],[18,-20],5)
      path('M-32-32Q-28-4 0-5Q29-4 32-32Z','#495350',2.8)
      line('M-23-22Q-17-12-2-11','#83958a',2.3)
      disc(0,-32,33,8,'#829084',2.4);disc(0,-32,27,5.8,'#282c2a',1.3)
      if(s>=8)disc(0,-32,25*ramp(s,8,13),5,'#68adb0')
    })
  }
  if(id==='rack'){
    disc(85,1,58,5,'#2b211433')
    strap(k,[69,-1],[71,-101],6)
    strap(k,[127,-1],[119,-97],6)
    strap(k,[56,-90],[135,-87],7)
    rope(k,[70,-86],[91,-72],[120,-84])
    line('M66-95L77-86M67-90L75-96M114-92L125-86','#f1c983',3)
  }
  if(['sow','pick'].includes(id)){
    disc(52,-1,24,5,'#47331e33')
    path('M31-1L36-7L48-8L52-5L62-9L74-1Q51 5 31-1Z','#935d34',1.85)
    line('M37-3L43-5M57-5H65','#e0a055',1.45)
    if(id==='pick'&&s<27)herb(k,53,-10,-5-7*pulse(s,18,24,28))
    if(id==='sow'&&s>=7){
      twig(k,52,-17,1+Math.sin((s-7)*.91)*6*(1-ramp(s,7,16)),.89)
      herb(k,52,-26,-5,.42)
    }
  }
  if(id==='salvage'&&s<33){
    const r=ramp(s,12,31)
    put(53,0,-3,()=>{
      const w=(1-r)*64+5
      path(`M0-12L${w}-15L${w+9}-2L0 0Z`,'#cf9c49',2.1)
      for(let n=0;n<w;n+=6)line([[n,-11],[n+5,-3]],'#82572c',1.25)
    })
  }
  if(id==='store'||id==='unload'){
    put(79,0,0,()=>{
      disc(0,0,45,5,'#452b2036')
      if(id==='store'){
        path('M-24-31L-14-64L34-67L26-31Z','#985032',2.25)
        path('M-18-34L-10-58L29-61L23-34Z','#683c28',1.6)
      }
      strap(k,[-23,-1],[-23,-32],6);strap(k,[24,-1],[24,-32],6)
      path('M-34-32L-25-41L31-40L34-32Z','#5e371f',2.3)
    })
  }
  if(id==='rescue'){
    put(54,-1,0,()=>{
      disc(0,1,40,4,'#4b281931')
      path('M-23-22L12-27Q31-25 31-15V-5L-21 0Z','#94a895',2.4)
      disc(-20,-11,9,11,'#e7d7b3',2.3)
      disc(-20,-11,5,7,'#bc9663',1.25)
      line('M-10-20L-7-2M6-24L9-6','#345855',2.4)
    })
  }
  if(id==='rest'){
    put(38,0,0,()=>{
      disc(21,-1,91,8,'#42291f28')
      path('M-102-158L36-160L98-6L69-9L23-126L-100-133Z','#426862',2.8)
      path('M-106-146L-88-176L21-176L41-156L52-137Q13-133-39-139L-81-126L-116-135Z','#396960',2.8)
      line('M-109-139L-84-132L-35-145L45-143','#9bc5a1',3)
      strap(k,[36,-2],[29,-149],7)
      rope(k,[43,-135],[78,-68],[112,-2],1.9)
    })
  }
  if(id==='fire'){
    put(81,0,0,()=>{
      disc(0,0,41,6,'#321e2040')
      path('M-20-42L-29-4H33L21-44Z','#564735',2.5)
      path('M-16-40L-21-13H23L16-40Z','#774a2d',2.2)
      path('M-31-56H24L21-31H-28Z','#593b28',2.85)
      path('M-35-52H-3V-39H-33Z','#271e1b',2.1)
      path('M-32-13L28-16L35-5L-36-4Z','#b68042',2.4)
      lamp(k,0,-58,ramp(s,7,12),s,1.98)
      if(s>=7) {
        k.glow(-22,-47,16,'#ff9d42bb')
        line('M-28-43L-15-44','#f9a33d',1.6)
      }
    })
  }
}


function held(k,p,id,s){
  const {path,line,disc,put}=k
  const [x,y]=p.r
  if((id==='pick'&&s>=27&&s<41)||(id==='eat'&&s<12)){
    const eat=id==='eat'
    const size=eat?.68*(1-ramp(s,7,12)):1-ramp(s,38,41)
    herb(k,x+(eat?2:0),y,eat?-19:-9,size)
  }
  if(id==='craft'&&s>=4&&s<41){
    const tension=pulse(s,21,30,38)
    rope(k,p.l,[mix(x,p.l[0],.5),y+27*(1-tension)],p.r,2.6)
    put(x,y,0,()=>{
      for(let i=0;i<3;i++)disc(-3*i,6,9,8,null,2.2,'#e4ad56')
    })
  }
  if(id==='repair'){
    const hand=s>=12&&s<61?p.r:[68,-59]
    rope(k,[67,-58],[mix(67,hand[0],.5),mix(-58,hand[1],.5)+24*(1-ramp(s,32,45))],hand,3)
    if(s>=21)line('M60-54L74-61M60-57L73-55','#f9cd83',2.7)
  }
  if(id==='heal'&&s>=5){
    const [wx,wy]=p.l
    line([[wx-15,wy-3],[wx-10,wy+3],[wx-3,wy+1]],'#5c4933',10)
    line([[wx-15,wy-3],[wx-10,wy+3],[wx-3,wy+1]],ivory,7)
    if(s<19)rope(k,p.r,[x+6,y+3],[wx-10,wy-3],3.2,'#e5d4a8')
  }
  if(id==='rescue'&&s>=7){
    const tie=between(p.r,[48,-26],ramp(s,16,18))
    rope(k,tie,[46,-28],[56,-13],5,ivory)
    if(s>=16)rope(k,[41,-22],[48,-21],[50,-10],4,ivory)
  }
  if(id==='salvage'&&s>=10&&s<41){
    if(s<30)rope(k,p.r,[x+24,y+6],[65,-8],7,'#c28d3c')
    put(x+6,y,17,()=>{
      path('M-4-7H24Q28-3 25 8L-4 9Z','#dba94f',2)
      disc(-4,1,8,9,'#f2c166',2)
      line('M-9 4Q-12-4-4-4Q3-4-3 5M14-6L14 8','#986339',1.8)
    },.7+.3*ramp(s,10,30))
  }
  if(id==='bait'){
    const u=clamp((s-7)/10)
    const [cx,cy]=s<7?p.r:[55+89*u,-100+94*u-130*u*(1-u)]
    if(s>=7)disc(cx,0,8*u+3,1.9,'#5b391f45')
    put(cx,cy,25+u*260,()=>{
      path('M-6-2Q-5-10 3-6L7-1L4 5L-3 6Z','#dd7c46',2)
      line('M-4 3L4-4M-5 0L1-5',ivory,1.6)
    })
  }
  if(id==='drop'&&s<35){
    if(s>=7&&s<25){
      const u=clamp((s-7)/4)
      twig(k,43+10*u,-44+36*u*u,74+12*u)
    }else twig(k,x,y,p.tool)
  }
  if(id==='sow'&&s<7)twig(k,x,y,p.tool,.89)
  if(['store','fire','rack','unload'].includes(id)){
    const rack=id==='rack',fire=id==='fire',q=fire?7:rack?7:id==='store'?10:13
    const back=poseStep(p,-36,-27)
    const a=between(back,[26,-76],ramp(s,fire?1:3,q*.65))
    const b=rack?[65,-83]:fire?[65,-49]:[76,-45]
    const pickup=rack?ramp(s,21,25):0
    const atTarget=between(a,b,ramp(s,q*.65,q))
    const [cx,cy]=between(atTarget,back,pickup)
    const scale=fire?.76*(1-ramp(s,6,8)):1
    if(scale>.01){
      if(fire)log(k,cx,cy,scale,-9)
      else bundle(k,cx,cy,.9,-6+pickup*9,rack)
    }
    if(rack&&s>=7&&s<=21){
      const t=(s-7)%7
      disc(cx-6,cy+20+t*t,1.6,2.4,'#81cacc',.95)
    }
  }
}
function finish(k,p,id,s,options){
  const {disc,put,glow,line,path,fade}=k
  if(id==='bucket'){
    put(66,0,0,()=>{
      path('M-38-30Q-16-17 38-30L35-20Q-6-9-37-21Z','#a6a787',2)
      line('M-16-22L-15-17M13-22L14-17','#5d594a',1.8)
    })
  }
  if(id==='store'){
    put(79,0,0,()=>{
      path('M-33-32H34L32-2L-32-3Z','#99542d',2.65)
      line('M-31-23H31M-30-13H32','#552d23',2)
      line('M-29-29L-14-29M6-19L26-19','#db913f',1.6)
      for(const x of [-24,24])strap(k,[x,-4],[x,-30],4,'#69615a')
      path('M-6-34L6-34L4-21L-4-21Z','#c79151',1.8)
    })
  }
  if(id==='pot'&&s>=7.4&&s<=14){
    const a=at(p.r,p.tool,14,12)
    const w=4.6*pulse(s,7.4,9,14)
    const pour=new Path2D()
    pour.moveTo(...a);pour.quadraticCurveTo(91,-57,90,-31)
    path(pour,null,w+1,'#37636b');path(pour,null,w,'#93dae3')
    line([[89,-33],[97,-34]],'#e5fbde',2)
  }
  if(!options.fx)return
  if(['chop','break'].includes(id)){
    for(const t of (id==='chop'?[15,45,75,105]:[15,45])){
      burst(k,...target('hatchet'),s-t,'wood')
    }
  }
  if(isWeapon(id)){
    const t=hitStep(id)
    if(!options.miss){
      const [x,y]=target(id)
      burst(k,x,y,s-t,id==='hammer'?'stone':'wood',.82)
      fade(1-clamp((s-t)/2.3),()=>{
        if(s<t)return
        glow(x,y,25,'#fff1afba')
        disc(x,y,4,4,'#fff3bf')
      })
    }
  }
  if(id==='hurt'||id==='down'){
    const o=pulse(s,6.8,7.4,10.3)
    if(o)fade(o,()=>glow(20,-84,43,'#ff702bcb'))
  }
  if(id==='down')burst(k,42,-7,s-20,'soil',.52)
  if(id==='pick')burst(k,53,-7,s-28,'soil',.59)
  if(id==='bucket'){burst(k,62,-27,s-20,'water',.56);burst(k,63,-34,s-26,'water',.38)}
  if(id==='pot')burst(k,89,-31,s-9,'water',.56)
  if(id==='bait')burst(k,144,-4,s-17,'soil',.4)
  if(id==='sow')burst(k,48,-4,s-14,'soil',.46)
  if(id==='fire'){
    for(const t of [7,19,33])if(s>=t&&s<t+8){
      const u=(s-t)/8
      fade(1-u,()=>{
        for(let j=0;j<4;j++)disc(81+(j%2?-1:1)*(2+j*6)*u,-80-u*(18+j*9),1.3,2,'#ffe797')
      })
    }
  }
}
export function perform(k,id,s,opt={fx:true,miss:false}){
  const p=opt.pose||pose(id,s,opt.miss)
  if(opt.plain){drawKeeper(k,p,id,s);return}
  drawKeeper(k,p,id,s,{
    behind:()=>objectBefore(k,p,id,s,opt),
    held:()=>held(k,p,id,s),
    front:()=>finish(k,p,id,s,opt)
  })
}
