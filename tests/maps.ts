import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {C,keys,origin,north,DAY,calendar} from '../packages/contracts'
import {Land,Tile} from '../packages/core/terrain'
import {workSpot} from '../packages/core/forest'
import {newWorld} from '../packages/core/world'
import {invariant} from '../packages/core/items'
import {Saves,recover,type SaveIO} from '../packages/core/saves'
import {dayStart} from '../packages/core/life'

function memory():SaveIO{
  const pages=new Map<string,string>()
  return {branches:()=>['maptest'],latest:()=>'maptest',point:()=>{},
    replace:(id,name,text)=>pages.set(id+name,text),read:(id,name)=>pages.get(id+name)??null,
    hash:text=>createHash('sha256').update(text).digest('hex')}
}

const samples=Number(process.env.FOG_MAPS||10000)
const results=[]
for(const size of keys(C.sizes)){
  if(process.env.FOG_SIZE&&process.env.FOG_SIZE!==size)continue
  const seen=new Set<string>(),start=Date.now(),hash=createHash('sha256')
  let minDry=Infinity,maxDry=0,wood=Infinity,west=Infinity,repaired=0
  for(let i=0;i<samples;i++){
    const seed=i===0?'FOG-01':'FOG-AT26-'+String(i).padStart(5,'0')
    try{
      const init={size,seed,tutorial:i%2===0}
      const s=newWorld(init,'maptest'),{region}=s.w,{land}=s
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
      assert(build>=0);land.broken=true
      const broken=land.flood(true)
      assert.equal(broken.count,high.count-land.data.filter(k=>k===Tile.Crossing).length,'a broken rope must only remove its boards')
      land.extra.add(build)
      const built=land.flood(true)
      assert.equal(built.seen[build],1)
      for(const m of region.marks)assert(built.seen[land.index(m.x,m.z)],m.id)
      land.broken=false;land.extra.clear()
      const path=land.highPath(origin,north)
      assert(path&&Math.abs(land.pathLength(origin,path)-18)<1e-6,'high route length')
      assert(land.direct(origin,north,false)&&!land.direct(origin,north,true),'shoal')
      const nodes=s.w.nodes
      let woodCount=0,rush=0,resin=0,twig=0,flake=0,leaf=0,clam=0
      for(const n of nodes){
        const highSpot=workSpot(land,n,origin),goal=highSpot??workSpot(land,n,origin,false)
        if(n.trunk!==undefined){
          assert.equal(land.data[n.trunk],Tile.Tree)
          assert.equal(land.index(n.x,n.z),n.trunk)
        }
        if(!goal){
          // A tree enclosed by other trunks is unlocked from the outside in.
          assert(n.trunk!==undefined)
          const trial=Land.restore(region)
          let changed=true
          while(changed&&!workSpot(trial,n,origin,false)){
            changed=false
            for(const p of nodes)if(p!==n&&p.trunk!==undefined&&!trial.clearings.has(p.trunk)&&workSpot(trial,p,origin,false)){
              trial.setCleared(p.trunk,true);changed=true
            }
          }
          assert(workSpot(trial,n,origin,false),'inaccessible even after harvesting neighbours '+n.key)
          continue
        }
        const idx=land.index(goal.x,goal.z)
        assert(low.seen[idx]&&(highSpot?high.seen[idx]&&built.seen[idx]:n.trunk!==undefined&&land.get(goal.x,goal.z)===Tile.Ford),'resource access '+n.key)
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
      {
        assert(s.w.structures.every(q=>high.seen[land.index(q.x,q.z)]),'structure is unreachable')
        assert(s.w.humans.every(h=>invariant(h)&&high.seen[land.index(h.x,h.z)]))
        assert.equal(s.w.humans.length,1)
      assert.equal(region.marks.filter(m=>m.id.startsWith('wild-')).length,land.n/32)
      assert(s.w.beasts.every(b=>!b.key.startsWith('den-')||Math.hypot(b.x,b.z)>20))
        assert.equal(s.w.humans.filter(h=>h.side==='camp').length,1)
        if(i<3||i%200===0){
          const again=newWorld(init,'maptest')
          assert.equal(JSON.stringify(again.w),JSON.stringify(s.w),'same seed and settings must replay')
        }
        // A synthetic dawn exercises full serialization. It is not a simulated night.
        s.w.t=DAY;s.clock=calendar(DAY);s.w.ropeHits=2
        s.w.structures.push({key:'test-bridge',kind:'bridge',...land.center(build)})
        s.syncTerrain();dayStart(s)
        const db=new Saves(memory())
        db.save(s,true)
        const snapshot=db.read('maptest',true)?.world
        assert(snapshot&&JSON.stringify(snapshot)===JSON.stringify(s.w))
        const restored=recover(snapshot)
        assert(restored.land.broken&&restored.land.extra.has(build))
        assert(restored.land.canIndex(build,true))
        repaired++
      }
      if(i%1000===999)console.log(size,i+1,'in',Math.round((Date.now()-start)/1000),'s')
    }catch(e){console.error('FAILED',size,seed);throw e}
  }
  results.push({size,samples,unique:seen.size,minDry,maxDry,minNearbyWood:wood,minNearbyRush:west,fullPopulationReplays:repaired,ms:Date.now()-start,hash:hash.digest('hex')})
}
console.log(JSON.stringify(results))
