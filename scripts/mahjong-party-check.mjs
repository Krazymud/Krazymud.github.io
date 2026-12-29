// Local-only integration check. Drive the actual UI and isolated HTTP service.
import { once } from 'node:events'
import { existsSync } from 'node:fs'
import assert from 'node:assert/strict'
import { chromium,webkit } from 'playwright'
import { createTableServer } from '../mahjong-server/main.ts'
import { chooseDealer, firstSeatWins, checkSuccession } from './lib/mahjong-draw.mjs'
const server=createTableServer(firstSeatWins())
server.listen(0,'127.0.0.1')
await once(server,'listening')
const base='http://127.0.0.1:'+server.address().port+'/mahjong'
const engine=process.argv.includes('--webkit')?webkit:chromium
const browser=await engine.launch(existsSync(engine.executablePath())?{executablePath:engine.executablePath()}:{channel:'chrome'})
const errors=[]
async function open(suffix='') {
  const p=await browser.newPage({hasTouch:true,isMobile:true,viewport:{width:390,height:844}})
  p.setDefaultTimeout(7000)
  p.on('pageerror',e=>errors.push(e.message))
  await p.addInitScript(()=>Object.defineProperty(document,'fullscreenEnabled',{configurable:true,value:false}))
  await p.addInitScript(()=>sessionStorage.setItem('zhujian.mahjong.salon.v1',JSON.stringify({quality:'smooth'})))
  await p.goto(base+suffix)
  await p.locator('.lobby').waitFor()
  return p
}
const center=async locator=>{
  const r=await locator.boundingBox()
  return [r.x+r.width/2,r.y+r.height/2]
}
async function shot(page,name) {
  if(process.argv.includes('--shots')) await page.screenshot({path:'scripts/.cache/party-'+name+'.png'})
}
try {
  const p=await open()
  const by=text=>p.getByText(text,{exact:true})
  const close=()=>p.getByLabel('关闭',{exact:true}).click()
  const settings=()=>p.getByLabel('对局设置').click()
  await p.locator('button[type=submit]').tap()
  const code=await p.locator('.invite strong').innerText()
  await p.getByLabel('房间与邀请').tap()
  await p.locator('.room-code svg').waitFor()
  await p.locator('.length-choice').getByRole('button',{name:'8 把',exact:true}).tap()
  await p.locator('.length-choice [aria-pressed=true]').filter({hasText:'8 把'}).waitFor()
  await shot(p,'invite')
  await close()
  await by('开始对局').tap()
  await chooseDealer(p)
  await p.locator('.opening .dice').waitFor({state:'attached'})
  assert.equal(await p.locator('.round-die').count(),2)
  assert(await p.locator('.round-die').evaluateAll(dice=>dice.every(d=>
    [...d.children].filter(p=>getComputedStyle(p).backgroundColor!=='rgba(0, 0, 0, 0)').length===Number(d.dataset.face))))
  if(process.argv.includes('--shots')) {
    await p.waitForTimeout(680)
    await shot(p,'opening')
  }
  const guest=await open('?room='+code)
  await guest.locator('button[type=submit]').tap()
  await guest.getByRole('button',{name:'申请入座',exact:true}).tap()
  await guest.getByText('候补第 1 位').waitFor()
  assert.equal(await guest.locator('.hand-tile').count(),0)
  await settings()
  await p.getByRole('switch',{name:'上滑出牌'}).tap()
  await by('暂停对局').tap()
  await p.locator('.pause-screen').waitFor()
  await guest.getByText('已暂停').waitFor()
  await by('继续对局').tap()
  await p.locator('.pause-screen').waitFor({state:'hidden'})
  const tiles=p.locator('.hand-tile')
  const original=await tiles.evaluateAll(list=>list.map(t=>t.ariaLabel))
  const [x,y]=await center(tiles.nth(1))
  const to=await center(tiles.nth(6))
  await p.mouse.move(x,y)
  await p.mouse.down()
  await p.locator('.tile-peek').waitFor()
  await p.mouse.move(...to,{steps:6})
  await shot(p,'sort')
  await p.mouse.up()
  await by('自动理牌').waitFor()
  const rearranged=original.slice()
  rearranged.splice(6,0,...rearranged.splice(1,1))
  assert.deepEqual(await tiles.evaluateAll(list=>list.map(t=>t.ariaLabel)),rearranged)
  await by('自动理牌').tap()
  assert.deepEqual(await tiles.evaluateAll(list=>list.map(t=>t.ariaLabel)),original)
  await p.mouse.move(x,y)
  await p.mouse.down()
  await p.locator('.tile-peek').waitFor()
  await p.mouse.move(...to,{steps:5})
  await p.mouse.up()
  await by('自动理牌').waitFor()
  await p.mouse.move(x,y)
  await p.mouse.down()
  await p.mouse.move(x+75,y,{steps:4})
  await by('松开打出').waitFor()
  await p.mouse.move(x,y)
  await p.mouse.up()
  assert.equal(await tiles.count(),14)
  await p.getByLabel('屏幕设置').tap()
  await by('反向横屏').tap()
  await p.waitForTimeout(300)
  const [a,b]=await center(tiles.nth(3))
  const discard=p.waitForResponse(res=>res.request().method()==='POST' &&
    res.url().endsWith('/mahjong/api') && res.request().postDataJSON().move?.kind==='打')
  await p.mouse.move(a,b)
  await p.mouse.down()
  await p.mouse.move(a-88,b,{steps:4})
  await p.mouse.up()
  if(await by('再按一次放弃胡牌').count()) await p.locator('.discard').click()
  // A bot may claim this discard before its landing animation finishes.
  // Verify the authoritative event as well as the resulting viewport.
  const result=await (await discard).json()
  const {tileName}=await import('../mahjong/rules.ts')
  const event=result.room.table.history.find(e=>e.seat===0&&e.kind==='打')
  assert.equal(tileName(event.tile),rearranged[3].split(' ')[0])
  await p.locator('.table').waitFor()
  if(process.argv.includes('--full')){
    await settings()
    await by('交给电脑托管').tap()
    await p.locator('.result').waitFor({timeout:130000})
    await guest.getByText('本局结束',{exact:true}).waitFor()
    const dealer=await checkSuccession(p,0)
    const start=p.waitForResponse(r=>r.request().method()==='POST' &&
      r.url().endsWith('/mahjong/api') && r.request().postDataJSON().op==='next')
    await by('下一局').tap()
    const {room}=await (await start).json()
    assert.equal(room.table.dealer,dealer)
    assert.equal(room.table.active,dealer)
    assert.equal(room.table.players[1].hand.length,dealer===1?14:13)
    await guest.locator('.hand-tile').first().waitFor()
    await guest.getByText('东二局',{exact:true}).waitFor()
    const wind='东南西北'[(1-dealer+4)%4]
    await guest.reload()
    await guest.getByText(new RegExp('已回到'+wind+'家')).waitFor()
    assert.equal(await guest.locator('.command-row .portrait b').first().textContent(),wind)
    console.log('Spectator took an open seat after settlement, then reconnected with the correct wind')
  }
  assert.deepEqual(errors,[])
  console.log(engine.name(),'QR, series, watching, queue, pause, hold, reorder, cancel and reverse swipe passed')
} finally { await browser.close(); server.closeAllConnections();server.close() }
