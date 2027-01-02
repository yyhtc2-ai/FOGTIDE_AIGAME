export const ink='#35231d', ivory='#fff0c7', straw='#f6b33f', rust='#a34425', sea='#327878'
const fixedPaths=new Map()
const path2d=s=>{
  if(!fixedPaths.has(s)){
    if(fixedPaths.size>460)fixedPaths.delete(fixedPaths.keys().next().value)
    fixedPaths.set(s,new Path2D(s))
  }
  return fixedPaths.get(s)
}
export function pen(g){
  g.lineJoin='round';g.lineCap='round'
  const put=(x,y,angle,cb,sx=1,sy=sx)=>{
    g.save();g.translate(x,y);g.rotate(angle*Math.PI/180);g.scale(sx,sy);cb();g.restore()
  }
  const shape=(p,c,w,color)=>{
    if(c){g.fillStyle=c;g.fill(p)}
    if(w){g.lineWidth=w;g.strokeStyle=color;g.stroke(p)}
  }
  function path(s,c,w=2.6,color=ink){
    const p=typeof s==='string'?path2d(s):s
    shape(p,c,w,color)
  }
  const line=(s,c=ink,w=1.5)=>{
    if(typeof s==='string')return path(s,null,w,c)
    const p=new Path2D()
    for(let i=0;i<s.length;i++)i?p.lineTo(...s[i]):p.moveTo(...s[i])
    shape(p,null,w,c)
  }
  const disc=(x,y,rx,ry,c,w=0,color=ink,angle=0)=>{
    const p=new Path2D()
    p.ellipse(x,y,Math.max(.01,rx),Math.max(.01,ry),angle,0,Math.PI*2)
    shape(p,c,w,color)
  }
  function grad(x,y,x2,y2,...stops){
    const b=g.createLinearGradient(x,y,x2,y2)
    stops.forEach((color,i)=>b.addColorStop(i/(stops.length-1),color))
    return b
  }
  function glow(x,y,r,c){
    const b=g.createRadialGradient(x,y,0,x,y,r)
    b.addColorStop(0,c);b.addColorStop(1,'#ffb34300')
    disc(x,y,r,r,b)
  }
  const fade=(opacity,fn)=>{
    if(opacity<=0)return
    g.save();g.globalAlpha*=Math.min(1,opacity);fn();g.restore()
  }
  return {g,path,line,disc,put,grad,glow,fade}
}
export function rope(k,a,mid,b,w=2.4,color='#e2ac65'){
  const p=new Path2D()
  p.moveTo(...a);p.quadraticCurveTo(...mid,...b)
  k.path(p,null,w+2,ink);k.path(p,null,w,color)
}
export function strap(k,a,b,w=5,col='#96542d'){
  const {line}=k
  line([a,b],ink,w+3.8);line([a,b],col,w)
  line([[a[0]+.9,a[1]],[b[0]+.9,b[1]]],'#efb866',.95)
}
export function log(k,x,y,size=1,angle=0,wet=false){
  k.put(x,y,angle,()=>{
    const {path,line,disc}=k
    path('M-20-6L16-7Q23-7 23 0Q22 7 17 7L-20 6Z',wet?'#765247':'#b36a35',1.9)
    path('M-18 .5Q0 3 21-1L20 5L-18 6Z',wet?'#4d4140':'#85422a',0)
    line('M-9-4L-3-4M1-4L14-5M4 3L16 2',wet?'#9d8779':'#edaa53',1.2)
    disc(-18,0,6,6.7,wet?'#c2986a':'#f4cb86',1.9)
    line('M-21 2Q-24-3-17-4Q-13-2-16 2Q-19 4-20 0','#9c6337',1.1)
  },size)
}
export function bundle(k,x,y,size=1,angle=-7,wet=false){
  k.put(x,y,angle,()=>{
    log(k,1,-7,1,-3,wet);log(k,-3,3,.95,3,wet);log(k,3,12,.93,0,wet)
    k.line('M3-13L6 18M9-12L12 18',ink,4.6)
    k.line('M3-13L6 18M9-12L12 18','#ead194',2.1)
    if(wet){
      k.path('M-5-2Q3 8-2 11Q-9 11-5-2M16 7Q22 14 18 17Q12 18 16 7Z','#81c9ca',1.3)
    }
  },size)
}
export function twig(k,x,y,angle=0,size=1){
  k.put(x,y,angle,()=>{
    k.path('M-2 16L-2 1L-9-7L-7-9L-2-5L-3-17L1-18L2-9L8-15L10-13L1-3L2 15Z','#a36237',1.8)
    k.line('M0 12L0-3','#f2ba66',1.2)
  },size)
}
export function herb(k,x,y,angle=0,size=1){
  k.put(x,y,angle,()=>{
    for(const i of [-1,1,0])k.put(0,0,40*i,()=>{
      const len=i===0?1:.82
      k.put(0,0,0,()=>{
        k.path('M0 1Q-13-9-6-19L-4-16Q-4-24 3-27Q11-11 0 1Z',i===0?'#81aa48':i>0?'#6c963e':'#3f784c',1.8)
        k.line('M0-2Q-2-10 2-20','#d3dc7d',1.5)
      },len)
    })
    k.path('M-2-2L3-2L2 5L-3 5Z','#f5db9a',1.35)
  },size)
}
export function flame(k,x,y,r,s){
  if(r<=.01)return
  k.glow(x,y-11*r,35*r,'#ffad388f')
  k.put(x,y,Math.sin(s*.7)*5,()=>{
    k.path('M-2 0Q-14-3-9-19L-5-13Q2-19-1-32Q10-24 6-14L10-18Q15 0-2 0Z','#ff8224',1.6,'#983d1c')
    k.path('M-2-1Q-9-6 0-17Q2-12 5-10Q8-3-2-1Z','#fff1a4',0)
    k.line('M2-6L0-9','#fffbe4',2.7)
  },r*(1+.06*Math.sin(s*.82)),r*(1+.08*Math.sin(s*.71)))
}
export function lamp(k,x,y,f,s,size=.8){
  k.put(x,y,0,()=>{
    k.line('M-6-21Q-11-40 1-39Q12-39 6-21',ink,5)
    k.line('M-6-21Q-11-40 1-39Q12-39 6-21','#d09b4a',2)
    k.path('M-12-22H12L9-1H-9Z','#49524b',2.8)
    if(f>0){k.glow(0,-10,35*f,'#ffc041d5');k.path('M-10-20H10L7-3H-7Z','#f6a52b',0);flame(k,0,-4,.53*f,s)}
    k.line('M-7-19L-5-4M7-19L5-4',ink,2)
    k.path('M-15-22L-9-29L9-29L15-22ZM-11-3L10-3L13 2L-14 2Z','#a77036',2.5)
    k.line('M-10-24L7-25M-8-1L1-1','#ffe0a2',1.45)
  },size)
}
export function pail(k,x,y,tilt,fill){
  k.put(x,y,tilt,()=>{
    const {path,line,disc}=k
    line('M-15 16Q-15-17 15 16',ink,4.7)
    line('M-15 16Q-15-17 15 16','#d9ab6b',2.2)
    path('M-17 13L16 13L12 40Q-1 45-13 40Z','#b86d36',2.6)
    path('M-16 16L-8 19L-6 41L-13 40Z','#7b452a',0)
    line('M-9 17L-7 40M-2 18L-2 41M7 18L6 39M13 18L10 38','#693d2d',1.45)
    for(const d of [0,11])k.put(0,d,0,()=>path('M-16 21Q0 26 15 21L14 25Q0 30-16 25Z','#6c847d',1.35),1-d*.011,1)
    disc(0,13,16.5,5.9,'#522f23',2.1)
    if(fill>.015){
      disc(0,13,15*fill,4.3*fill,'#4f9ea6')
      line([[-9*fill,13],[-3*fill,14],[6*fill,13]],'#bbf0ed',1.24)
    }
  })
}
export function iron(k,item,x,y,angle,s,light=0){
  k.put(x,y,angle,()=>{
    const {path,line,disc,grad}=k
    const steel=grad(0,-64,0,-19,'#c4dbcf','#829998','#50605f')
    if(item==='tinder'){
      strap(k,[0,13],[0,-30],5)
      path('M-8-40L-3-45L8-41L5-27L-5-27Z','#783e24',2)
      line('M-5-37L6-34M-4-32L4-30','#f5bf71',2)
      flame(k,0,-41,light,s)
      return
    }
    const heavy=item==='hammer',long=item==='spear'
    strap(k,[0,long?50:heavy?26:21],[0,long?-72:heavy?-48:-47],heavy?8:6)
    line('M-3 13L3 11M-3 17L3 15','#4d3426',1.5)
    if(heavy){
      path('M-22-58L14-60L22-54V-37L16-31L-21-33L-25-38L-25-52Z',steel,3.1)
      path('M-24-52L-20-58L13-60L21-54L14-51Z','#b9cdc3',1.5)
      path('M-24-40Q-6-35 16-39L21-43L22-37L16-31L-21-33Z','#4d5c59',1.4)
      path('M-6-57L5-58L6-32H-6Z','#956237',2.1)
      disc(-.5,-45,3.8,4,'#e3aa54',1.6)
      line('M11-49L14-46L18-47M-18-39L-16-43','#374744',1.3)
    }else if(long){
      path('M0-88L4-67Q12-65 14-83L17-74Q15-59 5-56L3-49L-4-49L-6-56Q-17-58-17-74L-13-83Q-13-65-4-67Z',steel,2.7)
      line('M-14-72Q-12-63-5-62M0-77V-65','#eaede0',1.8)
      path('M-6-57L5-57L5-49L-5-49L-12-40L-13-46L-19-43Q-15-52-6-53Z','#bf452a',1.9)
      line('M-4-54L4-54M-3 35L3 34M-3 40L3 39','#ffce70',1.75)
    }else{
      path('M-9-52L7-53Q13-46 23-46Q27-32 16-23L7-33L-8-34Z',steel,2.8)
      path('M18-47L23-46Q27-32 16-23L12-28Q21-37 18-47Z','#e2e3c8',1.55)
      line('M-5-48L4-49L7-46M10-35L12-33','#d3ded2',1.7)
      path('M-5-34H5V-27H-4Z','#ce944c',1.8)
      disc(-2,-42,2.4,2.4,'#d9a64b',1.2)
    }
  })
}
