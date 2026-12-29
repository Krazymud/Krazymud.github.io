// npm run build && node --import tsx scripts/mahjong-isolation-check.mjs [--webkit]
// Browser network is fully intercepted. Only a loopback test table and a
// synthetic encrypted vault are used. Never serve dist/vault or production data.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { existsSync, readFileSync } from 'node:fs'
import { chromium, webkit } from 'playwright'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { QRCodeSVG } from 'qrcode.react'
import { createTableServer } from '../mahjong-server/main.ts'
import { makeTestVault, TEST_PASSPHRASE } from '../src/vault/testVault.ts'
import { tableOrigin } from '../shared/mahjong-links.ts'
import { verifyPackage } from './verify-site-package.ts'

const main = 'https://erinamae.site'
const root = 'https://mj.erinamae.site'
assert.equal(tableOrigin, root)
for (const kind of ['site', 'table']) await verifyPackage(kind)
const vault = await makeTestVault()
const landing = readFileSync('dist/site/mahjong/index.html')
const shell = readFileSync('dist/site/index.html')
const engine = process.argv.includes('--webkit') ? webkit : chromium
const browser = await engine.launch(
  engine === chromium && !existsSync(chromium.executablePath()) ? { channel: 'chrome' } : {},
)
process.env.MAHJONG_ORIGINS = root
const server = createTableServer()
server.listen(0, '127.0.0.1')
await once(server, 'listening')
const loopback = 'http://127.0.0.1:' + server.address().port
const errors = []
let mainEntries = 0
let vaultRequests = 0
const checkBox = (p) => p.getByRole('checkbox', { name: '记住此设备' })
const locked = async (p) => {
  await p.getByTestId('unlock-panel').waitFor()
  assert.equal(await p.getByTestId('darkroom-ready').count(), 0)
  assert.equal(await checkBox(p).isChecked(), false)
}
const home = (p) => p.getByTestId('home-view').waitFor()
// Only test key presence in the synthetic profile, never read the stored value.
async function credentials(page) {
  return page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const db = indexedDB.open('midnight-garage')
        db.onerror = () => reject(db.error)
        db.onsuccess = () => {
          const tx = db.result.transaction(['vault', 'vault-web'])
          const key = tx.objectStore('vault').getKey('remembered-key-v2')
          const legacy = tx.objectStore('vault').getKey('dek')
          const gate = tx.objectStore('vault-web').getKey('token')
          tx.oncomplete = () => resolve({ key: !!key.result, legacy: !!legacy.result, gate: !!gate.result })
          tx.onabort = () => reject(tx.error)
          db.result.close()
        }
      }),
  )
}
const empty = { key: false, legacy: false, gate: false }

async function login(page, remember) {
  await locked(page)
  await page.getByLabel('口令', { exact: true }).fill(TEST_PASSPHRASE)
  if (remember) await checkBox(page).check()
  await page.locator('form button[type=submit]').click()
  await home(page)
}
async function context(noChannel = false) {
  const ctx = await browser.newContext({
    locale: 'zh-CN',
    serviceWorkers: 'block',
    hasTouch: true,
    viewport: { width: 390, height: 844 },
    reducedMotion: 'reduce',
  })
  ctx.setDefaultTimeout(12000)
  ctx.on('page', (p) => p.on('pageerror', (error) => errors.push(error.name)))
  if (noChannel)
    await ctx.addInitScript(() => {
      Object.defineProperty(window, 'BroadcastChannel', { value: undefined })
    })
  await ctx.route('**/*', async (route) => {
    const req = route.request()
    const url = new URL(req.url())
    if (['data:', 'blob:'].includes(url.protocol)) return route.continue()
    const path = url.pathname
    const serve = (body, type) => route.fulfill({ body, contentType: type })
    if (url.origin === root) {
      if (path === '/mahjong/api') {
        const headers = await req.allHeaders()
        if (headers.authorization || headers.cookie) errors.push('Unexpected ambient credentials')
        if (req.method() !== 'POST' || headers.origin !== root) {
          errors.push('Unexpected API request')
          return route.abort()
        }
        const response = await fetch(loopback + path, {
          method: 'POST',
          headers: { origin: root, 'content-type': 'application/json' },
          body: req.postDataBuffer(),
        })
        return route.fulfill({
          status: response.status,
          body: Buffer.from(await response.arrayBuffer()),
          contentType: 'application/json',
        })
      }
      if (
        ['/', '/mahjong', '/mahjong/', '/mahjong/index.html'].includes(path) ||
        /^\/mahjong\/assets\/[\w.-]+$/.test(path)
      ) {
        const response = await fetch(loopback + (path === '/' ? '/mahjong' : path))
        return route.fulfill({
          status: response.status,
          body: Buffer.from(await response.arrayBuffer()),
          contentType: response.headers.get('content-type') ?? 'text/plain',
        })
      }
    }
    if (url.origin === main) {
      if (['/mahjong', '/mahjong/', '/mahjong/index.html'].includes(path))
        return serve(landing, 'text/html; charset=utf-8')
      if (path === '/mahjong/old-bookmark') return serve(shell, 'text/html; charset=utf-8')
      if (['/', '/index.html'].includes(path)) {
        mainEntries++
        return serve(shell, 'text/html; charset=utf-8')
      }
      if (path.startsWith('/vault/')) vaultRequests++
      if (path === '/vault/web.json') return route.fulfill({ status: 404 })
      if (path === '/manifest.webmanifest')
        return serve(readFileSync('dist/site/manifest.webmanifest'), 'application/manifest+json')
      if (path === '/audio/unseal.mp3') return route.fulfill({ status: 204 })
      if (path === '/vault/vault.json') {
        return route.fulfill({ json: vault.file })
      }
      if (/^\/vault\/blobs\/[\w.-]+$/.test(path)) {
        const value = await vault.fetchBytes(path.slice(7))
        return value ? serve(Buffer.from(value), 'application/octet-stream') : route.fulfill({ status: 404 })
      }
      if (/^\/(?:assets|fonts|icons)\/[\w.-]+$/.test(path) && existsSync('dist/site' + path)) {
        return serve(
          readFileSync('dist/site' + path),
          path.endsWith('.js')
            ? 'text/javascript'
            : path.endsWith('.css')
              ? 'text/css'
              : path.endsWith('.woff2')
                ? 'font/woff2'
                : 'application/octet-stream',
        )
      }
    }
    errors.push(
      'Unexpected network request ' +
        (url.origin === main ? 'site' : url.origin === root ? 'table' : 'other') +
        ' ' +
        path.split('/').slice(0, 3).join('/').slice(0, 84),
    )
    return route.abort()
  })
  return ctx
}

try {
  const owner = await context()
  // Deliberately seed a harmless cookie in the temporary profile. Room
  // requests must omit ambient credentials even on the same origin.
  await owner.addCookies([{ name: 'test-preference', value: 'local-only', url: root }])
  const a = await owner.newPage()
  // These stubs only record what the page would share. No system clipboard,
  // real recipient or sharing UI is involved.
  await a.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: async (text) => {
          window.copied = text
        },
      },
    })
    Object.defineProperty(navigator, 'share', {
      value: async (data) => {
        window.shared = data.url
      },
    })
  })
  await a.goto(root + '/')
  await a.locator('form.panel').waitFor()
  const startupAudio = []
  const onMedia = req => {
    if (new URL(req.url()).pathname.endsWith('.mp3')) startupAudio.push(req.resourceType())
  }
  a.on('request', onMedia)
  const nickname = a.getByLabel('昵称', { exact: true })
  await nickname.click()
  await nickname.press('a')
  await nickname.press('Backspace')
  await nickname.blur()
  assert.deepEqual(startupAudio, [], 'typing a nickname should not fetch audio')
  a.off('request', onMedia)
  await a.locator('button[type=submit]').click()
  const code = (await a.locator('.invite strong').innerText()).trim()
  assert.match(code, /^\d{6}$/)
  await a.getByRole('button', { name: '复制邀请', exact: true }).click()
  await a.getByRole('button', { name: '分享邀请', exact: true }).click()
  const expectedLink = root + '/?room=' + code
  assert.ok(await a.evaluate((expected) => window.copied === expected && window.shared === expected, expectedLink))
  await a.getByLabel('房间与邀请').click()
  await a.locator('.room-code svg').waitFor()
  const reference = renderToStaticMarkup(
    createElement(QRCodeSVG, { value: expectedLink, level: 'M', marginSize: 3, size: 148 }),
  )
  const qrMatches = await a.locator('.room-code svg').evaluate((svg, expected) => {
    const ref = new DOMParser().parseFromString(expected, 'image/svg+xml')
    const paths = (el) => Array.from(el.querySelectorAll('path'), (path) => path.getAttribute('d')).join(' ')
    return paths(svg).length > 0 && paths(svg) === paths(ref)
  }, reference)
  assert.ok(qrMatches, 'QR code must use the same isolated invitation as copy and share')
  await a.getByLabel('关闭', { exact: true }).click()
  console.log('Copy, system share and QR content match the dedicated URL with only a room number')
  const visitor = await context()
  const guest = await visitor.newPage()
  await guest.goto(main + '/mahjong?room=' + code + '&extra=discard#ignored', { waitUntil: 'commit' })
  await guest.waitForURL(root + '/?room=' + code)
  assert.equal(await guest.getByLabel('六位房间号').inputValue(), code)
  await guest.locator('button[type=submit]').click()
  await guest.locator('.seating').waitFor()
  await guest.reload()
  await guest.locator('.seating').waitFor()
  assert.equal(mainEntries, 0)
  assert.equal(vaultRequests, 0)
  await guest.goto(main + '/')
  await locked(guest)
  console.log('Invite, join and re-entry passed without loading the private app or vault')
  await visitor.close()

  const p = await owner.newPage()
  for (const [path, expected] of [
    ['/mahjong/', '/'],
    ['/mahjong/index.html?room=000123&redirect=https%3A%2F%2Fexample.invalid#x', '/?room=000123'],
    ['/mahjong?room=00123', '/'],
    ['/mahjong?room=000001&room=000002', '/'],
    ['/mahjong?room=abcdef', '/'],
  ]) {
    await p.goto(main + path, { waitUntil: 'commit' })
    await p.waitForURL(root + expected)
    assert.equal(await p.evaluate(() => document.referrer), '')
  }
  await p.goto(main + '/')
  await login(p, false)
  assert.deepEqual(await credentials(p), empty)
  const other = await owner.newPage()
  await other.goto(main + '/')
  await locked(other)
  await p.reload()
  await locked(p)
  console.log('Legacy URLs, fixed destination and default session-only access passed')
  await login(p, true)
  assert.deepEqual(await credentials(p), { key: true, legacy: false, gate: true })
  const fallbackTab = await owner.newPage()
  // Another already-open main tab may still be syncing its own test data.
  // Attribute requests to the document being navigated.
  const bookmarkRequests = []
  fallbackTab.on('request', (req) => {
    const path = new URL(req.url()).pathname
    if (path.startsWith('/vault/')) bookmarkRequests.push(req.resourceType())
  })
  await fallbackTab.goto(main + '/mahjong/old-bookmark?room=123456#discard', { waitUntil: 'commit' })
  await fallbackTab.waitForURL(root + '/?room=123456')
  await fallbackTab.locator('form.panel,.seating').first().waitFor()
  assert.equal(await fallbackTab.evaluate(() => document.referrer), '')
  assert.deepEqual(bookmarkRequests, [], 'a table bookmark should not start an auto-unlock')
  await fallbackTab.close()
  await p.reload()
  await home(p)
  await other.reload()
  await home(other)
  await other.getByRole('button', { name: '相册', exact: true }).last().click()
  await other.getByTestId('gallery-view').waitFor()
  // A non-sensitive marker is sufficient to check storage separation.
  await p.evaluate(() => localStorage.setItem('isolation-probe', 'main'))
  assert.equal(await a.evaluate(() => localStorage.getItem('isolation-probe')), null)
  await p.getByRole('button', { name: '锁上', exact: true }).click()
  await Promise.all([locked(p), locked(other)])
  assert.deepEqual(await credentials(p), empty)
  await other.reload()
  await locked(other)
  await a.reload()
  await a.locator('.seating').waitFor()
  await owner.close()
  console.log('Explicit opt-in, independent storage, cross-tab lock and continued game passed')
  const fallback = await context(true)
  const x = await fallback.newPage()
  await x.goto(main + '/')
  await login(x, true)
  const y = await fallback.newPage()
  await y.goto(main + '/')
  await home(y)
  await y.getByRole('button', { name: '锁上', exact: true }).click()
  await Promise.all([locked(x), locked(y)])
  await fallback.close()
  assert.deepEqual([...new Set(errors)], [])
  console.log(engine.name(), 'storage-event fallback passed')
} finally {
  await browser.close()
  // A seat can have a long poll pending when the browser closes.
  // Let the in-memory room service finish it before stopping the transport.
  const closed = once(server, 'close')
  server.close()
  await closed
}
