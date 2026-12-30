// node scripts/mahjong-cast-check.mjs [--webkit] [--phone]
// 本地麻将动态掌柜与动态头像 smoke 验收：仅使用 127.0.0.1 本地服务与独立上下文，不触碰线上。
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { existsSync } from 'node:fs'
import { chromium, webkit } from 'playwright'
import { createTableServer } from '../mahjong-server/main.ts'

const useWebKit = process.argv.includes('--webkit')
const phone = process.argv.includes('--phone')
const engine = useWebKit ? webkit : chromium
const viewport = phone ? { width: 844, height: 390 } : { width: 1280, height: 720 }

const LIVING_IDS = [4, 5, 6, 7, 9, 23, 32, 36]
const TUNZONG_ID = 5
const HOST_ACTS = new Set(['wave', 'idle', 'sip', 'nap'])

if (!existsSync('dist/mahjong/index.html')) {
  throw Error('缺少 dist/mahjong/index.html，请先构建麻将前端再运行验收')
}

const server = createTableServer()
server.listen(0, '127.0.0.1')
await once(server, 'listening')
const origin = 'http://127.0.0.1:' + server.address().port
const base = origin + '/mahjong'
const apiUrl = base + '/api'

const browser = await engine.launch(
  engine === chromium && !existsSync(engine.executablePath())
    ? { channel: 'chrome' }
    : {},
)

const openContexts = new Set()

function attachListeners(page, state) {
  page.setDefaultTimeout(15000)
  page.on('pageerror', err => state.issues.push('pageerror: ' + err.message))
  page.on('console', msg => {
    if (msg.type() === 'error') state.issues.push('console: ' + msg.text().slice(0, 240))
  })
  page.on('request', req => {
    const url = req.url()
    if (!url.startsWith(origin + '/') && url !== origin && !url.startsWith('data:') && !url.startsWith('blob:')) {
      state.externalUrls.push(url)
    }
  })
  page.on('response', async res => {
    if (res.status() >= 400) state.badResponses.push(`${res.status()} ${res.url()}`)
    if (res.url() !== apiUrl || !res.ok() || res.request().method() !== 'POST') return
    const data = await res.json().catch(() => null)
    if (!data?.room) return
    if (data.room.members.some(m => 'token' in m || 'automatic' in m)) {
      state.issues.push('protocol: 房间成员数据包含私有字段')
    }
    state.room = data.room
  })
}

async function openSession({
  label,
  suffix = '',
  reducedMotion = 'no-preference',
  quality,
  motion,
  observeHost = false,
  forbidLiving = false,
}) {
  const context = await browser.newContext({
    viewport,
    isMobile: phone,
    hasTouch: phone,
    reducedMotion,
  })
  openContexts.add(context)

  const state = {
    label,
    context,
    page: null,
    issues: [],
    badResponses: [],
    externalUrls: [],
    room: null,
  }

  await context.addInitScript(({ quality, motion, observeHost, forbidLiving }) => {
    Object.defineProperty(document, 'fullscreenEnabled', { value: false, configurable: true })
    if (quality) {
      sessionStorage.setItem('zhujian.mahjong.salon.v1', JSON.stringify({ quality }))
    }
    if (typeof motion === 'boolean') {
      sessionStorage.setItem('zhujian.mahjong.options.v1', JSON.stringify({ motion }))
    }
    if (observeHost) {
      const hostActs = []
      const recordHost = () => {
        const el = document.querySelector('button.innkeeper')
        if (!el) return
        const act = el.getAttribute('data-host-act')
        if (act && hostActs[hostActs.length - 1] !== act) hostActs.push(act)
      }
      window.__hostActs = hostActs
      new MutationObserver(recordHost).observe(document, {
        subtree: true,
        childList: true,
        attributes: true,
        attributeFilter: ['data-host-act'],
      })
    }
    if (forbidLiving) {
      const violations = []
      const scan = () => {
        if (document.querySelector('.innkeeper') && !violations.includes('innkeeper')) {
          violations.push('innkeeper')
        }
        if (document.querySelector('.avatar[data-living="true"]') && !violations.includes('living-avatar')) {
          violations.push('living-avatar')
        }
      }
      window.__degradedViolations = violations
      new MutationObserver(scan).observe(document, {
        subtree: true,
        childList: true,
        attributes: true,
        attributeFilter: ['class', 'data-living'],
      })
    }
  }, { quality, motion, observeHost, forbidLiving })

  const page = await context.newPage()
  state.page = page
  attachListeners(page, state)

  await page.goto(base + suffix)
  await page.locator('.lobby').waitFor({ state: 'visible' })
  await page.locator('.land').evaluate(el => el.decode())
  return state
}

async function closeSession(session) {
  if (!session?.context) return
  openContexts.delete(session.context)
  await session.context.close()
}

function assertClean(session) {
  assert.deepEqual(session.externalUrls, [], `[${session.label}] 出现外部请求: ${session.externalUrls.join(', ')}`)
  assert.deepEqual(session.badResponses, [], `[${session.label}] 出现 HTTP 异常: ${session.badResponses.join(', ')}`)
  assert.deepEqual(session.issues, [], `[${session.label}] 出现页面报错: ${session.issues.join(' | ')}`)
}

// 兼容 canvas / img / video / svg / CSS 背景图，验证可见且尺寸与资源非 0。
async function waitVisualReady(page, selector, timeout = 15000) {
  await page.waitForFunction(sel => {
    const el = document.querySelector(sel)
    if (!el) return false
    const style = getComputedStyle(el)
    const rect = el.getBoundingClientRect()
    if (style.display === 'none' || style.visibility === 'hidden' || parseFloat(style.opacity) <= 0.05) return false
    if (rect.width < 12 || rect.height < 12) return false

    const visibleBox = node => {
      const cs = getComputedStyle(node)
      const r = node.getBoundingClientRect()
      return cs.display !== 'none' && cs.visibility !== 'hidden' && parseFloat(cs.opacity) > 0.05 && r.width > 0 && r.height > 0
    }

    const canvases = [...el.querySelectorAll('canvas')]
    if (canvases.length) return canvases.some(c => visibleBox(c) && c.width > 0 && c.height > 0)

    const videos = [...el.querySelectorAll('video')]
    if (videos.length) return videos.some(v => visibleBox(v) && v.readyState >= 2 && v.videoWidth > 0 && v.videoHeight > 0)

    const imgs = [...el.querySelectorAll('img')]
    if (imgs.length) return imgs.some(img => visibleBox(img) && img.complete && img.naturalWidth > 0 && img.naturalHeight > 0)

    const svgs = [...el.querySelectorAll('svg:not(.icon)')]
    if (svgs.length) return svgs.some(visibleBox)

    const nodes = [el, ...el.querySelectorAll('*')]
    return nodes.some(node => visibleBox(node) && getComputedStyle(node).backgroundImage !== 'none')
  }, selector, { timeout })

  // 若视觉依赖 CSS background-image URL，进一步确认图片可解码且宽高非 0。
  await page.locator(selector).first().evaluate(async el => {
    const urls = new Set()
    for (const node of [el, ...el.querySelectorAll('*')]) {
      const bg = getComputedStyle(node).backgroundImage
      if (!bg || bg === 'none') continue
      for (const m of bg.matchAll(/url\(["']?([^"')]+)["']?\)/g)) {
        if (m[1]) urls.add(m[1])
      }
    }
    await Promise.all([...urls].map(async url => {
      const img = new Image()
      img.src = url
      await img.decode()
      if (!(img.naturalWidth > 0 && img.naturalHeight > 0)) {
        throw Error('背景图尺寸为 0: ' + url)
      }
    }))
  })
}

async function waitFrames(page, count = 2) {
  await page.evaluate(n => new Promise(resolve => {
    let left = n
    const step = () => (--left <= 0 ? resolve() : requestAnimationFrame(step))
    requestAnimationFrame(step)
  }), count)
}

async function verifyInnkeeper(session) {
  const { page } = session
  const innkeeper = page.locator('button.innkeeper')
  await innkeeper.waitFor({ state: 'visible', timeout: 15000 })
  await waitVisualReady(page, 'button.innkeeper', 15000)

  // 等待首播 wave 记录（兼容挂载即 wave 或加载完成后切入 wave）。
  await page.waitForFunction(() => {
    const el = document.querySelector('button.innkeeper')
    const act = el?.getAttribute('data-host-act') || ''
    const acts = window.__hostActs || []
    if (act && acts[acts.length - 1] !== act) acts.push(act)
    return acts.includes('wave') && !!act
  }, null, { timeout: 15000 })

  const initialActs = await page.evaluate(() => [...(window.__hostActs || [])])
  assert(initialActs.includes('wave'), `首播应包含 wave，实际为 ${JSON.stringify(initialActs)}`)
  for (const act of initialActs) {
    assert(HOST_ACTS.has(act), `发现非法 data-host-act: ${act}`)
  }

  // 点击交互：触发其他有效动作；若首次变化恰好是首播自然回落到 idle，则再点一次验证主动触发。
  let triggered = false
  for (let attempt = 0; attempt < 3 && !triggered; attempt++) {
    const before = await innkeeper.getAttribute('data-host-act')
    const mark = await page.evaluate(() => (window.__hostActs || []).length)
    await innkeeper.click()
    await page.waitForFunction(({ mark, before }) => {
      const el = document.querySelector('button.innkeeper')
      const cur = el?.getAttribute('data-host-act') || ''
      const acts = window.__hostActs || []
      return acts.length > mark || (!!cur && cur !== before)
    }, { mark, before }, { timeout: 6000 })

    const { added, current } = await page.evaluate(m => ({
      added: (window.__hostActs || []).slice(m),
      current: document.querySelector('button.innkeeper')?.getAttribute('data-host-act') || '',
    }), mark)

    const seen = added.length ? added : [current]
    for (const act of seen) {
      assert(HOST_ACTS.has(act), `点击后出现非法 data-host-act: ${act}`)
    }
    if (seen.some(act => act !== before && act !== 'idle')) {
      triggered = true
    }
  }

  assert(triggered, `点击 button.innkeeper 未能触发其他有效动作，记录: ${JSON.stringify(await page.evaluate(() => window.__hostActs || []))}`)
  await waitVisualReady(page, 'button.innkeeper', 6000)
}

async function verifyLivingShelfAndPickTunzong(session) {
  const { page } = session
  await page.getByRole('button', { name: '选择头像', exact: true }).click()
  await page.locator('.portrait-shelf').waitFor({ state: 'visible' })

  const livingFilter = page.locator('.portrait-shelf button[aria-label="动态"]')
  await livingFilter.waitFor({ state: 'visible' })
  await livingFilter.click()

  await page.waitForFunction(() => document.querySelectorAll('.portrait-shelf .portrait-option').length === 8)
  assert.equal(await page.locator('.portrait-shelf .portrait-option').count(), 8)

  const shelfCheck = await page.locator('.portrait-shelf .portrait-option .avatar[data-portrait]').evaluateAll(els =>
    els.map(el => {
      const r = el.getBoundingClientRect()
      return {
        id: Number(el.dataset.portrait),
        living: el.getAttribute('data-living'),
        mood: el.getAttribute('data-mood'),
        w: r.width,
        h: r.height,
      }
    }),
  )

  assert.deepEqual(
    shelfCheck.map(item => item.id).sort((a, b) => a - b),
    LIVING_IDS,
    `动态筛选头像 ID 不匹配: ${JSON.stringify(shelfCheck)}`,
  )
  for (const item of shelfCheck) {
    assert(item.w > 0 && item.h > 0, `动态筛选头像 ${item.id} 尺寸异常: ${item.w}x${item.h}`)
    assert.equal(item.living, 'true')
    assert.equal(item.mood, 'idle')
  }

  // Require the actual animated strips to decode. The underlying static
  // avatar is also a valid image and must not pass the animation checks.
  await page.waitForFunction(()=>document.querySelectorAll('.portrait-grid .pm[data-ready=true] .pm-art').length===8)
  for (const [label, mood, frame] of [['碰杠','call',1],['胡牌','win',2],['放炮','loss',3],['待机','idle',0]]) {
    await page.getByRole('button',{name:label,exact:true}).click()
    await page.waitForFunction(({mood,frame})=>document.querySelectorAll(
      '.portrait-grid .pm[data-mood="'+mood+'"][data-frame="'+frame+'"] .pm-art'
    ).length===8,{mood,frame})
  }
  const tunzong = page.locator(`.portrait-shelf .portrait-option:has(.avatar[data-portrait="${TUNZONG_ID}"])`)
  assert((await tunzong.innerText()).includes('豚总'), 'ID 5 选项文案应包含 豚总')
  await tunzong.click()
  await page.locator('.portrait-shelf').waitFor({ state: 'detached' })

  // 回到大厅确认豚总动态头像已生效。
  const lobbyAvatarSel = `.pick-avatar .avatar[data-portrait="${TUNZONG_ID}"][data-living="true"][data-mood="idle"]`
  await page.locator(lobbyAvatarSel).waitFor({ state: 'visible' })
  await waitVisualReady(page, lobbyAvatarSel)

  // 同上下文新开标签页确认头像已持久化保留。
  const fresh = await session.context.newPage()
  attachListeners(fresh, session)
  try {
    await fresh.goto(base)
    await fresh.locator('.lobby').waitFor({ state: 'visible' })
    await fresh.locator(lobbyAvatarSel).waitFor({ state: 'visible' })
    await waitVisualReady(fresh, lobbyAvatarSel)
  } finally {
    await fresh.close()
  }
}

async function verifyFriendRoomSync(host) {
  await host.page.getByLabel('昵称').fill('豚总房主')
  await host.page.locator('form.panel button[type="submit"]').click()
  await host.page.locator('.waiting').waitFor({ state: 'visible' })

  const code = (await host.page.locator('.invite strong').innerText()).trim()
  assert(/^\d{6}$/.test(code), `预期六位房号，实际为: ${code}`)

  await host.page.locator(`.seating .seat .avatar[data-portrait="${TUNZONG_ID}"] .pm[data-ready=true]`).waitFor()
  assert.equal(host.room?.code, code)
  assert.equal(host.room?.members[host.room.owner]?.avatar, TUNZONG_ID, '房主协议头像应为豚总 (5)')
  await waitVisualReady(host.page, `.seating .seat .avatar[data-portrait="${TUNZONG_ID}"][data-living="true"][data-mood="idle"]`)

  const guest = await openSession({ label: 'guest', suffix: '?room=' + code })
  try {
    await guest.page.getByLabel('昵称').fill('来客')
    await guest.page.locator('form.panel button[type="submit"]').click()
    await guest.page.locator('.waiting').waitFor({ state: 'visible' })

    assert(guest.room, '客端未收到房间协议数据')
    assert.equal(guest.room.code, code)
    assert.notEqual(guest.room.you, guest.room.owner)
    assert.equal(guest.room.members[guest.room.owner]?.avatar, TUNZONG_ID, '客端协议未同步房主豚总头像 (5)')

    const ownerSeat = guest.page.locator('.seating .seat').nth(guest.room.owner)
    const ownerAvatar = ownerSeat.locator(`.avatar[data-portrait="${TUNZONG_ID}"][data-living="true"][data-mood="idle"]`)
    await ownerAvatar.locator('.pm[data-ready=true] .pm-art').waitFor({state:'visible'})
    await waitVisualReady(guest.page, `.seating .seat:nth-child(${guest.room.owner + 1}) .avatar[data-portrait="${TUNZONG_ID}"][data-living="true"][data-mood="idle"]`)

    const guestAvatar = guest.page.locator('.seating .seat').nth(guest.room.you).locator('.avatar')
    assert.notEqual(await guestAvatar.getAttribute('data-living'), 'true', '非动态默认头像不应标记 data-living=true')

    await host.page.waitForFunction(() => document.querySelectorAll('.seating .seat.online').length === 2)
    assertClean(guest)
  } finally {
    await closeSession(guest)
  }
}

async function verifyDegradedCase({ label, quality, motion, reducedMotion }) {
  const session = await openSession({
    label,
    quality,
    motion,
    reducedMotion,
    forbidLiving: true,
  })
  try {
    const { page } = session
    await page.waitForLoadState('load')
    await waitFrames(page, 2)

    assert.equal(await page.locator('.innkeeper').count(), 0, `[${label}] 首页不应渲染 .innkeeper`)
    assert.equal(await page.locator('.avatar[data-living="true"]').count(), 0, `[${label}] 首页不应存在动态头像`)

    // 仍能打开头像库并选择豚总，且全程保持静态降级。
    await page.getByRole('button', { name: '选择头像', exact: true }).click()
    await page.locator('.portrait-shelf').waitFor({ state: 'visible' })
    assert.equal(await page.locator('.avatar[data-living="true"]').count(), 0, `[${label}] 头像库不应激活动态头像`)

    const livingTab = page.locator('.portrait-shelf button[aria-label="动态"]')
    if (await livingTab.count()) {
      await livingTab.click()
      await page.waitForFunction(() => document.querySelectorAll('.portrait-shelf .portrait-option').length === 8)
      assert.equal(await page.locator('.avatar[data-living="true"]').count(), 0, `[${label}] 动态分组下不应激活 living`)
    }

    const tunzong = page.locator(`.portrait-shelf .portrait-option:has(.avatar[data-portrait="${TUNZONG_ID}"])`)
    await tunzong.click()
    await page.locator('.portrait-shelf').waitFor({ state: 'detached' })

    const staticLobbyAvatar = `.pick-avatar .avatar[data-portrait="${TUNZONG_ID}"]`
    await page.locator(staticLobbyAvatar).waitFor({ state: 'visible' })
    await waitVisualReady(page, staticLobbyAvatar)
    await waitFrames(page, 2)

    assert.equal(await page.locator('.innkeeper').count(), 0, `[${label}] 选头像后不应出现 .innkeeper`)
    assert.equal(await page.locator('.avatar[data-living="true"]').count(), 0, `[${label}] 选豚总后不应出现 data-living=true`)

    const violations = await page.evaluate(() => [...(window.__degradedViolations || [])])
    assert.deepEqual(violations, [], `[${label}] 降级期间出现禁止元素: ${violations.join(', ')}`)

    // 检查大厅主操作仍可用。
    await page.getByLabel('昵称').fill('静谧测试')
    assert(await page.locator('form.panel button[type="submit"]').isEnabled(), `[${label}] 创建房间按钮不可用`)
    assertClean(session)
  } finally {
    await closeSession(session)
  }
}

try {
  const host = await openSession({ label: 'host', observeHost: true })
  try {
    await verifyInnkeeper(host)
    await verifyLivingShelfAndPickTunzong(host)
    await verifyFriendRoomSync(host)
    assertClean(host)
  } catch (err) {
    const diag = await host.page.evaluate(() => ({
      hostActs: window.__hostActs || [],
      hasInnkeeper: !!document.querySelector('button.innkeeper'),
      innkeeperAct: document.querySelector('button.innkeeper')?.getAttribute('data-host-act') ?? null,
      livingCount: document.querySelectorAll('.avatar[data-living="true"]').length,
    })).catch(() => null)
    console.error(`[FAIL] ${engine.name()} ${phone ? 'phone' : 'desktop'}`, {
      issues: host.issues,
      badResponses: host.badResponses,
      externalUrls: host.externalUrls,
      diag,
    })
    throw err
  } finally {
    await closeSession(host)
  }

  await verifyDegradedCase({ label: 'smooth', quality: 'smooth' })
  await verifyDegradedCase({ label: 'motion-off', motion: false })
  await verifyDegradedCase({ label: 'reduced-motion', reducedMotion: 'reduce' })

  console.log(
    `[PASS] ${engine.name()} ${phone ? 'phone(844x390)' : 'desktop(1280x720)'} ` +
    '动态掌柜交互、动态头像库(8)、豚总持久化与双端好友房同步、三类降级场景全部通过',
  )
} finally {
  for (const ctx of [...openContexts]) {
    await ctx.close().catch(() => {})
  }
  await browser.close()
  server.closeAllConnections()
  server.close()
}
