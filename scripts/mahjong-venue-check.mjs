// Real local room service and two independent clients. The fixed opening
// roll gives the host a full turn to exercise every interaction.
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {existsSync} from 'node:fs'
import {chromium,webkit} from 'playwright'
import {createTableServer} from '../mahjong-server/main.ts'
import {chooseDealer,firstSeatWins} from './lib/mahjong-draw.mjs'

const flag=name=>process.argv.includes('--'+name)
const engine=flag('webkit')?webkit:chromium
const browser=await engine.launch(engine===chromium&&!existsSync(engine.executablePath())?{channel:'chrome'}:{})
const server=createTableServer(firstSeatWins())
server.listen(0,'127.0.0.1')
await once(server,'listening')
const base='http://127.0.0.1:'+server.address().port+'/mahjong'
const issues=[]
const click=(p,name)=>p.getByRole('button',{name,exact:true}).click()
const ids=['teahouse','alley','loft','rain','bamboo','club','home','sea']
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms))
async function open(phone,code){
  const p=await browser.newPage({
    viewport:phone?{width:844,height:390}:{width:1280,height:720},
    isMobile:phone,hasTouch:phone,reducedMotion:flag('reduce')?'reduce':'no-preference',
  })
  p.setDefaultTimeout(13000)
  p.on('pageerror',e=>issues.push(e.message))
  p.on('response',r=>{if(r.status()>=400)issues.push(r.status())})
  p.on('console',m=>{if(m.type()==='error')issues.push(m.text().slice(0,220))})
  await p.addInitScript(()=>{
    Object.defineProperty(document,'fullscreenEnabled',{value:false,configurable:true})
    sessionStorage.setItem('zhujian.mahjong.salon.v1',JSON.stringify({quality:'hd',pace:'fast'}))
    sessionStorage.setItem('zhujian.mahjong.options.v1',JSON.stringify({music:false,nature:false}))
  })
  await p.goto(base+(code?'?room='+code:''))
  return p
}
try{
  const p=await open(flag('phone'))
  if(!flag('no-tour')){
    await click(p,'牌桌装扮')
    await click(p,'预览包间')
    for(const id of ids){
      if(id!=='teahouse')await click(p,'下一个包间')
      const frame=p.locator('.visit canvas[data-ready=true][data-environment='+id+']')
      await frame.waitFor()
      if(!flag('reduce'))await p.waitForFunction(()=>Number(document.querySelector('.visit canvas')?.dataset.frames)>=4)
    }
    await click(p,'退出预览')
    await click(p,'关闭')
    assert.equal(await p.locator('.visit canvas').count(),0)
  }
  await p.getByLabel('昵称').fill('小满')
  await click(p,'选择头像');await click(p,'豚总')
  await p.locator('.lobby button[type=submit]').click()
  const code=await p.locator('.invite strong').innerText()
  const guest=await open(!flag('phone'),code)
  await guest.getByLabel('昵称').fill('听雨')
  await click(guest,'选择头像');await click(guest,'柴不服')
  await guest.locator('.lobby button[type=submit]').click()
  await click(guest,'准备')
  await click(p,'开始对局')
  await chooseDealer(p,guest)
  await Promise.all([p,guest].map(client=>client.locator('.table[data-rendered][data-intro=false]').waitFor()))
  await pause(500)
  // CAPTURE_START
  const turns=[['tea','敬茶'],['flower','送花'],['clap','击掌'],['cheer','喝彩'],['smile','开心']]
  for(const [index,[kind,label]] of turns.entries()){
    const sender=index%2?p:guest
    if(kind==='smile')await click(sender,'好友互动')
    else await sender.getByLabel(index%2?'与听雨互动':'与小满互动').click()
    await pause(215)
    await click(sender,label)
    const selector='.floating-signal[data-signal='+kind+']'
    await Promise.all([p,guest].map(client=>client.locator(selector+(flag('reduce')?'':'[data-painted=true]')).waitFor()))
    for(const client of [p,guest]){
      assert(await client.locator(selector).evaluate(el=>getComputedStyle(el).pointerEvents==='none'))
      if(flag('reduce'))assert.equal(await client.locator(selector).getAttribute('data-painted'),null)
    }
    await pause(1110)
    if(index===0){
      await p.locator('.hand-tile').nth(2).click()
      assert.equal(await p.locator('.hand-tile').nth(2).getAttribute('aria-pressed'),'true')
    }
    await pause(965)
  }
  await p.locator('.floating-signal').waitFor({state:'detached'})
  // CAPTURE_END
  assert.equal(await p.locator('.hand-tile').count(),14)
  await click(p,'出牌')
  await guest.locator('.river .piece').first().waitFor({state:'attached'})
  assert.deepEqual(issues,[])
  console.log(engine.name(),{mobile:flag('phone'),reduce:flag('reduce')},'visit / two clients / five gestures / discard passed')
}finally{
  await browser.close()
  server.closeAllConnections()
  server.close()
}
