// node --import tsx scripts/frame-check.mjs [--webkit]
// Only a synthetic vault and in-memory COS. No service workers or external requests.
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { chromium, webkit } from 'playwright'
import { build } from 'vite'
import { makeTestVault, TEST_PASSPHRASE } from '../src/vault/testVault.ts'
import { decryptJson, encryptJson } from '../src/vault/crypto.ts'
import { listGames,phaseOf,progress,targets } from '../src/shiguang/frame/rules.ts'
import { scenes } from '../src/shiguang/frame/scenes.ts'

const origin='https://frame.test'
const vault=await makeTestVault()
// A deterministic invitation with a photographic first round, independent of the random lobby deck.
const invitation={game:'b0708a3d-957d-9a23-8fea-444444444442',id:'motion-test',type:'invite',
  round:0,data:'motion',role:'girl',at:Date.now()-10000}
vault.file.manifest=await encryptJson(vault.dek,{
  ...await decryptJson(vault.dek,vault.file.manifest),frameLog:[invitation],
})
let remote=vault.file, version=0, conflicts=0, offline=false
let patchFault='unavailable'
const current=async()=>listGames((await decryptJson(vault.dek,remote.manifest)).frameLog??[])[0]
const result=await build({envFile:false,publicDir:false,logLevel:'error',define:{
  'import.meta.env.VITE_COS_BUCKET':'"fixture"','import.meta.env.VITE_COS_REGION':'"local"',
  'import.meta.env.VITE_STS_ISSUER_URL':JSON.stringify(origin+'/ticket'),
},build:{write:false}})
const files=new Map([result].flat().flatMap(chunk=>chunk.output.map(a=>['/'+a.fileName,Buffer.from(a.code??a.source)])))
const engine=process.argv.includes('--webkit')?webkit:chromium
const browser=await engine.launch(engine===chromium&&!existsSync(chromium.executablePath())?{channel:'chrome'}:{})
const errors=[]
const button=(p,name)=>p.getByRole('button',{name,exact:true})
async function screenshot(p,label) {
  if(process.env.FRAME_SCREENSHOTS)await p.screenshot({path:join(process.env.FRAME_SCREENSHOTS,engine.name()+'-'+label+'.png'),scale:'css'})
}
async function client(phone){
  const page=await browser.newPage({locale:'zh-CN',serviceWorkers:'block',isMobile:phone,hasTouch:true,
    viewport:phone?{width:390,height:844}:{width:1366,height:850}})
  page.setDefaultTimeout(11000)
  page.on('pageerror',e=>errors.push(e.message))
  await page.route(/^https?:\/\//,async route=>{
    const req=route.request(),method=req.method(),url=new URL(req.url()),path=url.pathname
    const reply=(status,body,type='application/json')=>route.fulfill({status,body,contentType:type,headers:{
      'access-control-allow-origin':origin,'access-control-allow-methods':'GET,PUT,OPTIONS',
      'access-control-allow-headers':req.headers()['access-control-request-headers']||'*',
      'access-control-expose-headers':'etag',etag:'"v'+version+'"',
    }})
    if(method==='OPTIONS')return reply(204,'')
    if(url.origin===origin){
      if(path==='/ticket'&&method==='POST')return reply(200,JSON.stringify({secretId:'test',secretKey:'test',sessionToken:'mock',expiredTime:Date.now()/1000+3600}))
      if(path==='/vault/vault.json')return reply(200,JSON.stringify(vault.file))
      if(path.startsWith('/vault/blobs/')){
        const bytes=await vault.fetchBytes(path.slice(7))
        if(bytes)return reply(200,Buffer.from(bytes),'application/octet-stream')
      }
      if(/^\/frame\/p[0-5]p?\.webp$/.test(path)){
        if(phone&&patchFault&&path.endsWith('p.webp')){
          return reply(patchFault==='unavailable'?503:200,'not an image','image/webp')
        }
        return route.fulfill({path:"public"+path,contentType:"image/webp"})
      }
      if(/^\/(?:darkroom\/)?fonts\/[\w-]+\.woff2$/.test(path))return route.fulfill({path:'public'+path})
      const file=files.get(path==='/'?'/index.html':path)
      if(file)return reply(200,file,path.endsWith('.js')?'text/javascript':path.endsWith('.css')?'text/css':'text/html')
      return reply(404,'')
    }
    if(url.origin!=='https://fixture.cos.local.myqcloud.com'||path!=='/vault/vault.json')return route.abort()
    if(offline&&phone)return route.abort('internetdisconnected')
    if(method==='GET')return reply(200,JSON.stringify(remote))
    if(method==='PUT'){
      if(req.headers()['if-match']!=='"v'+version+'"'){conflicts++;return reply(412,'{}')}
      remote=req.postDataJSON()
      version++
      return reply(200,'{}')
    }
    return route.abort()
  })
  await page.goto(origin)
  await page.getByLabel('口令',{exact:true}).fill(TEST_PASSPHRASE)
  await page.getByRole('checkbox', { name: '记住此设备' }).check()
  await page.locator('form button[type=submit]').click()
  await page.getByTestId('home-view').waitFor()
  if(phone)await button(page,'我是男生').tap()
  await screenshot(page,phone?'phone-entry':'entry')
  assert.equal(await button(page,'云鲸旅店').count(),0)
  assert.equal(await button(page,'差一帧').count(),0)
  if(!phone){
    await button(page,'像素小屋').click()
    assert.equal(await button(page.getByTestId('pixel-room-modal'),'云鲸旅店').count(),0)
    assert.equal(await button(page.getByTestId('pixel-room-modal'),'差一帧').count(),0)
  }
  await button(phone?page:page.getByTestId('pixel-room-modal'),'找不同').click()
  await page.getByTestId('frame-game').waitFor()
  assert.equal(await page.locator('.df-bar strong').innerText(),'找不同')
  assert.equal(await page.locator('.df-bar .df-wordmark').count(),0)
  return page
}
const press=(p,name)=>button(p,name).click()
async function tapPicture(p,x,y,side=0){
  const board=p.locator('.df-card').nth(side)
  const rect=await board.boundingBox()
  await board.tap({position:{x:rect.width*x/720,y:rect.height*y/480}})
}
async function answer(p,round,role,options={}){
  const plan=phaseOf(await current(),round).plan
  const scene=scenes[plan.scene]
  const spot=scene.spots[targets(plan,role)[0]]
  await p.getByTestId('frame-round').waitFor({timeout:17000})
  if (options.miss){
    await tapPicture(p,8,8)
    await p.getByText(/误点 ·/).waitFor()
    await tapPicture(p,spot.x,spot.y)
    assert.match(await p.getByTestId('frame-found').innerText(),/^0/)
    await p.waitForTimeout(1570)
  }
  if(options.hit){
    await tapPicture(p,spot.x,spot.y,1)
    assert.match(await p.getByTestId('frame-found').innerText(),/^1/)
    await tapPicture(p,spot.x,spot.y)
    assert.match(await p.getByTestId('frame-found').innerText(),/^1/)
  }
  await screenshot(p,role+'-play')
  await press(p,'交卷')
  await press(p,'确认交卷')
}
async function create(a,b,mode){
  await press(a,mode)
  await press(a,mode==='幽灵挑战'?'创建幽灵挑战':'发起双人赛')
  await a.getByTestId('frame-room').waitFor()
  await b.locator('.df-record').filter({hasText:mode}).first().click({timeout:16000})
  await b.getByTestId('frame-room').waitFor()
}
async function checkPhotoRecovery(a,b){
  const open=p=>p.locator('.df-record').filter({hasText:'动态找茬'}).first().click()
  async function rejoin(){
    await b.reload()
    await b.getByTestId('home-view').waitFor()
    await press(b,'找不同')
    await open(b)
  }
  const seconds=async p=>parseInt(await p.getByTestId('frame-seconds').innerText(),10)
  const {plan}=phaseOf(await current(),0)
  assert.ok(plan.scene>=32)
  await Promise.all([open(a),open(b)])
  await press(a,'准备开赛')
  const retry=button(b,'原题重试')
  for(const next of ['corrupt',null]){
    await retry.waitFor()
    assert.ok(await button(b,'准备开赛').isDisabled())
    assert.equal(await b.getByTestId('frame-round').count(),0)
    assert.equal(await a.getByTestId('frame-countdown').count(),0)
    assert.equal(phaseOf(await current(),0).ready.boy,undefined)
    patchFault=next
    await retry.click()
  }
  await press(b,'准备开赛')
  await Promise.all([a,b].map(p=>p.getByTestId('frame-round').waitFor({timeout:17000})))
  const name=await b.locator('.df-playtop h2').innerText()
  assert.equal(name,scenes[plan.scene].name)
  const first=scenes[plan.scene].spots[targets(plan,'boy')[0]]
  await tapPicture(b,first.x,first.y)
  await press(b,'定格 2 秒')
  await b.waitForTimeout(2300)
  const before=await seconds(b)
  assert.ok(before<60)
  await rejoin()
  await b.getByTestId('frame-round').waitFor()
  assert.equal(await b.locator('.df-playtop h2').innerText(),name)
  assert.match(await b.getByTestId('frame-found').innerText(),/^1/)
  assert.ok(await button(b,'已用').isDisabled())
  assert.ok((await seconds(b))<=before)
  await tapPicture(b,first.x,first.y)
  assert.match(await b.getByTestId('frame-found').innerText(),/^1/)
  await screenshot(b,'restored')
  // Reopen after the deadline. Keep this phone 90 seconds ahead for all later matches.
  await tapPicture(b,8,8)
  await b.getByText(/误点 ·/).waitFor()
  await b.addInitScript(()=>{
    const local=Date.now
    Date.now=()=>local()+90000
  })
  await rejoin()
  await b.getByText('成绩已封存',{exact:true}).waitFor()
  await answer(a,0,'girl')
  await Promise.all([a,b].map(p=>p.getByTestId('frame-review').waitFor()))
  const restored=phaseOf(await current(),0)
  assert.equal(restored.attempt,0)
  assert.deepEqual(restored.runs.boy.taps.map(t=>t[1]),[targets(plan,'boy')[0],-1])
  assert.ok(restored.runs.boy.freeze!=null)
  assert.equal(restored.runs.boy.end,60000)
  assert.equal(progress(await current()).total.boy,1)
  await Promise.all([a,b].map(p=>press(p,'← 对局大厅')))
  console.log('Unavailable and corrupt patches block start; retry, reload, freeze and expiry passed')
}
try{
  const [a,b]=await Promise.all([client(false),client(true)])
  await screenshot(a,'lobby')
  await screenshot(b,'lobby-phone')
  assert.equal(await b.locator('.df-scenes button').count(),38)
  await press(b,'水墨古风 (3)')
  assert.equal(await b.locator('.df-scenes button').count(),3)
  await press(b,'全部 (38)')
  await checkPhotoRecovery(a,b)
  await create(a,b,'盲抢竞速')
  for(let i=0;i<3;i++){
    if(i)await Promise.all([press(a,'进入下一轮'),press(b,'进入下一轮')])
    await Promise.all([press(a,'准备开赛'),press(b,'准备开赛')])
    await Promise.all([a,b].map(p=>p.getByTestId('frame-round').waitFor({timeout:17000})))
    const pair=await Promise.all([a,b].map(p=>p.locator('.df-playtop h2').innerText()))
    assert.equal(pair[0],pair[1])
    await answer(b,i,'boy',{miss:i===0})
    await b.getByText('成绩已封存',{exact:true}).waitFor()
    assert.equal(await b.getByTestId('frame-review').count(),0)
    await answer(a,i,'girl',{hit:true})
    await Promise.all([a,b].map(p=>p.getByTestId('frame-review').waitFor()))
    assert.equal(progress(await current()).total.girl,i+1)
    console.log('Both clients completed blind round',i+1)
  }
  for(const p of [a,b]){
    await p.getByTestId('frame-final').waitFor()
    assert.equal(await p.locator('.df-final h2').innerText(),'女生获胜')
    await press(p,'回放 8 秒')
    await p.waitForTimeout(500)
    assert.ok(Number(await p.getByLabel('回放进度').inputValue())>0)
    await press(p,'暂停')
    await p.getByLabel('回放进度').fill('8000')
  }
  await screenshot(b,'results')
  await Promise.all([a,b].map(p=>press(p,'← 对局大厅')))
  await create(a,b,'你藏我找')
  for(const p of [a,b]){
    await p.locator('.df-hidegrid button').first().click()
    await press(p,'藏好并准备')
  }
  await Promise.all([a,b].map(p=>p.getByTestId('frame-round').waitFor({timeout:16500})))
  const plan=phaseOf(await current(),0).plan
  assert.notEqual(plan.bonus.girl,plan.bonus.boy)
  assert.equal(plan.common.length,6)
  await b.evaluate(()=>window.dispatchEvent(new Event('blur')))
  await b.waitForTimeout(2100)
  for(const p of [a,b])assert.ok(await p.getByTestId('frame-round').isVisible())
  assert.equal(phaseOf(await current(),0).attempt,0)
  await Promise.all([answer(a,0,'girl',{hit:true}),answer(b,0,'boy')])
  await Promise.all([a,b].map(p=>p.getByTestId('frame-review').waitFor()))
  console.log('Disjoint traps and uninterrupted play after blur passed')
  for(const p of [a,b])await press(p,'← 对局大厅')
  await create(a,b,'幽灵挑战')
  await press(a,'开始这一轮')
  await a.getByTestId('frame-round').waitFor()
  await answer(a,0,'girl',{hit:true})
  await a.getByText('开始这一轮').waitFor()
  assert.equal(await b.getByTestId('frame-review').count(),0)
  await press(b,'开始这一轮')
  await b.getByTestId('frame-round').waitFor()
  offline=true
  await answer(b,0,'boy')
  await b.getByText('重试同步',{exact:true}).waitFor()
  await b.reload()
  await b.getByTestId('home-view').waitFor()
  await press(b,'找不同')
  await b.locator('.df-record').filter({hasText:'幽灵挑战'}).first().click()
  await b.getByTestId('frame-review').waitFor()
  offline=false
  await press(b,'重试同步')
  await a.getByTestId('frame-review').waitFor({timeout:15000})
  assert.equal(progress(await current()).total.girl,1)
  assert.ok(!JSON.stringify(remote).includes('ghost'))
  await press(b,'← 对局大厅')
  await press(b,'动态找茬')
  await press(b,'实景摄影 (3)')
  await press(b,'练习动态题 →')
  await b.getByTestId('frame-round').waitFor()
  const patches=b.locator('.df-card .df-blink')
  assert.equal(await patches.count(),4)
  const opacity=()=>patches.evaluateAll(nodes=>nodes.map(n=>Number(getComputedStyle(n).opacity)))
  await b.waitForFunction(()=>Number(getComputedStyle(document.querySelector('.df-card .df-blink')).opacity)<0.12)
  const [left,,right]=await opacity()
  assert.ok(Math.abs(left+right-1)<0.01&&right>0.8)
  await press(b,'定格 2 秒')
  await b.waitForTimeout(160)
  const frozen=await opacity()
  await b.waitForTimeout(600)
  assert.deepEqual(await opacity(),frozen)
  await b.waitForFunction(()=>Number(getComputedStyle(document.querySelector('.df-card .df-blink')).opacity)>0.6)
  await press(b,'返回对局大厅')
  await press(b,'返回大厅')
  await press(b,'赛博霓虹 (2)')
  await press(b,'练习动态题 →')
  await b.getByTestId('frame-round').waitFor()
  const token=b.locator('.df-reverse').first()
  const pos=()=>token.evaluate(el=>getComputedStyle(el).transform)
  const old=await pos()
  await b.waitForTimeout(370)
  assert.notEqual(await pos(),old)
  await press(b,'定格 2 秒')
  await b.waitForTimeout(160)
  const paused=await pos()
  await b.waitForTimeout(440)
  assert.equal(await pos(),paused)
  await press(b,'放大')
  await b.waitForTimeout(1800)
  assert.notEqual(await pos(),paused)
  await press(b,'还原')
  for(const [width,height] of [[320,568],[360,760],[390,844],[430,930],[768,1024],[640,360]]){
    await b.setViewportSize({width,height})
    const fit=await b.evaluate(()=>{
      const app=document.querySelector('.df-game'),panels=[...document.querySelectorAll('.df-card,.df-tools')]
      return app.scrollWidth===app.clientWidth&&panels.every(el=>{
        const r=el.getBoundingClientRect()
        return r.x>=-1&&r.right<=innerWidth+1&&r.bottom<=innerHeight+1
      })
    })
    assert.ok(fit,'overflow at '+width)
    await screenshot(b,'width-'+width)
  }
  await b.evaluate(()=>{
    const before=Date.now()
    window.dispatchEvent(new Event('blur'))
    window.dispatchEvent(new Event('pagehide'))
    Date.now=()=>before+61000
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await b.getByTestId('frame-review').waitFor()
  await press(b,'锁上')
  await b.getByTestId('unlock-panel').waitFor()
  assert.deepEqual(errors,[])
  console.log(engine.name(),'asynchronous offline recovery, motion, freeze, zoom, six sizes, lock OK',{version,conflicts})
}catch(error){
  console.log('page errors',errors)
  for(const [i,ctx] of browser.contexts().entries())await screenshot(ctx.pages()[0],'error-'+i)
  throw error
}finally{
  await browser.close()
}
