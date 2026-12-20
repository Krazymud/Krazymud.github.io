// node --import tsx scripts/whale-check.mjs [--webkit]
// Only a synthetic vault and in-memory COS. No service workers or external requests.
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { chromium, webkit } from 'playwright'
import { build } from 'vite'
import { makeTestVault, TEST_PASSPHRASE } from '../src/vault/testVault.ts'
import { decryptJson } from '../src/vault/crypto.ts'
import { play } from '../src/shiguang/whale/engine.ts'

const origin='https://inn.test'
const vault=await makeTestVault()
let remote=vault.file, version=0, conflicts=0, offline=false
const state=async()=>play((await decryptJson(vault.dek,remote.manifest)).whaleLog??[])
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
  if(process.env.WHALE_SCREENSHOTS)await p.screenshot({path:join(process.env.WHALE_SCREENSHOTS,engine.name()+'-'+label+'.png'),scale:'css'})
}
async function client(phone){
  const page=await browser.newPage({locale:'zh-CN',serviceWorkers:'block',isMobile:phone,hasTouch:phone,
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
  await page.locator('form button[type=submit]').click()
  await page.getByTestId('home-view').waitFor()
  if(phone)await button(page,'我是男生').tap()
  await screenshot(page,phone?'entry':'home')
  await open(page,phone)
  return page
}
async function open(p,phone){
  if(phone)await button(p,'云鲸旅店').tap()
  else {
    await button(p,'像素小屋').click()
    await button(p.getByTestId('pixel-room-modal'),'云鲸旅店').click()
  }
  await p.getByTestId('whale-inn').waitFor()
  await p.waitForTimeout(350)
}
const settle=async p=>{await p.waitForTimeout(220);await p.locator('.wi-desk fieldset:enabled').waitFor()}
const sync=async p=>{await button(p,'旅店同步').click(); await settle(p)}
try{
  const [a,b]=await Promise.all([client(false),client(true)])
  await screenshot(a,'arrival');await screenshot(b,'arrival-phone')
  await Promise.all([button(a,'接待栖栖').click(),button(b,'接待栗子').tap()])
  await Promise.all([settle(a),settle(b)])
  assert.deepEqual((await state()).booked.slice().sort(),[0,1])
  assert.ok(conflicts>=1)
  await Promise.all([sync(a),sync(b)])
  await button(a,'营造').click()
  await a.getByRole('button',{name:/建造 · 34/}).click()
  await settle(a)
  assert.equal((await state()).rooms[3].kind,'kitchen')
  await screenshot(a,'build')
  await b.getByTestId('inn-encounter').tap()
  await b.getByRole('button',{name:/拆成建材/}).tap()
  await settle(b)
  await button(b,'航线').tap()
  await b.getByTestId('route-1').tap()
  await settle(b)
  await sync(a)
  assert.equal((await state()).route,1)
  await button(a,'航线').click()
  await screenshot(b,'routes')
  for(const p of [a,b])await p.getByTestId('inn-go').click()
  await Promise.all([button(a,'确认启航').click(),button(b,'确认启航').tap()])
  await Promise.all([a,b].map(p=>p.getByTestId('inn-report').waitFor()))
  await settle(a);await settle(b)
  const arrived=await state()
  assert.equal(arrived.day,2)
  assert.equal(arrived.totalGuests,2)
  assert.equal(arrived.last.duet,true)
  await screenshot(b,'report')
  for(const p of [a,b])await button(p,'迎接新旅客').click()
  await b.waitForTimeout(1100)
  await screenshot(b,'orange')
  offline=true
  await button(b,'云鲸').tap()
  await b.getByLabel('云鲸名字').fill('棉花糖')
  await button(b,'取名').tap()
  await button(b,'旅店同步').filter({hasText:'待同步'}).waitFor()
  await b.reload()
  await b.getByTestId('home-view').waitFor()
  await open(b,true)
  await b.getByText('棉花糖',{exact:true}).first().waitFor()
  offline=false
  await sync(b)
  await sync(a)
  assert.equal((await state()).name,'棉花糖')
  assert.ok(!JSON.stringify(remote).includes('棉花糖'))
  await a.getByText('棉花糖',{exact:true}).first().waitFor()
  for(const [width,height] of [[320,568],[360,760],[390,844],[430,930],[768,1024],[640,360]]){
    await b.setViewportSize({width,height})
    for(const label of ['迎客','营造','航线','云鲸','手账']){
      await button(b,label).tap()
      const fit=await b.evaluate(()=>{
        const area=document.querySelector('.wi-scroll'), go=document.querySelector('.wi-go')
        const box=go.getBoundingClientRect()
        return {scroll:area.scrollWidth-area.clientWidth,desk:area.clientHeight,visible:box.bottom<=innerHeight+1,
          hit:go.contains(document.elementFromPoint(box.x+box.width/2,box.y+box.height/2)),overflow:document.documentElement.scrollWidth-innerWidth}
      })
      assert.ok(fit.scroll<=1&&fit.desk>=95&&fit.visible&&fit.hit&&fit.overflow===0,JSON.stringify({width,label,fit}))
    }
    console.log(engine.name(),width,'OK')
  }
  await b.setViewportSize({width:390,height:844})
  await b.getByTestId('inn-flight').tap()
  await b.getByRole('button',{name:/开始飞行/}).tap()
  await b.waitForTimeout(750)
  await button(b,'暂停').tap()
  await screenshot(b,'flight')
  await button(b,'继续飞行').tap()
  await b.getByLabel('上下拖动，控制云鲸采星').tap()
  await button(b,'带回旅店').waitFor({timeout:30000})
  await button(b,'带回旅店').tap()
  await settle(b)
  assert.ok((await state()).taken.includes('collect/boy'))
  await button(b,'返回拾光').tap()
  await b.getByTestId('home-view').waitFor()
  await button(a,'锁上').click()
  await a.getByTestId('unlock-panel').waitFor()
  assert.deepEqual(errors,[])
  console.log('Co-op, one settlement, encrypted offline reload, flight and lock passed', {conflicts,version})
}catch(error){
  console.log('page errors',errors)
  for(const [i,c] of browser.contexts().entries())await screenshot(c.pages()[0],'error'+i)
  throw error
}finally{
  await browser.close()
}
