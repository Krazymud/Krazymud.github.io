// Local renderer acceptance. Chrome and WebKit both run the real WebGL scene.
// A fallback to the HTML board counts as an error except in the explicit loss case.
import { once } from 'node:events'
import { existsSync,mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
import sharp from 'sharp'
import {chooseDealer,humanTurn} from './lib/mahjong-draw.mjs'
import {chromium,webkit} from 'playwright'
import {createTableServer} from '../mahjong-server/main.ts'

const engine=process.argv.includes('--webkit')?webkit:chromium
const b=await engine.launch(existsSync(engine.executablePath())?{executablePath:engine.executablePath()}:{channel:'chrome'})
const server=createTableServer()
server.listen(0,'127.0.0.1')
await once(server,'listening')
const base='http://127.0.0.1:'+server.address().port+'/mahjong'
const press=(p,name)=>p.getByRole('button',{name,exact:true}).click()
const issues=[]
const shots=process.argv.includes('--shots')
if(shots)mkdirSync('scripts/.cache/mahjong-studio',{recursive:true})
const venues=['私人茶室','老街麻将馆','现代棋牌室','雨夜包间','山间竹舍','贵宾金厅','家庭客厅','海景度假屋']
const hands=['素手','劲腕','玉镯','古风长袖','正装','白猫爪','小熊猫爪','柴犬爪','熊猫爪','机械手']
async function page(width,height,quality,pace,fail=false) {
  const p=await b.newPage({viewport:{width,height},isMobile:width<1100,hasTouch:true})
  p.setDefaultTimeout(16000)
  p.on('pageerror',err=>issues.push(err.message))
  p.on('console',msg=>{if(msg.type()==='error')issues.push(msg.text().slice(0,190))})
  await p.addInitScript(settings=>{
    Object.defineProperty(document,'fullscreenEnabled',{value:false,configurable:true})
    sessionStorage.setItem('zhujian.mahjong.salon.v1',JSON.stringify(settings))
    if(settings.fail){
      const previous=HTMLCanvasElement.prototype.getContext
      HTMLCanvasElement.prototype.getContext=function(type,...rest){
        if(type==='webgl2')return null
        return previous.call(this,type,...rest)
      }
    }
    window.beats=[]
    new MutationObserver(list=>{
      for(const r of list) if (r.target.dataset.beat!==undefined)window.beats.push(Number(r.target.dataset.beat))
    }).observe(document,{attributes:true,attributeFilter:['data-beat'],subtree:true})
  },{quality,pace,fail})
  await p.goto(base)
  await p.locator('.solo').waitFor()
  return p
}
async function capture(p,title){
  if(shots)await p.screenshot({path:'scripts/.cache/mahjong-studio/'+title+'.png'})
}
async function readiness(p) {
  await p.locator('.table[data-rendered]').waitFor()
  await humanTurn(p)
  const stats=await p.locator('canvas.physical-table').evaluate(el=>({...el.dataset}))
  assert.equal(Number(stats.tiles),136)
  assert(Number(stats.calls)>6)
  assert.equal(await p.locator('.hand-tile').count(),14)
}
async function verifyTouch(p){
  const boxes=await p.locator('.hand-tile').evaluateAll(list=>list.map(el=>{
    const r=el.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2
    return {x,y,w:r.width,h:r.height,hit:el.contains(document.elementFromPoint(x,y))}
  }))
  const {data,info}=await sharp(await p.screenshot()).removeAlpha().raw().toBuffer({resolveWithObject:true})
  let seen=0
  for(const {x,y,w,h,hit} of boxes) {
    assert(hit)
    let ivory=0,total=0
    for(let i=Math.round(x-w*.36);i<x+w*.36;i+=2)for(let j=Math.round(y-h*.35);j<y+h*.35;j+=2){
      const k=(j*info.width+i)*3
      if(data[k]>147&&data[k+1]>127&&data[k+2]>105)ivory++
      total++
    }
    if(ivory/total>.21)seen++
  }
  if (seen!==14) {
    const size=p.viewportSize()
    console.log('projection check',engine.name(),size,seen,boxes[0],info.width,info.height)
    await capture(p,'offset-'+engine.name()+'-'+size.width)
  }
  assert.equal(seen,14,'Rendered face must sit over each of its touch targets')
}
try {
  const example=await page(1280,720,'ultra','immersive')
  await example.locator('.solo').click()
  await chooseDealer(example)
  await readiness(example)
  const beats=await example.evaluate(()=>[...new Set(window.beats)])
  assert.deepEqual(beats,[0,1,2,3,4,5,6,7])
  await verifyTouch(example)
  await capture(example,'desktop')
  const scale=example.getByRole('switch',{name:'等比手牌',exact:true})
  const tiles=example.locator('.hand-tile')
  const width=(await tiles.first().boundingBox()).width
  for(const turnOn of [true,false]) {
    await example.locator('.settings-btn').first().click()
    await scale.click()
    assert.equal(await scale.getAttribute('aria-checked'),String(turnOn))
    await press(example,'关闭')
    await example.locator(turnOn?'.table[data-proportion]':'.table:not([data-proportion])').waitFor()
    await example.waitForTimeout(260)
    const size=(await tiles.first().boundingBox()).width
    assert(turnOn?size<width*.75:Math.abs(size-width)<.1)
    await verifyTouch(example)
    if(turnOn){
      await capture(example,'natural')
      await tiles.nth(5).click()
      await example.waitForTimeout(180)
    }
    assert.equal(await tiles.nth(5).getAttribute('aria-pressed'),'true')
  }
  const frameCount=()=>example.locator('.physical-table').evaluate(el=>Number(el.dataset.frames))
  const frames=await frameCount()
  await example.waitForTimeout(330)
  assert.equal(await frameCount(),frames,'An idle practice table must stop drawing frames')
  await example.close()
  const p=await page(844,390,process.argv.includes('--balanced')?'balanced':'hd','fast')
  const images=new Set()
  p.on('request',r=>{if(r.resourceType()==='image')images.add(r.url().split('/').pop())})
  for(const [i,name] of hands.entries()){
    await press(p,'牌桌装扮')
    if(!i) {
      const thumbs=await p.locator('.room-thumb>i').evaluateAll(async els=>{
        const first=getComputedStyle(els[0]).backgroundImage
        const img=new Image()
        img.src=first.slice(5,-2)
        await img.decode()
        return {width:img.naturalWidth,count:new Set(els.map(el=>getComputedStyle(el).backgroundPosition)).size}
      })
      assert.deepEqual(thumbs,{width:1024,count:11})
      assert(![...images].some(n=>/^(tea|rain|alley|sea|home|club|loft|bamboo)-/.test(n)))
    }
    await press(p,venues[i%venues.length])
    await press(p,name)
    await press(p,'关闭')
    await p.locator('.solo').click()
    await chooseDealer(p)
    await readiness(p)
    if (i===0) {
      for(const [w,h] of [[844,390],[390,844],[568,320],[912,412],[768,1024],[1280,780],[844,390]]){
        await p.setViewportSize({width:w,height:h})
        await p.waitForTimeout(210)
        await verifyTouch(p)
        if(w===568)await capture(p,'compact')
      }
    }
    await capture(p,'venue-'+i)
    await p.locator('.hand-tile').nth(6).tap()
    await p.waitForTimeout(180)
    await p.locator('.discard').tap()
    if(await p.getByText('再按一次放弃胡牌').count())await p.locator('.discard').tap()
    await p.waitForFunction(()=>Number(document.querySelector('.physical-table')?.dataset.flights)>0)
    assert(await p.locator('.table[data-rendered]').count())
    await p.waitForTimeout(610)
    await press(p,'离开牌桌')
    await press(p,'确认离开')
    await p.locator('.lobby').waitFor()
  }
  await p.close()
  const loss=await page(844,390,'hd','immersive')
  await loss.locator('.solo').click()
  await chooseDealer(loss)
  await loss.locator('.table[data-rendered][data-intro=true]').waitFor()
  await press(loss,'跳过开场')
  await readiness(loss)
  const removed=await loss.locator('.physical-table').evaluate(c=>{
    const ext=c.getContext('webgl2')?.getExtension('WEBGL_lose_context')
    if(ext)ext.loseContext()
    else c.dispatchEvent(new Event('webglcontextlost'))
    return !!ext
  })
  await loss.locator('.table:not([data-rendered])').waitFor()
  await loss.waitForFunction(()=>getComputedStyle(document.querySelector('.hand-tile>.piece')).opacity==='1')
  await loss.locator('.hand-tile').nth(3).tap()
  assert.equal(await loss.locator('.hand-tile[aria-pressed=true]').count(),1)
  console.log(engine.name(),'skip / idle frames / context loss',removed?'GPU extension':'DOM event')
  await loss.close()
  for (const fallback of [true,false]){
    const low=await page(844,390,fallback?'hd':'smooth','normal',fallback)
    await low.locator('.solo').click()
    await chooseDealer(low)
    await humanTurn(low)
    assert.equal(await low.locator('.table[data-rendered]').count(),0)
    await low.waitForFunction(()=>getComputedStyle(document.querySelector('.hand-tile>.piece')).opacity==='1')
    await low.locator('.hand-tile').first().tap()
    assert.equal(await low.locator('.hand-tile[aria-pressed=true]').count(),1)
    await low.close()
  }
  assert.deepEqual(issues,[])
  console.log(engine.name(),'eight phases / 8 rooms / 10 hands / life-size / 7 projected touch grids / WebGL fallback passed')
}finally {
  await b.close()
  server.closeAllConnections()
  server.close()
}
