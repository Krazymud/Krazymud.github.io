// Built page and real audio decoder. All table traffic uses synthetic snapshots.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { existsSync } from 'node:fs'
import { chromium, webkit } from 'playwright'
import { createTableServer } from '../mahjong-server/main.ts'
import { deal } from '../mahjong/game.ts'
import { practice } from '../mahjong/protocol.ts'

const published = process.argv.includes('--published')
const useWebKit = process.argv.includes('--webkit')
const server = published ? null : createTableServer()
if (server) {
  server.listen(0,'127.0.0.1')
  await once(server, 'listening')
}
const base = published ? 'https://mj.erinamae.site' : 'http://127.0.0.1:' + server.address().port
const room = practice(deal('classic'))
room.code = '123456'
room.seconds = 37
const t = room.table
const me = t.players[0]
const hand = [0,1,2,12,13,14,24,25,27,27,27,28,28,23]
me.hand = hand.slice()
t.choices = hand.map((_, index) => ({ kind: '打', index }))
t.players[1].river = [23,23]
t.players[3].river = [3,4,26]
t.players[2].melds = [{kind:'暗杠',tiles:[-1,-1,-1,-1]}]
t.players[2].hand = Array(10).fill(-1)
const plays = []
const errors = []
let worker = false
let browser
try {
  browser = useWebKit ? await webkit.launch({executablePath:webkit.executablePath()})
    : await chromium.launch(existsSync(chromium.executablePath()) ? {} : {channel:'chrome'})
  const page = await browser.newPage({viewport:{width:844,height:390},hasTouch:true,isMobile:true})
  page.setDefaultTimeout(8500)
  page.on('pageerror',e=>errors.push(e.message))
  page.on('worker',w=>{if(w.url().includes('waits.worker-'))worker=true})
  if(process.argv.includes('--media'))await page.addInitScript(()=>{
    Object.defineProperty(window,'AudioContext',{configurable:true,value:undefined})
  })
  await page.addInitScript(()=>{
    sessionStorage.setItem('zhujian.mahjong.seat.v1',JSON.stringify({code:'123456',token:'a'.repeat(48)}))
    window.clips=[]
    window.decoded=[]
    if (typeof AudioContext === 'undefined') {
      const original=HTMLMediaElement.prototype.play
      HTMLMediaElement.prototype.play=async function(){
        const warmup=this.muted||!!this.dataset.group
        const result=await original.call(this)
        if (!warmup) {
          const voice=this.duration>45
          const slot=voice?1.2:1.8
          const index=Math.round(this.currentTime/slot)
          window.clips.push([voice?'voice':'effects',index])
          if(!window.decoded.some(item=>item.voice===voice)) {
            window.decoded.push({voice,slots:Math.round(this.duration/slot)})
          }
        }
        return result
      }
      return
    }
    const proto=AudioBufferSourceNode.prototype
    const start=proto.start
    proto.start=function(...args){
      const buffer=this.buffer
      const voice=buffer.duration>45
      const slot=voice?1.2:1.8
      const samples=buffer.getChannelData(0)
      if(!window.decoded.some(item=>item.voice===voice)){
        let audible=0
        for(let i=0;i<(voice?43:18);i++){
          const from=Math.round(buffer.sampleRate*i*slot)
          const to=Math.round(buffer.sampleRate*(i+1)*slot)
          if(samples.subarray(from,to).some(v=>Math.abs(v)>.05))audible++
        }
        window.decoded.push({voice,audible})
      }
      window.clips.push([voice?'voice':'effects',Math.round(args[1]/slot)])
      return start.apply(this,args)
    }
  })
  await page.route('**/mahjong/api',async route=>{
    const request=route.request()
    if (request.method()==='POST') {
      const data=request.postDataJSON()
      if (data.op==='play') plays.push(data.move)
    }
    await route.fulfill({json:{room},headers:{'Access-Control-Allow-Origin':base,'Access-Control-Allow-Headers':'content-type'}})
  })
  async function shot(label){
    if(process.argv.includes('--shots')) await page.screenshot({path:'scripts/.cache/game-'+label+'.png'})
  }
  async function exact(label){
    await page.getByText(label,{exact:true}).tap()
  }
  const settings=()=>page.getByLabel('对局设置').tap()
  const close=()=>page.getByLabel('关闭',{exact:true}).tap()
  const clips=()=>page.evaluate(()=>window.clips)
  const voice=async()=> (await clips()).filter(([name])=>name==='voice').map(([,slot])=>slot)
  await page.goto(base+'/mahjong')
  await page.locator('.hand-tile').first().waitFor()
  assert.deepEqual(await clips(),[])
  await settings()
  await shot('settings')
  await exact('试听')
  await page.waitForFunction(()=>window.decoded.length===2)
  assert.deepEqual(await page.evaluate(()=>window.decoded.map(b=>b.audible??b.slots).sort((a,b)=>a-b)),[18,43])
  assert.deepEqual(await voice(),[31])
  await close()

  const tiles=page.locator('.hand-tile')
  assert.equal(await tiles.nth(13).locator('.ready-mark').count(),1)
  await tiles.nth(13).tap()
  await page.locator('.listen').waitFor()
  assert.match(await page.locator('.listen').innerText(),/未见 4 张/)
  assert.match(await page.locator('.unseen').innerText(),/未见 1 张/)
  assert.equal(await page.locator('.river .matched').count(),2)
  assert.equal(await page.locator('.back.matched').count(),0)
  await shot('listen')
  await page.locator('.listen').tap()
  assert.equal(await page.locator('.wait-grid .wait').count(),2)
  assert.equal(await page.locator('.wait-grid').getByText('仅自摸',{exact:true}).count(),2)
  await shot('detail')
  await close()
  await tiles.nth(13).tap()
  assert.equal(await tiles.nth(13).getAttribute('aria-pressed'),'false')
  assert.equal(plays.length,0)
  await tiles.nth(9).tap()
  assert.equal(await page.locator('.hand .matched').count(),2)
  await tiles.nth(13).tap()
  await page.locator('.discard').tap()
  await page.waitForTimeout(120)
  assert.deepEqual(plays,[{kind:'打',index:13}])
  t.players[0].hand.pop()
  t.players[0].river.push(23)
  t.history.push({kind:'打',seat:0,tile:23})
  t.active=t.turn=1
  t.remaining--
  t.choices=[]
  t.players[1].hand.push(-1)
  await page.locator('.cue.thrown').waitFor()
  await page.waitForFunction(()=>window.clips.some(([track,n])=>track==='voice'&&n===23))
  assert(await page.locator('[data-drawing=true]').count()>0)
  await page.waitForTimeout(900)
  assert.deepEqual(await voice(),[31,23])
  t.drawn=false
  t.players[1].hand.pop()
  t.players[1].river.push(28)
  t.history.push({kind:'打',seat:1,tile:28})
  t.turn=0
  t.offer={tile:28,rob:false}
  t.choices=[{kind:'胡'},{kind:'碰'},{kind:'过'}]
  await page.locator('.calls').waitFor()
  await exact('过')
  await page.getByText('再按一次放弃胡牌').waitFor()
  assert.equal(plays.length,1)
  await exact('过')
  await page.waitForTimeout(120)
  assert.equal(plays.at(-1).kind,'过')
  t.players[1].river.pop()
  t.players[2].melds.push({kind:'碰',tiles:[28,28,28]})
  t.players[2].hand.splice(0,2)
  t.history.push({kind:'碰',seat:2,tile:28})
  t.active=t.turn=2
  t.offer=null
  t.choices=[]
  await page.locator('.cue.claimed').waitFor()
  await page.waitForTimeout(230)
  await shot('pong')
  assert.equal((await voice()).at(-1),35)
  await settings()
  await exact('全部静音')
  await page.getByRole('switch',{name:'对局动效'}).tap()
  await close()
  const muted=await clips()

  t.mode=room.mode='red'
  me.hand=[0,0,1,1,9,9,11,11,18,18,27,31,31,4]
  t.players[2].hand.pop()
  t.active=t.turn=0
  t.remaining--
  t.drawn=true
  t.choices=me.hand.map((_,index)=>({kind:'打',index}))
  t.history.push({kind:'打',seat:3,tile:4})
  await page.locator('.joker').first().waitFor()
  await tiles.nth(13).tap()
  await page.locator('.listen').waitFor()
  assert(worker)
  assert.equal(await page.locator('.device').getAttribute('data-motion'),'off')
  assert.deepEqual(await clips(),muted)
  for(const [width,height] of [[390,844],[568,320],[740,270],[844,390],[1440,900]]){
    await page.setViewportSize({width,height})
    await page.waitForTimeout(140)
    const problems=await page.evaluate(()=>{
      const failed=[]
      for(const n of document.querySelectorAll('.hand-tile,.listen,.top button,.options button')){
        const r=n.getBoundingClientRect()
        if(r.left < -1 || r.right>innerWidth+1 || r.top< -1 || r.bottom>innerHeight+1 ||
          !n.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))) failed.push(n.className)
      }
      return failed
    })
    assert.deepEqual(problems,[],width+'x'+height+' controls')
    await shot('red'+width)
  }
  await settings()
  await page.getByRole('switch',{name:'实战辅助'}).tap()
  await close()
  assert.equal(await page.locator('.reading,.matched,.hint,.unseen,.ready-mark').count(),0)
  await page.reload()
  await tiles.first().waitFor()
  await settings()
  for(const name of ['实战辅助','普通话报牌','牌桌音效','对局动效']) {
    assert.equal(await page.getByRole('switch',{name}).getAttribute('aria-checked'),'false')
  }
  assert.deepEqual(errors,[])
  console.log((useWebKit?'WebKit':'Chromium')+' assist, highlights, controls, joker worker, audio cues, deduplication and settings passed')
} finally {
  await browser?.close()
  server?.closeAllConnections()
  server?.close()
}
