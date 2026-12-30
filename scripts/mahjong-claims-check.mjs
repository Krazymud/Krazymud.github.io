// Local, reproducible legal game. The player promotes the FIRST of two
// melds. The opponent's concealed kong must remain hidden, even in flight.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { existsSync } from 'node:fs'
import { chromium, webkit } from 'playwright'
import { actor, deal, moves, play } from '../mahjong/game.ts'
import { view } from '../mahjong/protocol.ts'
import { createTableServer } from '../mahjong-server/main.ts'

const hands=[
  [0,0,1,2,3,4,6,7,8,8,9,12,14],
  [27,27,28,28,28,30,1,3,5,12,14,24,25],
  [11,11,11,11,6,10,13,15,16,22,23,29,32],
  [28,4,5,7,9,10,13,17,21,24,26,32,33],
]
const draws=[27,31,17,18], replaces=[19,27,20]
const rest=Array.from({length:34},(_,f)=>[f,f,f,f]).flat()
for(const f of [...hands.flat(),...draws,...replaces]){assert(rest.includes(f));rest.splice(rest.indexOf(f),1)}
let g=deal('classic',undefined,[...hands.flat(),...replaces,...rest,...draws.reverse()])
g.dice=[4,2]
const turns=[27,'碰',30,'暗杠',16,28,'明杠','补杠',20]

const flag=name=>process.argv.includes('--'+name)
const engine=flag('webkit')?webkit:chromium
const reduced=flag('reduced'), smooth=flag('smooth'), mobile=flag('phone')
const browser=await engine.launch(engine===chromium && !existsSync(engine.executablePath())?{channel:'chrome'}:{})
const server=createTableServer()
server.listen(0,'127.0.0.1')
await once(server,'listening')
const page=await browser.newPage({
  viewport:mobile?{width:844,height:390}:{width:1280,height:720},
  isMobile:mobile,hasTouch:mobile,reducedMotion:reduced?'reduce':'no-preference',
})
page.setDefaultTimeout(12000)
const issues=[]
page.on('pageerror',err=>issues.push(err.message))
page.on('console',msg=>{if(msg.type()==='error')issues.push(msg.text().slice(0,300))})
const you=1
const members=['阿风','竹掌柜','茶半盏','小满'].map((name,i)=>({
  name,status:'online',ready:true,auto:false,avatar:[32,5,7,58][i],
}))
let version=0
function step(command){
  const next=play(g,command)
  assert.notEqual(next,g)
  g=next
  version++
}
await page.route('**/mahjong/api',async route=>{
  const body=route.request().postDataJSON()
  if(body.op==='start')version++
  if(body.op==='play') {assert.equal(actor(g),you);step(body.move)}
  if(body.op==='poll' && body.since===String(version)){
    await new Promise(r=>setTimeout(r,68))
    if(body.since===String(version))return route.fulfill({json:{unchanged:true,tag:body.since}})
  }
  const session=body.op==='create'?{code:'000000',token:'a'.repeat(48)}:undefined
  const table=version?view(g,you):null
  if(table?.history.at(-1)?.kind==='暗杠')assert.equal(table.history.at(-1).tile,-1)
  const room={code:'000000',owner:you,you,members,mode:'classic',limit:4,seconds:null,version,table}
  await route.fulfill({json:{room,session,tag:String(version)}})
})
await page.addInitScript(({smooth,camera,media})=>{
  if(media)Object.defineProperty(window,'AudioContext',{value:undefined})
  sessionStorage.setItem('zhujian.mahjong.salon.v1',JSON.stringify({quality:smooth?'smooth':'hd',camera}))
  sessionStorage.setItem('zhujian.mahjong.options.v1',JSON.stringify({music:false,nature:false}))
  window.claims=[]
  window.sounds=[]
  new MutationObserver(records=>{
    for(const r of records)for(const n of r.addedNodes)if(n.classList?.contains('claimed')){
      window.claims.push({kind:n.dataset.kind,at:performance.now(),impact:parseFloat(n.style.getPropertyValue('--impact'))})
    }
  }).observe(document,{subtree:true,childList:true})
  // Log scheduling calls only. Keep the actual browser audio graph and clock.
  if(typeof AudioContext==='undefined'){
    const media=HTMLMediaElement.prototype
    const time=Object.getOwnPropertyDescriptor(media,'currentTime')
    const offsets=new WeakMap()
    Object.defineProperty(media,'currentTime',{...time,set(value){offsets.set(this,value);time.set.call(this,value)}})
    const play=media.play
    media.play=function(){
      if(!this.muted)window.sounds.push({offset:offsets.get(this),rate:this.playbackRate,at:performance.now()})
      return play.call(this)
    }
    return
  }
  const start=AudioBufferSourceNode.prototype.start
  AudioBufferSourceNode.prototype.start=function(when,offset,...args){
    const c=this.context
    const latency=Math.min(.075,(c.baseLatency||0)+(c.outputLatency||0))
    window.sounds.push({offset,rate:this.playbackRate.value,at:performance.now()+1000*(when-c.currentTime+latency)})
    return start.call(this,when,offset,...args)
  }
},{smooth,camera:!flag('fixed'),media:flag('media')})

try{
  await page.goto('http://127.0.0.1:'+server.address().port+'/mahjong')
  await page.getByLabel('昵称').fill('竹掌柜')
  await page.locator('button[type=submit]').click()
  await page.getByRole('button',{name:'开始对局'}).click()
  await page.locator('.hand-tile').first().waitFor()
  if(!smooth)await page.locator('.table[data-rendered]').waitFor()
  await page.waitForTimeout(1050)
  // CAPTURE_START
  for(const item of turns){
    const seat=actor(g),n=g.history.length
    const move=typeof item==='number'?{kind:'打',index:g.players[seat].hand.indexOf(item)}:moves(g).find(m=>m.kind===item)
    assert(move)
    if(seat!==you)step(move)
    else if(move.kind==='打'){
      await page.locator('.hand-tile[data-index="'+move.index+'"]').click()
      await page.waitForTimeout(210)
      await page.getByRole('button',{name:'出牌',exact:true}).click()
    }else await page.locator('.calls button').filter({hasText:move.kind}).click()
    const cue=page.locator('.cue[data-kind="'+move.kind+'"]')
    await cue.waitFor()
    assert.equal(g.history.length,n+1)
    const claims=page.locator('.profile .avatar[data-mood=call]')
    if(move.kind!=='打' && !smooth && !reduced){
      assert.equal(await claims.count(),1)
      assert.equal(await claims.getAttribute('data-portrait'),String(members[seat].avatar))
    }else assert.equal(await claims.count(),0)
    if(move.kind==='暗杠'){
      assert.equal(await cue.locator('.piece').count(),0)
      assert.equal(await page.locator('.rack .set[title="暗杠"] .piece[data-face="-1"]').count(),4)
    }
    await page.waitForTimeout(move.kind==='打'?890:1230)
  }
  // CAPTURE_END
  await page.waitForTimeout(400)
  const {claims,sounds,flights,moving}=await page.evaluate(()=>{
    const data=document.querySelector('.physical-table')?.dataset
    return {claims:window.claims,sounds:window.sounds,flights:Number(data?.flights||0),moving:Number(data?.moving||0)}
  })
  assert.deepEqual(issues,[])
  assert.deepEqual(claims.map(c=>c.kind),['碰','暗杠','明杠','补杠'])
  assert.equal(await page.locator('.hand .set[title="补杠"][data-meld="0"] .piece').count(),4)
  assert.equal(await page.locator('.hand .set[title="明杠"][data-meld="1"] .piece').count(),4)
  assert.equal(await page.locator('.tile-flights .piece,.cue').count(),0)
  assert.equal(moving,0)
  if(smooth||reduced)assert.equal(flights,0)
  else assert(flights>=17)
  // Windows Playwright WebKit can lack both Web Audio and a working
  // media backend. In that case only verify visuals, not audio playback.
  const silent=engine===webkit && !sounds.length && await page.evaluate(()=>typeof AudioContext==='undefined')
  const offsets=[]
  for(const {kind,at,impact} of claims){
    assert.equal(impact===0,reduced)
    if(silent)continue
    const [slot,peak,voice]={碰:[3.84,146,35],暗杠:[5.4,30,41],明杠:[5.4,30,36],补杠:[14,28,42]}[kind]
    const after=sounds.filter(s=>s.at>at-100 && s.at<at+830)
    const matches=value=>after.filter(s=>Math.abs(s.offset-value)<.001)
    assert.equal(matches(voice*1.2).length,1,kind+' voice '+JSON.stringify(after))
    const hits=after.filter(s=>s.offset>=slot-.001 && s.offset<=slot+peak/1000)
    assert.equal(hits.length,1,kind+' hit')
    const hit=hits[0]
    const diff=Math.round(hit.at+(peak-(hit.offset-slot)*1000)/hit.rate-at-impact)
    if(!reduced)assert(Math.abs(diff)<85,kind+' scheduling drift '+diff)
    offsets.push([kind,diff])
  }
  console.log(engine.name(),{mobile,smooth,reduced,flights},'claim sequence passed',
    silent?'audio unavailable':reduced?'immediate':offsets)
}finally{
  await browser.close()
  server.closeAllConnections()
  server.close()
}
