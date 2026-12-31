import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {C,keys,origin,north,type Region,type Item,type Size} from '../packages/contracts'
import {generate,Land,Tile,rng} from '../packages/core/terrain'
import {populate,newWorld} from '../packages/core/world'
import {invariant} from '../packages/core/items'

const samples=Number(process.env.FOG_MAPS||10000)
const results=[]
for(const size of keys(C.sizes)){
  const seen=new Set<string>(),start=Date.now(),hash=createHash('sha256')
  let minDry=Infinity,maxDry=0,wood=Infinity,west=Infinity,repaired=0
  for(let i=0;i<samples;i++){
    const seed=i===0?'FOG-01':'FOG-AT26-'+String(i).padStart(5,'0')
    try{
      const init={size,seed,tutorial:i%2===0}
      const {region,land}=generate(init)
      const digest=createHash('sha256').update(land.data).digest('hex')
      assert(!seen.has(digest),'repeated terrain')
      seen.add(digest);hash.update(digest)
      const read=Land.restore(JSON.parse(JSON.stringify(region)))
      assert(Buffer.from(land.data.buffer).equals(Buffer.from(read.data.buffer)),'region snapshot changed')
      assert.equal(region.marks.filter(a=>a.kind==='light').length,3)
      assert.equal(region.marks.filter(a=>a.kind==='salt').length,3)
      // Validate every walkable tile against the connected component in both states.
      const low=land.flood(false),high=land.flood(true)
      minDry=Math.min(minDry,high.count);maxDry=Math.max(maxDry,high.count)
      let dry=0,ebb=0,build=-1
      for(let j=0;j<land.data.length;j++){
        const k=land.data[j]
        if(k===Tile.Rock||k===Tile.Tree||!k)continue
        ebb++
        if(k!==Tile.Ford)dry++
        else if(build<0&&(high.seen[j-1]||high.seen[j+1]||high.seen[j+land.n]||high.seen[j-land.n]))build=j
      }
      assert.equal(ebb,low.count,'low tide disconnection')
      assert.equal(dry,high.count,'high tide disconnection')
      assert(build>=0);land.extra.add(build);land.broken=true
      const built=land.flood(true)
      assert.equal(built.seen[build],1)
      for(const m of region.marks)assert(built.seen[land.index(m.x,m.z)],m.id)
      land.broken=false;land.extra.clear()
      const path=land.highPath(origin,north)
      assert(path&&Math.abs(land.pathLength(origin,path)-18)<1e-6,'high route length')
      assert(land.direct(origin,north,false)&&!land.direct(origin,north,true),'shoal')
      const nodes=populate(region,land)
      let woodCount=0,rush=0,resin=0,twig=0,flake=0,leaf=0,clam=0
      for(const n of nodes){
        const idx=land.index(n.x,n.z)
        assert(high.seen[idx]&&low.seen[idx]&&built.seen[idx],'resource access '+n.key)
        if(n.x*n.x+n.z*n.z<17*17){
          if(n.item==='brush')woodCount+=n.count
          if(n.item==='rush')rush+=n.count
          if(n.item==='resin')resin+=n.count
          if(n.item==='twig')twig+=n.count
          if(n.item==='flake')flake+=n.count
          if(n.item==='tideleaf')leaf++
          if(n.item==='clam')clam++
        }
      }
      assert(woodCount>=8&&rush>=6&&resin>=2&&twig>=4&&flake>=2&&leaf>=12&&clam>=3,'near-camp minimum')
      assert.equal(nodes.filter(n=>n.item==='lensShard').reduce((sum,a)=>sum+a.count,0),6)
      wood=Math.min(wood,woodCount);west=Math.min(west,rush)
      if(i<3||i%200===0){
        const s=newWorld(init,'check')
        assert(s.w.humans.every(h=>invariant(h)&&high.seen[land.index(h.x,h.z)]))
        assert.equal(s.w.humans.length,C.sizes[size].npc+1)
        assert.equal(s.w.humans.filter(h=>h.side==='camp').length,3)
        assert.equal(s.w.region.rle,region.rle)
        assert.equal(JSON.stringify(nodes),JSON.stringify(s.w.nodes))
        const snapshot=JSON.parse(JSON.stringify(s.w))
        assert.deepEqual(snapshot.humans.map((h:any)=>h.id),s.w.humans.map(h=>h.id))
        repaired++
      }
      if(i%1000===999)console.log(size,i+1,'in',Math.round((Date.now()-start)/1000),'s')
    }catch(e){console.error('FAILED',size,seed);throw e}
  }
  results.push({size,samples,unique:seen.size,minDry,maxDry,minNearbyWood:wood,minNearbyRush:west,fullPopulationReplays:repaired,ms:Date.now()-start,hash:hash.digest('hex')})
}
console.log(JSON.stringify(results))
