// node --import tsx scripts/mobile-layout.mjs [--webkit]
// jsdom 没有实际布局，使用触控浏览器检查目标是否越界或被遮挡。
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { chromium, webkit } from 'playwright'
import sharp from 'sharp'
import { build } from 'vite'
import { encryptBytes } from '../src/vault/crypto.ts'
import { GARAGE_DB } from '../src/vault/db.ts'
import { makeTestVault, TEST_PASSPHRASE } from '../src/vault/testVault.ts'

const origin = 'https://layout.test'
const vault = await makeTestVault()
const jpeg = await sharp({ create: { width: 120, height: 90, channels: 3, background: '#af7054' } }).jpeg().toBuffer()
const image = Buffer.from(await encryptBytes(vault.dek, jpeg))

// 仅使用内存构建、本地字体和合成加密数据，未匹配的请求不访问外网。
const bundle = await build({
  envFile: false,
  publicDir: false,
  logLevel: 'error',
  define: { 'import.meta.env.VITE_STS_ISSUER_URL': JSON.stringify(origin + '/ticket') },
  build: { write: false },
})
const assets = new Map([bundle].flat().flatMap(chunk => chunk.output.map(asset =>
  ['/' + asset.fileName, Buffer.from(asset.code ?? asset.source)],
)))

async function serve(route) {
  const request = route.request()
  const url = new URL(request.url())
  if (url.origin !== origin) return route.abort()
  if (url.pathname === '/ticket') return route.fulfill({ status: 503, json: { error: 'offline' } })
  if (request.method() !== 'GET') return route.abort()
  const path = url.pathname === '/' ? '/index.html' : url.pathname
  if (path === '/vault/vault.json') return route.fulfill({ json: vault.file })
  if (/^\/vault\/blobs\/(thumb|full)-/.test(path)) {
    return route.fulfill({ body: image, contentType: 'application/octet-stream' })
  }
  if (path.startsWith('/vault/blobs/')) {
    const body = await vault.fetchBytes(path.slice('/vault/'.length))
    if (body) return route.fulfill({ body: Buffer.from(body), contentType: 'application/octet-stream' })
  }
  if (/^\/(?:darkroom\/)?fonts\/[\w-]+\.woff2$/.test(path)) return route.fulfill({ path: 'public' + path })
  if (!assets.has(path)) return route.fulfill({ status: 404 })
  const contentType = path.endsWith('.webp') ? 'image/webp' : path.endsWith('.js') ? 'text/javascript' : path.endsWith('.css') ? 'text/css' : 'text/html'
  return route.fulfill({ body: assets.get(path), contentType })
}

async function assertReachable(button, label) {
  const info = await button.evaluate(el => {
    const rect = el.getBoundingClientRect()
    const doc = document.documentElement
    const center = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2)
    return {
      viewport: doc.clientWidth, page: doc.scrollWidth, left: rect.left, right: rect.right,
      hit: el.contains(center),
    }
  })
  assert.equal(info.page, info.viewport, label + ' horizontal overflow')
  assert.ok(info.left >= 0 && info.right <= info.viewport && info.hit,
    label + ' cropped or obscured: ' + JSON.stringify(info))
}

// Only inspect the shape of the record. Never include the stored value in test output.
async function gateState(page) {
  return page.evaluate(name => new Promise((resolve, reject) => {
    const open = indexedDB.open(name)
    open.onerror = () => reject(open.error)
    open.onsuccess = () => {
      const db = open.result
      const request = db.transaction('vault-web').objectStore('vault-web').get('token')
      request.onsuccess = () => resolve(request.result == null ? 'absent'
        : typeof request.result?.sealedGate === 'string' ? 'sealed' : 'unexpected')
      request.onerror = () => reject(request.error)
      db.close()
    }
  }), GARAGE_DB)
}

const useWebkit = process.argv.includes('--webkit')
const browser = useWebkit ? await webkit.launch()
  : await chromium.launch(existsSync(chromium.executablePath()) ? {} : { channel: 'chrome' })
try {
  for (const width of [320, 360, 390, 430, 768]) {
    const page = await browser.newPage({ viewport: { width, height: 800 }, hasTouch: true, isMobile: true, serviceWorkers: 'block' })
    const errors = []
    const fonts = new Set()
    page.on('pageerror', error => errors.push(error.message))
    page.on('request', r => {
      if (r.resourceType() === 'font') fonts.add(new URL(r.url()).pathname)
    })
    page.setDefaultTimeout(10000)
    // WebKit also routes blob: URLs through a wildcard handler. They belong
    // to the local document and must be decoded by the browser itself.
    await page.route(/^https?:\/\//, serve)
    const button = name => page.getByRole('button', { name, exact: true })
    await page.goto(origin)
    await page.getByTestId('unlock-panel').waitFor()
    await page.evaluate(async () => { await document.fonts.ready })
    assert.ok(fonts.has('/fonts/shiguang-cover.woff2'), 'lock screen font missing')
    assert.ok(!fonts.has('/fonts/lxgw-wenkai-regular.woff2'), 'lock screen fetched the full font')
    await page.getByLabel('口令', { exact: true }).fill(TEST_PASSPHRASE)
    await page.getByRole('checkbox', { name: '记住此设备' }).check()
    await page.locator('form button[type="submit"]').tap()
    for (const phase of ['unlock', 'reload']) {
      if (phase === 'reload') await page.reload()
      const label = width + 'px ' + phase
      const app = page.getByTestId('shiguang-app')
      await app.waitFor()
      await app.evaluate(async el => {
        const animations = el.getAnimations({ subtree: true }).filter(a => a.animationName === 'sg-unseal-bloom')
        await Promise.all([document.fonts.ready, ...animations.map(a => a.finished)])
      })
      await assertReachable(button('锁上'), label + ' lock')
      assert.equal(await gateState(page), 'sealed', label + ' gate storage')
      assert.ok(fonts.has('/fonts/lxgw-wenkai-regular.woff2'), label + ' reading font missing')
      await page.getByTestId('home-view').waitFor()
      const nav = page.getByRole('navigation', { name: width >= 768 ? '主导航' : '移动端主导航', exact: true })
      for (const name of ['今天', '相册', '留言', '清单', '问答']) {
        await assertReachable(nav.getByRole('button', { name, exact: true }), label + ' ' + name)
      }
      if (phase === 'unlock') {
        await button('像素小屋').tap()
        await page.getByTestId('pixel-room-stage').waitFor()
        await button('关闭小窝').tap({ trial: true })
        await assertReachable(button('关闭小窝'), label + ' room close')
        await page.getByRole('region', { name: '一起养猫' }).waitFor()
        await button('关闭小窝').tap()
        await button('陪伴设置').tap()
        await page.getByRole('switch', { name: '共享在线状态' }).waitFor()
        await button('关闭').tap()
        await button('消息中心').tap()
        const panel = page.getByRole('dialog', { name: '两个人的消息与收藏' })
        await panel.getByRole('button', { name: '搜索', exact: true }).tap()
        await panel.getByLabel('搜索回忆').fill('海边')
        await panel.getByText('第一次去海边', { exact: true }).first().waitFor()
        await assertReachable(panel.getByRole('button', { name: '关闭' }), label + ' search close')
        await panel.getByRole('button', { name: '关闭' }).tap()
        await button('回忆动画').tap()
        await page.getByTestId('private-film').waitFor()
        await button('暂停').tap()
        await page.getByLabel('影片进度').fill('4.5')
        await button('继续放映').tap()
        await button('暂停').tap()
        await page.getByText(/调整选集与寄语/).tap()
        if (width === 390) {
          await page.getByLabel('每幕时长').selectOption('2')
          await button('清空选择').tap()
          await page.getByText(/请在本期选集里/).waitFor()
          await button('自动精选').tap()
          await page.getByTestId('private-film').waitFor()
          assert.equal(await page.getByLabel('每幕时长').inputValue(), '2')
          await button('开始放映').waitFor()
          assert.ok(await button('下载 PDF').isVisible(), 'restoring the selection closed the editor')
          const [download] = await Promise.all([page.waitForEvent('download'), button('下载 PDF').tap()])
          const pdf = readFileSync(await download.path()).toString('latin1')
          assert.ok(pdf.startsWith('%PDF-') && pdf.endsWith('%%EOF\n'))
          const xref = Number(pdf.match(/startxref\n(\d+)\n/)?.[1])
          assert.equal(pdf.slice(xref, xref + 4), 'xref')
        }
        await nav.getByRole('button', { name: '今天', exact: true }).tap()
        await button('加入合拍').tap()
        await button('从相册选').tap()
        await page.getByRole('region', { name: '双人明信片' }).getByRole('button', { name: '第一次去海边' }).tap()
        await page.getByLabel('合拍配文').fill('测试配文')
        await button('取消').tap()
        await button('共同时间轴').tap()
        await page.getByTestId('timeline-view').waitFor()
        await assertReachable(button('返回今天'), label + ' timeline return')
        await button('返回今天').tap()
        await nav.getByRole('button', { name: '清单', exact: true }).tap()
        await button('安排约会：去冰岛看极光').tap()
        await assertReachable(button('保存约会'), label + ' date editor')
        await button('返回').tap()
      }
      await nav.getByRole('button', { name: '相册', exact: true }).tap()
      await page.getByTestId('gallery-view').waitFor()
      await assertReachable(button('锁上'), label + ' gallery lock')
      const photo = page.getByTestId('gallery-view').locator('img').first()
      await photo.evaluate(img => img.decode())
      await photo.tap()
      const close = button('关闭大图')
      await close.waitFor()
      await page.evaluate(() => document.activeViewTransition?.finished)
      await close.tap({ trial: true })
      await assertReachable(close, label + ' close')
      if (phase === 'unlock') {
        await page.getByRole('button', { name: /照片回应/ }).tap()
        await assertReachable(button('关闭回应'), label + ' replies')
        await button('关闭回应').tap()
      }
      await close.tap()
      await page.getByTestId('photo-lightbox').waitFor({ state: 'hidden' })
    }
    // 长曲名与四字状态同时出现时，检查切换导航布局的临界宽度。
    await button('锁上').tap()
    await page.route(origin + '/ticket', route => route.fulfill({ status: 401, json: { error: 'gate' } }))
    await page.getByLabel('口令', { exact: true }).fill(TEST_PASSPHRASE)
    await page.locator('form button[type="submit"]').tap()
    await button('云端同步与刷新').filter({ hasText: '校验异常' }).waitFor()
    await button('下一首钢琴曲').tap()
    const mixer = await button('环境音混音台').boundingBox()
    const theme = await button('切换暮夜模式').boundingBox()
    assert.ok(mixer.x + mixer.width <= theme.x, width + 'px mixer overlaps theme')
    await assertReachable(button('锁上'), width + 'px long track')
    await button('锁上').tap()
    await page.getByLabel('口令', { exact: true }).waitFor()
    await page.reload()
    await page.getByTestId('unlock-panel').waitFor()
    assert.equal(await gateState(page), 'absent', width + 'px remembered gate after lock')
    assert.deepEqual(errors, [])
    await page.close()
    console.log(browser.browserType().name(), width + 'px companion, inbox, search, room, film, gallery, reload and lock passed')
  }
} finally {
  await browser.close()
}
