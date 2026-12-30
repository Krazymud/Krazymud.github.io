// Local UI exercise with three legal opening hands and the ordinary rule engine.
// Intercept only the isolated test page's room replies. No live room is needed.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { existsSync } from 'node:fs'
import { chromium, webkit } from 'playwright'
import { createTableServer } from '../mahjong-server/main.ts'
import { deal, play } from '../mahjong/game.ts'
import { view } from '../mahjong/protocol.ts'
const hands={
dragon:[27,27,27,28,28,28,29,29,29,30,30,30,4,4],
phoenix:[0,0,0,1,2,3,4,5,6,7,8,8,8,5],
crane:[1,1,5,5,10,10,13,13,22,22,28,28,33,33],
}
const samples=[['dragon','大四喜',102],['phoenix','九莲宝灯',72],['crane','七小对',12]]
function fixture(kind){
  const hand=hands[kind]
  const rest=Array.from({length:136},(_,i)=>i%34)
  for(const f of hand){
    assert(rest.includes(f))
    rest.splice(rest.indexOf(f),1)
  }
  const table=deal('classic',undefined,[...hand.slice(0,13),...rest,hand[13]])
  table.dice=[3,4]
  return table
}
const flag=name=>process.argv.includes('--'+name)
const engine=flag('webkit')?webkit:chromium
const mobile=flag('phone'),reduced=flag('reduced'),smooth=flag('smooth')
const browser=await engine.launch(engine===chromium && !existsSync(engine.executablePath())?{channel:'chrome'}:{})
const server=createTableServer()
server.listen(0,'127.0.0.1')
await once(server,'listening')
const base='http://127.0.0.1:'+server.address().port+'/mahjong'
const p=await browser.newPage({
  viewport:mobile?{width:844,height:390}:{width:1280,height:720},
  isMobile:mobile,hasTouch:mobile,reducedMotion:reduced?'reduce':'no-preference',
})
p.setDefaultTimeout(11000)
const issues=[]
p.on('pageerror',e=>issues.push(e.message))
p.on('response',r=>{if(r.status()>=400)issues.push(r.status())})
const members=['竹掌柜','阿竹','小满','卷卷'].map((name,i)=>({
  name,status:'online',ready:true,auto:false,avatar:[5,4,6,36][i],
}))
let version=0,round=-1,g
await p.route('**/mahjong/api',async route=>{
  const msg=route.request().postDataJSON()
  if(msg.op==='start'||msg.op==='next'){
    g=fixture(samples[++round][0])
    version++
  }
  if(msg.op==='play'){
    const next=play(g,msg.move)
    assert.notEqual(next,g)
    g=next
    version++
  }
  const room={code:'000000',owner:0,you:0,mode:'classic',members,version,limit:4,seconds:null,table:g?view(g,0):null}
  const session=msg.op==='create'?{code:'000000',token:'z'.repeat(48)}:undefined
  await route.fulfill({json:{room,session}})
})
await p.addInitScript(({smooth})=>{
  Object.defineProperty(document,'fullscreenEnabled',{value:false,configurable:true})
  sessionStorage.setItem('zhujian.mahjong.salon.v1',JSON.stringify({quality:smooth?'smooth':'hd',pace:'fast'}))
  sessionStorage.setItem('zhujian.mahjong.options.v1',JSON.stringify({music:false,nature:false}))
  window.shows=[]
  // With no 3D reveal, the layer and its button may be attached in
  // the same microtask. Count distinct button nodes, not records.
  const seen=new WeakSet()
  const observer=new MutationObserver(records=>{
    for(const r of records)for(const node of r.addedNodes){
      const show=node.matches?.('.victory-moment')?node:node.querySelector?.('.victory-moment')
      if(show && !seen.has(show)){
        seen.add(show)
        window.shows.push(show.dataset.figure)
      }
    }
  })
  observer.observe(document,{subtree:true,childList:true})
},{smooth})
const btn=name=>p.getByRole('button',{name,exact:true})
const wait=ms=>p.waitForTimeout(ms)
try{
  await p.goto(base)
  await p.locator('.lobby button[type=submit]').click()
  await btn('开始对局').click()
  if(!smooth)await p.locator('.table[data-rendered]').waitFor()
  await btn('胡').waitFor()
  await wait(600)
  // CAPTURE_START
  for(const [kind,pattern,points] of samples){
    if(kind!=='dragon')await btn('下一局').click()
    await btn('胡').waitFor()
    await wait(380)
    await btn('胡').click()
    const overlay=p.locator('.victory-moment')
    if(!reduced){
      await p.locator('.victory-moment[data-figure='+kind+'][data-paint='+(smooth?'still':'live')+']').waitFor()
      assert.equal(await overlay.locator('strong').textContent(),pattern)
      assert.equal(await overlay.locator('.tally').textContent(),'+'+points+' 分')
      if(!smooth){
        const canvas=overlay.locator('canvas')
        if(kind==='phoenix')await overlay.locator('canvas[data-lamps="9"]').waitFor()
        else assert.equal(await canvas.getAttribute('data-lamps'),null)
        const painted=await canvas.evaluate(c=>{
          const ctx=c.getContext('2d')
          return ctx.getImageData(c.width>>1,c.height>>1,1,1).data[3]
        })
        assert.equal(painted,255)
      }
      if(flag('skip'))await btn('跳过和牌演出').click()
    }
    await p.locator('.result').waitFor({state:'visible'})
    await overlay.waitFor({state:'detached'})
    assert.equal(g.result.win.parts[0].name,pattern)
    assert.equal(g.result.delta[0],points)
    assert.equal(await p.locator('.result .win-heading strong').textContent(),'+'+points)
    await wait(550)
  }
  // CAPTURE_END
  assert.deepEqual(await p.evaluate(()=>window.shows),reduced?[]:samples.map(s=>s[0]))
  assert.deepEqual(issues,[])
  console.log(engine.name(),{mobile,reduced,smooth,skip:flag('skip')},'3 hands, lanterns, reveal, scores passed')
}finally{
  await browser.close()
  server.closeAllConnections()
  server.close()
}
