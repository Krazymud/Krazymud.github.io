// Isolated UI with real room sessions and deliberately tied server dice.
// No client can select the point values or act for a different player.
import { once } from 'node:events'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { existsSync,mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
import { chromium,webkit } from 'playwright'
import { createTableServer } from '../mahjong-server/main.ts'
import { RoomService } from '../mahjong-server/rooms.ts'
import { rollTimeout } from '../mahjong/dealer.ts'
import { checkOpeningSeat,checkSuccession } from './lib/mahjong-draw.mjs'

const engine=process.argv.includes('--webkit')?webkit:chromium
const shots=process.argv.includes('--shots')
const directory='scripts/.cache/mahjong-dealer'
if(shots)mkdirSync(directory,{recursive:true})
const capture=async (p,name)=>{
  if(shots)await p.screenshot({path:directory+'/'+name+'.png'})
}
const issues=[],requests=[],results=[]
const dice=(seat,round)=>{
  requests.push([seat,round])
  return (round===1?[[2,5],[6,4],[5,5],[4,4]]:[[2,1],[1,2],[4,2],[1,1]])[seat]
}
const server=createTableServer(new RoomService(dice))
server.listen(0,'127.0.0.1')
await once(server,'listening')
const base='http://127.0.0.1:'+server.address().port+'/mahjong'
const browser=await engine.launch(existsSync(engine.executablePath())?{executablePath:engine.executablePath()}:{channel:'chrome'})
const role=(page,name)=>page.getByRole('button',{name,exact:true})
const roll=p=>role(p,'摇骰子')
const sleepForFrame=p=>p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))))
// Advance the practice clock between actions. Scores and hand endings are
// calculated by the same rules as live play, with the actual offline build.
async function practiceSeries(){
  const p=await browser.newPage({viewport:{width:1000,height:660},reducedMotion:'reduce'})
  const outside=[]
  p.on('pageerror',e=>issues.push(e.message))
  p.on('request',r=>{if(/^https?:/.test(r.url()))outside.push(r.url())})
  await p.addInitScript(()=>sessionStorage.setItem('zhujian.mahjong.salon.v1',JSON.stringify({quality:'smooth'})))
  const now=new Date('2026-01-01T12:00:00Z')
  await p.clock.install({time:now})
  await p.goto(pathToFileURL(resolve('scripts/.cache/mahjong-showcase/竹间雀馆.html')).href)
  await role(p,'开始练习').click()
  await p.clock.pauseAt(new Date(now.getTime()+8000))
  async function choose(){
    for(let j=0;j<16;j++) {
      if(await p.locator('.table').count())return
      await p.evaluate(()=>document.querySelector('.dealer-trigger:enabled')?.click())
      await p.clock.fastForward(4200)
      await p.waitForTimeout(20)
    }
    throw Error('Practice never finished the draw')
  }
  await choose()
  let expectedDealer
  for(let hand=0;hand<4;hand++){
    assert.equal(await p.locator('.round b').innerText(),'东'+'一二三四'[hand]+'局')
    if(hand>0)await checkOpeningSeat(p,0,expectedDealer)
    for(let step=0;step<300;step++){
      const action=await p.evaluate(()=>{
        if(document.querySelector('.result'))return 'result'
        const take=label=>[...document.querySelectorAll('.options button:enabled')].find(b=>b.textContent===label)
        const button=take('胡')??take('过')??take('出牌')??take('提示')
        if(!button)return 'bot'
        button.click()
        return button.textContent
      })
      if(action==='result')break
      await p.clock.fastForward(action==='bot'?1100:30)
    }
    const title=await p.locator('.result .eyebrow').textContent()
    assert(title.includes(hand===3?'全桌结算':'本局结算'))
    assert(title.includes((hand+1)+'/4 把'))
    expectedDealer=await checkSuccession(p,0,hand===3)
    if(shots && hand<3)await capture(p,'succession-'+engine.name()+'-'+hand)
    if(hand===3)await capture(p,'final-'+engine.name())
    await role(p,hand===3?'再来一桌':'下一局').evaluate(e=>e.click())
    await p.locator(hand===3?'.dealer-screen':'.table:not(:has(.result))').waitFor()
    assert.equal(await p.locator('.dealer-screen').count(),hand===3?1:0)
  }
  assert(await roll(p).isEnabled())
  await choose()
  assert.equal(await p.locator('.round b').innerText(),'东一局')
  assert((await p.locator('.profile-text small').allTextContents()).every(text=>text.includes('0 分')))
  assert.deepEqual(outside,[])
  await p.close()
  console.log(engine.name(),'offline four-hand match, dealer succession, settlement and new draw passed')
}

async function create(width,height,who,code='',quality='hd'){
  const phone=width<1100
  const p=await browser.newPage({isMobile:phone,hasTouch:phone,viewport:{width,height}})
  p.on('pageerror',e=>issues.push(e.message))
  p.on('console',m=>{if(m.type()==='error')issues.push(m.text().slice(0,170))})
  p.setDefaultTimeout(13000)
  await p.addInitScript(q=>{
    Object.defineProperty(document,'fullscreenEnabled',{value:false,configurable:true})
    sessionStorage.setItem('zhujian.mahjong.salon.v1',JSON.stringify({quality:q,pace:'fast'}))
  },quality)
  p.on('response',async r=>{
    if(!r.ok() || !r.url().endsWith('/mahjong/api'))return
    const reply=await r.json().catch(()=>null)
    if(reply?.room?.table && !results[reply.room.you])results[reply.room.you]=reply.room.table
  })
  await p.goto(base+(code?'?room='+code:''))
  await p.getByLabel('昵称').fill(who)
  await p.locator('button[type=submit]').click()
  return p
}
try{
  const host=await create(1280,720,'竹掌柜')
  const code=await host.locator('.invite strong').innerText()
  const south=await create(390,844,'小雨',code)
  const west=await create(844,390,'听风',code)
  const north=await create(568,320,'清茶',code,'smooth')
  const ps=[host,south,west,north]
  for(const p of ps.slice(1))await role(p,'准备').click()
  await host.getByText('已就绪 4 人 · 四人满座').waitFor()
  await role(host,'开始对局').click()
  await Promise.all(ps.map(p=>roll(p).waitFor()))
  await host.locator('.dealer-canvas[data-live]').waitFor()
  assert.equal(await north.locator('.dealer-canvas').count(),0)
  await capture(host,'start')
  await capture(west,'mobile')
  for(const p of ps){
    assert.equal(await p.locator('.hand-tile').count(),0)
    assert.equal(await p.locator('.dealer-player').count(),4)
    assert(await roll(p).isEnabled())
    assert(await roll(p).evaluate(e=>{
      const r=e.getBoundingClientRect()
      return e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
    }))
  }
  const cup=await host.locator('.dealer-bowl').boundingBox()
  await host.mouse.move(cup.x+cup.width/2,cup.y+cup.height/2)
  await host.mouse.down()
  await host.locator('.dealer-trigger[data-held=true]').waitFor()
  await host.waitForTimeout(250)
  assert.equal(requests.length,0)
  await host.mouse.up()
  await host.locator('.dealer-player[data-seat="0"][data-score="7"]').waitFor()
  await south.reload()
  await south.locator('.dealer-player[data-seat="0"][data-score="7"]').waitFor()
  assert(await roll(south).isEnabled())
  await host.reload()
  await host.locator('.dealer-player[data-seat="0"][data-score="7"]').waitFor()
  assert(await host.locator('.dealer-trigger').isDisabled())
  const spectator=await create(960,540,'松子',code)
  await role(spectator,'申请入座').click()
  await role(spectator,'候补第 1 位 · 取消候补').waitFor()
  assert(await spectator.locator('.dealer-trigger').isDisabled())
  await Promise.all(ps.slice(1).map(p=>roll(p).tap()))
  await host.locator('.dealer-screen[data-tied=true]').waitFor()
  await capture(host,'tie')
  for(const p of ps)await p.locator('.dealer-screen[data-round="2"]').waitFor()
  assert.equal(await host.locator('.dealer-trigger').isDisabled(),true)
  assert.equal(await north.locator('.dealer-trigger').isDisabled(),true)
  await capture(west,'reroll')
  await Promise.all([roll(south).tap(),roll(west).tap()])
  await host.getByText('第 2 轮 · 听风以 6 点坐首庄',{exact:true}).waitFor()
  await capture(host,'winner')
  await capture(west,'winner-mobile')
  assert.deepEqual(requests.map(([s,r])=>s+'-'+r).sort(),['0-1','1-1','1-2','2-1','2-2','3-1'])
  await Promise.all(ps.map(p=>p.locator('.hand-tile').first().waitFor()))
  await spectator.getByText('观战 · 东一局',{exact:true}).waitFor()
  assert.equal(await spectator.locator('.hand-tile').count(),0)
  assert.equal(await west.locator('.hand-tile').count(),14)
  assert.equal(await west.locator('.command-row .portrait b').first().textContent(),'东')
  for(const [i,p] of ps.entries()){
    const t=results[i]
    assert.equal(t.dealer,2)
    assert.equal(t.turn,2)
    assert.equal(t.handId,results[0].handId)
    assert.equal(t.series.number,1)
    assert(t.players.every((a,s)=>s===i || a.hand.every(f=>f===-1)))
    assert.deepEqual(t.series.firstDraw.rolls.map(r=>r.dice),[[2,5],[1,2],[4,2],[4,4]])
    assert.equal(await p.locator('.hint').count(),i===2?1:0)
  }
  await host.getByText('记录',{exact:true}).click()
  await host.getByText('开桌摇骰 · 3 号位坐首庄',{exact:true}).click()
  const rounds=host.locator('.draw-receipt .draw-round')
  assert.equal(await rounds.count(),2)
  assert.equal(await rounds.nth(0).locator('.roll-line').count(),4)
  assert.equal(await rounds.nth(0).locator('b').count(),2)
  assert.equal(await rounds.nth(1).locator('.roll-line').count(),2)
  await rounds.nth(1).getByText('4 + 2 = 6 点',{exact:true}).waitFor()
  await capture(host,'receipt')
  await role(host,'关闭').click()
  await role(west,'提示').click()
  await role(west,'出牌').click()
  if(await west.getByText('再按一次放弃胡牌').count())await role(west,'出牌').click()
  await host.locator('.river .piece').first().waitFor({state:'attached'})
  await Promise.all([...ps,spectator].map(p=>p.close()))
  console.log(engine.name(),'four players, press/release, refresh before & after throw, spectator, tie, dealer and first discard passed')

  const solo=await browser.newPage({viewport:{width:1280,height:720},reducedMotion:'reduce'})
  await solo.goto(base)
  await solo.locator('.solo').click()
  await roll(solo).waitFor()
  await solo.waitForTimeout(1500)
  for(const [width,height] of [[1280,720],[844,390],[568,320],[740,270],[768,1024],[390,844],[320,568],[812,303]]){
    await solo.setViewportSize({width,height})
    await sleepForFrame(solo)
    const issues=await solo.evaluate(()=>{
      const rect=e=>e.getBoundingClientRect()
      const elements=[...document.querySelectorAll('.dealer-player,.draw-label,.draw-note,.dealer-head,.dealer-length,.dealer-bowl')]
      const overlaps=[]
      for(const [index,el] of elements.entries()){
        const a=rect(el)
        if(a.width===0)continue
        if(a.left< -1 || a.top< -1 || a.right>innerWidth+1 || a.bottom>innerHeight+1)overlaps.push('boundary '+el.className)
        for(const other of elements.slice(index+1)){
          const b=rect(other)
          if(Math.min(a.right,b.right)-Math.max(a.left,b.left)>1 && Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>1)overlaps.push(el.className+' / '+other.className)
        }
      }
      return overlaps
    })
    if(issues.length)await capture(solo,'bad-'+width)
    assert.deepEqual(issues,[],width+'x'+height+' '+issues.join(','))
  }
  if(process.argv.includes('--timeout')){
    const first=await create(844,390,'客人')
    await role(first,'开始对局').click()
    await first.locator('.dealer-player[data-seat="0"][data-score="7"]').waitFor({timeout:rollTimeout+3600})
    assert(await first.locator('.dealer-trigger').isDisabled())
    await first.close()
    assert(await roll(solo).isEnabled())
    assert.equal(await solo.locator('.dealer-player[data-rolled=true]').count(),3)
    console.log(engine.name(),'room timeout vs untimed solo passed')
  }
  await roll(solo).focus()
  await solo.keyboard.press('Enter')
  await solo.locator('.dealer-player[data-seat="0"][data-rolled=true]').waitFor()
  await solo.close()
  if(process.argv.includes('--offline'))await practiceSeries()
  assert.deepEqual(issues,[])
  console.log(engine.name(),'small screens, keyboard, practice and reduced motion passed')
}finally{
  await browser.close()
  server.closeAllConnections()
  server.close()
}
