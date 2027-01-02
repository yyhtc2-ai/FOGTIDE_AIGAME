// Run every map fixture against the current game. These are synthetic render
// checks, not measurements of frame time, input latency or an installed build.
import assert from 'node:assert/strict'
import path from 'node:path'
import {readFile,writeFile} from 'node:fs/promises'
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {fileURLToPath} from 'node:url'

process.chdir(fileURLToPath(new URL('../',import.meta.url)))
const runName=process.argv.find(a=>a.startsWith('--run='))?.slice(6)??'map-art'
assert(/^[\w-]+$/.test(runName))
const root=path.resolve('build/proof',runName)
const run=(tool,dest,...args)=>execFileSync(process.execPath,['tools/'+tool+'.mjs',dest,...args],{stdio:'inherit',windowsHide:true})
const json=async(...keys)=>JSON.parse(await readFile(path.join(...keys),'utf8'))
const imageHash=async(dir,name)=>createHash('sha256').update(await readFile(path.join(dir,name+'.jpg'))).digest('hex')
const summary={version:(await json('package.json')).version,renderers:{},other:[],charts:[],rig:{}}
for(const renderer of ['flat','gl']){
  const args=renderer==='gl'?['--gl']:[]
  const art={review:{},cases:[]}
  for(const dpi of [1,1.25,1.5]){
    const primary=dpi===1,dir=primary?root:path.join(root,'fraction'+(dpi*100))
    run('visual-check',dir,'--map',...args,...(primary?['--matrix','--review']:['--dpr='+dpi]))
    if(primary){
      art.review=await json(dir,renderer+'-review.json')
      assert(art.review.layers===20&&art.review.cards>=16&&art.review.cells>0&&art.review.threats===160)
      assert(art.review.transitions===12&&art.review.checked>=art.review.transitions)
      assert(renderer==='gl'?art.review.uploaded>0:art.review.uploaded===0)
      assert(art.review.light===16&&art.review.resources===4&&art.review.landmarks===8)
    }
    const rows=await json(dir,renderer+'-report.json')
    assert.equal(rows.length,primary?42:5)
    const all=new Set()
    for(const {n,size,seed,width,height,swept,count,dpi:actual} of rows){
      const image=(renderer==='gl'?'gl-':'')+(size==='medium'?'':size+'-')+n
      assert(!all.has(image)&&actual===dpi&&count>0)
      assert.equal(swept,n==='ford'||n==='lip'?8:0)
      all.add(image)
      art.cases.push({n,size,seed,width,height,dpi,swept,sha256:await imageHash(dir,image)})
    }
  }
  summary.renderers[renderer]=art
}
const extra=path.join(root,'other')
run('visual-check',extra,'--all')
for(const {n} of await json(extra,'flat-scenes.json'))summary.other.push({n,sha256:await imageHash(extra,n)})
assert.equal(summary.other.length,11)
const map=path.join(root,'chart')
run('chart-check',map)
for(const {ms,...row} of await json(map,'charts.json')){
  const {size,dpr,key}=row
  summary.charts.push({...row,sha256:await imageHash(map,[size,dpr,key].join('-'))})
}
assert.equal(summary.charts.length,36)
assert.equal(summary.charts.filter(c=>c.key==='start').reduce((n,c)=>n+c.probe.edgeLabels,0),96)
const rig=path.join(root,'rig')
run('rig-check',rig)
summary.rig=await json(rig,'rig.json')
await writeFile(path.join(root,'evidence.json'),JSON.stringify(summary,null,2)+'\n')
console.log('PASS both render paths, 104 map cases and 11 additional scenes, 36 chart cases, '+summary.rig.n+' animation frames.')
