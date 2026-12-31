import {C,keys,type Item} from '../../packages/contracts'

export type Ink = CanvasRenderingContext2D
export type Paper = HTMLCanvasElement
export function fabric(w:number,h:number,draw?:(g:Ink)=>void):Paper{
  const a=document.createElement('canvas')
  a.width=w;a.height=h
  if(draw)draw(a.getContext('2d')!)
  return a
}
export function brush(g:Ink){
  const stroke='#36251f'
  g.lineCap='round';g.lineJoin='round'
  const path=(d:string,fill:string,width=3,color=stroke)=>{
    const p=new Path2D(d)
    if(fill){g.fillStyle=fill;g.fill(p)}
    if(width){g.lineWidth=width;g.strokeStyle=color;g.stroke(p)}
  }
  const line=(d:string,color=stroke,w=3)=>path(d,'',w,color)
  const disc=(x:number,y:number,r:number,h:number,fill:string,w=0,out=stroke)=>{
    g.beginPath();g.ellipse(x,y,r,h,0,0,Math.PI*2)
    if(fill){g.fillStyle=fill;g.fill()}
    if(w){g.strokeStyle=out;g.lineWidth=w;g.stroke()}
  }
  const group=(x:number,y:number,angle:number,f:()=>void,sx=1,sy=1)=>{
    g.save();g.translate(x,y);g.rotate(angle);g.scale(sx,sy);f();g.restore()
  }
  return {path,line,disc,group}
}
export const fetchPaper=(url:string)=>new Promise<HTMLImageElement>((ok,no)=>{
  const im=new Image()
  if(window.foamPreview)im.crossOrigin='anonymous'
  im.onload=()=>ok(im);im.onerror=()=>no(new Error('未能载入图集 '+url.slice(0,96)))
  im.src=url
})

const harvest=['bundle','twig','flake','resin','tideleaf','clam','moss','berry','copper','lensShard','salt','downFeather',
  'hemp','hardwood','clay','ironSand','sulfur','kelpGel','hide','crabShell','mothDust','stew','lens','cord']
const sheets={
  cast:['keeper','cen','he','fallen','lamp','flame','crate','ropeOtter'],
  wild:['saltCrab','fogCrow','finEel','mossBoar','rootVine','lampMoth','sail','bellBeast'],
  stations:['tent','bench','pot','rack','well','beacon','cave','post'],
  states:['potCold','rackEmpty','rackOne','beaconFixed','pillar','fallenBranch','stump','eastTent'],
  shore:['twist','pine','cliff','rock','rush','bloom','bush','brush'],
  grove:['umbrella','cedar','ledge','spire','kelp','drift','amber','turf'],
  harvest
} as const
export const symbols:Partial<Record<Item,string>>={
  brim:'hat',hatchet:'axe',tinder:'torch',hammer:'hammer',bucket:'bucket',spear:'spear',coat:'coat',
  frame:'rack',lantern:'lamp',boots:'boot',bandage:'bandage',soup:'soup',tideleaf:'leaf',rush:'grass',clam:'shell',resin:'resin'
}
const names:Partial<Record<Item,string>>={water:'well',fruit:'fruit',chime:'chime',bridge:'bridge',lure:'lure'}
const face=(id:Item)=>names[id]||id
export const plains=['terrain','cast','shore','wild','stations','states','harvest','grove'] as const

/** Atlas rectangles are in the authors' source coordinates. Small white specks outside the ink
 * are below the alpha cut. Keep padding to avoid texture bleed from the next sprite. */
function cut(im:HTMLImageElement,x:number,y:number,x1:number,y1:number){
  const w=x1-x,h=y1-y
  const g=fabric(w,h).getContext('2d',{willReadFrequently:true})!
  g.drawImage(im,x,y,w,h,0,0,w,h)
  const sheet=g.getImageData(0,0,w,h),data=sheet.data
  let l=w,r=0,t=h,b=0
  for(let j=0,i=3;j<h;j++)for(let k=0;k<w;k++,i+=4){
    const a=data[i]
    if(a<56){data[i]=0;continue}
    data[i]=Math.min(255,(a-56)*1.34)
    if(a<145)continue
    if(k<l)l=k;if(k>r)r=k;if(j<t)t=j;if(j>b)b=j
  }
  if(l>=r||t>=b)throw Error('图集区域为空：'+[x,y,x1,y1].join(','))
  g.putImageData(sheet,0,0)
  return fabric(r-l+5,b-t+5,d=>d.drawImage(g.canvas,2-l,2-t))
}
function extraIcon(key:string){
  return fabric(128,128,g=>{
    const {path,line,disc,group}=brush(g)
    if(key==='bed'){
      path('M6 71L44 26L122 50L84 96Z','#9d6238',6)
      path('M6 71L84 96L122 50V71L84 115L6 91Z','#724034',5)
      for(const [x,y] of [[52,51],[30,69],[74,72],[97,55]])group(x,y,0,()=>{
        path('M0 9Q-4-18 17-25Q18-8 0 9Q-27-1-19-18Q-7-16 0 9Z','#679867',3)
      })
    }else if(key==='bridge'){
      for(let i=0;i<5;i++)group(19+22*i,52+Math.sin(i*.78)*12,.1,()=>{
        path('M-10-26H8V33H-10Z','#c98a4f',4);line('M-2-14V22','#975932')
      })
      line('M7 15Q64 52 121 15M7 85Q64 122 121 85','#492917',7)
      line('M7 15Q64 52 121 15M7 85Q64 122 121 85','#ffe39d',3)
    }else if(key==='chime'){
      path('M52 26Q52 2 69 10L78 26L75 92L91 111L64 119L47 110L55 92Z','#aa4936',4)
      path('M31 64Q27 18 61 21Q94 19 98 64L112 78H15Z','#d49144',5)
      disc(64,78,49,11,'#5d3926',5);disc(64,82,9,9,'#e6c574',4)
      line('M44 46Q47 36 56 36','#f8d17a',6)
    }else if(key==='lure'){
      line('M88 117Q29 77 67 49Q107 30 62 17Q21 13 21 36','#654833',9)
      path('M24 84Q-3 44 62 36Q127 39 104 84L64 105Z','#e49468',6)
      line('M64 93L36 48M64 93L64 43M64 93L90 51','#ffe2b3',6)
      disc(64,91,17,14,'#e7b553',5)
    }else if(key==='fruit'){
      path('M19 88L65 29L113 64L75 111Z','#834836',5)
      for(let i=0;i<3;i++)group(26+31*i,74-i*8,.74,()=>{
        disc(0,0,17,34,'#c15633',5);line('M-5 -16L-4 12','#fcab57',5)
      })
      line('M15 48L103 88','#f7da97',8)
    }
  })
}
export class Papers{
  cards=new Map<string,Paper>()
  icons=new Map<Item,string>()
  mineral!:HTMLImageElement
  async load(){
    await Promise.all(plains.map(async name=>{
      const img=await fetchPaper('art/'+name+'.png')
      if(name==='terrain'){this.mineral=img;return}
      const xs=name==='harvest'?[0,286,518,764,1002,1257,1536]:name==='cast'?[0,435,916,1314,1774]:
        name==='shore'?[0,443,875,1333,1774]:[0,443,888,1328,1774]
      const ys=name==='harvest'?[0,276,516,748,1024]:[0,443,887]
      sheets[name].forEach((k,i)=>{
        const a=i%(xs.length-1),b=Math.floor(i/(xs.length-1))
        const x=name==='cast'&&i===6?901:name==='cast'&&i===5?432:xs[a]
        const right=name==='cast'&&i===4?424:name==='cast'&&i===5?890:name==='cast'&&i===6?1305:xs[a+1]
        this.cards.set(k,cut(img,x,ys[b],right,ys[b+1]))
      })
    }))
    for(const k of ['bridge','bed','lure','chime','fruit'])this.cards.set(k,extraIcon(k))
    // The SVG library is also available when drawing discarded equipment on the coast.
    await Promise.all(keys(C.items).map(async id=>{
      const ref=symbols[id]
      if(ref&&!this.cards.has(id)){
        const symbol=document.getElementById('it-'+ref)
        const svg=document.getElementById('tools')
        if(!symbol||!svg)throw Error('图标缺失 '+id)
        const data='<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160" viewBox="0 0 64 64">'+
          svg.innerHTML+'<use href="#it-'+ref+'"/></svg>'
        const im=await fetchPaper('data:image/svg+xml;charset=utf-8,'+encodeURIComponent(data))
        this.cards.set(id,fabric(160,160,g=>g.drawImage(im,0,0)))
      }
      const card=this.item(id)
      const size=Math.min(110/card.width,110/card.height)
      const icon=fabric(120,120,g=>{
        g.imageSmoothingQuality='high'
        g.drawImage(card,60-card.width*size/2,60-card.height*size/2,card.width*size,card.height*size)
      })
      this.icons.set(id,icon.toDataURL())
    }))
    for(const name of ['keeper','cen','he']){
      const card=this.get(name)
      const portrait=fabric(190,200,g=>{
        const s=310/card.height
        g.fillStyle='#cfa676';g.fillRect(0,0,190,200)
        g.drawImage(card,90-s*card.width/2,1,card.width*s,310)
      })
      this.cards.set(name+'-bust',portrait)
    }
    this.cards.set('shade',fabric(128,48,g=>{
      g.scale(1,.375)
      const t=g.createRadialGradient(64,64,8,64,64,64)
      t.addColorStop(0,'rgba(40,24,21,.64)');t.addColorStop(.62,'rgba(45,25,23,.39)');t.addColorStop(1,'rgba(54,28,23,0)')
      g.fillStyle=t;g.fillRect(0,0,128,128)
    }))
    this.cards.set('ring',fabric(168,53,g=>{
      const {disc}=brush(g)
      disc(84,27,79,21,'#ffe69c20',7,'#4729157a');disc(84,25,79,21,'',5,'#fffbe9')
    }))
  }
  get(name:string){
    const p=this.cards.get(name)
    if(!p)throw Error('未登记场景图件：'+name)
    return p
  }
  item(id:Item){return this.get(face(id))}
}
