// node --import tsx scripts/offline-app.mjs [--webkit]
// A temporary loopback origin is needed to exercise actual Service Worker installs,
// cache fallback after a cold start, and upgrades. Never serve dist/ or public/vault.
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium, webkit } from 'playwright'
import { build } from 'vite'
import { createWorker } from './create-worker.mjs'
import { makeTestVault, TEST_PASSPHRASE } from '../src/vault/testVault.ts'

const dir = await mkdtemp(join(tmpdir(), 'sg-offline-'))
const vault = await makeTestVault()
const bundleFiles = new Map()
const frameFiles = new Map()
const badPatch = '/frame/p0p.webp'
let serveStalePatch = true
let offline = false
const server = createServer(async (req, res) => {
  const end = (status, body = '', type = 'text/plain') => {
    res.writeHead(status, { 'content-type': type, 'cache-control': 'no-cache' })
    res.end(body)
  }
  if (offline) return req.socket.destroy()
  const path = req.url.split('?')[0]
  if (path === '/ticket') return end(503, '{}', 'application/json')
  if (path === '/vault/vault.json') return end(200, JSON.stringify(vault.file), 'application/json')
  if (path.startsWith('/vault/blobs/')) {
    const bytes = await vault.fetchBytes(path.slice(7))
    return bytes ? end(200, bytes, 'application/octet-stream') : end(404)
  }
  if (bundleFiles.has(path)) {
    if (path.endsWith('.mp3')) {
      // Exercise both production hosts, including the voice used for offline seeks.
      const pages = /^\/assets\/(jade|lanterns|drop)-/.test(path)
      return end(200, bundleFiles.get(path), pages ? 'audio/mp3' : 'audio/mpeg')
    }
    if (path.endsWith('.webp')) return end(200, bundleFiles.get(path), 'image/webp')
    return end(200, bundleFiles.get(path), path.endsWith('.css') ? 'text/css' : 'application/javascript')
  }
  if (frameFiles.has(path)) {
    const image = path === badPatch && serveStalePatch ? '/frame/p1p.webp' : path
    return end(200, frameFiles.get(image), 'image/webp')
  }
  if (['/', '/index.html', '/sw.js'].includes(path)) {
    return end(200, await readFile(join(dir, path === '/' ? 'index.html' : path.slice(1))), path === '/sw.js' ? 'application/javascript' : 'text/html')
  }
  if (/^\/(?:manifest\.webmanifest|icons\/[\w-]+\.png|(?:darkroom\/)?fonts\/[\w-]+\.woff2)$/.test(path)) {
    const bytes = await readFile('public'+path).catch(() => null)
    if (bytes) return end(200,bytes,path.endsWith('.woff2') ? 'font/woff2' : path.endsWith('.png') ? 'image/png'
      : path.endsWith('.svg') ? 'image/svg+xml' : 'application/manifest+json')
  }
  end(404)
})
let browser
try {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const origin = 'http://127.0.0.1:' + server.address().port
  // Ticket URL must be https. Leave unset to exercise local encrypted fallback.
  const result = await build({ envFile: false, publicDir: false, logLevel: 'error', build: { outDir: dir, emptyOutDir: false },
    define: { 'import.meta.env.VITE_STS_ISSUER_URL': '""' } })
  for (const file of [result].flat().flatMap(chunk => chunk.output)) {
    if (file.fileName.startsWith('assets/')) bundleFiles.set('/'+file.fileName, Buffer.from(file.code ?? file.source))
  }
  await mkdir(join(dir, 'frame'))
  for (let i = 0; i < 6; i++) for (const suffix of ['', 'p']) {
    const path = '/frame/p' + i + suffix + '.webp'
    const bytes = await readFile('public' + path)
    frameFiles.set(path, bytes)
    await writeFile(join(dir, path), bytes)
  }
  // Vite already wrote the hashed audio files under assets/.
  await createWorker(dir)
  const useWebkit = process.argv.includes('--webkit')
  browser = useWebkit ? await webkit.launch() : await chromium.launch({ ...(existsSync(chromium.executablePath()) ? {} : { channel: 'chrome' }),
    args: ['--disable-background-networking', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'] })
  const ctx = await browser.newContext()
  const page = await ctx.newPage()
  page.setDefaultTimeout(12000)
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  await page.goto(origin)
  await page.getByLabel('口令',{exact:true}).fill(TEST_PASSPHRASE)
  await page.getByRole('checkbox', { name: '记住此设备' }).check()
  await page.locator('form button[type=submit]').click()
  await page.getByTestId('home-view').waitFor()
  await page.waitForFunction(() => !!navigator.serviceWorker.controller)
  await page.waitForFunction(async () => !!await caches.match('/__offline__/vault'))
  const urls = await page.evaluate(async () => {
    const shell = (await caches.keys()).find(n => n.startsWith('shiguang-shell-'))
    return (await (await caches.open(shell)).keys()).map(req => req.url)
  })
  assert.ok(urls.some(u => u.includes('/assets/GalleryView-')))
  const cachedSoundNames = urls.filter(u=>u.endsWith('.mp3')).map(u=>u.split('/').at(-1).split('-')[0]).sort()
  assert.deepEqual(cachedSoundNames,['bamboo','draw','drop','hu','jade','kong','lanterns','mew','pong','riverside'])
  const tabIcon = await page.locator('link[rel="icon"]').getAttribute('href')
  assert.equal(tabIcon, '/icons/icon-192.png')
  assert.ok(urls.includes(origin + tabIcon))
  assert.ok(!urls.some(u => /vault|ticket/.test(u)))
  assert.equal(urls.filter(u => u.startsWith(origin + '/frame/')).length, frameFiles.size - 1)
  assert.ok(!urls.includes(origin + badPatch))
  serveStalePatch = false
  assert.ok(await page.evaluate(async path => {
    const response = await fetch(path)
    return response.ok && !!await caches.match(path)
  }, badPatch))
  console.log('Mismatched game patch rejected; correct retry cached without blocking installation')
  console.log('Installed static shell with lazy chunks; no vault or credentials in it')
  // Playwright can evaluate code in a service worker only on Chromium.
  if (!useWebkit) {
    const worker = ctx.serviceWorkers()[0]
    const notice = await worker.evaluate(async () => {
      let sent
      const original = self.registration.showNotification
      self.registration.showNotification = async (name, options) => { sent = { name, body: options.body } }
      const event = new Event('push')
      event.data = { text: () => 'sensitive test payload' }
      event.waitUntil = promise => { event.done = promise }
      self.dispatchEvent(event)
      await event.done
      self.registration.showNotification = original
      return sent
    })
    assert.deepEqual(notice, { name: '拾光', body: '有新的双人互动，打开拾光查看。' })
    console.log('Worker notification ignores payload; no notification sent')
  }
  const original = await readFile(join(dir,'index.html'),'utf8')
  await writeFile(join(dir,'index.html'), original.replace('<title>拾光</title>', '<title>拾光 NEW</title>'))
  await createWorker(dir)
  await page.evaluate(async () => { const reg = await navigator.serviceWorker.ready; await reg.update() })
  await page.waitForFunction(async () => !!(await navigator.serviceWorker.ready).waiting)
  await page.getByRole('button', {name:'陪伴设置'}).click()
  await page.getByText(/刷新到新版/).click()
  await page.waitForFunction(() => document.title === '拾光 NEW')
  await page.getByTestId('home-view').waitFor()
  console.log('Waiting worker and explicit update confirmed')
  offline = true
  await ctx.setOffline(true)
  await page.reload({waitUntil:'domcontentloaded'})
  await page.getByTestId('home-view').waitFor()
  const scenes=urls.filter(url=>url.includes('/assets/mj-scenes-') && url.endsWith('.webp'))
  const cast=urls.filter(url=>url.includes('/assets/mj-cast-') && url.endsWith('.webp'))
  assert.equal(scenes.length,1)
  assert.equal(cast.length,15)
  await page.evaluate(paths=>Promise.all(paths.map(async path=>{
    const img=new Image()
    img.src=path
    await img.decode()
    if(!img.naturalWidth || !img.naturalHeight) throw Error('Unusable mahjong image')
  })),[...scenes,...cast])
  console.log('Offline mahjong scenery atlas and all 15 cast portraits passed')
  const voice = urls.find(url => url.includes('/jade-') && url.endsWith('.mp3'))
  assert.ok(voice)
  const bytes = bundleFiles.get(new URL(voice).pathname)
  const ranges = await page.evaluate(async path => {
    const rows = []
    for (const range of ['bytes=37-65', 'bytes=-8', 'bytes=999999999-', 'bytes=0-']) {
      const res = await fetch(path, {headers:{Range:range}})
      const body = new Uint8Array(await res.arrayBuffer())
      rows.push([res.status, res.headers.get('content-range'), body.length, [...body.slice(0, 32)]])
    }
    return rows
  }, voice)
  const n = bytes.length
  assert.deepEqual(ranges, [
    [206, 'bytes 37-65/' + n, 29, [...bytes.subarray(37,66)]],
    [206, 'bytes ' + (n-8) + '-' + (n-1) + '/' + n, 8, [...bytes.subarray(-8)]],
    [416, 'bytes */' + n, 0, []],
    [206, 'bytes 0-' + (n-1) + '/' + n, n, [...bytes.subarray(0,32)]],
  ])
  console.log('Cold offline voice ranges match full audio and exact segment bytes')
  if (!useWebkit) {
    const position = await page.evaluate(path => new Promise((resolve, reject) => {
      const el = new Audio()
      const timeout = setTimeout(() => reject(Error('Offline voice seek timed out')), 5000)
      el.onloadedmetadata = () => { el.currentTime = 6 }
      el.onseeked = () => { clearTimeout(timeout); resolve(el.currentTime) }
      el.onerror = () => { clearTimeout(timeout); reject(Error('Offline voice decode failed')) }
      el.src = path
      el.load()
    }), voice)
    assert.ok(Math.abs(position - 6) < .1, 'Self-draw must not seek back to the pong slot')
    console.log('Chromium native offline audio reached the self-draw slot')
  }
  const press = name => page.getByRole('button',{name,exact:true}).click()
  assert.equal(await page.getByRole('button',{name:'云鲸旅店',exact:true}).count(),0)
  await press('双人麻将')
  await press('同机轮打')
  const cover = page.getByTestId('mj-cover')
  await cover.waitFor()
  assert.equal(await page.getByTestId('mj-hand').count(),0)
  await press('玩法与番型')
  await page.getByRole('dialog').getByText('一场打四局，最后比总分').waitFor()
  assert.equal(await page.locator('.mj-now').count(),0,'pass-and-play guide must not reveal the turn while covered')
  await press('关闭')
  await press('我是女生，看牌')
  await press('玩法与番型')
  await page.locator('.mj-now').getByText(/不想拆开好牌/).waitFor()
  await press('关闭')
  await press('原手不换')
  await cover.waitFor()
  await page.waitForFunction(()=>!!localStorage.getItem('shiguang.mahjong.local.v1'))
  await page.reload({waitUntil:'domcontentloaded'})
  await press('双人麻将')
  await page.getByRole('button',{name:/继续本机牌局/}).click()
  await cover.waitFor()
  await press('我是男生，看牌')
  await press('原手不换')
  await press('我是女生，看牌')
  await page.locator('[data-testid="mj-board"][data-phase="discard"]').waitFor()
  await press('返回麻将大厅')
  await press('离桌保留进度')
  await press('返回拾光')
  await page.getByTestId('home-view').waitFor()
  console.log('Cold offline mahjong, pass-and-play handoff privacy and encrypted local resume passed')
  await press('找不同')
  await press('练习静态题 →')
  await page.getByTestId('frame-round').waitFor()
  await page.locator('.df-card image').first().waitFor({state:'attached'})
  await page.evaluate(paths => Promise.all(paths.map(async path => {
    const img = new Image()
    img.src = path
    await img.decode()
    if (!img.naturalWidth || !img.naturalHeight) throw Error('Invalid offline image ' + path)
  })), [...frameFiles.keys()])
  await press('返回对局大厅')
  await press('返回大厅')
  await press('返回拾光')
  await page.getByTestId('home-view').waitFor()
  console.log('Cold offline photo practice and all 12 Frame images decoded')
  await page.getByRole('button',{name:'想你了',exact:true}).click()
  await page.getByTestId('unsynced-banner').waitFor()
  await page.reload({waitUntil:'domcontentloaded'})
  await page.getByTestId('unsynced-banner').waitFor()
  await page.getByTestId('home-view').locator('p').filter({hasText:'想你了'}).first().waitFor()
  await page.getByRole('button',{name:'锁上'}).click()
  await page.getByTestId('unlock-panel').waitFor()
  await page.reload({waitUntil:'domcontentloaded'})
  await page.getByTestId('unlock-panel').waitFor()
  assert.deepEqual(errors,[])
  console.log('Offline refresh, encrypted pending edit recovery and lock passed')
} finally {
  await browser?.close()
  server.closeAllConnections()
  server.close()
  await rm(dir,{recursive:true,force:true})
}
