// Open the shipped renderer and simulation worker in an isolated, offline browser context.
// This test only uses the game's controls and observes F2. No test hooks, save imports or NPCs.
import {offlineWindow} from '../offline-window.mjs'
import {writeFile} from 'node:fs/promises'
import assert from 'node:assert/strict'
const {browser,page,out,asar,assets,errors,external}=await offlineWindow('field')
const steps=[]
try{
  const click=cmd=>page.locator('[data-act="'+cmd+'"]:visible').first().click()
  const watch=page.locator('.soloWatch')
  const shot=async id=>{
    const field=await watch.innerText({timeout:1100}).catch(()=>'')
    if(field)steps.push({id,field,step:await watch.getAttribute('data-step')})
    await page.screenshot({path:out+'/'+id+'.jpg',type:'jpeg',quality:92})
    console.log(id,field.replace(/\s+/g,' ').slice(-135))
  }
  const pose=async name=>page.waitForSelector('.soloWatch[data-state="'+name+'"]',{timeout:12500})
  const read=async (q,timeout=10000)=>page.waitForFunction(q=>document.querySelector('.soloWatch')?.innerText.includes(q),q,{timeout})
  const key=k=>page.keyboard.press(k)
  try{
    await page.goto('http://127.0.0.1:32101/?solo-debug')
    await page.waitForSelector('#harbour [data-act="new"]')
    assert.match(await page.locator('#dialect').innerText(),/单人 Debug/)
    assert.equal(await page.locator('#chat').count(),0)
    await click('new')
    await page.selectOption('#soloCast','keeper')
    await click('size:medium');await click('tutorial:yes')
    await page.fill('#seed','FOG-01')
    await click('embark')
    await watch.waitFor()
    assert.equal(await watch.getAttribute('data-actor'),'keeper')
    await page.waitForSelector('#wait[hidden]',{state:'attached'})
    await read('空手')
    await page.keyboard.down('Control');await page.mouse.click(940,434);await page.keyboard.up('Control')
    const blocked=page.getByText('攻击需要装备片石斧、潮叉或碎岩锤。',{exact:false}).first()
    await blocked.waitFor()
    assert.equal(await watch.getAttribute('data-state'),'idle')
    await shot('blocked')
    await blocked.waitFor({state:'hidden'})
    await key('1')
    await read('片石斧 × 24')
    await shot('equipped')
    // The medium FOG-01 start is (-.87,1.23), the trunk is (-2.78,-2.55).
    // Click just above the ground attachment, never a fixed label or a HUD control.
    await page.mouse.click(623,297)
    await pose('fell')
    await read('15 f')
    await shot('impact')
    await key('x')
    await pose('idle')
    await read('片石斧 × 24')
    await shot('canceled')
    const weight=s=>Number(s.field.match(/负重\s*([\d.]+)\s*kg/)?.[1])
    const original=weight(steps.find(a=>a.id==='equipped'))
    assert(Number.isFinite(original))
    assert.equal(weight(steps.at(-1)),original)
    for(let i=0;i<16;i++){
      if(await page.locator('[data-act^="use:"]').filter({hasText:'砍树'}).count())break
      await key('g')
      await page.waitForTimeout(95)
    }
    await key('j')
    await pose('fell')
    await read('片石斧 × 23',16800)
    await shot('success')
    assert.equal(weight(steps.at(-1)),original+2)
    await read('倒木落地')
    await shot('landing')
    await pose('idle')
    assert.match(await watch.innerText(),/片石斧 × 23/)
    await key('2');await read('潮叉')
    await page.keyboard.down('Control')
    // A walking approach changes screen coordinates. Check the same prompt a player sees.
    let aim=false
    for(const [x,y] of [[1030,330],[370,450],[895,500],[885,280],[440,370]]){
      await page.mouse.move(x,y)
      if(await page.waitForFunction(()=>document.querySelector('#gestureHint:not([hidden])')?.textContent.includes('向这里挥击'),null,{timeout:450}).then(()=>true,()=>false)){
        await page.mouse.click(x,y);aim=true;break
      }
    }
    await page.keyboard.up('Control')
    assert(aim,'找不到可挥击的空地')
    await read('落空')
    await shot('miss')
    assert.match(steps.at(-1).field,/潮叉 × 30/)
    assert.deepEqual(errors,[])
    assert.deepEqual(external,[])
    assert(assets.has('view/game.js')&&assets.has('view/world.js'))
    await writeFile(out+'/result.json',JSON.stringify({asar,actor:'老汀',seed:'FOG-01',assets:Object.fromEntries(assets),steps,errors,external},null,2))
    console.log('PASS · solo UI, unarmed blocked, click tree, X cancel, J restart, one commit and armed miss')
  }catch(e){
    await shot('failure')
    console.log((await page.locator('body').innerText()).slice(-510))
    throw e
  }
}finally{await browser.close()}
