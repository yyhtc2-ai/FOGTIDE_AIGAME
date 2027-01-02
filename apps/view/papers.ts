import {wildlife} from './wildlife'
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

const harvest=['bundle','twig','','','tideleaf','clam','moss','berry','copper','','salt','downFeather',
  '','hardwood','','','sulfur','kelpGel','hide','crabShell','mothDust','','lens','cord']
const sheets={
  cast:['keeper','cen','he','fallen','lamp','flame','crate','ropeBite'],
  wild:['','fogCrow','finEel','mossBoar','rootVine','lampMoth','sail','bellBeast'],
  stations:['tent','bench','','','well','beacon','cave',''],
  states:['potCold','rackEmpty','','beaconFixed','','','','eastTent'],
  shore:['twist','pine','cliff','','rush','bloom','','brush'],
  grove:['umbrella','cedar','','spire','','','','turf'],
  headlands:['windPine','ledge','redShale','rock','sedge','drift','bush','amber'],
  foreshore:['bed','bellStand','mast','streamer','pillar','kelp','fallenBranch','stump'],
  goods:['flake','resin','lensShard','hemp','clay','ironSand','stew','fruit'],
  harvest
} as const
export const symbols:Partial<Record<Item,string>>={
  brim:'hat',hatchet:'axe',tinder:'torch',hammer:'hammer',bucket:'bucket',spear:'spear',coat:'coat',
  frame:'rack',lantern:'lamp',boots:'boot',bandage:'bandage',soup:'soup',tideleaf:'leaf',rush:'grass',clam:'shell',resin:'resin'
}
export const plains=['terrain','cast','shore','wild','stations','states','harvest','grove','headlands','foreshore','goods'] as const

export function atlasCells(name:keyof typeof sheets){
  const xs=name==='harvest'?[0,286,518,764,1002,1257,1536]:name==='cast'?[0,435,916,1314,1774]:
    name==='shore'?[0,443,875,1333,1774]:[0,443,888,1328,1774]
  const ys=name==='harvest'?[0,276,516,748,1024]:[0,443,887]
  return sheets[name].map((key,i)=>{
    const col=i%(xs.length-1),row=Math.floor(i/(xs.length-1))
    let x=xs[col],right=xs[col+1]
    if(name==='cast'){
      if(i===4)right=424
      if(i===5){x=432;right=890}
      if(i===6){x=901;right=1305}
    }
    // The shell tip extends to x=520 in the bottom row only.
    if(key==='crabShell')right=550
    if(key==='mothDust')x=550
    return {key,x,y:ys[row],right,bottom:ys[row+1]}
  }).filter(cell=>cell.key)
}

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
    if(key==='water'){
      path('M64 8C57 33 23 59 23 83A41 38 0 0 0 105 83C105 56 75 34 64 8Z','#5aaeb8',6)
      path('M37 93Q68 108 96 72Q99 113 64 113Q47 112 37 93Z','#287c93',0)
      line('M41 75Q42 66 54 55','#edfff1',9)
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
      disc(65,24,17,18,'',13);disc(65,24,17,18,'',6,'#e4ad5b')
      line('M80 17C111 14 86 72 114 95','#4e3225',9);line('M80 17C111 14 86 72 114 95','#d89848',4)
      path('M18 91Q-4 47 59 38Q117 40 96 89L60 111Z','#e49468',6)
      line('M60 99L57 48','#ffe2b3',9)
      disc(60,100,16,14,'#e7b553',5)
    }
  })
}
export class Papers{
  cards=new Map<string,Paper>()
  icons=new Map<Item,string>()
  mineral!:HTMLImageElement
  ocean!:HTMLImageElement
  async load(){
    this.ocean=await fetchPaper('art/ocean.png')
    await Promise.all(plains.map(async name=>{
      const img=await fetchPaper('art/'+name+'.png')
      if(name==='terrain'){this.mineral=img;return}
      for(const {key,x,y,right,bottom} of atlasCells(name)){
        this.cards.set(key,cut(img,x,y,right,bottom))
      }
    }))
    for(const k of ['bridge','water','lure','chime'])this.cards.set(k,extraIcon(k))
    for(const id of ['satchel','locker','cooler','drawing','plank','chowder','mash'] as const)
      this.cards.set(id,workshopCard(id))
    wildlife(this)
    outfit(this)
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
        if(id==='tinder'||id==='lantern'){
          const image=await fetchPaper('data:image/svg+xml;charset=utf-8,'+encodeURIComponent(data.replace('href="#it-'+ref+'"','href="#it-'+ref+'-lit"')))
          this.cards.set(id+'Lit',fabric(160,160,g=>g.drawImage(image,0,0)))
        }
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
        g.drawImage(card,(name==='cen'?110:90)-s*card.width/2,1,card.width*s,310)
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
  item(id:Item){return this.get(id)}
  season(name:string,season:string){
    const sheet=this.get(name)
    const rock=['rock','ledge','spire','cliff','redShale','pillar'].includes(name)
    if(season!=='win'||!rock&&!['tent','eastTent','trailTent','beacon','beaconFixed','well'].includes(name))return sheet
    const key='frost-'+name
    if(!this.cards.has(key)){
      const {width:w,height:h}=sheet
      this.cards.set(key,fabric(w,h,g=>{
        g.drawImage(sheet,0,0)
        g.globalCompositeOperation='source-atop'
        const ice=g.createLinearGradient(0,0,0,h)
        ice.addColorStop(0,rock?'#d6edf227':'#c7e8f3b6')
        ice.addColorStop(.48,'#caedf100')
        ice.addColorStop(.77,rock?'#cbf3f330':'#e3f6ef16')
        ice.addColorStop(1,rock?'#ebf9efca':'#d4eeee50')
        g.fillStyle=ice;g.fillRect(0,0,w,h)
        // Deposit frost on the existing top/windward silhouette only.
        const crust=fabric(w,h,d=>{
          d.drawImage(sheet,0,0);d.globalCompositeOperation='destination-out'
          d.drawImage(sheet,w*.007,h*.022)
          d.globalCompositeOperation='source-in';d.fillStyle='#e2f6edc7';d.fillRect(0,0,w,h)
        })
        g.drawImage(crust,0,0)
      }))
    }
    return this.get(key)
  }
}

// Compose a pose once, in a stable 100 × 100 local frame. The terrain and
// interaction anchors stay fixed when equipment, flames or supplies change.
function outfit(p:Papers){
  const create=(id:string,base:string,paint:(g:Ink)=>void)=>{
    const sheet=p.get(base)
    p.cards.set(id,fabric(sheet.width,sheet.height,g=>{
      g.drawImage(sheet,0,0);g.scale(sheet.width/100,sheet.height/100);paint(g)
    }))
  }
  // In the forest, sap wells out of split bark. The loose droplet is reserved
  // for inventory and picked-up items, never used as a floating location cue.
  create('sapWood','stump',g=>{
    const {path,line,disc}=brush(g)
    path('M32 25Q42 19 60 25L66 39L62 53L71 65L67 78L47 80L39 67L44 53L37 44Z','#542d1e',1.1)
    line('M38 30L42 42L39 52M64 33L71 50M39 63L34 72','#c58852',2.1)
    path('M37 24Q44 20 57 24Q68 28 59 36Q54 41 61 50Q78 72 60 77Q37 80 47 58Q50 51 44 45L43 34Q36 32 37 24Z','#d86a15',1.7,'#7d3b17')
    path('M42 25Q50 23 57 26L51 33L53 47L48 41L47 31L41 30Z','#ffbf32',0)
    path('M53 50Q73 65 60 73Q43 77 51 62Z','#f6a624',0)
    line('M44 26L51 26M53 60Q49 65 52 69','#fff6ad',3.2)
    disc(71,79,6.6,3.9,'#dd851e',1.1);disc(70,78,3.1,1.1,'#ffe095')
  })
  // One weathered, cloth-bound arm follows the westward bend. No painted
  // arrow, wave, text or second arm pointing towards the tidal ford.
  p.cards.set('post',fabric(256,308,g=>{
    const {path,line,disc}=brush(g)
    g.scale(2.56,2.56)
    const oak=g.createLinearGradient(42,45,75,48)
    oak.addColorStop(0,'#895334');oak.addColorStop(.42,'#daa05a');oak.addColorStop(.88,'#784329')
    path('M48 104L52 66L53 42L49 11L54 6L63 4L69 8L68 53L65 84L69 106Z','#985935',2.4)
    g.fillStyle=oak;g.fill(new Path2D('M49 102L53 66L54 41L50 12L61 12L65 8L64 52L61 81L64 105Z'))
    path('M49 11L55 5L62 4L69 8L61 13Z','#ebbf7a',1.6)
    line('M53 14L57 25M55 43L56 61L53 86M60 56L58 80L63 96','#714027',1.5)
    line('M57 8L60 7L64 8L61 10M62 51L61 61M56 72L54 90','#f4bb72',1.2)
    path('M12 38L13 26L49 65L50 75Z','#804a2b',2)
    line('M21 40L47 67','#c58949',2.1)
    path('M7 13L28 15L49 21L70 23L73 37L64 39L42 34L24 30L9 30L12 24L7 21Z','#b77b43',2.1)
    path('M8 14L25 16L67 24L70 27L39 22L18 21L10 18Z','#dfae6c',0)
    line('M14 25L30 25L40 29M35 21L53 26M58 32L70 32','#78432b',1.25)
    for(const y of [20,24,28,32,36]){
      line('M49 '+y+'Q58 '+(y+6)+' 69 '+(y+4),'#4f3124',4.8)
      line('M49 '+y+'Q58 '+(y+6)+' 69 '+(y+4),'#cfad72',2.4)
    }
    disc(22,21,2.9,2.7,'#4f3627');disc(21,20,1.1,.85,'#f5cf96')
    path('M17 28Q23 26 31 31L29 46Q28 54 19 64L23 52L13 57Q22 45 17 28Z','#23635a',1.9)
    path('M18 29L24 28Q26 45 18 52L21 45Z','#7faaa0',0)
    path('M16 16L29 17L30 30Q23 28 17 31Z','#427d71',1.8)
    line('M19 17L21 26M20 40L21 35','#bbcf9d',1.6)
    path('M31 100L38 93L51 91L56 98L70 91L84 94L94 106L85 111L52 113L31 110Z','#685442',2.2)
    path('M68 101L70 92L81 92L91 100L82 107Z','#9a8262',1.4)
    path('M50 106L57 96L72 100L78 111L65 116L49 113Z','#806f59',2)
    path('M25 105L31 96L47 95L52 107L43 112L26 110Z','#968365',2)
    path('M29 102L33 97L46 96L41 103L34 105ZM55 103L60 98L71 101L62 106Z','#d1b488',0)
    line('M29 99Q26 92 19 90M30 100L29 88M30 97L35 90M81 97Q86 87 93 85','#5b6034',2.4)
  }))
  create('pot','potCold',g=>{
    const {disc,path,line}=brush(g)
    disc(51,44,17.5,4.2,'#d99739',1.25)
    disc(45,43,2.3,1,'#99b259');disc(51,45,1.9,1,'#e9cf72');disc(59,44,2.7,1.4,'#733e25')
    path('M41 85Q34 82 39 72L42 76Q46 70 45 63L51 68Q53 59 52 57Q60 64 60 76L64 69Q70 77 62 85Q49 89 41 85Z','#db7126',1.6,'#5a301d')
    path('M46 85Q41 81 45 75L49 79L53 68L57 79L61 76Q61 83 56 85Z','#ffdc56',0)
    line('M48 82L53 78L55 83','#fff2ae',2)
  })
  // Share the rack rails across all three fill levels.
  const load=(g:Ink,x:number,y:number)=>{
    const {disc,line,path,group}=brush(g)
    group(x,y,-.13,()=>{
      path('M0 2L29 0Q36 0 38 6L37 13L4 14Z','#944e27',1.8)
      line('M9 4L33 3M13 9L35 8','#c58d50',1.4)
      for(const [a,b] of [[1,9],[7,3],[12,10]]){
        disc(a,b,4.7,4.9,'#df9c50',1.8);disc(a,b,2.2,2.1,'',.65,'#7e401f')
      }
      line('M21-1Q27 5 25 14','#512a19',4.5)
      line('M21-1Q27 5 25 14','#f4c975',2.1)
    })
  }
  create('rackOne','rackEmpty',g=>load(g,35,73))
  create('rack','rackOne',g=>load(g,30,39))
  create('beaconFixed','beaconFixed',g=>{
    const {line}=brush(g)
    line('M22 20Q47 26 73 20','#4d3025',5)
    line('M22 20Q47 26 73 20','#e4a660',2.6)
    line('M31 65L39 62L51 65','#e6c899',1.8)
  })
  create('beacon','beacon',g=>{
    const {line}=brush(g)
    line('M15 21Q26 23 34 23L37 26M48 23L66 21','#482b22',4)
    line('M15 21Q26 23 34 23L37 26M48 23L66 21','#b68650',1.8)
    line('M28 65L40 64L51 65','#dac297',1.6)
  })
  create('eastCrate','crate',g=>{
    const {path,line,disc}=brush(g)
    path('M75 49L88 41L98 66L85 75Z','#cf965d',2)
    line('M80 49L88 68M85 49L91 64','#91603e',1.8)
    disc(85,49,1.7,2.1,'#413025');disc(88,68,1.6,2,'#443025')
    path('M43 40L65 36L66 63L60 60L55 67L46 65Z','#55787b',1.5)
    line('M45 43L63 40','#b5b99e',1.3)
  })
  create('trailTent','tent',g=>{
    const {line,disc}=brush(g)
    line('M37 38L39 66L44 70','#5f3f2a',2.8)
    line('M37 38L39 66L44 70','#e9c58d',1.24)
    disc(44,72,4.8,6.6,'#6e9e99',1.4);disc(43,70,1.9,2.5,'#f3c67a')
  })
  create('saltCave','cave',g=>{
    const {path,line}=brush(g)
    for(const [x,y,s] of [[22,67,1],[13,76,.72]]){
      g.save();g.translate(x,y);g.scale(s,s)
      path('M-5 22L-6 1L-2-7L4 0L5 20Z','#e7cfb4',1.5)
      path('M-2-7L0 10L-4 20L-6 1Z','#fff4dc',0)
      line('M-1-5L2 0L1 17','#ac9489',1.1)
      g.restore()
    }
  })
  create('tideCave','cave',g=>{
    const {line}=brush(g)
    line('M6 70L14 69L20 72L26 69M72 67Q80 70 86 66L93 65','#a6d4c7',3.5)
    line('M5 69L13 68L21 71L26 68M71 67L78 68L82 67M86 65L93 64','#e7dfbb',1.6)
    line('M77 73L85 71L95 70','#587d78',2.7)
  })
  create('bellCave','cave',g=>{
    const {path,line,disc}=brush(g)
    path('M39 22C41 1 69 3 72 25L68 29L64 25Q64 15 54 15Q48 15 46 25L42 28Z','#56887a',2)
    line('M42 20Q49-1 66 15M67 17L69 21','#d6aa68',2.3)
    disc(54,10,1.5,1.3,'#f8cc89')
    path('M45 25L66 22L70 27L59 27L57 30L48 30Z','#a76b43',1.8)
  })
  create('well','well',g=>{
    const {line,disc}=brush(g)
    line('M87 31L91 39L98 38','#462c20',4.3)
    line('M87 31L91 39L98 38','#e5a256',2.2)
    disc(96,38,2.65,3.2,'#995431',1)
  })
  p.cards.set('brush',p.get('pine'))
  create('bloom','bloom',g=>{
    g.globalCompositeOperation='source-atop'
    g.fillStyle='#c77b39a1';g.fillRect(0,0,100,74)
  })
  p.cards.set('hollow',fabric(160,96,g=>{
    const {path,disc,line}=brush(g)
    path('M9 57L13 36L38 20L72 14L115 17L139 27L153 49L139 72L115 80L58 87L27 74Z','#8e5834d4',3,'#714631')
    disc(81,49,49,26,'#562f23',3,'#77482c')
    disc(80,57,38,15,'#6e4129');line('M23 62Q57 94 122 71M34 27Q67 9 108 21','#cf9052',7)
    line('M49 75L64 70M113 74L125 63M126 26L138 39','#f3c57d',3)
  }))
  p.cards.set('sapling',fabric(168,162,g=>{
    const {line,path,disc}=brush(g)
    path('M11 139L18 127L45 118L98 112L141 117L157 134L129 149L67 153L31 149Z','#8c5a35',5,'#633c29')
    disc(81,133,45,11,'#614026')
    line('M26 134L51 124L85 121M83 145L125 137L134 128','#c88f5a',5)
    line('M81 132Q75 96 88 65L87 35M84 86L52 71M84 77L110 55','#422f1e',14)
    line('M79 129Q72 96 86 65L85 36M81 84L52 70M85 75L109 54','#b38b44',6)
    path('M72 82Q21 88 12 43Q57 40 72 82Z','#81993c',5)
    path('M91 70Q99 22 156 26Q144 73 91 70Z','#638e4e',5)
    path('M88 51Q56 34 66 7Q96 17 88 51Z','#aeb845',5)
    line('M94 67L134 39M67 78L30 55','#dbe283',4)
  }))
  // Each plank cap is drawn only where that edge has no adjoining span.
  for(let mask=0;mask<16;mask++){
    p.cards.set('deck'+mask,fabric(132,132,g=>{
      const {path,line,disc}=brush(g)
      g.fillStyle='#503529';g.fillRect(0,0,132,132)
      for(let i=0;i<4;i++){
        const x=i*33
        g.fillStyle=i%3?'#bd8051':'#c78e53';g.fillRect(x+2,0,30,132)
        line(`M${x+7} 14L${x+8} 49M${x+23} 61L${x+19} 120`,'#845333',2.6)
        line(`M${x+3} 2V130`,'#efb974',2)
        for(const y of [18,114])disc(x+15,y,3,3,'#5d3827')
      }
      for(let j=0;j<4;j++)if(!(mask&(1<<j))){
        g.save();g.translate(66,66);g.rotate(j*Math.PI/2);g.translate(-66,-66)
        path('M0 0H132V6H0Z','#855835',0)
        line('M0 9H132','#4a2c1e',8);line('M1 9H131','#e3ba78',4)
        for(const x of [22,110])line(`M${x} 3l5 12`,'#60402a',3)
        g.restore()
      }
    }))
  }
}

// In-game paper cutouts. The same silhouettes serve inventory, ground drops and the placement ghost.
function workshopCard(id:'satchel'|'locker'|'cooler'|'drawing'|'plank'|'chowder'|'mash'){
  return fabric(240,200,g=>{
    g.scale(2,2)
    const {path,line,disc,group}=brush(g)
    const dark='#493127',gold='#f5be53',straw='#d78c3f',teal='#32676a',paper='#f7dfa0'
    if(id==='plank'){
      for(let j=0;j<3;j++)group(57,66-j*20,-.17,()=>{
        path('M-51 -5L30 -12L52 -4V7L-32 16L-51 7Z','#98603e')
        path('M-51 -5L30 -12L52 -4L-31 5Z',j===2?'#f5c278':'#d38c4c')
        line('M-26 1L-8 -2L31 -6M-31 6V15M-4 6L24 4',dark,1.5)
        disc(13,-3.5,4,1.3,'#ae6338')
      })
    }else if(id==='drawing'){
      path('M14 24L85 5Q101 5 105 17L110 76L33 96L20 87Z','#cd8342')
      path('M15 22L88 5Q83 13 89 26L98 77L31 93L25 41Q5 36 15 22Z',paper)
      line('M25 41Q16 27 26 24M36 81L83 70M36 77L33 35L77 24L83 65',straw,2)
      path('M40 48L62 37L75 42V60L54 69L41 63Z','#77a8a0',2,teal)
      line('M40 48L54 54L75 42M54 54V69M31 19L36 25',teal,2)
      disc(91,73,12,11,'#ac4224',2);line('M85 73L89 77L97 67',gold,2)
    }else if(id==='satchel'){
      line('M22 48Q12 13 56 6Q98 6 92 46',dark,10)
      line('M22 48Q12 13 56 6Q98 6 92 46',straw,5)
      path('M13 36L97 28L106 72L94 91L33 96L17 83Z','#88512f')
      path('M25 44L101 38L99 87L33 94Z','#e6aa54')
      for(let i=0;i<6;i++)line('M'+(36+i*10)+' 56l2 31','#ae672e',2)
      for(let j=0;j<3;j++)line('M32 '+(67+j*9)+'l64 -6','#f9cc79',3)
      path('M12 35L95 27L104 50L69 66L26 60Z',teal)
      line('M27 51L66 57L99 44','#9ed3b2',2)
      path('M57 44L72 43L74 70L60 72Z',gold,2);disc(66,57,3,3,dark)
    }else if(id==='chowder'||id==='mash'){
      const rich=id==='chowder'
      line('M44 32Q51 26 43 20T44 6M65 30Q71 23 64 15T66 4','#fff4cb',5)
      path('M62 57L100 12Q109 4 111 15L78 62Z',straw)
      path('M9 51Q16 93 58 95Q101 96 111 52Z',rich?teal:'#95593a')
      disc(60,50,51,17,paper,3);disc(60,51,44,12,rich?'#de7b33':'#917040',2)
      for(const [x,y] of [[40,51],[63,44],[78,54]])disc(x,y,7,3.6,rich?'#ffe9ae':'#c79651',1.4)
      if(rich)path('M48 52Q34 39 40 31Q55 33 58 45Q63 31 78 31Q71 47 48 52Z','#82a455',2)
      line('M23 70Q63 88 97 69',gold,3)
    }else{
      const ice=id==='cooler',body=ice?'#39737a':'#995533',face=ice?'#74b1ad':'#ce803e'
      path('M8 34L95 25L111 36L109 84L30 95L8 81Z',body)
      path('M29 50L111 37L109 85L30 95Z',face)
      line('M30 65L110 54M30 80L109 70M10 54L30 65M10 70L30 80',dark,2)
      path('M5 36Q3 15 22 12L92 4Q113 4 115 26L115 42L30 55L5 40Z',face)
      path('M5 36Q3 15 22 12L92 4Q107 3 112 17L29 29Z',ice?'#b1dcd4':'#f5b65b')
      path('M21 12L31 10L44 27L47 91L36 93L32 29Z',body,2)
      path('M80 5L89 4L101 18L100 85L91 87L91 20Z',body,2)
      line('M32 45L111 33M48 34L87 28',ice?'#ceede3':gold,2)
      for(const x of [41,95])for(const y of [39,84])disc(x,y-(x-41)*.13,2,2,gold,1)
      if(ice)line('M68 42V76M55 51L81 67M55 67L81 51M61 46L68 51L75 46M61 72L68 67L75 72','#fffce2',3)
      else{
        path('M56 39L78 36L79 57L69 64L58 60Z',gold,2)
        disc(68,48,3,3,dark);line('M68 48V56',dark,3)
      }
    }
  })
}
