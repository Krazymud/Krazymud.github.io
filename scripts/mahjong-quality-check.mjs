// Device hints, live quality switching and asset boundaries in a real local game.
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {existsSync} from 'node:fs'
import {chromium,webkit} from 'playwright'
import {chooseDealer,humanTurn} from './lib/mahjong-draw.mjs'
import {createTableServer} from '../mahjong-server/main.ts'

const engine=process.argv.includes('--webkit')?webkit:chromium
const browser=await engine.launch(engine===chromium&&!existsSync(chromium.executablePath())?{channel:'chrome'}:{})
const server=createTableServer()
server.listen(0,'127.0.0.1')
await once(server,'listening')
const base='http://127.0.0.1:'+server.address().port+'/mahjong'
const issues=[]
const click=(p,name)=>p.getByRole('button',{name,exact:true}).click()
async function device(memory){
  const p=await browser.newPage({viewport:{width:844,height:390},deviceScaleFactor:3,isMobile:true,hasTouch:true})
  p.setDefaultTimeout(19000)
  p.on('pageerror',e=>issues.push(e.message))
  const assets=[]
  p.on('response',r=>{
    if(r.status()>=400)issues.push(r.status())
    if(r.url().includes('/assets/'))assets.push(r.url().split('/').at(-1))
  })
  await p.addInitScript(memory=>{
    Object.defineProperty(document,'fullscreenEnabled',{value:false,configurable:true})
    Object.defineProperty(navigator,'deviceMemory',{value:memory,configurable:true})
    Object.defineProperty(navigator,'hardwareConcurrency',{value:4,configurable:true})
    sessionStorage.setItem('zhujian.mahjong.salon.v1',JSON.stringify({quality:'auto',pace:'fast'}))
    sessionStorage.setItem('zhujian.mahjong.options.v1',JSON.stringify({voice:false,effects:false,music:false,nature:false}))
  },memory)
  await p.goto(base)
  await p.locator('.lobby').waitFor()
  return {p,assets}
}
try{
  const {p,assets}=await device(4)
  await p.locator('.innkeeper[data-host-act]').waitFor()
  assert(!assets.some(x=>/^(PortraitMotion|Review|stage|geometry|dice)-/.test(x)))
  await click(p,'牌桌装扮')
  const quality=p.locator('.quality-choices')
  assert.equal(await quality.locator('button').count(),5)
  assert.match(await p.locator('.studio-heading small').first().innerText(),/自动.*均衡/)
  await click(p,'关闭')
  await p.locator('.solo').click()
  await chooseDealer(p)
  await humanTurn(p)
  const canvas=p.locator('canvas.physical-table')
  await p.locator('.table[data-rendered=balanced]').waitFor()
  const faces=()=>p.locator('.hand-tile .piece').evaluateAll(nodes=>nodes.map(n=>n.dataset.face))
  const tiles=await faces()
  assert.equal(tiles.length,14)
  await p.locator('.hand-tile').nth(2).tap()
  for(const [label,grade] of [['高清','hd'],['极致','ultra'],['流畅',null],['均衡','balanced'],['自动','balanced']]){
    await p.locator('.settings-btn').first().click()
    await p.locator('.room-tools').getByRole('button',{name:'牌桌装扮'}).click()
    await quality.getByRole('button',{name:label,exact:true}).click()
    await click(p,'关闭')
    if(grade){
      await p.locator('.table[data-rendered='+grade+']').waitFor()
      assert.equal(await canvas.getAttribute('data-tiles'),'136')
    }else{
      await canvas.waitFor({state:'detached'})
      assert.equal(await p.locator('.table[data-rendered]').count(),0)
    }
    assert.deepEqual(await faces(),tiles)
    assert.equal(await p.locator('.hand-tile').nth(2).getAttribute('aria-pressed'),'true')
  }
  assert(!assets.some(x=>x.endsWith('.mp3')),assets.join())
  await p.locator('.discard').tap()
  if(await p.locator('.discard[data-confirm=true]').count())await p.locator('.discard').tap()
  await p.locator('.cue[data-kind=打]').waitFor()
  await p.close()
  const low=await device(2)
  await low.p.locator('.solo').click()
  await chooseDealer(low.p)
  await humanTurn(low.p)
  assert(!low.assets.some(x=>/^(stage|rollBowl|geometry|dice|keeper|pavilion|teaRoom)-/.test(x)),low.assets.join())
  assert.equal(await low.p.locator('.physical-table').count(),0)
  await low.p.locator('.hand-tile').first().tap()
  assert.equal(await low.p.locator('.hand-tile[aria-pressed=true]').count(),1)
  assert.deepEqual(issues,[])
  console.log(engine.name(),'2/4GB hints, five choices, hand preservation, asset loading and input passed')
} finally {
  await browser.close()
  server.closeAllConnections()
  server.close()
}
