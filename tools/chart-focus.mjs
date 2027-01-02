/** Exercise a real native focus change while the chart is open and during play.
 * No application hooks. The blank modal belongs to the disposable QA window. */
import assert from 'node:assert/strict'
import {setTimeout as delay} from 'node:timers/promises'

async function changeFocus(game){
  const modal=await game.launched.evaluateHandle(({BrowserWindow})=>{
    const parent=BrowserWindow.getFocusedWindow()
    if(!parent||parent.isMinimized())throw Error('QA window was not active')
    const child=new BrowserWindow({parent,modal:true,show:false,width:260,height:160,
      webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false}})
    const events=[]
    parent.once('blur',()=>events.push('blur'))
    parent.once('focus',()=>events.push('focus'))
    child.show()
    child.focus()
    return {parent,child,events}
  })
  try{
    await game.wait('.pause.panel')
    await delay(1500)
    const state=await modal.evaluate(({parent,child,events})=>
      [parent.isVisible(),parent.isFocused(),child.isFocused(),...events])
    assert.deepEqual(state,[true,false,true,'blur'])
  }finally{
    await modal.evaluate(({child})=>child.destroy())
  }
  await delay(400)
  const result=await modal.evaluate(({parent,events})=>[parent.isFocused(),...events])
  await modal.dispose()
  assert.deepEqual(result,[true,'blur','focus'])
  await game.wait('.pause.panel')
}
async function chart(game){
  await game.wait('[data-act="pin:north"].on')
  return game.page.locator('#chart').evaluate(async im=>{
    const {width:w,height:h,clientWidth:cx,clientHeight:cy}=im
    const pixels=im.getContext('2d').getImageData(0,0,w,h).data
    const sha=new Uint8Array(await crypto.subtle.digest('SHA-256',pixels))
    return {css:[cx,cy],pixels:[w,h],hash:[...sha].map(b=>b.toString(16).padStart(2,'0')).join('')}
  })
}
export async function probeChartFocus(game){
  const {key,click,wait,shot}=game
  const results=[]
  for(const view of ['chart','play']){
    const at=new Date().toISOString(),start=performance.now()
    const evidence={view,at}
    if(view==='chart'){
      await key('m');await wait('#chart');await click('near');await click('pin:north')
      await delay(400)
      evidence.before=await chart(game)
      assert(evidence.before.pixels.every((n,i)=>n>=2*evidence.before.css[i]-1))
      await shot('chart-before')
      await changeFocus(game)
      await shot('chart-paused')
      await key('Escape');await wait('.goal')
      await key('m');await wait('#chart')
      evidence.after=await chart(game)
      assert.deepEqual(evidence.after,evidence.before)
      await shot('chart-return')
      await click('unpin');await wait('[data-act="unpin"]:disabled')
    }else{
      await changeFocus(game)
      await shot('play-return')
    }
    await key('Escape');await wait('.goal')
    await game.page.locator(view==='chart'?'#chart':'.pause.panel').waitFor({state:'hidden'})
    results.push({...evidence,ms:Math.ceil(performance.now()-start)})
    await delay(600)
  }
  return results
}
