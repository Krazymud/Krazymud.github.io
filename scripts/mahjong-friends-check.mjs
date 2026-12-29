// Prove ready/cancel, synchronized portraits, device-local decor, manual
// handoff, host migration and recovery. Only --published uses a live test table.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { existsSync } from 'node:fs'
import { chromium, webkit } from 'playwright'
import { createTableServer } from '../mahjong-server/main.ts'
import { chooseDealer, firstSeatWins } from './lib/mahjong-draw.mjs'

const live = process.argv.includes('--published')
const useWebKit = process.argv.includes('--webkit')
const server = live ? null : createTableServer(firstSeatWins())
if (server) {
  server.listen(0, '127.0.0.1')
  await once(server,'listening')
}
const base = server ? 'http://127.0.0.1:' + server.address().port : 'https://erinamae.site'
const api = (live ? 'https://mj-api.erinamae.site' : base) + '/mahjong/api'
let browser
const sessions = []
const errors = []
const snapshots = []
const exact = (page,name) => page.getByRole('button',{name,exact:true})
const waitForState = async (index, predicate, ms=8000) => {
  const end = Date.now()+ms
  while (Date.now()<end) {
    const s=snapshots[index]
    if (s && predicate(s)) return s
    await new Promise(resolve=>setTimeout(resolve,90))
  }
  throw Error('Timed out waiting for seat '+index+' state')
}
async function shot(page, label) {
  if (live || !process.argv.includes('--shots')) return
  await page.waitForTimeout(200)
  await page.screenshot({path:'scripts/.cache/friend-'+label+'.png'})
}
async function open(index, viewport, suffix='') {
  const p=await browser.newPage({viewport,hasTouch:index===1,isMobile:index===1,deviceScaleFactor:1})
  p.setDefaultTimeout(9000)
  p.on('pageerror',err=>errors.push(err.name))
  p.on('response',async res=>{
    if (res.url()!==api || !res.ok() || res.request().method()!=='POST') return
    const data=await res.json().catch(()=>null)
    if(data?.session)sessions.push(data.session)
    if(!data?.room)return
    const room=data.room
    if (room.members.some(m=>'token' in m || 'automatic' in m)) errors.push('Private member data')
    if (room.table && !room.table.result) {
      if (room.table.choices.some(m=>m.kind==='吃')) errors.push('Invalid chow')
      if (room.table.players.some((pl,i)=>i!==room.you && pl.hand.some(t=>t>=0))) errors.push('Visible opponent hand')
    }
    snapshots[index]=room
  })
  await p.goto(base+'/mahjong'+suffix)
  await p.locator('.lobby').waitFor()
  await p.locator('.land').evaluate(el=>el.decode())
  return p
}
async function pick(page,scene,back) {
  await exact(page,'牌桌装扮').click()
  await page.locator('.scenes img').evaluateAll(images=>Promise.all(images.map(el=>el.decode())))
  await exact(page,scene).click()
  if(back)await exact(page,back).click()
  await exact(page,'关闭').click()
  await page.locator('.land').evaluate(el=>el.decode())
}
try {
  browser = useWebKit ? await webkit.launch({executablePath:webkit.executablePath()})
    : await chromium.launch(existsSync(chromium.executablePath()) ? {} : {channel:'chrome'})
  const a=await open(0,{width:1366,height:768})
  await shot(a,'bamboo')
  await pick(a,'桂月灯市')
  await shot(a,'lantern')
  await pick(a,'雪庭听梅','宫灯')
  await shot(a,'snow')
  await exact(a,'选择头像').click()
  await exact(a,'白露').click()
  await a.getByLabel('昵称').fill('雪团')
  await a.locator('button[type=submit]').click()
  const code=await a.locator('.invite strong').innerText()
  const b=await open(1,{width:844,height:390},'?room='+code)
  await exact(b,'选择头像').click()
  await exact(b,'阿竹').click()
  await b.getByLabel('昵称').fill('听竹')
  await b.locator('button[type=submit]').click()
  await a.getByText('待 1 人准备 · 电脑补位 2 人').waitFor()
  await exact(b,'编辑名片').click()
  await b.getByLabel('我的昵称').fill('竹影')
  await exact(b,'保存名片').click()
  await a.getByText('竹影',{exact:true}).waitFor()
  assert(await exact(a,'开始对局').isDisabled())
  await exact(b,'准备').click()
  await a.getByText('已就绪 2 人 · 电脑补位 2 人').waitFor()
  await shot(a,'waiting')
  await shot(b,'guest')
  for(const p of [a,b])assert.deepEqual(await p.locator('.seat .avatar').evaluateAll(els=>els.map(e=>e.dataset.portrait)),['3','1'])
  await exact(a,'开始对局').click()
  await chooseDealer(a,b)
  await b.locator('.hand').waitFor({timeout:16500})
  await shot(a,'snowdesk')
  await shot(b,'bamboodesk')
  await b.getByLabel('与雪团互动').click()
  await shot(b,'emotes')
  await exact(b,'送花').click()
  await a.locator('[data-signal="flower"]').waitFor()
  await shot(a,'received')
  await exact(b,'对局设置').click()
  await b.getByRole('switch',{name:'好友互动'}).click()
  await exact(b,'关闭').click()
  assert.equal(await b.locator('.social-toggle').count(),0)
  await exact(a,'好友互动').click()
  await exact(a,'喝彩').click()
  await waitForState(1,r=>r.signals?.some(s=>s.kind==='cheer'))
  assert.equal(await b.locator('.floating-signal').count(),0)
  assert.equal(await a.locator('.app').getAttribute('data-back'),'amber')
  assert.equal(await b.locator('.app').getAttribute('data-back'),'jade')
  await exact(b,'对局设置').click()
  await pick(b,'桂月灯市','梅雪')
  await shot(b,'lanterndesk')
  assert.equal(await a.locator('.app').getAttribute('data-scene'),'snow')
  assert.equal(await b.locator('.app').getAttribute('data-back'),'plum')
  await exact(b,'对局设置').click()
  await exact(b,'交给电脑托管').click()
  await exact(b,'接管').waitFor()
  await waitForState(0,r=>r.members[1].auto)
  await exact(b,'接管').click()
  await waitForState(0,r=>!r.members[1].auto)
  await a.context().setOffline(true)
  await waitForState(1,r=>r.owner===1 && r.members[0].status==='away' && r.table.history.length>0,30000)
  await a.context().setOffline(false)
  const own=await waitForState(0,r=>r.automatic?.count>0)
  const peer=await waitForState(1,r=>r.members[0].status==='online')
  assert.equal(own.you,0)
  assert.equal(peer.owner,1)
  assert.equal(peer.automatic.count,0)
  assert.equal(own.automatic.recent[0].kind,own.table.history[0].kind)
  await a.locator('.return-note').filter({hasText:'电脑代'}).waitFor()
  await shot(a,'returned')
  await a.reload()
  await a.locator('.hand').waitFor()
  await a.locator('.return-note').filter({hasText:'已同步'}).waitFor()
  assert.equal(await a.locator('.app').getAttribute('data-scene'),'snow')
  assert.equal(await a.locator('.app').getAttribute('data-back'),'amber')
  assert.equal(sessions.length,2)
  assert.deepEqual(errors,[])
  console.log((useWebKit?'WebKit':'Chromium')+' ready, custom avatars, independent scenery and backs, auto-play, offline host, private recap and reload passed')
} finally {
  await browser?.close()
  for(const seat of sessions) {
    const res=await fetch(api,{method:'POST',headers:{Origin:base,'Content-Type':'application/json'},
      body:JSON.stringify({op:'leave',...seat}),signal:AbortSignal.timeout(8000)})
    assert([200,403,404].includes(res.status))
  }
  server?.closeAllConnections()
  server?.close()
}
