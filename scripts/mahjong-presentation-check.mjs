// npm run build:mahjong && node scripts/mahjong-presentation-check.mjs [--webkit] [--shots]
// Only local, isolated browser contexts. Audio instrumentation observes the real players.
import { existsSync } from 'node:fs'
import { once } from 'node:events'
import assert from 'node:assert/strict'
import { chromium,webkit } from 'playwright'
import { createTableServer } from '../mahjong-server/main.ts'
import { chooseDealer, firstSeatWins } from './lib/mahjong-draw.mjs'
import { portraitCount } from '../mahjong/protocol.ts'

const engine=process.argv.includes('--webkit')?webkit:chromium
const server=createTableServer(firstSeatWins())
server.listen(0,'127.0.0.1')
await once(server,'listening')
const base='http://127.0.0.1:'+server.address().port+'/mahjong'
const browser=await engine.launch(existsSync(engine.executablePath())?{executablePath:engine.executablePath()}:{channel:'chrome'})
const errors=[]
const button=(p,name)=>p.getByRole('button',{name,exact:true})
const close=p=>button(p,'关闭').tap()
const shot=async(p,name,ms=180)=>{
  if(!process.argv.includes('--shots'))return
  await p.waitForTimeout(ms)
  await p.screenshot({path:'scripts/.cache/teahouse-'+name+'.png'})
}
async function open(suffix='',width=844,height=390){
  const context=await browser.newContext({isMobile:true,hasTouch:true,viewport:{width,height}})
  const p=await context.newPage()
  p.setDefaultTimeout(9000)
  p.on('pageerror',e=>errors.push(e.message))
  p.on('response',r=>{if(r.status()>=400)errors.push(r.status())})
  if(process.argv.includes('--media'))await p.addInitScript(()=>{
    Object.defineProperty(window,'AudioContext',{configurable:true,value:undefined})
  })
  await p.addInitScript(()=>{
    Object.defineProperty(document,'fullscreenEnabled',{value:false,configurable:true})
    sessionStorage.setItem('zhujian.mahjong.salon.v1',JSON.stringify({quality:'hd',pace:'normal'}))
    window.layers=[]
    window.sounds=[]
    const play=HTMLMediaElement.prototype.play
    HTMLMediaElement.prototype.play=function(){
      if(this.dataset.group && !window.layers.includes(this))window.layers.push(this)
      return play.call(this)
    }
    if(window.AudioBufferSourceNode){
      const start=AudioBufferSourceNode.prototype.start
      AudioBufferSourceNode.prototype.start=function(...args){
        window.sounds.push([this.buffer.duration, args[1]])
        return start.apply(this,args)
      }
    }
  })
  await p.goto(base+suffix)
  await p.locator('.lobby').waitFor()
  await p.locator('.land').evaluate(el=>el.decode())
  return p
}
async function checkPortraits(p) {
  const count=await p.locator('.portrait-option').count()
  assert.equal(count,portraitCount)
  const loaded=await p.locator('.portrait-grid .avatar').evaluateAll(async els=>{
    const signatures=new Set()
    const urls=new Set()
    for(const el of els){
      const css=getComputedStyle(el)
      const src=css.backgroundImage.slice(5,-2)
      urls.add(src)
      signatures.add(src+css.backgroundPosition)
    }
    await Promise.all([...urls].map(async url=>{
      const img=new Image()
      img.src=url
      await img.decode()
    }))
    return {unique:signatures.size,files:urls.size}
  })
  assert.equal(loaded.unique,portraitCount)
  assert.equal(loaded.files,8)
}
try{
  const a=await open()
  assert.equal(await a.evaluate(()=>window.layers.length),0)
  await shot(a,'home')
  await button(a,'选择头像').tap()
  await checkPortraits(a)
  for(const [name,count] of [['搞笑动物',16],['吃货',16],['戏精',16],['江湖',8],['奇想',8],['雀馆',7]]){
    await button(a,name).tap()
    assert.equal(await a.locator('.portrait-option').count(),count)
    await shot(a,'faces-'+count+'-'+name)
  }
  await button(a,'雪夜掌柜').tap()
  await a.locator('.pick-avatar [data-portrait="70"]').waitFor()
  const fresh=await a.context().newPage()
  await fresh.goto(base)
  await fresh.locator('.pick-avatar [data-portrait="70"]').waitFor()
  await fresh.close()

  const webAudio=await a.evaluate(()=>!!window.AudioContext)
  await button(a,'对局设置').tap()
  const music=a.getByRole('switch',{name:'场景配乐'})
  if (await music.getAttribute('aria-checked')!=='true')await music.tap()
  const water=a.getByRole('switch',{name:/溪水环境声|竹林风声/})
  await water.tap()
  await a.getByLabel('场景配乐音量').fill('22')
  await a.waitForFunction(()=>window.layers.filter(x=>x.loop && !x.paused && x.currentTime>0).length===2)
  await shot(a,'mixer')
  await button(a,'全部静音').tap()
  assert(await a.evaluate(()=>window.layers.every(x=>x.paused)))
  await button(a,'开启声音').tap()
  assert.equal(await a.getByLabel('场景配乐音量').inputValue(),'22')
  await a.waitForFunction(()=>window.layers.filter(x=>!x.paused).length===2)
  await close(a)
  await button(a,'牌桌装扮').tap()
  await button(a,'桂月灯市').tap()
  await button(a,'大字').tap()
  await button(a,'青竹').tap()
  await button(a,'云鹤').tap()
  await a.waitForFunction(()=>window.layers.some(x=>x.src.includes('lanterns-')&&!x.paused))
  await button(a,'试播').tap()
  await a.locator('.victory-moment[data-figure=crane]').waitFor()
  await shot(a,'crane',740)
  await button(a,'关闭试播').tap()
  await close(a)
  await a.waitForTimeout(400)
  assert.equal(await a.evaluate(()=>window.layers.filter(x=>!!x.getAttribute('src') && !x.paused).length),2)
  await a.evaluate(()=>window.dispatchEvent(new Event('pagehide')))
  assert(await a.evaluate(()=>window.layers.every(x=>x.paused)))
  await a.evaluate(()=>window.dispatchEvent(new Event('pageshow')))
  await a.waitForFunction(()=>window.layers.filter(x=>!x.paused).length===2)
  await a.getByLabel('昵称').fill('灯下看花')
  await a.locator('button[type=submit]').tap()
  const code=await a.locator('.invite strong').innerText()
  const b=await open('?room='+code,390,844)
  await button(b,'换头像').tap()
  await button(b,'搞笑动物').tap()
  await button(b,'熬夜鸭').tap()
  await b.locator('button[type=submit]').tap()
  await a.locator('.seat [data-portrait="4"]').waitFor()
  await button(b,'编辑名片').tap()
  await button(b,'吃货').tap()
  await button(b,'骰子大王').tap()
  await button(b,'保存名片').tap()
  await a.locator('.seat [data-portrait="32"]').waitFor()
  await button(b,'准备').tap()
  await button(a,'开始对局').tap()
  await chooseDealer(a,b)
  await a.locator('.table').waitFor()
  await b.locator('.table').waitFor()
  await a.locator('.hand-tile').first().waitFor({timeout:16500})
  await a.waitForTimeout(200)
  await shot(a,'desk')
  assert.equal(await a.locator('.app').getAttribute('data-surface'),'bold')
  assert.equal(await b.locator('.app').getAttribute('data-surface'),'ivory')
  await b.locator('.profile [data-portrait="70"]').waitFor()
  await a.locator('.profile [data-portrait="32"]').waitFor()
  assert.equal(await a.locator('.live-wall i').evaluateAll(rows=>rows.reduce((n,r)=>n+Number(r.dataset.layers),0)),83)
  if (webAudio) {
    const cues=await a.evaluate(()=>window.sounds.filter(([n])=>Math.abs(n-28)<.1).map(([,s])=>Math.round(s/2)))
    // One manual throw, then a distinct throw after the wall rises.
    assert.deepEqual(cues.filter(n=>n===3 || n===4),[4,3,4])
  }
  await a.locator('.hand-tile').nth(4).tap()
  await a.locator('.discard').tap()
  if(await a.getByText('再按一次放弃胡牌').count())await a.locator('.discard').tap()
  await b.locator('.river .piece').first().waitFor({state:'attached'})
  await b.waitForTimeout(560)
  assert.equal(await b.locator('.tile-flights .piece').count(),0)
  await b.reload()
  await b.locator('.command-row [data-portrait="32"]').waitFor()
  assert.deepEqual(errors,[])
  console.log(engine.name(),'71 portraits, category sheets, independent clients, IDB, edit and rejoin, mixer, background pause, avatars, live wall and VFX passed')
}finally{
  await browser.close()
  server.closeAllConnections()
  server.close()
}
