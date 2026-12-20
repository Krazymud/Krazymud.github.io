// node --import tsx scripts/offline-app.mjs
// A temporary loopback origin is needed to exercise actual Service Worker installs,
// cache fallback after a cold start, and upgrades. Never serve dist/ or public/vault.
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { build } from 'vite'
import { createWorker } from './create-worker.mjs'
import { makeTestVault, TEST_PASSPHRASE } from '../src/vault/testVault.ts'

const dir = await mkdtemp(join(tmpdir(), 'sg-offline-'))
const vault = await makeTestVault()
const bundleFiles = new Map()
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
  if (bundleFiles.has(path)) return end(200, bundleFiles.get(path), path.endsWith('.css') ? 'text/css' : 'application/javascript')
  if (['/', '/index.html', '/sw.js'].includes(path)) {
    return end(200, await readFile(join(dir, path === '/' ? 'index.html' : path.slice(1))), path === '/sw.js' ? 'application/javascript' : 'text/html')
  }
  if (/^\/(?:manifest\.webmanifest|favicon\.svg|icons\/[\w-]+\.png|(?:darkroom\/)?fonts\/[\w-]+\.woff2)$/.test(path)) {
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
  await createWorker(dir)
  browser = await chromium.launch({ ...(existsSync(chromium.executablePath()) ? {} : { channel: 'chrome' }),
    args: ['--disable-background-networking', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'] })
  const ctx = await browser.newContext()
  const page = await ctx.newPage()
  page.setDefaultTimeout(12000)
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  await page.goto(origin)
  await page.getByLabel('口令',{exact:true}).fill(TEST_PASSPHRASE)
  await page.locator('form button[type=submit]').click()
  await page.getByTestId('home-view').waitFor()
  await page.waitForFunction(() => !!navigator.serviceWorker.controller)
  await page.waitForFunction(async () => !!await caches.match('/__offline__/vault'))
  const urls = await page.evaluate(async () => {
    const shell = (await caches.keys()).find(n => n.startsWith('shiguang-shell-'))
    return (await (await caches.open(shell)).keys()).map(req => req.url)
  })
  assert.ok(urls.some(u => u.includes('/assets/GalleryView-')))
  const tabIcon = await page.locator('link[rel="icon"]').getAttribute('href')
  assert.equal(tabIcon, '/icons/icon-192.png')
  assert.ok(urls.includes(origin + tabIcon))
  assert.ok(!urls.includes(origin + '/favicon.svg'))
  assert.ok(!urls.some(u => /vault|ticket/.test(u)))
  console.log('Installed static shell with lazy chunks; no vault or credentials in it')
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
