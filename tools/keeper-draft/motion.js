// Geometry uses paper units with the foot line at y=0. A positive angle points the local up-axis to the right.
// Only one side is authored. The renderer reflects the whole performance about its foot anchor.
export const pi=Math.PI,rad=pi/180
export const clamp=(v,lo=0,hi=1)=>Math.max(lo,Math.min(hi,v))
export const mix=(a,b,p)=>a+(b-a)*p
export const smooth=x=>clamp(x)**2*(3-2*clamp(x))
export const ramp=(s,a,b)=>smooth((s-a)/(b-a))
export const pulse=(s,a,b,c)=>ramp(s,a,b)*(1-ramp(s,b,c))
export const at=([x,y],angle,dx,dy)=>[x+dx*Math.cos(angle*rad)-dy*Math.sin(angle*rad),y+dx*Math.sin(angle*rad)+dy*Math.cos(angle*rad)]
export const between=(a,b,t)=>[mix(a[0],b[0],t),mix(a[1],b[1],t)]
export const reach=(p,d)=>at(p.r,p.tool,0,-d)
export const contact={
  hatchet:{edge:[24,-40],grip:[63,-77],angle:102},
  hammer:{edge:[22,-46],grip:[65,-78],angle:102},
  spear:{edge:[0,-88],grip:[78,-82],angle:90}
}
export const target=id=>{const d=contact[id];return at(d.grip,d.angle,...d.edge)}
export const isWeapon=id=>id==='spear'||id==='hammer'
export const readyAgain=id=>id==='spear'?14:id==='hammer'?25:Infinity
export const hitStep=id=>id==='spear'?5:id==='hammer'?10:Infinity
export const poseStep=({x,y,a},dx,dy)=>at([x,y],a,dx,dy)
export const shoulder=(p,near)=>poseStep(p,near?6:-5,-38)
export function series(s,rows){
  let i=1
  while(i<rows.length&&s>rows[i][0])i++
  if(i>=rows.length)return rows.at(-1).slice(1)
  const l=rows[i-1],r=rows[i],w=ramp(s,l[0],r[0])
  return l.slice(1).map((a,k)=>mix(a,r[k+1],w))
}
// [step, hip x/y, spine angle, near wrist x/y, far wrist x/y, tool angle, absolute head angle]
const idle=[0,-51,4,11,-49,22,-58,0,1]
const start=(s=0)=>[s,...idle]
const cut=[
  [0,0,-51,4,32,-74,20,-61,50,4],
  [4,-2,-52,0,37,-91,21,-69,19,-1],
  [9,-6,-54,-6,31,-124,12,-81,-9,-5],
  [11,-6,-54,-6,31,-124,14,-83,-10,-3],
  [13,1,-52,10,48,-105,25,-80,30,4],
  [15,5,-46,27,63,-77,35,-70,102,18],
  [16.1,6,-45,29,63,-77,35,-70,102,19],
  [18,5,-46,26,58,-81,33,-66,94,16],
  [21,3,-46,22,45,-80,26,-61,88,12],
  [26,0,-50,9,38,-78,21,-60,63,6],
  [30,0,-51,4,32,-74,20,-61,50,4]
]
const weapons={
  spear:[
    [0,0,-50,5,33,-77,5,-63,67,0],
    [2,-7,-47,-4,18,-72,-8,-62,75,3],
    [3,-6,-48,-2,22,-76,-6,-66,78,2],
    [4,1,-48,11,55,-81,15,-82,87,4],
    [5,10,-48,22,78,-82,34,-89,90,8],
    [6,10,-47,22,78,-82,34,-89,90,8],
    [8,7,-47,19,61,-82,24,-82,85,7],
    [11,1,-49,10,34,-77,6,-65,72,4],
    [14,0,-50,5,33,-77,5,-63,67,0]
  ],
  hammer:[
    [0,0,-49,7,35,-76,20,-61,52,4],
    [3,-4,-47,1,38,-87,19,-65,27,3],
    [6,-6,-53,-6,34,-118,11,-79,2,-6],
    [7.5,-6,-53,-6,35,-120,14,-80,1,-4],
    [9,2,-50,12,49,-102,31,-74,42,8],
    [10,7,-43,28,65,-78,34,-69,102,20],
    [12,8,-41,31,65,-78,34,-69,102,23],
    [14,6,-42,28,61,-76,33,-66,98,20],
    [17,4,-43,24,54,-74,30,-65,94,16],
    [21,1,-47,15,41,-80,24,-65,68,9],
    [25,0,-49,7,35,-76,20,-61,52,4]
  ]
}
const frames={
  hurt:[start(),start(6),[7,-3,-47,-3,18,-70,22,-67,6,3],[9,-7,-43,-19,10,-86,15,-78,0,-18],[11,-6,-45,-13,9,-82,18,-72,0,-14],[15,-2,-49,1,14,-64,21,-68,0,-1],start(20)],
  down:[start(),start(6),[8,-4,-45,-9,21,-70,14,-68,0,-10],[10,-3,-34,18,35,-49,33,-46,0,13],[13,-3,-23,38,48,-17,43,-27,0,27],[16,0,-17,61,64,-7,54,-10,0,58],[20,1,-14,85,79,-6,47,-8,0,80],[22,1,-15,81,78,-6,45,-8,0,78],[24,1,-13,86,80,-6,46,-8,0,81]],
  rise:[[0,1,-13,86,80,-6,46,-8,0,81],[4,0,-17,67,56,-6,44,-7,0,61],[7,-2,-25,45,55,-6,44,-14,0,38],[10,-2,-30,29,44,-26,27,-32,0,21],[13,0,-41,14,33,-82,27,-60,0,13],[15,0,-49,5,29,-110,23,-61,0,4],start(17)],
  gear:[start(),[4,-2,-50,-4,-13,-67,24,-72,12,-3],[7,1,-49,8,24,-75,13,-65,48,5],[12,0,-50,5,33,-77,7,-65,67,0],[18,0,-50,5,33,-77,7,-65,67,0],[23,-3,-49,1,26,-70,11,-63,32,3],[25,-3,-49,-2,-3,-66,20,-62,12,-4],start(32)],
  eat:[[0,...idle],[3,0,-50,8,25,-67,23,-65,0,3],[6,1,-50,10,37,-97,22,-74,-20,10],[7,1,-50,11,36,-100,24,-78,-22,13],[9,1,-50,10,36,-98,25,-77,-15,11],[12,0,-51,6,31,-81,20,-59,0,4],[15,0,-51,5,22,-65,23,-60,0,2],start(22)],
  heal:[start(),[4,-1,-50,9,11,-62,32,-75,0,11],[7,-1,-50,12,24,-75,37,-78,0,14],[11,-1,-50,12,28,-70,38,-77,0,16],[15,-2,-51,8,14,-81,36,-78,0,8],[18,-1,-51,7,22,-76,35,-76,0,6],start(25)],
  bait:[[0,0,-51,4,12,-52,22,-58,0,1],[4,-6,-48,-6,-32,-86,19,-84,0,-3],[5,-3,-50,0,-24,-101,20,-84,0,1],[7,6,-48,18,55,-100,22,-64,0,5],[10,8,-46,23,61,-78,12,-61,0,12],[14,3,-47,16,36,-63,12,-58,0,10],start(23)],
  drop:[[0,0,-51,4,18,-55,21,-57,24,2],[4,0,-48,12,31,-57,24,-54,49,12],[7,1,-44,21,43,-44,22,-54,74,16],[11,0,-47,14,32,-49,21,-59,86,14],[15,0,-49,14,28,-55,22,-55,86,10],[21,1,-31,31,45,-26,33,-33,84,27],[24,0,-18,50,53,-8,37,-21,83,32],[25,0,-18,50,53,-8,37,-21,83,31],[31,1,-44,18,37,-44,26,-50,60,18],[34,0,-51,6,16,-55,21,-57,26,6],start(39)],
  pick:[start(),[10,0,-31,27,40,-36,33,-42,0,20],[19,2,-20,46,52,-15,46,-22,0,32],[23,2,-19,46,53,-14,47,-21,0,35],[26,2,-19,45,53,-15,47,-21,0,31],[28,-2,-30,27,44,-38,39,-42,-12,20],[32,-3,-45,5,32,-69,26,-73,-16,10],[36,-1,-49,6,27,-61,24,-64,-8,7],[41,0,-51,4,10,-56,20,-63,0,4],start(47)],
  bucket:[[0,0,-50,5,30,-65,17,-59,-7,5],[7,2,-48,18,46,-81,37,-77,7,11],[10,3,-45,26,57,-76,44,-72,13,16],[16,5,-34,38,60,-59,51,-58,13,25],[20,4,-31,38,60,-49,50,-52,8,28],[23,4,-33,39,60,-52,50,-53,7,28],[26,3,-42,22,54,-76,44,-74,4,19],[30,2,-45,14,46,-85,38,-79,-6,11],[35,0,-46,10,40,-69,33,-63,3,7],[41,0,-48,6,32,-59,24,-56,-2,5],[49,0,-48,6,32,-59,24,-56,0,5]],
  craft:[start(),[8,0,-49,11,24,-72,39,-81,0,12],[12,0,-48,12,38,-79,30,-68,0,14],[16,1,-49,10,27,-84,33,-68,0,13],[20,1,-48,12,21,-72,40,-80,0,12],[24,0,-49,10,31,-74,33,-79,0,10],[30,-4,-51,2,-1,-77,42,-81,0,4],[33,-3,-50,3,1,-78,39,-82,0,5],[37,0,-50,8,21,-73,31,-69,0,11],[41,0,-51,4,11,-55,22,-61,0,3],start(47)],
  repair:[start(),[8,1,-44,22,47,-64,38,-62,0,14],[15,3,-40,30,61,-55,51,-60,0,22],[21,3,-39,30,52,-53,56,-61,0,22],[27,3,-39,30,59,-59,49,-61,0,21],[33,3,-41,23,54,-63,44,-57,0,13],[39,0,-45,8,44,-71,28,-69,0,7],[45,-6,-49,-12,23,-75,13,-73,0,-3],[50,-6,-49,-12,23,-75,13,-73,0,-3],[56,-1,-47,10,39,-68,31,-69,0,9],[61,3,-44,22,52,-59,45,-61,0,14],start(69)],
  salvage:[start(),[10,4,-21,49,56,-13,46,-18,0,28],[14,3,-20,45,54,-16,43,-16,0,27],[17,3,-29,35,49,-28,42,-31,0,21],[22,1,-30,31,47,-30,37,-32,0,22],[30,-2,-40,14,34,-51,24,-53,0,17],[34,-4,-46,2,21,-64,15,-69,0,10],[41,-1,-49,6,13,-58,21,-62,0,4],start(47)]
}


const unload=[start(),[4,-3,-47,-5,-17,-78,16,-71,0,-3],[7,2,-46,16,31,-74,38,-70,0,11],[10,4,-39,31,58,-49,48,-48,0,19],[13,4,-40,30,52,-52,45,-49,0,20],[17,0,-49,5,20,-63,25,-61,0,6],start(22)]
Object.assign(frames,{
  store:unload,
  unload:[...unload.slice(0,2),[8,2,-46,16,31,-74,38,-70,0,11],[13,4,-39,31,58,-49,48,-48,0,19],[16,4,-40,30,52,-52,45,-49,0,20],start(20)],
  pot:[[0,0,-48,6,32,-59,21,-57,0,3],[4,1,-47,14,41,-80,40,-50,-12,11],[7,4,-47,25,65,-84,39,-62,45,17],[9,6,-45,27,73,-75,38,-73,92,18],[11,6,-45,27,74,-74,38,-75,100,18],[13,4,-46,24,68,-80,35,-65,66,17],[17,2,-47,13,40,-79,26,-56,19,12],[20,0,-49,6,32,-66,19,-57,-4,4],[26,0,-50,6,32,-65,19,-57,0,4]],
  sow:[[0,0,-51,4,25,-58,20,-56,21,5],[4,0,-32,32,46,-38,37,-41,13,22],[7,1,-19,48,52,-16,44,-20,1,30],[10,0,-19,48,51,-15,45,-14,0,30],[12,0,-22,45,43,-20,35,-19,0,26],[14,1,-16,50,43,-6,39,-13,0,30],[17,1,-21,42,42,-15,36,-19,0,26],start(22)],
  rack:[start(),[3,-2,-48,-4,-14,-79,16,-70,0,-4],[5,0,-50,7,23,-91,27,-84,0,1],[7,3,-47,20,51,-89,42,-88,0,7],[10,2,-48,14,36,-78,29,-79,0,9],start(14),start(16),[21,3,-47,20,51,-89,42,-88,0,7],[23,0,-51,3,22,-96,26,-90,0,-1],[25,-3,-46,-7,-13,-78,16,-72,0,-1],[27,-3,-44,1,-6,-71,22,-62,0,4],start(32)],
  rest:[start(),[5,1,-49,5,28,-91,22,-55,0,6],[8,2,-48,10,40,-116,23,-58,0,12],[13,2,-48,11,40,-115,24,-55,0,14],[18,1,-49,5,28,-82,23,-54,0,5],start(25),start(32)],
  lantern:[start(),[4,0,-49,8,24,-62,30,-59,0,15],[6,0,-49,10,17,-58,31,-56,0,18],[10,0,-49,11,17,-60,29,-61,0,18],start(15),[21,0,-49,9,18,-54,29,-59,0,16],start(26),start(31),[37,0,-49,9,18,-54,29,-59,0,16],start(43)],
  fire:[start(),[2,-2,-49,-8,-13,-76,18,-71,0,-2],[4,1,-49,10,29,-79,28,-75,0,8],[7,3,-42,27,54,-56,45,-57,0,23],[10,3,-42,23,47,-58,40,-59,0,12],[14,-2,-48,-3,24,-72,29,-67,0,0],start(22)],
  rescue:[start(),[5,-2,-30,33,39,-43,37,-37,0,23],[8,0,-22,41,52,-25,42,-26,0,26],[10,0,-22,42,45,-25,56,-31,0,29],[12,0,-23,41,52,-33,43,-25,0,25],[16,-1,-24,38,34,-28,54,-26,0,25],[18,0,-26,37,44,-29,46,-27,0,23],[20,0,-31,31,34,-43,38,-39,0,19]]
})
function base(row=idle){
  const [x,y,a,rx,ry,lx,ly,tool,head]=row
  return {x,y,a,r:[rx,ry],l:[lx,ly],tool,head,ft:[[15,-8],[-15,-8]],toes:[0,0],wind:0,lag:0,hat:0,load:0,open:0,blink:0,item:'',light:0}
}
function breathing(s){
  const o=base()
  const q=Math.cos(s/48*2*pi)
  o.y+=1.12*q
  o.r[1]+=q;o.l[1]+=q
  o.head+=Math.sin((s-2)*pi/24)*1.4
  o.lag+=Math.sin((s-4)*pi/24)*2
  o.blink=pulse(s%48,30.5,32,33.5)
  return o
}
// The fully planted foot slides back relative to the fixed preview camera while the free leg describes an arc.
export function stride(s,times,running){
  const o=base()
  let j=1
  while(j<times.length-1&&times[j]<=s)j++
  const phase=(s-times[j-1])/(times[j]-times[j-1])
  const u=clamp(phase),side=j%2?1:-1,bob=Math.sin(pi*u)
  const lean=running?15:7,width=running?23:17
  o.a=lean+1.7*Math.sin(2*pi*(u-.03))
  o.y=(running?-43:-48)+(running?3:2)*Math.cos(pi*2*(u-.12))
  o.head=(running?7:2)+1.8*Math.cos(pi*2*(u-.22))
  o.ft=[];o.toes=[]
  for(const d of [1,-1]){
    const plant=d===side
    const progress=plant?(running?Math.min(1,u*1.37):u):smooth(u)
    const travel=(plant?1:-1)*(1-2*progress)
    const lift=plant?(running?9*Math.sin(pi*clamp((u-.64)/.36)):0):(running?21:10)*bob
    o.ft.push([travel*width+d*3,-8-lift])
    o.toes.push(plant?(running?26*ramp(u,.55,.95):6*ramp(u,.7,1)):18*Math.sin(2*pi*u)-3)
  }
  const swing=side*Math.cos(pi*u)
  o.r=[(running?19:10)-swing*(running?30:23),(running?-66:-52)-Math.abs(swing)*(running?9:4)+swing*5]
  o.l=[(running?17:11)+swing*(running?30:22),(running?-65:-53)-Math.abs(swing)*5-swing*5]
  o.wind=(running?28:11)+Math.sin((u-.24)*pi*2)*4
  o.lag=4*Math.sin((u-.32)*2*pi)
  return o
}
const stroll=[0,5,10,14,19,23,28,32,37]
const sprint=[0,5,9,13,17,21,26,30,34,38]
export function armed(p,item,wave=0){
  if(!isWeapon(item))return p
  const row=weapons[item][0]
  p.item=item
  p.r=[row[4]+wave*2,row[5]+wave*2]
  p.tool=row[8]+3*wave
  p.l=reach(p,item==='spear'?-27:-15)
  return p
}
// The supporting palm remains planted while the other hand collects the fallen hat.
function recoverHat(o,s){
  const seated=at(poseStep(o,4,-65),o.head,0,-14)
  const angle=-6+o.head*.86+o.lag*.49
  const [x,y,a]=series(s,[[0,132,-10,-1],[2,132,-10,-1],[4,121,-26,-8],[7,104,-78,-17],[10,65,-115,-7],[13,...seated,angle]])
  o.cap=[x,y,a]
  const palm=at([x,y],a,-47+19*ramp(s,6,13),5)
  o.r=between(o.r,palm,ramp(s,0,2)*(1-ramp(s,14,16.5)))
  o.grasp=s>1.75&&s<14.7
  o.l=between(o.l,[45,-7],ramp(s,0,2)*(1-ramp(s,6,9)))
}
export function pose(id,s,miss=false){
  if(id==='idle')return breathing(s)
  if(id==='walk'||id==='run')return stride(s,id==='run'?sprint:stroll,id==='run')
  if(id==='torch'){
    const o=s>=12&&s<30?stride(s,[11,16,21,25,30],false):breathing(s)
    const raised=ramp(s,2,8)*(1-ramp(s,30,36))
    o.r=[12+24*raised,-51-raised*34+(o.y+51)*.5]
    o.tool=14+Math.sin(s/2)*3
    o.item=s>=4&&s<35?'tinder':''
    o.light=ramp(s,5.8,6.9)*(1-ramp(s,33,35))
    return o
  }
  if(id==='chop'||id==='break'){
    const cancel=id==='break',n=s%30
    const o=base(series(n,cut))
    o.l=reach(o,-13)
    o.item='hatchet'
    o.wind=11*pulse(n,11,16,25);o.lag=6*Math.sin((n-3)*pi/15)
    if(cancel&&s>=71){
      const v=s<84?stride(s,[71,76,81,86],false):breathing(s)
      const u=ramp(s,71,76)
      o.r=between(o.r,[29,-70+Math.sin(s*.58)*2],u)
      o.l=between(o.l,v.l,u)
      o.tool=mix(o.tool,56,u)
      o.ft=o.ft.map((pt,i)=>between(pt,v.ft[i],ramp(s,71,73)*(1-ramp(s,81,84))));o.toes=v.toes
      for(const k of ['x','y','a','head','wind','lag'])o[k]=mix(o[k],v[k],u)
      o.retreat=17*ramp(s,71,84)
    }else if(!cancel&&s>=120){
      Object.assign(o,base(cut[0].slice(1)))
      o.a+=5*pulse(s,120,123,129)
      o.l=reach(o,-13)
      o.load=3*ramp(s,120,122)
      o.item='hatchet'
    }
    return o
  }
  if(isWeapon(id)){
    const heavy=id==='hammer',o=base(series(s,weapons[id]))
    o.item=id
    const a=heavy?10:5
    o.wind=(heavy?13:18)*pulse(s,a-3,a+.5,a+5)
    o.lag=6*pulse(s,a-2,a+1,a+6)-3*pulse(s,0,a-3,a)
    o.ft[0][0]+=heavy?3:10*pulse(s,1,5,14)
    if(miss){
      const release=pulse(s,a-1,a+2,a+6)
      o.a+=release*3;o.tool+=release*(heavy?8:2)
    }
    o.l=reach(o,heavy?-15:-26)
    return o
  }
  const o=base(series(s,frames[id]))
  o.lag=2*Math.sin((s-3)*.33)
  if(id==='gear'){
    if(s>=7&&s<24){o.item='spear';o.l=reach(o,-24)}
  }else if(id==='hurt'){
    o.blink=pulse(s,6,8,14);o.lag=-8*pulse(s,6,10,17)
  }else if(id==='down'||id==='rise'){
    const down=id==='down'
    const f=down?ramp(s,9,19):1-ramp(s,4,15)
    o.ft=[between([15,-8],[-26,-7],f),between([-15,-8],[-52,-7],f)]
    o.toes=[-5*f,3*f]
    o.y=Math.min(o.y,-23*Math.sin(o.a*rad)-11*Math.cos(o.a*rad)-1.5)
    if(down)o.hat=ramp(s,13,20)
    else recoverHat(o,s)
    o.blink=down?ramp(s,7,10):1-ramp(s,1,5)
    o.open=1;o.fold=f
  }else if(id==='bucket'||id==='pot'){
    o.item='bucket'
    o.water=id==='bucket'?ramp(s,20,26):1-ramp(s,7,13)
  }else if(id==='rest')o.blink=pulse(s,8,9,11)
  else if(id==='lantern')o.light=ramp(s,5.8,7)*(1-ramp(s,20.8,22))+ramp(s,36.8,38)
  if(['pick','sow','drop','salvage','rescue'].includes(id))o.open=1
  return o
}
