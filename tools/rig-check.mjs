import {build} from 'esbuild'
import path from 'node:path'
import {mkdir,writeFile} from 'node:fs/promises'
import {chromium} from 'playwright'

const output=path.resolve(process.argv[2]||'build/proof')
await mkdir(output,{recursive:true})
const bundle=await build({stdin:{resolveDir:process.cwd(),contents:`
import {paint,poses} from './apps/view/rig.ts'
import {soloCast} from './packages/contracts/roster.ts'
import {startingActor,sides} from './apps/view/solo-samples.ts'
const initial=soloCast.map(startingActor)
const outfits=[
  {gear:{head:'brim',body:'coat',mainHand:'hammer',back:'frame'}},
  {gear:{body:'satchel',mainHand:'hatchet',back:'frame'}},
  {gear:{mainHand:'bucket',offHand:'tinder',waist:'lantern',feet:'boots',back:'frame'},full:true,torch:true,oil:true},
  {gear:{mainHand:'spear',offHand:'tinder',body:'coat',back:'frame'},torch:true,carries:6}
]
const variants=outfits.map(kit=>initial.map(a=>({...a,...kit})))
const full=variants[2][0],carrier=variants[3][1],satchel=variants[1][4]
const states=[[full,{...full,full:false}],[full,{...full,torch:false}],[full,{...full,oil:false}],
  [carrier,{...carrier,wet:true}],[satchel,{...satchel,gear:{...satchel.gear,body:'coat'}}]]
const chars=[...initial,full,carrier,satchel]
const all=[...initial,...variants.flat(),...states.map(([,after])=>after)]
const directions=Object.keys(sides)
let n=0,empty=0,edge=0,by={}
for(const a of all)for(const d of directions)for(const [pose,N] of Object.entries(poses))for(let i=0;i<N;i++){
 const g=paint(a,d,pose,i).getContext('2d'),data=g.getImageData(0,0,192,192).data
 let ink=0,clip=0
 for(let k=3;k<data.length;k+=4)if(data[k]>110){ink++;const q=k>>2;if(q<192||q>=191*192||q%192===0||q%192===191)clip++}
 if(ink<1900)empty++
 if(clip>1){edge++;const key=a.base+'-'+pose+(a.gear.mainHand||'none')+d;by[key]=(by[key]||0)+1}
 n++
}
function mount(w,h){
 const c=document.createElement('canvas')
 c.width=w;c.height=h;document.body.appendChild(c)
 const g=c.getContext('2d')
 g.fillStyle='#d6bd95';g.fillRect(0,0,w,h)
 return g
}
const r=mount(8*160,5*156)
chars.forEach((a,i)=>{
 for(const [j,pose] of ['idle','idle','walk','run','down'].entries()){
  r.drawImage(paint(a,directions[j%2],pose,j<2?0:poses[pose]-1),160*i,156*j,156,156)
 }
})
const p=mount(8*132,5*132)
for(const [j,pose] of ['walk','work','strike','carry','down'].entries()){
 const a=[initial[3],initial[1],variants[0][0],carrier,initial[0]][j]
 for(let i=0;i<poses[pose];i++)p.drawImage(paint(a,'E',pose,i),132*i,132*j,132,132)
}
const comparisons=[]
const viewer=mount(5*180,2*183)
states.forEach(([prev,newState],i)=>{
  const direction=directions[i%2]
  const a=paint(prev,direction,'idle',0),b=paint(newState,direction,'idle',0)
  viewer.drawImage(a,180*i,0,180,180)
  viewer.drawImage(b,180*i,183,180,180)
  comparisons.push(a.toDataURL()!==b.toDataURL())
})
const frameCount=Object.values(poses).reduce((a,b)=>a+b,0)
const portraits=initial.map(a=>paint(a,'E','idle',0).toDataURL())
document.title=JSON.stringify({n,empty,edge,by,comparisons,directions,frameCount,variants:all.length,
  roster:initial.map(a=>a.id),unique:new Set(portraits).size})
`},write:false,bundle:true,platform:'browser'})
const browser=await chromium.launch({channel:'msedge',headless:true})
try{
  const page=await browser.newPage({viewport:{width:1320,height:900}})
  await page.setContent('<style>*{margin:0}canvas{display:block}</style>')
  await page.addScriptTag({content:bundle.outputFiles[0].text})
  const result=JSON.parse(await page.title())
  console.log(result)
  for(const [i,file] of ['costumes.png','motion.png','states.png'].entries())
    await page.locator('canvas').nth(i).screenshot({path:path.join(output,file)})
  if(result.empty||result.edge||result.frameCount<108||result.directions.join()!=='E,W'||
    result.roster.join()!=='keeper,cen,he,lu,yan'||result.unique!==result.roster.length||
    result.variants!==result.roster.length*5+5||result.n!==result.variants*2*result.frameCount||
    result.comparisons.length!==5||result.comparisons.some(q=>!q))throw Error('Incomplete, clipped or indistinguishable paper characters')
  await writeFile(path.join(output,'rig.json'),JSON.stringify(result,null,2)+'\n')
}finally{await browser.close()}
