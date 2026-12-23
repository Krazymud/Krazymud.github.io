// node --import tsx scripts/mahjong-check.mjs [--webkit]
// Two isolated browsers. No external requests, user records or production tickets.
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { chromium, webkit } from 'playwright'
import { build } from 'vite'
import { makeTestVault, TEST_PASSPHRASE } from '../src/vault/testVault.ts'
import { decryptJson } from '../src/vault/crypto.ts'
import { decode } from '../src/shiguang/mahjong/room.ts'
import { terminals } from '../src/shiguang/mahjong/rules.ts'

const origin='https://table.test'
const vault=await makeTestVault()
const buildResult=await build({envFile:false,publicDir:false,logLevel:'error',define:{
  'import.meta.env.VITE_COS_BUCKET':'"fixture"','import.meta.env.VITE_COS_REGION':'"local"',
  'import.meta.env.VITE_STS_ISSUER_URL':JSON.stringify(origin+'/ticket'),
},build:{write:false}})
const files=new Map([buildResult].flat().flatMap(c=>c.output.map(a=>['/'+a.fileName,Buffer.from(a.code??a.source)])))
const engine=process.argv.includes('--webkit')?webkit:chromium
const browser=await engine.launch(engine===chromium&&!existsSync(chromium.executablePath())?{channel:'chrome'}:{})
const errors=[]
let encrypted='',version=0,conflicts=0,cut=false,lost=false
const etag=()=>'"v'+version+'"'
const room=async()=>decode(await decryptJson(vault.dek,encrypted))
const button=(p,name)=>p.getByRole('button',{name,exact:true})
const press=(p,name)=>button(p,name).click()
const wait=async p=>{
  await p.waitForTimeout(100)
  await p.evaluate(()=>Promise.allSettled(document.getAnimations().filter(a=>
    a.effect?.target?.closest('.mj-game') && a.effect.getComputedTiming().endTime<1800).map(a=>a.finished)))
}
const shot=async(p,id)=>{
  if(process.env.MAHJONG_SCREENSHOTS)await p.screenshot({path:join(process.env.MAHJONG_SCREENSHOTS,engine.name()+'-'+id+'.png'),scale:'css'})
}

async function client(phone){
  const p=await browser.newPage({locale:'zh-CN',serviceWorkers:'block',hasTouch:true,isMobile:phone,
    viewport:phone?{width:390,height:844}:{width:1366,height:850}})
  p.setDefaultTimeout(11000)
  p.on('pageerror',e=>errors.push(e.message))
  await p.route(/^https?:\/\//,async r=>{
    const req=r.request(),u=new URL(req.url()),path=u.pathname,method=req.method()
    const send=(status,body,type='application/json')=>r.fulfill({status,body,contentType:type,headers:{
      'access-control-allow-origin':origin,'access-control-allow-methods':'GET,PUT,OPTIONS',
      'access-control-allow-headers':req.headers()['access-control-request-headers']||'*',
      'access-control-expose-headers':'etag',etag:etag(),
    }})
    if(method==='OPTIONS')return send(204,'')
    if(u.origin===origin){
      if(path==='/ticket'&&method==='POST')return send(200,JSON.stringify({secretId:'test',secretKey:'test',sessionToken:'mock',expiredTime:Date.now()/1000+3600}))
      if(path==='/vault/vault.json')return send(200,JSON.stringify(vault.file))
      if(path.startsWith('/vault/blobs/')){
        const bytes=await vault.fetchBytes(path.slice(7))
        if(bytes)return send(200,Buffer.from(bytes),'application/octet-stream')
      }
      if(/^\/(?:darkroom\/)?fonts\/[\w-]+\.woff2$/.test(path))return r.fulfill({path:'public'+path})
      const file=files.get(path==='/'?'/index.html':path)
      if(file)return send(200,file,path.endsWith('.js')?'text/javascript':path.endsWith('.css')?'text/css':'text/html')
      return send(404,'')
    }
    if(u.origin!=='https://fixture.cos.local.myqcloud.com')return r.abort()
    if(path==='/vault/vault.json'&&method==='GET')return send(200,JSON.stringify(vault.file))
    if(path!=='/vault/live/mahjong-v1.json'){
      if(method==='PUT')errors.push('unexpected cloud write')
      return r.abort()
    }
    if(cut&&phone)return r.abort('internetdisconnected')
    if(method==='GET'){
      // WebKit's route.fulfill refuses 304. Exercise the equivalent 200
      // with the same ETag there; Chromium covers the actual 304 branch.
      if(engine===chromium&&encrypted&&req.headers()['if-none-match']===etag())return send(304,'')
      return encrypted?send(200,encrypted,'application/octet-stream'):send(404,'')
    }
    if(method==='PUT'){
      // For the opening exchange, simulate a store which accepts both writes
      // without applying If-Match. Later conflicts use the normal 412 path.
      const race=version===2&&req.headers()['if-match']===etag()
      if(race)await new Promise(resolve=>setTimeout(resolve,420))
      if(!race&&(encrypted?req.headers()['if-match']!==etag():req.headers()['if-none-match']!=='*')){
        conflicts++;return send(412,'{}')
      }
      encrypted=req.postData()
      assert.ok(!encrypted.includes('deck')&&!encrypted.includes('swap'))
      version++
      if(lost){lost=false;return r.abort('internetdisconnected')}
      return send(200,'')
    }
    return r.abort()
  })
  await p.goto(origin)
  await p.getByLabel('口令',{exact:true}).fill(TEST_PASSPHRASE)
  await p.locator('form button[type=submit]').click()
  await p.getByTestId('home-view').waitFor()
  if(phone)await press(p,'我是男生')
  await wait(p)
  await shot(p,phone?'mobile-entry':'entry')
  assert.equal(await button(p,'找不同').count(),1)
  if(!phone)await press(p,'像素小屋')
  await press(phone?p:p.getByTestId('pixel-room-modal'),'双人麻将')
  await p.getByTestId('mj-lobby').waitFor()
  return p
}

// Feed the real shuffle deterministic choices on these test pages only. All
// calls outside the tile shuffle (device IDs, IVs, etc.) use native randomness.
async function dealNext(players,hand,guest,draws=[]){
  const deck=Array.from({length:136},(_,i)=>i),pool=deck.slice()
  const take=f=>{const i=pool.findIndex(t=>Math.floor(t/4)===f);assert.ok(i>=0);return pool.splice(i,1)[0]}
  const wanted=Array.from({length:27},(_,i)=>i%2===0?take(hand[i>>1]):guest?take(guest[i>>1]):null)
  wanted.push(...draws.map(take))
  const target=wanted.map(t=>t===null?pool.pop():t).concat(pool)
  const values=[]
  for(let i=135;i>0;i--){const j=deck.indexOf(target[i]);assert.ok(j<=i);values.push(j);[deck[i],deck[j]]=[deck[j],deck[i]]}
  await Promise.all(players.map(p=>p.evaluate(a=>{
    const source=window.qaOriginal??=window.crypto.getRandomValues.bind(window.crypto)
    window.crypto.getRandomValues=arr=>{
      if(arr instanceof Uint32Array&&arr.length===160){arr.set(a);return arr}
      return source(arr)
    }
  },values)))
}
const turn=(p,phase)=>p.locator('[data-testid="mj-board"][data-phase="'+phase+'"]').waitFor()
const handButton=(p,name)=>p.getByTestId('mj-hand').getByRole('button',{name:new RegExp('^'+name)}).first()
async function discard(p,name){
  await handButton(p,name).click()
  await press(p,'打 '+name)
}
async function push(p,name){
  const tile=handButton(p,name)
  const board=await p.locator('.mj-field').boundingBox()
  const rect=await tile.boundingBox()
  const x=rect.x+rect.width/2, y=rect.y+rect.height/2
  const revision=version
  await p.mouse.move(x,y);await p.mouse.down()
  await p.mouse.move(x-48,y-12,{steps:5});await p.mouse.up()
  await wait(p)
  assert.equal(version,revision,'sliding over neighboring tiles must not discard')
  assert.equal(await tile.getAttribute('aria-pressed'),'false')
  await p.mouse.move(x,y);await p.mouse.down()
  await p.mouse.move(board.x+board.width*.39,board.y+board.height*.74,{steps:12})
  assert.equal(await p.getByTestId('mj-board').getAttribute('data-push'),'release')
  await shot(p,'push')
  await p.mouse.up()
}
const checkFit=async p=>{
  const result=await p.evaluate(()=>{
    const root=document.querySelector('.mj-game')
    const issues=[]
    for(const el of root.querySelectorAll('.mj-top button,.mj-action-list button,.mj-rack .mj-slot,.mj-river .mj-slot,.mj-player,.mj-compass,.mj-settle .mj-btn')){
      const r=el.getBoundingClientRect()
      if(!r.width||!r.height||r.left<0||r.right>innerWidth+1||r.top<0||r.bottom>innerHeight+1)issues.push(el.className+' out')
      if(el.matches('button')&&!el.disabled&&!el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)))issues.push(el.className+' '+el.innerText+' covered by '+document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.className)
      if(el.matches('.mj-top button,.mj-action-list button,.mj-settle .mj-btn')&&el.scrollWidth>el.clientWidth+1)issues.push(el.innerText+' overflow')
    }
    const sheet=root.querySelector('.mj-settle-body')
    if(sheet&&(sheet.scrollWidth>sheet.clientWidth+1||sheet.clientHeight<120))issues.push('score sheet overflow')
    if(root.scrollWidth>innerWidth+1)issues.push('screen overflow')
    return issues
  })
  assert.deepEqual(result,[])
}
try{
  const [a,b]=await Promise.all([client(false),client(true)])
  const both=[a,b]
  const onBoth=fn=>Promise.all(both.map(fn))
  const next=async()=>{
    await onBoth(p=>p.getByTestId('mj-end').waitFor())
    await onBoth(p=>press(p,'准备下一局'))
    await onBoth(p=>turn(p,'swap'))
    await onBoth(wait)
  }
  const skip=async()=>{await onBoth(p=>press(p,'原手不换'));await onBoth(p=>turn(p,'discard'))}
  await onBoth(wait)
  await shot(a,'lobby');await shot(b,'mobile-lobby')
  await press(b,'新手教程')
  await wait(b);await shot(b,'mobile-learn')
  await press(b,'碰东风')
  await press(b,'打出七条')
  await press(b,'红中')
  await press(b,'九万')
  await press(b,'自摸红中，看看得几分')
  const sample=b.getByTestId('mj-example')
  await sample.getByText('1 × 2 × 2 + 1 = 5 分').waitFor()
  await wait(b);await shot(b,'mobile-score')
  await press(b,'对方打出 · 接炮')
  await sample.getByText('1 × 2 × 2 = 4 分').waitFor()
  await press(b,'试算清一色、开杠和封顶')
  const example=b.getByLabel('牌例',{exact:true})
  await example.selectOption({label:'暗杠后开花'})
  await sample.getByText('7 分',{exact:true}).waitFor()
  await example.selectOption({label:'封顶再加杠'})
  await sample.getByText('18 分',{exact:true}).waitFor()
  await press(b,'番型图鉴')
  await b.getByLabel('查找番型').fill('十三幺')
  await b.getByText('十三幺',{exact:true}).click()
  await wait(b);await shot(b,'guide')
  await press(b,'关闭')
  assert.equal(version,0,'reading the guide must not open or change a table')
  console.log('Tutorial, sample arithmetic, separate kong points, cap and catalogue passed')
  await press(a,'开桌邀请对方')
  await a.getByTestId('mj-invite').waitFor()
  const dragons=[31,31,31,32,32,32,33,33,33,14,14,6,7,8]
  await dealNext(both,dragons,[0,1,2,4,5,10,11,16,19,21,22,24,26])
  await press(b,'女生邀你入座')
  await onBoth(p=>turn(p,'swap'));await onBoth(wait)
  for(const p of both){
    await checkFit(p)
    assert.equal(await p.getByTestId('mj-opponent').locator('.mj-cap use:not([href="#mj-back"])').count(),0)
  }
  await shot(a,'exchange')
  for(const name of ['七万','八万','九万'])await handButton(a,name).click()
  for(const name of ['一万','二万','三万'])await handButton(b,name).click()
  await wait(b);await shot(b,'mobile-swap')
  await onBoth(p=>press(p,'确认换牌'))
  await button(a,'自摸 +16').waitFor()
  await onBoth(p=>turn(p,'discard'))
  await onBoth(p=>press(p,'玩法与番型'))
  await a.getByText('现在胡牌能加 16 分').waitFor()
  await a.getByText(/大三元直接拿满/).waitFor()
  assert.equal(await b.locator('.mj-now').count(),0,'do not reveal the other seat’s hand in the guide')
  await onBoth(p=>press(p,'关闭'))
  await press(a,'自摸 +16')
  await onBoth(p=>p.getByTestId('mj-end').waitFor())
  assert.ok((await room()).match.round.wins[0].patterns.includes('大三元'))
  await wait(a);await shot(a,'big-three')
  await dealNext(both,[...terminals,31])
  await next();await skip()
  await wait(b);await shot(b,'orphans')
  await press(b,'自摸 +16')
  await onBoth(p=>p.getByTestId('mj-end').waitFor())
  assert.ok((await room()).match.round.wins[0].patterns.includes('十三幺'))
  await wait(b);await shot(b,'orphans-win')
  console.log('Both entries, blind exchange, big three dragons and thirteen orphans passed')
  const guard=[0,1,2,3,4,5,6,7,8,8,8,11,12,13]
  const attack=[7,9,9,12,13,13,14,15,15,16,16,17,21]
  for(const [n,d,c] of [[3,a,b],[4,b,a]]){
    await dealNext(both,guard,attack,[10,13,17])
    await next();await skip()
    await wait(d)
    if(n===3)await push(d,'五筒')
    else await discard(d,'五筒')
    await press(c,'碰')
    await discard(c,'四条')
    await d.getByRole('button',{name:/^自摸 /}).click()
    await turn(c,'chase');await wait(c)
    await shot(c,'chase-'+n)
    await press(c,'玩法与番型')
    await c.locator('.mj-now').getByText(/用签后你先摸/).waitFor()
    await press(c,'关闭')
    await press(c,'用签追胡')
    await button(c,'补杠 五筒').waitFor()
    await wait(c)
    await checkFit(c)
    if(n===3){
      await b.reload()
      await b.getByTestId('home-view').waitFor();await press(b,'双人麻将');await press(b,'回到牌桌')
      await button(b,'补杠 五筒').waitFor()
      await wait(b);await shot(b,'restored')
      cut=true
      await press(b,'补杠 五筒')
      await b.getByText(/牌局已暂停/).waitFor()
      assert.equal((await room()).match.round.phase,'discard')
      cut=false
      await press(b,'刷新牌桌')
      await b.getByText(/牌局已暂停/).waitFor({state:'hidden'})
      lost=true
      await press(b,'补杠 五筒')
      await button(a,'抢杠胡 +2').waitFor()
      await press(a,'玩法与番型')
      await a.locator('.mj-now').getByText(/守方再次胡牌，固定加 2 分/).waitFor()
      await press(a,'关闭')
      await press(a,'抢杠胡 +2')
      await onBoth(p=>p.getByTestId('mj-end').waitFor())
      await a.getByTestId('mj-ledger').getByText(/3 \+ 2 = 5 分/).waitFor()
      const r=(await room()).match.round
      assert.equal(r.wins[1].source,'抢杠')
      assert.ok(!r.payments.some(x=>x.label==='补杠'))
      console.log('Reload, disconnected write, lost acknowledgement, robbing an added kong passed')
    }else{
      for(const [width,height] of [[320,568],[360,740],[390,844],[430,932],[768,1024],[640,360]]){
        await c.setViewportSize({width,height});await c.waitForTimeout(210)
        await checkFit(c);await shot(c,'play-'+width)
      }
      await discard(c,'八万')
      await discard(d,'九筒')
      await press(c,'胡 +8')
    }
  }
  await onBoth(p=>p.getByTestId('mj-end').waitFor())
  const table=await room()
  assert.equal(table.match.round.phase,'done')
  assert.equal(table.match.round.finish,'追胡成功')
  assert.equal(table.history.length,1)
  assert.deepEqual(table.match.used,[true,true])
  await onBoth(wait)
  const ledger=b.getByTestId('mj-ledger')
  await ledger.getByText('1 × 2 + 1 = 3 分').waitFor()
  await ledger.getByText('1 × 4 × 2 = 8 分').waitFor()
  await onBoth(checkFit)
  await shot(b,'final')
  await ledger.getByText('为什么这样算').last().click()
  await ledger.getByText(/每凑齐四张一样的牌/).waitFor()
  await checkFit(b)
  await shot(b,'why')
  for(const [width,height] of [[320,568],[360,740],[430,932],[640,360],[768,1024],[1366,850]]){
    await a.setViewportSize({width,height});await wait(a)
    await checkFit(a)
    await shot(a,'score-'+width)
  }
  await press(a,'双视角复盘')
  const review=a.getByRole('dialog').getByTestId('mj-ledger')
  assert.equal(await review.locator('details').count(),2)
  await press(a,'上一步')
  assert.equal(await review.locator('details').count(),1,'replay must not show the next win early')
  await wait(a)
  await shot(a,'review')
  await press(a,'关闭')
  await press(b,'回大厅')
  await press(b,'双人战报')
  await b.getByText('最近一场').waitFor()
  await press(b,'关闭')
  await press(b,'锁上')
  await b.getByTestId('unlock-panel').waitFor()
  assert.deepEqual(errors,[])
  console.log(engine.name(),'four hands, two chase tokens, 6 sizes, replay, records and lock passed',{version,conflicts})
} catch(e){
  for(const [i,ctx] of browser.contexts().entries())if(ctx.pages()[0])await shot(ctx.pages()[0],'error-'+i)
  console.log('Page errors',errors)
  throw e
} finally { await browser.close() }
