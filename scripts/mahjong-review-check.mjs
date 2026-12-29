// Exercise real rendering, time controls, local storage and clear with synthetic
// settlements. --published loads the site assets but intercepts every room API request.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import {existsSync} from 'node:fs'
import {chromium,webkit} from 'playwright'
import {createTableServer} from '../mahjong-server/main.ts'
import {deal,play} from '../mahjong/game.ts'
import {practice} from '../mahjong/protocol.ts'
import {recordHand} from '../mahjong/replay.ts'
import {suggest} from '../mahjong/strategy.ts'
import {faces} from '../mahjong/rules.ts'

const live=process.argv.includes('--published')
const webKit=process.argv.includes('--webkit')
const server=live?null:createTableServer()
if(server){
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
}
const base=server?'http://127.0.0.1:'+server.address().port:'https://mj.erinamae.site'

function example() {
  const g=deal('red')
  const hand=[0,0,0,1,2,3,4,5,6,7,8,8,8,31]
  g.players[0].hand=hand
  g.initial[0]=hand.slice(0,-1)
  g.draws[0].tile=31
  return play(g,{kind:'胡'})
}
function replay() {
  let seed=658
  const deck=faces.flatMap(f=>[f,f,f,f])
  for(let i=135;i>0;i--){
    seed=seed*16807%2147483647
    const j=seed%(i+1)
    ;[deck[i],deck[j]]=[deck[j],deck[i]]
  }
  let g=deal('classic',undefined,deck)
  while(!g.result)g=play(g,suggest(g))
  return g
}

const game=replay()
const bonus=example()
const room=practice(bonus)
const first=recordHand(game,0,false)
first.started-=10000
const second=recordHand(bonus,0,true)
room.code='123456'
room.completed=[first,second]
let browser
const errors=[]
const exact=(p,name)=>p.getByRole('button',{name,exact:true})
async function shot(p,label) {
  if(!live && process.argv.includes('--shots')) {
    await p.waitForTimeout(150)
    await p.screenshot({path:'scripts/.cache/review-'+label+'.png'})
  }
}
try {
  browser=webKit?await webkit.launch({executablePath:webkit.executablePath()})
    :await chromium.launch(existsSync(chromium.executablePath())?{}:{channel:'chrome'})
  const page=await browser.newPage({viewport:{width:844,height:390},isMobile:true,hasTouch:true})
  page.setDefaultTimeout(7000)
  page.on('pageerror',e=>errors.push(e.name))
  await page.route('**/mahjong/api',async route=>{
    const data=route.request().method()==='POST'?route.request().postDataJSON():{}
    const json=data.op==='leave'?{room:null}:{room,session:data.op==='create'?{code:'123456',token:'a'.repeat(48)}:undefined}
    await route.fulfill({json,headers:{'Access-Control-Allow-Origin':base,'Access-Control-Allow-Headers':'content-type'}})
  })
  await page.goto(base+'/mahjong')
  await page.locator('button[type=submit]').tap()
  await exact(page,'本局复盘').waitFor()
  await exact(page,'本桌战报 ›').tap()
  await page.locator('.table-report').waitFor()
  await exact(page,'关闭').tap()
  await shot(page,'settlement')
  await exact(page,'拆解九莲宝灯').tap()
  assert.equal(await page.locator('.hand-group .piece').count(),14)
  assert.equal(await page.locator('.finishing').count(),1)
  await page.locator('.wild-tiles').tap()
  assert.equal(await page.locator('.finishing .piece').getAttribute('aria-label'),'红中')
  await page.locator('.wild-tiles').tap()
  assert.notEqual(await page.locator('.finishing .piece').getAttribute('aria-label'),'红中')
  await shot(page,'fan')
  await exact(page,'关闭').tap()
  await exact(page,'离桌').tap()
  await page.locator('.lobby').waitFor()
  await page.reload()
  await exact(page,'本机战绩').tap()
  await page.locator('.record-row').first().waitFor()
  assert.equal(await page.locator('.record-row').count(),2)
  await shot(page,'history')
  await exact(page,'成就').tap()
  await page.locator('.album [data-lit=true]').filter({hasText:'九莲宝灯'}).waitFor()
  assert.equal(await page.locator('.album>div').count(),22)
  await shot(page,'medals')
  await exact(page,'整桌').tap()
  assert.equal(await page.locator('.table-report').count(),2)
  await exact(page,'分享战报').first().tap()
  const card=page.locator('.share-card img')
  await card.evaluate(img=>img.decode())
  assert.deepEqual(await card.evaluate(img=>[img.naturalWidth,img.naturalHeight]),[960,1200])
  await shot(page,'report')
  await exact(page,'返回战报').tap()
  await exact(page,'牌谱').tap()
  await exact(page,'练习').tap()
  assert.equal(await page.locator('.record-row').count(),1)
  await exact(page,'联机').tap()
  assert.equal(await page.locator('.record-row').count(),1)
  await page.locator('.record-row').first().tap()
  await exact(page,'下一步').tap()
  assert.equal(await page.getByLabel('回放进度').inputValue(),'1')
  await exact(page,'上一步').tap()
  await exact(page,'切换倍速').tap()
  await exact(page,'播放').tap()
  await page.waitForFunction(()=>Number(document.querySelector('.scrub input').value)>1)
  await exact(page,'暂停').tap()
  await exact(page,'终局').tap()
  assert.equal(await page.getByLabel('回放进度').inputValue(),String(first.steps.length))
  assert.deepEqual(await page.locator('.replay-hand .piece').evaluateAll(nodes=>nodes.map(el=>Number(el.querySelector('use').getAttribute('href').slice(5)))),game.players[0].hand)
  for(const [width,height] of [[844,390],[568,320],[390,844],[740,270],[1366,768]]){
    await page.setViewportSize({width,height})
    await page.waitForTimeout(140)
    const valid=await page.evaluate(()=>{
      const d=document.querySelector('.modal')
      return [...d.querySelectorAll('button,input')].every(b=>{
        const r=b.getBoundingClientRect()
        return r.width>0 && r.left>=-1 && r.right<=innerWidth+1 && r.top>=-1 && r.bottom<=innerHeight+1
      })
    })
    await shot(page,'board-'+width)
    if(!valid)errors.push(width+'x'+height+' visible controls')
  }
  await exact(page,'番型拆解').click()
  await shot(page,'score')
  await page.getByText('‹ 战绩').click()
  await exact(page,'清空本机记录').click()
  await exact(page,'取消').click()
  assert.equal(await page.locator('.record-row').count(),2)
  await exact(page,'清空本机记录').click()
  await exact(page,'确认清空').click()
  await page.locator('.empty-book').waitFor()
  await exact(page,'成就').tap()
  assert.equal(await page.locator('.album [data-lit=true]').count(),0)
  assert.deepEqual(errors,[])
  console.log((webKit?'WebKit':'Chromium')+' replay, review sheet, scoring, jokers, archive persistence, filters and local clear passed')
} finally {
  await browser?.close()
  server?.closeAllConnections()
  server?.close()
}
