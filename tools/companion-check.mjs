import assert from 'node:assert/strict'
import {openGame} from './play.mjs'
const game=await openGame()
const {page,click,wait,key,shot,check}=game
try{
  await click('new');await click('embark');await wait('.goal')
  const voice=async (text,match)=>{
    await key('Enter');await wait('#say')
    await page.locator('#say').fill(text);await key('Enter')
    await page.locator('#messages .npc').filter({hasText:match}).first().waitFor({timeout:5000})
    await key('Escape')
  }
  await voice('阿岑，去砍树',/干柴 ×5/)
  await voice('禾青，维持灯不要灭',/守到天亮/)
  await key('1');await page.locator('[data-act="pocket:0"]:not(:has(.glyph))').waitFor({timeout:2400})
  await key('Tab');await wait('#fitting')
  const clock=page.locator('.dial')
  await key('Escape');await wait('.goal')
  assert.equal(await page.locator('#hud [data-act^="pocket:"]').count(),15)
  assert.equal(await page.locator('#hud .pocket.anchor').count(),3)
  await page.locator('.goal').filter({hasText:'营箱 5 捆'}).waitFor({timeout:70000})
  await shot('stock')
  await page.locator('.firestatus').filter({hasText:'余火'}).waitFor({timeout:43000})
  assert.match(await clock.innerText(),/06:2[01]/)
  await page.locator('.dial').filter({hasText:'夜雾'}).waitFor({timeout:20000})
  await page.waitForTimeout(900)
  await shot('lit')
  assert.deepEqual(await check('lit'),[])
  await page.keyboard.down('a')
  try{await page.locator('.alarm07').waitFor({timeout:6200})}finally{await page.keyboard.up('a')}
  await page.locator('.alarm07').filter({hasText:'黑潮靠近'}).waitFor({timeout:3400})
  await shot('warning')
  await key('4')
  await page.locator('.manifest').filter({hasText:'引火束'}).waitFor({timeout:1800})
  assert.equal(await page.locator('.alarm07').count(),0)
  await shot('torch')
  await page.waitForTimeout(3400)
  assert.equal(await page.locator('.seal b').first().innerText(),'100')
  game.verify()
  console.log('PASS two real orders, delivered five, companion ignited, exposure warned, 4 lit torch and prevented hit')
}finally{await game.close()}
