import {build} from 'esbuild'
import path from 'node:path'
import {mkdir,writeFile} from 'node:fs/promises'
import {chromium} from 'playwright'

const output=path.resolve(process.argv[2]||'build/proof')
await mkdir(output,{recursive:true})
const bundle=await build({stdin:{resolveDir:process.cwd(),contents:`
import {paint,poses} from './apps/view/rig.ts'
const outfit=(head,body,mainHand,offHand,waist,feet)=>({head,body,mainHand,offHand,waist,feet,back:'frame'})
const base=[
 ['keeper',outfit(1,1)],['cen',outfit(0,0,'hatchet')],['he',outfit(0,0)],['keeper',outfit(0,0,'bucket','tinder','lantern',1)],
 ['keeper',outfit(1,1,'hammer')],['cen',outfit(0,1,'spear','tinder')],['keeper',outfit(0,0,'hatchet','tinder','lantern')],['he',outfit(0,0,'bucket')]
]
const chars=base.map(([base,gear],i)=>({base,gear,oil:true,torch:true,carries:i===5?6:0,full:i===3}))
const family={...chars[2],id:'yan-family'}
const states=[family,{...chars[3],full:false},{...chars[3],torch:false},{...chars[3],oil:false},{...chars[5],wet:true}]
const all=[...chars,...states,...['lu','yan','shao','shi','bai','jiao','du','pu','chi','wen'].map(base=>({base,gear:outfit(0,0)}))]
let n=0,empty=0,edge=0,by={}
for(const a of all) for(const d of ['E','W','S','N'])for(const [pose,N] of Object.entries(poses))for(let i=0;i<N;i++){
 const g=paint(a,d,pose,i).getContext('2d'),data=g.getImageData(0,0,192,192).data
 let ink=0,clip=0
 for(let k=3;k<data.length;k+=4)if(data[k]>110){ink++;const q=k>>2;if(q<192||q>=191*192||q%192===0||q%192===191)clip++}
 if(ink<1900)empty++
 if(clip>1){edge++;const key=pose+(a.gear.mainHand||'none')+d;by[key]=(by[key]||0)+1}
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
 for(const [j,d] of ['E','W','S','N','E'].entries()){
  r.drawImage(paint(a,d,j===4?'down':'idle',j===4?4:0),160*i,156*j,156,156)
 }
})
const p=mount(8*132,5*132)
for(const [j,pose] of ['walk','work','strike','carry','down'].entries()){
 const a={...chars[j===2?4:j===3?5:j===4?0:j===1?1:6]}
 for(let i=0;i<poses[pose];i++)p.drawImage(paint(a,'E',pose,i),132*i,132*j,132,132)
}
const comparisons=[]
const viewer=mount(5*180,2*183)
states.forEach((newState,i)=>{
  const prev=chars[[2,3,3,3,5][i]],direction=i===4?'N':'E'
  const a=paint(prev,direction,'idle',0),b=paint(newState,direction,'idle',0)
  viewer.drawImage(a,180*i,0,180,180)
  viewer.drawImage(b,180*i,183,180,180)
  comparisons.push(a.toDataURL()!==b.toDataURL())
})
document.title=JSON.stringify({n,empty,edge,by,comparisons})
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
  if(result.empty||result.edge||result.n!==23*4*(4+8+8+6+6+8+5)||result.comparisons.some(q=>!q))throw Error('Incomplete, clipped or indistinguishable paper characters')
  await writeFile(path.join(output,'rig.json'),JSON.stringify(result,null,2)+'\n')
}finally{await browser.close()}
