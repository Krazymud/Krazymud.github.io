// npm run build:mahjong && node scripts/mahjong-landscape.mjs [--webkit] [--published]
// Only solo play and synthetic, intercepted rooms. No real seat is created.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { existsSync } from 'node:fs'
import { chromium, webkit } from 'playwright'
import { createTableServer } from '../mahjong-server/main.ts'
import { chooseDealer, humanTurn } from './lib/mahjong-draw.mjs'
import { deal } from '../mahjong/game.ts'
import { practice } from '../mahjong/protocol.ts'

const published = process.argv.includes('--published')
const server = published ? null : createTableServer()
if (server) {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
}
const base = published ? 'https://mj.erinamae.site' : 'http://127.0.0.1:' + server.address().port
const webkitMode = process.argv.includes('--webkit')
const errors = []
const sizes = [
  [390,844], [844,390], [320,568], [568,320], [667,375], [740,270], [812,303],
  [393,852,47,0,34,0], [852,393,0,47,21,47], [844,320,0,47,21,47],
  [360,680,32,0,16,0], [780,360,0,32,18,32],
]
let browser
let state
const fixture = practice(deal('red'))
fixture.code = '123456'
fixture.members.forEach(member => { member.name = '八个字的测试昵称' })
const t = fixture.table
t.players.forEach((player,i) => { player.river = Array.from({length:20}, (_,j)=>(i+j)%34) })
t.drawn = false
t.active = 3
t.offer = { tile: 5, rob: false }
t.players[0].hand.pop()
t.choices = [{kind:'胡'},{kind:'碰'},{kind:'明杠'},{kind:'过'}]
fixture.seconds = 12

async function device(phone = true) {
  const page = await browser.newPage({ hasTouch: phone, isMobile: phone, viewport: { width:390, height:844 } })
  page.setDefaultTimeout(6000)
  page.on('pageerror', err => errors.push(err.message))
  await page.route('**/mahjong/api', route => route.fulfill({
    json: { room: state }, headers: { 'Access-Control-Allow-Origin':base, 'Access-Control-Allow-Headers':'content-type' },
  }))
  return page
}

async function size(page, [width,height,top=0,right=0,bottom=0,left=0]) {
  await page.setViewportSize({width,height})
  await page.evaluate(values => {
    const frame = document.querySelector('.device')
    ;['top','right','bottom','left'].forEach((name,i)=>frame.style.setProperty('--'+name+'-inset',values[i]+'px'))
  }, [top,right,bottom,left])
  await page.waitForTimeout(80)
}

async function testKeyboardAndLock() {
  const page = await device()
  await page.addInitScript(() => {
    // Desktop engines don't expose a real handset keyboard or rotation
    // sensor. Model only their public events and transitions here.
    let full = false
    let keyboard = false
    window.transitions = []
    Object.defineProperty(document, 'fullscreenEnabled', {value:true,configurable:true})
    Object.defineProperty(document, 'fullscreenElement', {get:()=>full?document.documentElement:null,configurable:true})
    Object.defineProperty(Element.prototype, 'requestFullscreen', {configurable:true, value:async()=>{
      window.transitions.push('enter')
      full=true
      document.dispatchEvent(new Event('fullscreenchange'))
    }})
    Object.defineProperty(document, 'exitFullscreen', {configurable:true, value:async()=>{
      window.transitions.push('exit')
      full=false
      document.dispatchEvent(new Event('fullscreenchange'))
    }})
    Object.defineProperty(screen, 'orientation', {configurable:true,value:{
      lock:async mode=>window.transitions.push(mode),unlock:()=>window.transitions.push('unlock'),
    }})
    Object.defineProperty(visualViewport, 'height', {configurable:true,get:()=>keyboard?innerHeight*.55:innerHeight})
    window.showKeyboard=on=>{
      keyboard=on
      visualViewport.dispatchEvent(new Event('resize'))
    }
  })
  await page.goto(base+'/mahjong')
  await page.locator('.tabs button').last().tap()
  for(const [label,input] of [['昵称','四方'],['六位房间号','234567']]) {
    const field=page.getByLabel(label)
    await field.tap()
    await page.evaluate(()=>window.showKeyboard(true))
    await page.locator('.keyboard-done').waitFor()
    await field.fill(input)
    const box=await field.boundingBox()
    assert(box.y>=0 && box.y+box.height<844*.55)
    await page.locator('.keyboard-done').tap()
    await page.evaluate(()=>window.showKeyboard(false))
    await page.locator('.keyboard-done').waitFor({state:'hidden'})
    assert.equal(await field.inputValue(),input)
  }
  await page.locator('.tabs button').first().tap()
  await page.locator('.solo').tap()
  await chooseDealer(page)
  await page.locator('.hand').waitFor({timeout:16500})
  assert.deepEqual(await page.evaluate(()=>window.transitions),['enter','landscape'])
  await page.getByLabel('屏幕设置').tap()
  await page.getByText('退出全屏').tap()
  assert((await page.evaluate(()=>window.transitions)).includes('unlock'))
  await page.close()
}

async function inspect(page, phase, dims, targets) {
  const metrics = await page.evaluate(({dims,targets}) => {
    const [w,h,t=0,r=0,b=0,l=0] = dims
    const problems = []
    const app = document.querySelector('.app')
    if (app.offsetWidth !== Math.max(w,h)) problems.push('orientation')
    if (app.scrollHeight > app.clientHeight + 1 || app.scrollWidth > app.clientWidth + 1) problems.push('overflow '+(app.scrollHeight-app.clientHeight))
    for (const el of document.querySelectorAll(targets)) {
      const rect = el.getBoundingClientRect()
      if (!rect.width) continue
      if (rect.left < l-1 || rect.top < t-1 || rect.right > w-r+1 || rect.bottom > h-b+1) problems.push('bounds '+el.className)
      if (el.matches('button,input,label') && !el.contains(document.elementFromPoint(rect.x+rect.width/2,rect.y+rect.height/2))) problems.push('hit '+el.className)
    }
    const overlaps = (a,b) => {
      const x = a.getBoundingClientRect(), y = b.getBoundingClientRect()
      return Math.min(x.right,y.right)-Math.max(x.left,y.left)>1 && Math.min(x.bottom,y.bottom)-Math.max(x.top,y.top)>1
    }
    const groups = document.querySelectorAll('.rack,.profile,.river .piece,.calls,.hand-tile,.compass')
    for (const el of document.querySelectorAll('.calls,.side-2 .profile,.compass,.rack')) {
      for (const other of groups) {
        if (el!==other && overlaps(el,other)) problems.push(el.className+' on '+other.className)
      }
    }
    const tile = document.querySelector('.hand-tile')
    return {problems:[...new Set(problems)],tileWidth:tile?.offsetWidth}
  }, {dims,targets})
  if (metrics.problems.length) errors.push([phase,dims,metrics.problems])
  return metrics.tileWidth
}

try {
  browser = webkitMode ? await webkit.launch({executablePath:webkit.executablePath()})
    : await chromium.launch(existsSync(chromium.executablePath()) ? {} : {channel:'chrome'})
  const page = await device()
  // Exercise a denied native request. A real device may lack either method.
  await page.addInitScript(()=>{
    window.attempts=0
    Object.defineProperty(document,'fullscreenEnabled',{value:true,configurable:true})
    Object.defineProperty(document.documentElement || Element.prototype,'requestFullscreen',{configurable:true,value:async()=>{
      window.attempts++
      throw new DOMException('No fullscreen','NotAllowedError')
    }})
    Object.defineProperty(screen,'orientation',{configurable:true,value:{lock:async()=>{},unlock:()=>{}}})
  })
  await page.goto(base+'/mahjong')
  await page.locator('.solo').waitFor()
  for (const dims of sizes) {
    await size(page,dims)
    await inspect(page,'lobby',dims,'.full,.solo,.variant,.field,.tabs button,.top button')
  }
  await size(page,sizes[0])
  assert.equal(await page.evaluate(()=>window.attempts),0)
  await page.getByLabel('昵称').fill('测试')
  await page.locator('.solo').tap()
  await chooseDealer(page)
  await humanTurn(page)
  assert.equal(await page.evaluate(()=>window.attempts),1)
  const tiles=page.locator('.hand-tile')
  assert.equal(await tiles.count(),14)
  await tiles.nth(6).tap()
  const names=()=>tiles.evaluateAll(items=>items.map(e=>e.getAttribute('aria-label')))
  const initial=await names()
  const chosenFace = await tiles.nth(6).locator('.piece').getAttribute('aria-label')
  assert.equal(await page.locator('.last-tile .piece').getAttribute('aria-label'),chosenFace)
  assert((await page.locator('.prompt b').innerText()).includes(chosenFace))
  const widths=[]
  for (const dims of sizes) {
    await size(page,dims)
    widths.push(await inspect(page,'hand',dims,'.hand-tile,.profile,.options button,.rack,.top button,.prompt'))
    assert.deepEqual(await names(),initial)
    assert.equal(await tiles.nth(6).getAttribute('aria-pressed'),'true')
  }
  console.log('Tile widths', widths)
  assert(widths[0]>=42 && widths[1]===widths[0] && Math.min(...widths)>=28)
  await size(page,sizes[0])
  for (const [label,mode] of [['反向横屏','reverse'],['跟随系统','system'],['自动横屏','auto']]) {
    await page.getByLabel('屏幕设置').tap()
    await page.getByText(label,{exact:true}).tap()
    assert.equal(await page.locator('.device').getAttribute('data-layout'),mode)
    assert.equal(await page.locator('.app').evaluate(e=>e.offsetWidth),mode==='system'?390:844)
    await page.getByText('玩法',{exact:false}).first().tap()
    assert.equal(await page.locator('dialog tbody tr').count(),22)
    await page.getByLabel('关闭').tap()
    assert.deepEqual(await names(),initial)
  }
  await page.locator('.discard').tap()
  await page.locator('.river .piece').first().waitFor()
  await page.close()

  const guest=await device()
  await guest.goto(base+'/mahjong?room=123456')
  assert.equal(await guest.getByLabel('六位房间号').inputValue(),'123456')
  state={...fixture,table:null}
  await guest.locator('button[type=submit]').tap()
  await guest.locator('.seating').waitFor()
  for(const dims of sizes){
    await size(guest,dims)
    await inspect(guest,'waiting',dims,'.invite button,.seat,.full,.top button')
  }
  for (const result of [false,true]) {
    if (result) {
      t.result={winner:0,win:{parts:[{name:'三龙七',value:24},{name:'字一色',value:16},{name:'小四喜',value:13}],points:53,wild:[0,32]},method:'点炮',delta:[53,0,0,-53]}
      t.offer=null
      t.choices=[]
      t.players[0].hand.push(5)
      fixture.seconds=null
    }
    state=fixture
    await guest.reload()
    await guest.locator('button[type=submit]').tap()
    await guest.locator(result?'.result':'.calls').waitFor()
    if (!result) {
      assert.equal(await guest.locator('.last-tile .piece').getAttribute('aria-label'),'六万')
      assert((await guest.locator('.prompt b').innerText()).includes('六万'))
    }
    for(const dims of sizes){
      await size(guest,dims)
      await inspect(guest,result?'result':'calls',dims,result?'.result,.result button':'.calls button,.hand-tile,.top button,.prompt')
    }
  }
  await guest.close()
  await testKeyboardAndLock()
  const desktop=await device(false)
  await desktop.goto(base+'/mahjong')
  await desktop.locator('.lobby').waitFor()
  assert.equal(await desktop.locator('.device').getAttribute('data-layout'),null)
  assert.equal(await desktop.locator('.app').evaluate(el=>el.offsetWidth),390)
  await desktop.close()
  if(errors.length)console.log(JSON.stringify(errors))
  assert.equal(errors.length,0)
  console.log((webkitMode?'WebKit':'Chromium')+' landscape UI passed, '+sizes.length+' sizes')
} finally {
  await browser?.close()
  server?.closeAllConnections()
  server?.close()
}
