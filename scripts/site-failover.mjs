// node --import tsx scripts/site-failover.mjs [--webkit]
// An isolated rehearsal of the two independent origins, never a DNS change.
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { chromium, webkit } from 'playwright'
import { build } from 'vite'
import { makeTestVault, TEST_PASSPHRASE } from '../src/vault/testVault.ts'

const primary = 'https://main.test', standby = 'https://standby.test'
const bucket = 'https://fixture.cos.local.myqcloud.com'
const vault = await makeTestVault()
const result = await build({ envFile:false, publicDir:false, logLevel:'error', build:{ write:false },
  define:{
    'import.meta.env.VITE_STS_ISSUER_URL': JSON.stringify(primary + '/ticket'),
    'import.meta.env.VITE_COS_BUCKET':'"fixture"', 'import.meta.env.VITE_COS_REGION':'"local"',
  },
})
const files = new Map([result].flat().flatMap(r=>r.output.map(a=>['/'+a.fileName,Buffer.from(a.code??a.source)])))
const engine = process.argv.includes('--webkit') ? webkit : chromium
const browser = await engine.launch(engine === chromium && !existsSync(chromium.executablePath()) ? { channel:'chrome' } : {})
try {
  const context = await browser.newContext({serviceWorkers:'block',hasTouch:true,isMobile:true,viewport:{width:390,height:844}})
  const errors = []
  let interrupted = false, mainLoads = 0, standbyLoads = 0, standbySyncFailures = 0, reads = 0
  await context.route(/^https?:\/\//,async route=>{
    const req=route.request(), u=new URL(req.url())
    const source=new URL(req.frame().page().url()).origin
    const send=(status,body,contentType='application/json')=>route.fulfill({
      status,body,contentType,headers:{'cache-control':'no-store','access-control-allow-origin':primary,
        'access-control-allow-methods':'GET,OPTIONS','access-control-expose-headers':'ETag',
        'access-control-allow-headers':req.headers()['access-control-request-headers']??'*',etag:'"fixture"'},
    })
    if (u.origin===primary && u.pathname==='/ticket') {
      if(source===standby){standbySyncFailures++;return route.abort('failed')}
      if(interrupted)return route.abort('failed')
      return send(200,JSON.stringify({secretId:'local',secretKey:'fixture',sessionToken:'mock',expiredTime:Date.now()/1000+3600}))
    }
    if (req.method()==='OPTIONS') return send(204,'')
    if (req.method()!=='GET') { errors.push('Unexpected write');return route.abort() }
    if (source===primary && u.origin===bucket && u.pathname==='/vault/vault.json') {
      reads++
      return send(200,JSON.stringify(vault.file))
    }
    if (source===primary && u.origin===bucket && u.pathname.startsWith('/vault/blobs/')) {
      const bytes=await vault.fetchBytes(u.pathname.slice(7))
      return bytes ? send(200,Buffer.from(bytes),'application/octet-stream') : send(404,'')
    }
    if (![primary,standby].includes(u.origin)) { errors.push('Blocked '+source+' → '+u.origin+u.pathname);return route.abort() }
    if (interrupted && u.origin===primary) return route.abort('connectionfailed')
    if (u.pathname.startsWith('/vault/')) {
      const bytes=await vault.fetchBytes(u.pathname.slice(7))
      return bytes ? send(200,Buffer.from(bytes),'application/octet-stream') : send(404,'')
    }
    if(u.pathname==='/') {
      if (u.origin===primary) mainLoads++
      else standbyLoads++
    }
    const path=u.pathname==='/'?'/index.html':u.pathname
    const body=files.get(path)
    return body ? send(200,body,path.endsWith('.js')?'text/javascript':path.endsWith('.css')?'text/css':'text/html') : send(404,'')
  })
  const page=await context.newPage()
  page.on('pageerror',e=>errors.push(e.message))
  page.setDefaultTimeout(12000)
  async function unlock(origin, sync) {
    await page.goto(origin)
    await page.getByTestId('unlock-panel').waitFor()
    await page.getByLabel('口令',{exact:true}).fill(TEST_PASSPHRASE)
    if (origin===primary) await page.getByRole('checkbox',{name:'记住此设备'}).check()
    await page.locator('form button[type=submit]').tap()
    await page.getByTestId('home-view').waitFor()
    await page.waitForFunction(label=>document.querySelector('[aria-label="云端同步与刷新"]')?.textContent.includes(label),sync)
  }
  await unlock(primary,'已存妥')
  interrupted=true
  const probe=await context.newPage()
  await assert.rejects(probe.goto(primary))
  await probe.close()
  await unlock(standby,'连接失败')
  await page.getByRole('navigation').getByRole('button',{name:'留言'}).tap()
  await page.getByTestId('notes-view').getByText('晚安',{exact:true}).first().tap()
  await page.getByRole('article').getByText('第二段。',{exact:false}).waitFor()
  await page.getByRole('button',{name:'锁上',exact:true}).tap()
  await page.getByTestId('unlock-panel').waitFor()
  interrupted=false
  await page.goto(primary)
  await page.getByTestId('home-view').waitFor()
  await page.waitForFunction(()=>document.querySelector('[aria-label="云端同步与刷新"]')?.textContent.includes('已存妥'))
  assert.ok(mainLoads>=2 && standbyLoads===1 && reads>=2 && standbySyncFailures>0)
  assert.deepEqual(errors,[])
  console.log(engine.name(),'primary outage → independent standby unlock, local snapshot read, sync warning, lock → restored primary. No production requests or vault writes.')
} finally { await browser.close() }
