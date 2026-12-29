// npm run build:mahjong && node scripts/mahjong-four-check.mjs [--webkit]
// Only --published contacts the deployed site, with fresh synthetic seats.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { existsSync } from 'node:fs'
import { chromium, webkit } from 'playwright'
import { chooseDealer, checkOpeningSeat, checkSuccession } from './lib/mahjong-draw.mjs'
import { createTableServer } from '../mahjong-server/main.ts'

const published = process.argv.includes('--published')
const server = published ? null : createTableServer()
if (server) {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
}
const base = published ? 'https://erinamae.site' : 'http://127.0.0.1:' + server.address().port
const api = (published ? 'https://mj-api.erinamae.site' : base) + '/mahjong/api'
const seats = new Set()
const useWebKit = process.argv.includes('--webkit')
const errors = []
let browser
async function player(width, height, path) {
  const page = await browser.newPage({ viewport: { width, height }, hasTouch: width < 720 })
  page.setDefaultTimeout(8000)
  page.on('pageerror', error => errors.push(error.message))
  await page.route('**/*', route => {
    const url = new URL(route.request().url())
    if (url.href !== api && (url.origin !== base || !/^\/mahjong(?:\/|$)/.test(url.pathname))) {
      errors.push('Unexpected request outside the table')
      return route.abort()
    }
    return route.continue()
  })
  if (published) page.on('response', async response => {
    if (response.url() !== api || !response.ok() || response.request().method() !== 'POST') return
    const { op } = response.request().postDataJSON()
    if (op === 'create' || op === 'join') {
      const body = await response.json().catch(() => null)
      if (body?.session) seats.add(body.session)
    }
  })
  await page.addInitScript(() => {
    localStorage.setItem('shiguang.theme', 'unchanged')
    const read = Storage.prototype.getItem
    Storage.prototype.getItem = function (key) {
      if (this === localStorage || !key.startsWith('zhujian.mahjong.')) throw Error('Unexpected storage read')
      return read.call(this, key)
    }
  })
  await page.goto(base + path)
  await page.locator('.panel').waitFor()
  return page
}

async function create(page) {
  await page.locator('.variant').last().click()
  await page.getByLabel('昵称').fill('牌友甲')
  await page.locator('button[type=submit]').click()
  return page.locator('.invite strong').innerText()
}

async function join(page, code) {
  if (!await page.locator('.join-code').count()) {
    await page.locator('.tabs button').last().click()
    await page.getByLabel('六位房间号').fill(code)
  }
  assert.equal(await page.getByLabel('六位房间号').inputValue(), code)
  await page.locator('button[type=submit]').click()
  await page.locator('.seating').waitFor()
}

async function ready(page) {
  await page.getByRole('button', { name:'准备', exact:true }).click()
  await page.getByRole('button', { name:'取消准备', exact:true }).waitFor()
}

async function leave(page) {
  await page.getByLabel('离开牌桌').click()
  await page.getByText('确认离开').click()
  await page.locator('.lobby').waitFor()
}

// The introductory deal lasts up to 8.9 s and hides input. Keep the
// ordinary action timeout tight and wait explicitly for the dealt hand.
const dealt = page => page.locator('.hand-tile').first().waitFor({ timeout: 16500 })
async function checkSize(page) {
  const info = await page.evaluate(() => {
    const tiles = [...document.querySelectorAll('.hand-tile')]
    const boxes = [...tiles, ...document.querySelectorAll('.options button,.profile,.rack')].map(el => el.getBoundingClientRect())
    return {
      fits: boxes.every(r => r.x >= 0 && r.y >= 0 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1),
      hidden: document.querySelectorAll('.rack .back').length,
      keys: Object.keys(localStorage),
      theme: localStorage['shiguang.theme'],
      tiles: tiles.length,
    }
  })
  assert(info.fits)
  assert(info.hidden >= 39)
  assert.deepEqual(info.keys, ['shiguang.theme'])
  assert.equal(info.theme, 'unchanged')
  assert(info.tiles >= 13)
}

try {
  browser = useWebKit ? await webkit.launch({ executablePath: webkit.executablePath() })
    : await chromium.launch(existsSync(chromium.executablePath()) ? {} : { channel: 'chrome' })
  const pages = [await player(1366, 768, '/mahjong'), await player(390, 844, '/mahjong/')]
  const [host, guest] = pages
  await guest.getByText('玩法与番表').click()
  assert.equal(await guest.locator('dialog tbody tr').count(), 22)
  await guest.getByLabel('关闭').click()
  const code = await create(host)
  await join(guest, code)
  await host.locator('.seat.online').nth(1).waitFor()
  assert(await host.getByText('开始对局').isDisabled())
  await ready(guest)
  await host.getByText('已就绪 2 人 · 电脑补位 2 人').waitFor()
  await guest.getByText('取消准备').click()
  await host.getByText('待 1 人准备 · 电脑补位 2 人').waitFor()
  assert(await host.getByText('开始对局').isDisabled())
  await ready(guest)
  await host.getByText('开始对局').click()
  await chooseDealer(...pages)
  for (const page of pages) {
    await page.locator('.table').waitFor()
    await checkSize(page)
    assert.equal(await page.locator('.profile small').filter({ hasText: '电脑' }).count(), 2)
  }
  const before = await guest.locator('.hand-tile').evaluateAll(l => l.map(b => b.ariaLabel))
  const guestWind=await guest.locator('.command-row .portrait b').first().textContent()
  await guest.reload()
  await guest.locator('.table').waitFor()
  await guest.getByText(new RegExp('已回到'+guestWind+'家')).waitFor({state:'attached'})
  assert.deepEqual(await guest.locator('.hand-tile').evaluateAll(l => l.map(b => b.ariaLabel)), before)
  await Promise.all(pages.map(dealt))
  const first=await host.locator('.hint').count()?host:await guest.locator('.hint').count()?guest:null
  if (first) {
    await first.getByText('提示', { exact: true }).click()
    await first.getByText('出牌', { exact: true }).click()
    if (await first.getByText('再按一次放弃胡牌').count())await first.locator('.discard').click()
  }
  await guest.locator('.river .piece').first().waitFor()
  await leave(guest)
  await host.locator('.profile small').filter({ hasText: '电脑' }).nth(2).waitFor()
  await leave(host)
  console.log('Two players, bot fill, rejoin and leave passed')

  const fourCode = await create(host)
  pages.push(await player(844, 390, '/mahjong?room=' + fourCode), await player(320, 568, '/mahjong/index.html'))
  for (const page of pages.slice(1)) {
    await join(page, fourCode)
    await ready(page)
  }
  await host.locator('.seat.online').nth(3).waitFor()
  await host.getByText('已就绪 4 人 · 四人满座').waitFor()
  await host.getByText('开始对局').click()
  await chooseDealer(...pages)
  for (const page of pages) {
    await page.locator('.table').waitFor()
    await checkSize(page)
  }
  await Promise.all(pages.map(dealt))
  const opening=await guest.locator('.hand-tile:not(.drawn) .piece').evaluateAll(items=>items.map(el=>el.ariaLabel))
  await guest.getByLabel('好友互动').click()
  await guest.getByRole('button',{name:'发给牌友甲',exact:true}).click()
  await guest.getByRole('button',{name:'敬茶',exact:true}).click()
  await host.locator('[data-signal="tea"]').waitFor()
  await pages[3].waitForTimeout(850)
  assert.equal(await pages[2].locator('[data-signal="tea"]').count(),0)
  await host.getByLabel('好友互动').click()
  await host.getByRole('button',{name:'开心',exact:true}).click()
  await Promise.all(pages.map(p=>p.locator('[data-signal="smile"]').waitFor()))
  console.log('Direct gesture delivered only to recipient and sender, table emote delivered to all')
  let actions = 0
  const end = Date.now() + 160000
  while (Date.now() < end) {
    if (await host.locator('.result').count()) break
    let acted = false
    for (const page of pages) {
      const choice = await page.evaluate(() => {
        if ([...document.querySelectorAll('.calls button')].some(b=>b.textContent.includes('吃'))) throw Error('Forbidden chow')
        const button = label => [...document.querySelectorAll('.options button:enabled')].find(b => b.textContent === label)
        if (document.querySelector('.result-layer')) return ''
        const target = button('胡') || button('过') || button('提示')
        if (!target) return ''
        target.click()
        return target.textContent
      })
      if (!choice) continue
      if (choice === '提示') await page.locator('.discard').click()
      actions++
      acted = true
      break
    }
    if (!acted) await host.waitForTimeout(100)
  }
  for (const page of pages) await page.locator('.result').waitFor()
  const dealers = await Promise.all(pages.map((page,i)=>checkSuccession(page,i)))
  assert(dealers.every(seat=>seat===dealers[0]))
  const scores = await Promise.all(pages.map(page => page.locator('.result tr td:last-child').allTextContents()))
  assert(scores.every(score => score.join(',') === scores[0].join(',')))
  assert.equal(scores[0].reduce((sum, n) => sum + Number(n), 0), 0)
  await guest.getByText('本局复盘').click()
  await guest.locator('.replay-hand').waitFor()
  assert.deepEqual(await guest.locator('.replay-hand .piece').evaluateAll(items=>items.map(el=>el.ariaLabel)),opening)
  await guest.getByRole('button',{name:'下一步',exact:true}).click()
  assert.equal(await guest.getByLabel('回放进度').inputValue(),'1')
  await guest.getByRole('button',{name:'终局',exact:true}).click()
  await guest.getByRole('button',{name:'番型拆解'}).click()
  await guest.locator('.delta-row').waitFor()
  await host.getByText('本局复盘').click()
  await host.getByRole('button',{name:'播放',exact:true}).click()
  await host.waitForFunction(()=>Number(document.querySelector('.scrub input').value)>0)
  await host.getByLabel('关闭',{exact:true}).click()
  assert(await host.getByText('下一局',{exact:true}).isDisabled())
  await guest.getByLabel('关闭',{exact:true}).click()
  for (const p of pages.slice(1)) await p.getByText('准备下一局',{exact:true}).click()
  await guest.getByText('本局复盘').click()
  await host.getByText('下一局').click()
  for (const [i,page] of pages.entries()) {
    await page.getByText('东二局').waitFor()
    await checkOpeningSeat(page,i,dealers[0])
  }
  await guest.locator('.review').waitFor({state:'hidden'})
  await leave(guest)
  await guest.reload()
  await guest.getByLabel('本机战绩').click()
  await guest.locator('.record-row').first().waitFor()
  assert.equal(await guest.locator('.record-row').count(),1)
  await guest.locator('.record-row').first().click()
  await guest.locator('.replay-hand').waitFor()
  assert.deepEqual(await guest.locator('.replay-hand .piece').evaluateAll(items=>items.map(el=>el.ariaLabel)),opening)
  assert.deepEqual(errors, [])
  console.log((useWebKit ? 'WebKit' : 'Chromium') + ' four-player hand and dealer succession passed, actions ' + actions)
} finally {
  await browser?.close()
  server?.closeAllConnections()
  server?.close()
  for (const seat of seats) {
    const response = await fetch(api, {
      method: 'POST', headers: { Origin: base, 'Content-Type': 'application/json' },
      body: JSON.stringify({ op: 'leave', ...seat }), signal: AbortSignal.timeout(8000),
    })
    assert([200, 403, 404].includes(response.status), 'Synthetic seat cleanup failed')
  }
}
