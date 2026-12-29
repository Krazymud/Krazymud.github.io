// Exercise the actual vhost rules in a temporary loopback-only Caddy instance.
// Requires local Caddy and OpenSSL. No DNS, ACME, system certificate or external API.
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { once } from 'node:events'
import { existsSync } from 'node:fs'
import { mkdtemp, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { request } from 'node:https'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { createHandler } from '../mahjong-server/http.ts'
import { chooseDealer, humanTurn } from './lib/mahjong-draw.mjs'

const caddy = process.env.CADDY_BIN || 'caddy'
const openssl = process.env.OPENSSL_BIN || 'openssl'
const host = 'mj.erinamae.site'
const oldApi = 'mj-api.erinamae.site'
const site = 'https://erinamae.site'
const dir = await mkdtemp(join(tmpdir(), 'mahjong-vhost-'))
const normalized = (p) => p.replaceAll('\\', '/')
const tlsKey = join(dir, 'temporary.key')
const cert = join(dir, 'temporary.pem')
const env = { ...process.env, HOME: dir, APPDATA: dir, LOCALAPPDATA: dir, XDG_CONFIG_HOME: dir, XDG_DATA_HOME: dir }
const original = await readFile('mahjong-server/deploy/Caddyfile', 'utf8')
const backend = createHandler()
const upstream = []
const server = createServer((req, res) => {
  upstream.push({ cookie: !!req.headers.cookie, auth: !!req.headers.authorization })
  return backend(req, res)
})
let proxy
try {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const reserve = createServer()
  reserve.listen(0, '127.0.0.1')
  await once(reserve, 'listening')
  const port = reserve.address().port
  reserve.close()
  await once(reserve, 'close')
  execFileSync(
    openssl,
    [
      'req',
      '-x509',
      '-newkey',
      'rsa:2048',
      '-nodes',
      '-keyout',
      tlsKey,
      '-out',
      cert,
      '-days',
      '1',
      '-subj',
      '/CN=localhost',
      '-addext',
      'subjectAltName=DNS:' + host + ',DNS:' + oldApi,
    ],
    { windowsHide: true, stdio: 'pipe' },
  )
  const ca = await readFile(cert)
  const config = original
    .replace(
      'admin off',
      'admin off\n\tauto_https off\n\tskip_install_trust\n\tdefault_bind 127.0.0.1\n\tpersist_config off',
    )
    .replace(
      /^(mj(?:-api)?\.erinamae\.site) \{/gm,
      (_, name) =>
        'https://' + name + ':' + port + ' {\n\ttls "' + normalized(cert) + '" "' + normalized(tlsKey) + '"',
    )
    .replaceAll('127.0.0.1:8787', '127.0.0.1:' + server.address().port)
    .replace('/opt/mahjong/web/current', '"' + normalized(resolve('dist/mahjong')) + '"')
  assert.equal(config.split('https://' + host + ':' + port + ' {').length, 2)
  assert.equal(config.split('https://' + oldApi + ':' + port + ' {').length, 2)
  const file = join(dir, 'Caddyfile')
  await writeFile(file, config)
  execFileSync(caddy, ['adapt', '--config', resolve('mahjong-server/deploy/Caddyfile'), '--adapter', 'caddyfile'], {
    env,
    windowsHide: true,
    stdio: 'pipe',
  })
  proxy = spawn(caddy, ['run', '--config', file, '--adapter', 'caddyfile'], {
    cwd: dir,
    env,
    windowsHide: true,
    stdio: ['ignore', 'ignore', 'pipe'],
  })
  let diagnostics = ''
  proxy.stderr.on('data', (d) => {
    diagnostics += String(d).slice(0, 750)
  })
  function send(path, method = 'GET', origin, serverName = host, body = '', range) {
    return new Promise((resolveRequest, reject) => {
      const headers = { host: serverName }
      if (origin) headers.Origin = origin
      if (range) headers.Range = range
      if (method === 'POST')
        Object.assign(headers, {
          'Content-Type': 'application/json',
          Cookie: 'demo=synthetic',
          Authorization: 'Test synthetic',
        })
      const req = request(
        { host: '127.0.0.1', servername: serverName, ca, port, method, path, headers, agent: false, timeout: 6500 },
        (res) => {
          const chunks = []
          res.on('data', (chunk) => chunks.push(chunk))
          res.on('end', () =>
            resolveRequest({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }),
          )
        },
      )
      req.on('error', reject)
      req.on('timeout', () => req.destroy(Error('test timeout')))
      req.end(body)
    })
  }
  let index
  for (let i = 0; i < 55 && !index; i++) {
    if (proxy.exitCode !== null) throw Error('Test Caddy stopped: ' + diagnostics.slice(-650))
    try {
      index = await send('/')
    } catch (e) {
      if (e.code !== 'ECONNREFUSED') throw e
      await delay(100)
    }
  }
  assert.equal(index?.status, 200)
  assert.equal(index.body.toString(), await readFile('dist/mahjong/index.html', 'utf8'))
  assert.equal(index.headers['referrer-policy'], 'no-referrer')
  assert.equal(index.headers['cross-origin-opener-policy'], 'same-origin')
  assert.match(index.headers['content-security-policy'], /frame-ancestors 'none'/)
  for (const path of ['/mahjong', '/mahjong/', '/mahjong/index.html?room=000123']) {
    const r = await send(path)
    assert.equal(r.status, 200, path)
    assert.ok(r.body.equals(index.body))
  }
  // Exercise lazy geometry chunks, scene textures, workers and audio, not just
  // the entry. Voice reels also need byte-range seeking through the real proxy.
  const assets = await readdir('dist/mahjong/assets')
  let audio = 0
  for (const name of assets) {
    const local = await readFile(join('dist/mahjong/assets', name))
    const path = '/mahjong/assets/' + name
    const asset = await send(path)
    assert.equal(asset.status, 200, name)
    assert.ok(asset.body.equals(local), name)
    assert.match(asset.headers['cache-control'], /immutable/)
    if (name.endsWith('.js')) assert.match(asset.headers['content-type'], /javascript/)
    if (name.endsWith('.mp3')) {
      const part = await send(path, 'GET', undefined, host, '', 'bytes=32-63')
      assert.equal(part.status, 206)
      assert.equal(part.headers['content-range'], 'bytes 32-63/' + local.length)
      assert.ok(part.body.equals(local.subarray(32, 64)))
      assert.match(part.headers['content-type'], /^audio\/(mpeg|mp3)/)
      audio++
    }
  }
  assert.ok(assets.some((name) => name.startsWith('geometry-')) && audio > 0)
  console.log('Caddy assets verified', assets.length, 'audio ranges', audio)
  for (const path of ['/vault/vault.json', '/sw.js', '/assets/main.js', '/mahjong/api', '/unknown']) {
    assert.equal((await send(path)).status, 404, path)
  }
  for (const source of [undefined, site, 'https://example.invalid']) {
    assert.equal((await send('/mahjong/api', 'OPTIONS', source)).status, 404)
  }
  assert.equal(upstream.length, 0)
  const preflight = await send('/mahjong/api', 'OPTIONS', 'https://' + host)
  assert.equal(preflight.status, 204)
  const room = await send(
    '/mahjong/api',
    'POST',
    'https://' + host,
    host,
    JSON.stringify({ op: 'create', name: '检查', mode: 'classic' }),
  )
  assert.equal(room.status, 200)
  assert.match(JSON.parse(room.body).session.code, /^\d{6}$/)
  assert.equal(
    upstream.some((row) => row.cookie || row.auth),
    false,
  )
  assert.equal((await send('/mahjong/api', 'OPTIONS', site, oldApi)).status, 204)
  assert.equal((await send('/', 'GET', undefined, oldApi)).status, 404)
  console.log(
    'Local TLS, both virtual hosts, all table paths, isolated assets, allowed origins and a synthetic room passed',
  )
  if (process.argv.includes('--browser')) {
    const { chromium, webkit } = await import('playwright')
    const engine = process.argv.includes('--webkit') ? webkit : chromium
    const browser = await engine.launch(
      engine === chromium && !existsSync(chromium.executablePath()) ? { channel: 'chrome' } : {},
    )
    const issues = []
    try {
      const page = await browser.newPage({ serviceWorkers: 'block', viewport: { width: 1024, height: 720 } })
      page.setDefaultTimeout(14000)
      page.on('pageerror', (err) => issues.push(err.name))
      await page.addInitScript(() => {
        window.blocked = []
        document.addEventListener('securitypolicyviolation', (event) =>
          window.blocked.push(event.violatedDirective),
        )
      })
      await page.route('**/*', async (route) => {
        const req = route.request()
        const url = new URL(req.url())
        if (url.origin !== 'https://' + host) {
          issues.push('foreign request')
          return route.abort()
        }
        const response = await send(
          url.pathname + url.search,
          req.method(),
          req.headers().origin,
          host,
          req.postDataBuffer() ?? '',
          req.headers().range,
        )
        const headers = Object.fromEntries(
          Object.entries(response.headers).filter(
            ([k]) => !['connection', 'transfer-encoding', 'content-length'].includes(k),
          ),
        )
        await route.fulfill({ status: response.status, body: response.body, headers })
      })
      await page.goto('https://' + host + '/')
      await page.locator('form.panel button[type=submit]').click()
      await page.locator('.invite strong').waitFor()
      await page.getByText('开始对局', { exact: true }).click()
      await chooseDealer(page)
      await humanTurn(page)
      const visible = await page.locator('.table').evaluate((el) => {
        if (el.hasAttribute('data-rendered')) return !!el.querySelector('canvas.physical-table')
        return getComputedStyle(el.querySelector('.hand-tile > .piece')).opacity === '1'
      })
      assert.ok(visible, 'Missing hand after the dealer roll')
      await page.getByText('提示', { exact: true }).click()
      await page.getByText('出牌', { exact: true }).click()
      if (await page.getByText('再按一次放弃胡牌').count()) await page.locator('.discard').click()
      await page.locator('.river .piece').first().waitFor()
      assert.deepEqual(await page.evaluate(() => window.blocked), [])
      await page.goto('about:blank')
      await page.unrouteAll({ behavior: 'wait' })
      assert.deepEqual(issues, [])
      console.log(engine.name(), 'gameplay with real Caddy response headers and loopback TLS passed')
    } finally {
      await browser.close()
    }
  }
} finally {
  if (proxy && proxy.exitCode === null) {
    const stopped = once(proxy, 'exit')
    proxy.kill()
    await stopped
  }
  server.closeAllConnections()
  server.close()
  const target = await realpath(dir)
  if (dirname(target) !== (await realpath(tmpdir())) || !/^mahjong-vhost-[\w-]+$/.test(basename(target))) {
    throw Error('Unexpected temporary folder')
  }
  await rm(target, { recursive: true, force: true })
}
