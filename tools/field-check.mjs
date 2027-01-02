import {makeFixture} from './fixtures.mjs'
import {openGame,opt,flag} from './play.mjs'
import assert from 'node:assert/strict'
assert(!flag('web'),'The field trials load isolated Windows saves.')
const name=opt('run','field'),list=opt('cases','combat,kitchen,forge,lure,water,pour,salvage').split(',')
for(const kind of list){
  assert(['combat','kitchen','forge','lure','water','pour','salvage'].includes(kind))
  const sample=makeFixture(name,kind)
  const g=await openGame(sample.profile)
  const {page,resize,click,key,wait,shot,verify,text,pauseBriefly:pause}=g
  const visible=(v,timeout=6500)=>page.getByText(v).filter({visible:true}).first().waitFor({timeout})
  const snap=async label=>{await shot(kind+'-'+label);console.log(kind,label,await text())}
  const save=async()=>{
    await key('Escape');await wait('.pause.panel');await click('menu');await g.title()
    const w=sample.snapshot();assert.equal(w.diedAt,null);return w
  }
  const rotate=async id=>{
    for(let i=0;i<9;i++){
      if(await page.locator('[data-act="use:'+id+'"]').isVisible())return
      await key('q');await pause(90)
    }
    throw Error('Missing '+id)
  }
  let ok=false
  try{
    await resize(1600,900)
    await click('resume');await wait('.goal')
    if(kind==='combat'){
      await visible('避开盐壳蟹');await snap('wind')
      for(let i=0;i<4;i++){
        await key('f')
        await pause(150)
        if(!i)await snap('spear')
        await pause(640)
      }
      // In this fixture the crab is due east. Its shell can scatter outside the
      // nearby hint radius. Approach on foot, then require the same pickup prompt.
      if(!await page.getByText('拾取蟹壳').filter({visible:true}).count()){
        await page.keyboard.down('d')
        try{await pause(230)}finally{await page.keyboard.up('d')}
        console.log('Approached the shell after the final thrust')
      }
      await visible('拾取蟹壳')
      await snap('drop')
      await key('e')
      await page.getByText('拾取蟹壳').filter({visible:true}).first().waitFor({state:'hidden',timeout:2500})
      await pause(300)
      const w=await save(),h=w.humans[0]
      assert.equal(h.pack.gear.mainHand.uses,26)
      assert.equal(h.pack.bag.reduce((n,q)=>q?.id==='crabShell'?n+q.n:n,0),1)
      assert(!w.beasts.find(b=>b.kind==='saltCrab').active)
      assert(!w.ground.some(g=>g.stack.id==='crabShell'))
      console.log('PASS four manual thrusts; durability',h.pack.gear.mainHand.uses,'hp',h.hp,'one shell')
    }
    if(kind==='lure'){
      await visible('剪绳獭正咬绳')
      await key('r')
      await visible('剪绳獭被引开了');await snap('cancel')
      await pause(1800)
      const w=await save(),b=w.beasts.find(b=>b.kind==='ropeOtter')
      assert.equal(w.ropeHits,0);assert.equal(b.wind,null);assert.equal(b.bites,0)
      assert(b.target.startsWith('bait'));assert.equal(w.bait.length,1)
      console.log('PASS lure cancels second bite, bridge intact')
    }
    if(kind==='water'||kind==='pour'){
      const before=sample.snapshot(),npc=kind==='water'
      const id=npc?before.humans[0].pack.bag[5].uid:before.humans[0].pack.gear.mainHand.uid
      if(npc){
        await key('Tab');await click('bag:5',{modifiers:['Alt']});await click('guest')
        await wait('[data-act="give:cen"]');await snap('gift')
        await click('give:cen');await wait('[data-act="bag:5"]')
        await key('Escape');await key('Enter');await wait('#say')
        await click('more')
        await click('write:阿岑，去风井打1桶淡水，送到石臼锅。')
        await key('Enter');await visible('淡水 ×1');await snap('bid')
        await key('Escape')
      }
      await rotate('camp-pot');await key('e');await wait('.station.panel')
      if(!npc){await snap('carried');await click('water')}
      await visible('锅中已有水',33000)
      assert(await page.locator('[data-act=water]').isDisabled())
      await snap('stored')
      await click('bench:soup');await wait('#recipes')
      const formula=page.locator('[data-act="recipe:stew"]')
      await formula.scrollIntoViewIfNeeded();await formula.hover()
      await wait('[data-act="makeBatch:stew"]');await snap('formula')
      await click('makeBatch:stew');await wait('.working')
      await visible('完成：陶碗羹',12000)
      await page.locator('#board[hidden]').waitFor({state:'attached'});await snap('result')
      const w=await save(),h=w.humans[npc?1:0],bucket=h.pack.gear.mainHand
      assert.equal(bucket.uid,id)
      assert.equal(bucket.water,false)
      assert.equal(w.structures.find(q=>q.key==='camp-pot').water,false)
      assert.equal(w.humans[0].pack.bag.find(q=>q?.id==='stew')?.n,1)
      assert(!w.crates.some(b=>b.bag.some(q=>q?.id==='water')))
      assert.equal(w.receipts.length,npc?1:0)
      console.log('PASS water transfer, empty bucket stays with',h.id,'UID',id,'at',w.t,'· one stew')
    }
    if(kind==='salvage'){
      const before=sample.snapshot()
      const stock=(w,id)=>w.humans[0].pack.bag.reduce((n,q)=>n+(q?.id===id?q.n:0),0)
      await rotate('my-rack');await key('e');await wait('.station.panel')
      await click('salvage');await visible('确认拆除');await snap('quote')
      await key('Escape');await wait('.station.panel')
      await click('salvage');await click('removeSite');await wait('.working')
      await key('x');await page.locator('.working').waitFor({state:'hidden'})
      await rotate('my-rack');await key('e');await wait('.station.panel')
      await click('salvage');await click('removeSite');await wait('.working')
      await visible('，收回');await snap('reclaimed')
      const w=await save()
      assert.equal(stock(w,'twig')-stock(before,'twig'),2)
      assert.equal(stock(w,'cord')-stock(before,'cord'),1)
      assert(!w.structures.some(q=>q.key==='my-rack'))
      assert.equal(w.diary.filter(e=>e.type==='salvage').length,1)
      console.log('PASS dismantle: Esc kept site, X interrupted, final receipt twig +2, cord +1')
    }
    if(kind==='kitchen'||kind==='forge'){
      const cook=kind==='kitchen',recipe=cook?'soup':'lens',site=cook?'camp-pot':'bench-near-light'
      await rotate(site);await key('e');await wait('.station.panel')
      await snap('station')
      await click('bench:'+recipe);await wait('#recipes')
      await snap('before')
      await click('makeBatch:'+recipe);await wait('.working')
      await snap('working')
      await visible('完成：',16000)
      await page.locator('#board[hidden]').waitFor({state:'attached'});await snap('product')
      if(!cook){
        await rotate('light1');await key('e');await wait('.station.panel')
        await snap('beacon');await click('repair');await wait('.working')
        await visible('副灯重新亮了')
        await snap('ignition')
        await key('m');await wait('#chart');await click('survey');await visible('已亮')
        await snap('chart');await key('Escape')
      }
      const w=await save(),cells=w.humans[0].pack.bag
      assert(!cells.some(q=>(cook?['tideleaf','clam']:['lensShard','copper','resin','lens']).includes(q?.id)))
      if(cook)assert.equal(cells.find(q=>q?.id==='soup').n,2)
      else assert.equal(w.structures.filter(b=>b.kind==='beacon'&&b.fixed).length,1)
      console.log('PASS production: '+(cook?'2 leaves + 1 clam into 2 soups':'2 shards + 2 copper + resin into 1 prism consumed by 1 beacon'))
    }
    verify();ok=true
  }catch(e){
    console.error(kind,await text())
    await shot('failed-'+kind);throw e
  }finally{await g.close(ok)}
}
