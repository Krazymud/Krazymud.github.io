// node --import tsx scripts/vault-pair-check.mjs [--webkit]
// Two isolated devices, one synthetic encrypted bucket. No production requests.
import assert from 'node:assert/strict'
import { createECDH } from 'node:crypto'
import { existsSync } from 'node:fs'
import { chromium, webkit } from 'playwright'
import { build } from 'vite'
import { makeTestVault, TEST_PASSPHRASE } from '../src/vault/testVault.ts'
import { decryptBytes, decryptJson } from '../src/vault/crypto.ts'

const site = 'https://pair.test'
const bucket = 'https://fixture.cos.local.myqcloud.com'
const vault = await makeTestVault()
const result = await build({
  envFile: false, publicDir: false, logLevel: 'error', build: { write: false },
  define: {
    'import.meta.env.VITE_COS_BUCKET': '"fixture"',
    'import.meta.env.VITE_COS_REGION': '"local"',
    'import.meta.env.VITE_STS_ISSUER_URL': JSON.stringify(site + '/ticket'),
  },
})
const files = new Map([result].flat().flatMap(r => r.output.map(a =>
  ['/' + a.fileName, Buffer.from(a.code ?? a.source)])))
const blobs = new Map(), errors = []
let file = vault.file, version = 0, rejected = 0, dropped = 0, race = null
const tag = () => '"v' + version + '"'
const manifest = () => decryptJson(vault.dek, file.manifest)
async function body(entry) {
  const path = 'blobs/' + entry.blob + '.bin'
  return new TextDecoder().decode(await decryptBytes(vault.dek, blobs.get(path) ?? await vault.fetchBytes(path)))
}
const engine = process.argv.includes('--webkit') ? webkit : chromium
const narrow = process.argv.includes('--narrow')
const testPush = process.argv.includes('--push')
const publicKey = testPush ? createECDH('prime256v1').generateKeys().toString('base64url') : undefined
const wakes = []
const browser = await engine.launch(engine === chromium && !existsSync(chromium.executablePath()) ? { channel: 'chrome' } : {})
const button = (scope, name) => scope.getByRole('button', { name, exact: true })
const tab = (page, name) => button(page.getByRole('navigation'), name).click()
const ready = page => page.waitForFunction(() =>
  document.querySelector('[aria-label="云端同步与刷新"]')?.textContent.includes('已存妥'))

async function device(phone) {
  const page = await browser.newPage({ locale: 'zh-CN', serviceWorkers: 'block', isMobile: phone,
    hasTouch: phone, viewport: phone ? narrow ? { width: 320, height: 568 } : { width: 390, height: 844 } : { width: 1366, height: 850 } })
  let offline = false, loseAck = false
  page.setDefaultTimeout(10000)
  page.on('pageerror', err => errors.push(err.message))
  if (testPush) await page.addInitScript(() => {
    // No permission prompts, network subscriptions or real notifications.
    const state = window.__testPush = { current: null, stopped: 0, created: 0 }
    const registration = Object.assign(new EventTarget(), {
      active: true, showNotification: async () => {}, update: async () => {},
      pushManager: {
        getSubscription: async () => state.current,
        async subscribe(options) {
          if (!options.userVisibleOnly) throw Error('Visible pushes only')
          const bytes = atob(options.applicationServerKey.replace(/-/g,'+').replace(/_/g,'/'))
          state.current = {
            endpoint: 'https://web.push.apple.com/test-' + ++state.created,
            options: { applicationServerKey: Uint8Array.from(bytes,c=>c.charCodeAt(0)).buffer },
            async unsubscribe() { state.stopped++; state.current = null; return true },
          }
          return state.current
        },
      },
    })
    Object.defineProperty(navigator, 'serviceWorker', { value: Object.assign(new EventTarget(), {
      register: async () => registration, ready: Promise.resolve(registration),
    }) })
    Object.defineProperty(window, 'Notification', { value: class {
      static permission = 'granted'
      static requestPermission() { return Promise.resolve('granted') }
    } })
  })
  await page.route(/^https?:\/\//, async route => {
    const req = route.request(), url = new URL(req.url()), method = req.method()
    const send = (status, data, type = 'application/json', etag = tag()) =>
      route.fulfill({ status, body: data, contentType: type, headers: {
        'access-control-allow-origin': site, 'access-control-allow-methods': 'GET,PUT,OPTIONS',
        'access-control-allow-headers': req.headers()['access-control-request-headers'] ?? '*',
        'access-control-expose-headers': 'ETag', 'cache-control': 'no-store', etag,
      } })
    if (url.origin === site) {
      if (url.pathname === '/ticket' && method === 'POST') {
        const input = req.postDataJSON()
        if (input.action === 'notify') {
          wakes.push({ endpoint: input.endpoint, fields: Object.keys(input).sort() })
          return send(200, '{"delivered":true}')
        }
        return send(200, JSON.stringify({
          secretId: 'fixture', secretKey: 'test', sessionToken: 'fixture', expiredTime: Date.now()/1000+3600,
          pushPublicKey: publicKey,
        }))
      }
      if (method !== 'GET') { errors.push('Unexpected site write'); return route.abort() }
      if (url.pathname.startsWith('/vault/')) {
        const bytes = await vault.fetchBytes(url.pathname.slice(7))
        return bytes ? send(200, Buffer.from(bytes), 'application/octet-stream') : send(404, '')
      }
      const path = url.pathname === '/' ? '/index.html' : url.pathname
      const resource = files.get(path)
      return resource ? send(200, resource, path.endsWith('.js') ? 'text/javascript'
        : path.endsWith('.css') ? 'text/css' : 'text/html') : send(404, '')
    }
    if (url.origin !== bucket || !url.pathname.startsWith('/vault/')) {
      errors.push('Blocked external request'); return route.abort()
    }
    if (offline) return route.abort('internetdisconnected')
    if (method === 'OPTIONS') return send(204, '')
    const key = url.pathname.slice(7)
    if (key === 'vault.json' && method === 'GET') return send(200, JSON.stringify(file))
    if (key.startsWith('blobs/')) {
      if (method === 'GET') {
        const bytes = blobs.get(key) ?? await vault.fetchBytes(key)
        return bytes ? send(200, Buffer.from(bytes), 'application/octet-stream') : send(404, '')
      }
      if (method === 'PUT') { blobs.set(key, req.postDataBuffer()); return send(200, '') }
    }
    if (key !== 'vault.json' || method !== 'PUT') return send(404, '')
    const expected = req.headers()['if-match']
    const pending = race
    if (pending) {
      if (++pending.arrivals === 2) { race = null; pending.release() }
      await pending.wait
    }
    if (!pending?.blind && tag() !== expected) { rejected++; return send(412, '') }
    const next = JSON.parse(req.postData())
    assert.equal(typeof next.manifest, 'string')
    assert.ok(!req.postData().includes('合成验收'))
    file = next
    version++
    if (loseAck) { loseAck = false; dropped++; return route.abort('internetdisconnected') }
    return send(200, '')
  })
  await page.goto(site)
  await page.getByLabel('口令', { exact:true }).fill(TEST_PASSPHRASE)
  await page.getByRole('checkbox', { name: '记住此设备' }).check()
  await page.locator('form button[type=submit]').click()
  await page.getByTestId('home-view').waitFor()
  await ready(page)
  if (phone) await button(page, '我是男生').click()
  return { page, disconnect: () => { offline = true }, reconnect: async () => {
    offline = false
    await page.evaluate(() => window.dispatchEvent(new Event('online')))
    await ready(page)
  }, loseResponse: () => { loseAck = true } }
}

function collide(blind = false) {
  let release
  const wait = new Promise(resolve => { release = resolve })
  race = { blind, wait, release, arrivals: 0 }
  const current = race
  const timer = setTimeout(() => {
    if (race === current) { errors.push('Missing concurrent request'); race = null; release() }
  }, 6000)
  wait.then(() => clearTimeout(timer))
}

async function refresh(page) {
  await button(page, '云端同步与刷新').click()
  await ready(page)
}
async function newNote(page, title) {
  await tab(page, '留言')
  await button(page, '写一封信').click()
  await page.getByLabel('信件标题').fill(title)
  await page.getByLabel('信件正文').fill('合成验收 ' + title)
}
async function save(page) {
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Letter editor overflow')
  await button(page, '收好这封信').click()
  await page.getByLabel('信件正文').waitFor({ state:'hidden' })
}
async function addWish(page, text) {
  const input = page.getByLabel('向一起去的地方添加心愿')
  await input.fill(text)
  await input.press('Enter')
  await page.getByText(text, { exact: true }).first().waitFor()
  await ready(page)
}

try {
  const [desktop, phone] = await Promise.all([device(false), device(true)])
  const a = desktop.page, b = phone.page
  const both = fn => Promise.all([a, b].map(fn))
  await newNote(a, '远方来信')
  await save(a)
  await tab(b, '留言')
  await refresh(b)
  await b.getByText('远方来信', {exact:true}).first().click()
  await b.getByRole('article').getByText('合成验收 远方来信', {exact:true}).waitFor()
  console.log('Desktop → mobile note and encrypted body verified')

  await both(page => tab(page, '清单'))
  await addWish(b, '周末去看海')
  await refresh(a)
  await a.getByText('周末去看海', {exact:true}).first().waitFor()
  console.log('Mobile → desktop list addition verified')

  collide()
  await Promise.all([addWish(a, '公园散步'), addWish(b, '一起做饭')])
  const list = (await manifest()).lists.find(item => item.source === 'lists/a.md')
  const items = JSON.parse(await body(list)).items.map(item => item.text)
  for (const wish of ['周末去看海', '公园散步', '一起做饭']) assert.ok(items.includes(wish), 'Lost list change: ' + wish)
  assert.ok(rejected >= 1)
  await both(refresh)
  await both(page => page.getByText('一起做饭', {exact:true}).first().waitFor())
  await both(page => page.getByText('公园散步', {exact:true}).first().waitFor())
  console.log('Same-list append race merged after precondition failure')

  await both(async page => {
    await tab(page, '留言')
    await page.getByTestId('notes-view').getByText('晚安', {exact:true}).first().click()
    await page.getByRole('article').getByText('第二段。', {exact:false}).waitFor()
    await button(page, '编辑').click()
    await page.getByLabel('信件正文').fill(page === a ? '合成验收 甲' : '合成验收 乙')
  })
  collide()
  await both(save)
  const bodies = await Promise.all((await manifest()).notes.map(body))
  assert.ok(bodies.includes('合成验收 甲') && bodies.includes('合成验收 乙'), 'Lost concurrent note edit')
  const notices = await both(page => page.getByTestId('sync-notice').count())
  assert.equal(notices[0] + notices[1], 1)
  await button(notices[0] ? a : b, '知道了').click()
  console.log('Both versions of a simultaneously edited note retained')

  await both(refresh)
  await Promise.all([newNote(a,'桌面并发'), newNote(b,'手机并发')])
  collide(true)
  await both(save)
  const titles = (await manifest()).notes.map(n => n.title)
  assert.ok(titles.includes('桌面并发') && titles.includes('手机并发'), 'Store ignored preconditions and lost a note')
  console.log('Two acknowledged writes to the same revision recovered')

  await refresh(b)
  await newNote(b,'断网来信')
  phone.disconnect()
  await save(b)
  await b.getByTestId('unsynced-banner').waitFor()
  await b.reload()
  await b.getByTestId('unsynced-banner').waitFor()
  await phone.reconnect()
  await refresh(a)
  await a.getByText('断网来信', { exact:true }).first().waitFor()
  assert.equal((await manifest()).notes.filter(note => note.title === '断网来信').length, 1)
  console.log('Offline save, reload, encrypted pending replay and reconnect verified')

  await newNote(a,'回执丢失')
  desktop.loseResponse()
  await save(a)
  await a.getByTestId('unsynced-banner').waitFor()
  await refresh(a)
  assert.equal((await manifest()).notes.filter(note => note.title === '回执丢失').length, 1)
  assert.equal(dropped, 1)
  console.log('Lost response retried without duplicate')

  await both(refresh)
  await both(page => tab(page, '清单'))
  const pending = b.getByLabel('向一起去的地方添加心愿')
  // The letter-only cold start above has not loaded the new list body yet.
  // Start this edit with a viewable list, then take the phone offline.
  await pending.waitFor()
  phone.disconnect()
  await pending.fill('手机离线追加')
  await pending.press('Enter')
  await b.getByTestId('unsynced-banner').waitFor()
  await addWish(a,'桌面在线追加')
  await b.reload()
  await b.getByTestId('unsynced-banner').waitFor()
  await phone.reconnect()
  await refresh(a)
  const merged = (await manifest()).lists.find(item => item.source === 'lists/a.md')
  const wishes = JSON.parse(await body(merged)).items.map(item => item.text)
  for (const wish of ['桌面在线追加', '手机离线追加', '公园散步', '一起做饭']) {
    assert.equal(wishes.filter(t => t === wish).length, 1, 'Offline rebase lost or duplicated ' + wish)
  }
  assert.deepEqual(errors, [])
  console.log(engine.name(), 'offline simultaneous edits merged after a reload', { version, rejected, dropped })

  if (testPush) {
    await both(page => tab(page,'今天'))
    await button(b,'我是男生').click()
    const settings = () => button(b,'陪伴设置').click()
    const close = () => button(b.getByRole('dialog'),'关闭').click()
    const toggle = b.getByRole('switch',{ name:'关闭应用后也提醒' })
    await settings()
    await b.getByRole('switch',{ name:'系统提醒与角标' }).click()
    await toggle.click()
    await b.locator('[role="switch"][aria-checked="true"]').filter({hasText:'关闭应用后也提醒'}).waitFor()
    await close()
    const endpoint = (await manifest()).connection.push.boy.endpoint
    assert.equal(endpoint, 'https://web.push.apple.com/test-1')
    assert.ok(!JSON.stringify(file).includes(endpoint))
    await button(a,'我是女生').click()
    await refresh(a)
    await newNote(a,'后台提醒')
    const notification = a.waitForResponse(r => r.url() === site+'/ticket' && r.request().postDataJSON().action === 'notify')
    await save(a)
    await notification
    assert.deepEqual(wakes, [{ endpoint, fields:['action','endpoint','gate'] }])
    await refresh(b)
    await settings()
    await toggle.click()
    await b.locator('[role="switch"][aria-checked="false"]').filter({hasText:'关闭应用后也提醒'}).waitFor()
    await ready(b)
    assert.equal((await manifest()).connection.push.boy.endpoint, '')
    await toggle.click()
    await b.locator('[role="switch"][aria-checked="true"]').filter({hasText:'关闭应用后也提醒'}).waitFor()
    await close()
    await button(b,'我是女生').click()
    await b.waitForFunction(()=>window.__testPush.stopped===2)
    await button(b,'我是男生').click()
    await settings()
    await toggle.click()
    await b.locator('[role="switch"][aria-checked="true"]').filter({hasText:'关闭应用后也提醒'}).waitFor()
    await close()
    await button(b,'锁上').click()
    await b.waitForFunction(()=>window.__testPush.stopped===3 && !window.__testPush.current)
    assert.deepEqual(errors, [])
    console.log('Synthetic push opt-in, empty wake-up, opt-out, role change and lock verified')
  }
} finally { await browser.close() }
