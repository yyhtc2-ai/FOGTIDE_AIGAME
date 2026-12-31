// Test-only render fixture. The desktop build never includes this entry or the synthetic state.
import {at,HZ,DAY,calendar} from '../packages/contracts'
import {newWorld} from '../packages/core/world'
import {project} from '../packages/core/project'
import {Papers} from '../apps/view/papers'
import {Coast} from '../apps/view/scene'
async function start(){
 const papers=new Papers()
 await papers.load()
 const coast=new Coast(document.getElementById('host')!,papers,{soft:!location.hash,reduced:false,names:false})
 console.log('WebGL',coast.v.gl)
 ;(window as any).go=(n:string)=>{
  const s=newWorld({size:'medium',seed:'FOG-01',tutorial:true},'scene')
  const hero=s.player
  const w=s.w
  if(n==='north')Object.assign(hero,at(0,-11))
  if(n==='coast')Object.assign(hero,at(6.4,.9))
  if(n==='sea')Object.assign(hero,at(145,-10))
  if(n==='cave'){const q=s.mark('cave1');hero.x=q.x;hero.z=q.z+3}
  if(n==='night'){w.t=414*HZ;w.fuel=69*HZ}
  if(n==='dead'){hero.down=w.t-HZ*6;hero.hp=0}
  if(n==='rain'){w.t=14*DAY+43*HZ;w.fuel=20*HZ}
  if(n==='frost'){w.t=23*DAY+335*HZ;w.fuel=70*HZ}
  if(n==='attack'){
    Object.assign(hero,at(-14,-5))
    const b=s.w.beasts[5]
    b.active=true
    b.wind={shape:'直道',at:w.t+16,p:at(-15,-5),range:3.2,d:at(.94,.34),width:1.2,angle:0}
  }
  if(n==='bare'){hero.pack.gear.body=null;hero.pack.gear.head=null;hero.pack.gear.mainHand=hero.pack.bag[1]}
  s.clock=calendar(s.t)
  const f=project(s)
  const t=performance.now()
  coast.open(s.w.region,f)
  const elapsed=performance.now()-t
  const t2=performance.now()
  for(let i=0;i<4;i++)coast.draw(performance.now())
  return {ms:Math.round(elapsed),warmMs:(performance.now()-t2)/4,count:coast.v.cuts.length}
 }
}
start().catch(e=>{console.error(e);throw e})
