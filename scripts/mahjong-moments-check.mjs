// Deterministic legal example for testing timing. Uses an isolated local service and
// the real rules, filtered views and replay generator. No random or public rooms.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { existsSync } from 'node:fs'
import { chromium,webkit } from 'playwright'
import { deal,play,actor,moves } from '../mahjong/game.ts'
import { view } from '../mahjong/protocol.ts'
import { recordHand } from '../mahjong/replay.ts'
import { createTableServer } from '../mahjong-server/main.ts'

const hands=[[0,0,0,1,2,3,4,6,7,8,8,8,16],[27,27,30,9,10,12,14,15,17,18,21,24,26],[11,11,11,11,28,29,9,13,16,24,23,32,15],[28,29,9,12,17,10,22,25,13,32,26,21,24]]
const draws=[27,32,33,18,5,19,20,22,31]
const rest=Array.from({length:34},(_,f)=>[f,f,f,f]).flat()
for(const f of [...hands.flat(),...draws]){assert(rest.includes(f));rest.splice(rest.indexOf(f),1)}
const [replacement]=draws.splice(2,1)
let g=deal('red',undefined,[...hands.flat(),replacement,...rest,...draws.reverse()])
g.dice=[4,2]

const engine=process.argv.includes('--webkit')?webkit:chromium
const browser=await engine.launch(existsSync(engine.executablePath())?{executablePath:engine.executablePath()}:{channel:'chrome'})
const server=createTableServer()
server.listen(0,'127.0.0.1')
await once(server,'listening')
const base='http://127.0.0.1:'+server.address().port
const wait=n=>new Promise(r=>setTimeout(r,n))
const reduced=process.argv.includes('--reduced')
const smooth=process.argv.includes('--smooth')
const cinema=process.argv.includes('--cinema')
const p=await browser.newPage({viewport:{width:1280,height:720},reducedMotion:reduced?'reduce':'no-preference'})
const exact=name=>p.getByRole('button',{name,exact:true})
const button=async name=>exact(name).click()
const errors=[]
p.setDefaultTimeout(14500)
p.on('pageerror',e=>errors.push(e.message))
let started=false
let version=0
const members=['竹掌柜','茶半盏','东风笑','梦里听泉'].map((name,i)=>({name,status:'online',ready:true,auto:false,avatar:[5,32,7,58][i]}))
const act=command=>{
  const next=play(g,command)
  assert.notEqual(next,g)
  g=next
  version++
}
const advance=async item=>{
  assert.notEqual(actor(g),0)
  const hand=g.players[actor(g)].hand
  const command=typeof item==='number'?{kind:'打',index:hand.indexOf(item)}:moves(g).find(m=>m.kind===item)
  assert(command)
  act(command)
  const el=p.locator('.cue.'+(typeof item==='number'?'thrown':'claimed'))
  await el.waitFor()
  await p.waitForTimeout(1180)
}
await p.route('**/mahjong/api',async route=>{
  const body=route.request().postDataJSON()
  if(body.op==='create') members[0].avatar=body.avatar
  if(body.op==='start') {started=true;version++}
  if(body.op==='play') {assert.equal(actor(g),0);act(body.move)}
  const session=body.op==='create'?{code:'000000',token:'b'.repeat(48)}:undefined
  const table=started?view(g,0):null
  if(table && !table.result) assert(table.players.slice(1).every(pl=>pl.hand.every(n=>n===-1)))
  if(table?.history.at(-1)?.kind==='暗杠')assert.equal(table.history.at(-1).tile,-1)
  const room={code:'000000',mode:'red',version,owner:0,you:0,members,limit:4,table,seconds:null}
  if(started && !g.history.length && !smooth && !reduced)room.opening={duration:8900,left:8900}
  if(g.result) room.completed=[recordHand(g,0,false)]
  await route.fulfill({json:{session,room}})
})
await p.addInitScript(({smooth,cinema})=>{
  sessionStorage.setItem('zhujian.mahjong.salon.v1',JSON.stringify({quality:smooth?'smooth':'ultra',pace:cinema?'immersive':'normal'}))
  window.flights=0
  const animate=Element.prototype.animate
  Element.prototype.animate=function(...args){
    if(this.closest('.tile-flights'))window.flights++
    return animate.apply(this,args)
  }
},{smooth,cinema})
try{
  await p.goto(base+'/mahjong')
  await p.locator('.land').evaluate(img=>img.decode())
  await p.locator('.hero img').evaluate(img=>img.decode())
  // CAPTURE_START
  await wait(1050)
  await button('换头像')
  await button('搞笑动物')
  await wait(1250)
  await button('豚总')
  await p.getByLabel('昵称').fill('竹掌柜')
  await p.locator('.variant').last().click()
  await wait(550)
  await p.locator('button[type=submit]').click()
  await p.locator('.seating').waitFor()
  await wait(950)
  await button('开始对局')
  await p.locator('.hand-tile').first().waitFor()
  await wait(1600)
  await p.locator('.hand-tile').last().click()
  await wait(540)
  await button('出牌')
  await p.locator('.cue.thrown').waitFor()
  await wait(1080)
  for(const item of ['碰',30,'暗杠',33,18])await advance(item)
  assert.equal(actor(g),0)
  await p.locator('.hand-tile[data-index="12"]').click()
  await p.locator('.listen').waitFor()
  await wait(930)
  await button('出牌')
  await p.locator('.cue.thrown').waitFor()
  await wait(930)
  for(const item of [19,20,22])await advance(item)
  await exact('胡').waitFor()
  await wait(400)
  await button('胡')
  if(reduced) {
    await p.locator('.result').waitFor()
    assert.equal(await p.locator('.victory-moment').count(),0)
  }else{
    await p.locator('.victory-moment[data-figure=phoenix]').waitFor()
    await p.locator('.victory-moment').waitFor({state:'hidden'})
  }
  assert.equal(g.result.win.parts[0].name,'九莲宝灯')
  assert.equal(g.result.delta[0],72)
  assert.equal(await p.locator('.result .win-heading strong').textContent(),'+72')
  await wait(1250)
  await button('拆解九莲宝灯')
  await p.locator('.hand-group .piece').first().waitFor()
  await wait(1600)
  // CAPTURE_END
  const flights=await p.evaluate(()=>window.flights+Number(document.querySelector('.physical-table')?.dataset.flights||0))
  if(!smooth && !reduced)assert(await p.locator('.table[data-rendered]').count())
  if(reduced)assert.equal(flights,0)
  else assert(flights>=8)
  assert.equal(await p.locator('.tile-flights .piece').count(),0)
  assert.deepEqual(errors,[])
  console.log(engine.name(),{reduced,flights},'pung / hidden kong / draw / 72 points / review passed')
}finally {
  await browser.close()
  server.closeAllConnections()
  server.close()
}
