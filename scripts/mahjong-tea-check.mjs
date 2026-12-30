// Local Playwright verification for the continuous room opening lens.
// --venues exercises the eight rooms. Combine with --phone for 844x390.
// Tests the existing dist/mahjong build offline on Chromium (default) or WebKit (--webkit).
import { once } from 'node:events'
import { existsSync, mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
import { chromium, webkit } from 'playwright'
import { chooseDealer, humanTurn } from './lib/mahjong-draw.mjs'
import { createTableServer } from '../mahjong-server/main.ts'

const useWebKit = process.argv.includes('--webkit')
const saveShots = process.argv.includes('--shots')
const engine = useWebKit ? webkit : chromium
const all=process.argv.includes('--venues')
const cacheDir = all?'scripts/.cache/mahjong-venues':'scripts/.cache/mahjong-tea-room'
const rooms=['tea','alley','loft','rain','bamboo','club','home','sea']

if (!existsSync('dist/mahjong/index.html')) {
  throw Error('dist/mahjong/index.html is missing; build mahjong before running this check')
}
if (saveShots) mkdirSync(cacheDir, { recursive: true })

const browser = await engine.launch(
  existsSync(engine.executablePath())
    ? { executablePath: engine.executablePath() }
    : { channel: 'chrome' },
)
const server = createTableServer()
server.listen(0, '127.0.0.1')
await once(server, 'listening')
const base = 'http://127.0.0.1:' + server.address().port + '/mahjong'

async function openPage(width, height, issues, externalUrls, badResponses, venue) {
  const page = await browser.newPage({
    viewport: { width, height },
    isMobile: width < 1100,
    hasTouch: width < 1100,
  })
  page.setDefaultTimeout(20000)
  page.on('pageerror', err => issues.push('pageerror: ' + err.message))
  page.on('console', msg => {
    if (msg.type() === 'error') issues.push('console: ' + msg.text().slice(0, 220))
  })
  page.on('request', req => {
    const url = req.url()
    if (!url.startsWith('http://127.0.0.1:') && !url.startsWith('data:') && !url.startsWith('blob:')) {
      externalUrls.push(url)
    }
  })
  page.on('response', res => {
    if (res.status() >= 400) badResponses.push(`${res.status()} ${res.url()}`)
  })

  await page.addInitScript(({venue,quality}) => {
    const scene=({loft:'snow',rain:'snow',club:'lantern',home:'lantern'})[venue]??'bamboo'
    sessionStorage.setItem('zhujian.mahjong.style.v1',JSON.stringify({venue,scene,back:'jade'}))
    sessionStorage.setItem('zhujian.mahjong.salon.v1',JSON.stringify({quality,pace:'immersive'}))
    const expected=venue==='tea'?'teahouse':venue
    Object.defineProperty(document, 'fullscreenEnabled', { value: false, configurable: true })

    // Test-only WebGL2 hook: preserve drawing buffer on .physical-table for 2D readback.
    const originalGetContext = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (type, attrs, ...rest) {
      if (type === 'webgl2' && this.classList?.contains('physical-table')) {
        const nextAttrs = { ...(attrs && typeof attrs === 'object' ? attrs : {}), preserveDrawingBuffer: true }
        return originalGetContext.call(this, type, nextAttrs, ...rest)
      }
      return originalGetContext.call(this, type, attrs, ...rest)
    }

    const probeCanvas = document.createElement('canvas')
    const probeCtx = probeCanvas.getContext('2d', { willReadFrequently: true })
    let lastSampledFrame = 0
    let prevLuma = null
    let rafActive = false

    const state = {
      sawDealer: false,
      tableMountedFrames: 0,
      emptyTableFrames: 0,
      emptyTableDetails: [],
      wrongEnvFrames: 0,
      badCanvasOpacityFrames: 0,
      badCanvasBoundsFrames: 0,
      visibleBoardFallbackFrames: 0,
      readbackErrors: [],
      samples: 0,
      introSamples: 0,
      postIntroSamples: 0,
      minAlpha: 255,
      alphaLeaks: [],
      flatFrames: [],
      maxFrameDiff: 0,
      totalFrameDiff: 0,
      diffCount: 0,
      beats: [],
      maxRenderedFrame: 0,
      environments: [],
      sawDealerLeaving: false,
      sawDealerGone: false,
    }
    window.__teaProbe = state

    function recordUnique(arr, val) {
      if (!arr.includes(val)) arr.push(val)
    }

    function sampleCanvas(canvas, inIntro) {
      const rect = canvas.getBoundingClientRect()
      if (rect.width < 16 || rect.height < 16 || canvas.width < 16 || canvas.height < 16) {
        state.readbackErrors.push(`invalid canvas size css=${rect.width}x${rect.height} buf=${canvas.width}x${canvas.height}`)
        return
      }
      const pw = 96
      const ph = Math.max(24, Math.min(96, Math.round(pw * rect.height / rect.width)))
      if (probeCanvas.width !== pw || probeCanvas.height !== ph) {
        probeCanvas.width = pw
        probeCanvas.height = ph
        prevLuma = null
      }
      if (!probeCtx) {
        state.readbackErrors.push('2d probe context unavailable')
        return
      }
      probeCtx.clearRect(0, 0, pw, ph)
      probeCtx.drawImage(canvas, 0, 0, pw, ph)
      const data = probeCtx.getImageData(0, 0, pw, ph).data

      let minA = 255
      let leakCount = 0
      let minLx = pw, maxLx = -1, minLy = ph, maxLy = -1
      let minLuma = 255, maxLuma = 0
      const luma = new Float32Array(pw * ph)
      let diffSum = 0

      for (let y = 0, p = 0, i = 0; y < ph; y++) {
        for (let x = 0; x < pw; x++, p++, i += 4) {
          const r = data[i], g = data[i + 1], b = data[i + 2], a = data[i + 3]
          if (a < minA) minA = a
          // Any pixel below full opacity exposes the 2D scenery behind WebGL.
          if (a < 253) {
            leakCount++
            if (x < minLx) minLx = x
            if (x > maxLx) maxLx = x
            if (y < minLy) minLy = y
            if (y > maxLy) maxLy = y
          }
          const yv = 0.299 * r + 0.587 * g + 0.114 * b
          luma[p] = yv
          if (yv < minLuma) minLuma = yv
          if (yv > maxLuma) maxLuma = yv
          if (prevLuma) diffSum += Math.abs(yv - prevLuma[p])
        }
      }

      if (prevLuma) {
        const meanDiff = diffSum / (pw * ph)
        state.maxFrameDiff = Math.max(state.maxFrameDiff, meanDiff)
        state.totalFrameDiff += meanDiff
        state.diffCount++
      }
      prevLuma = luma

      state.samples++
      if (inIntro) state.introSamples++
      else state.postIntroSamples++
      if (minA < state.minAlpha) state.minAlpha = minA

      const frame = Number(canvas.dataset.frames || 0)
      const beat = canvas.dataset.beat === undefined ? -1 : Number(canvas.dataset.beat)
      if (leakCount > 0 && state.alphaLeaks.length < 12) {
        state.alphaLeaks.push({
          frame,
          beat,
          inIntro,
          minA,
          leakCount,
          ratio: Number((leakCount / (pw * ph)).toFixed(4)),
          region: [
            Number((minLx / pw).toFixed(2)),
            Number((minLy / ph).toFixed(2)),
            Number(((maxLx + 1) / pw).toFixed(2)),
            Number(((maxLy + 1) / ph).toFixed(2)),
          ],
        })
      }

      const spread = maxLuma - minLuma
      if (spread < 16 && state.flatFrames.length < 8) {
        state.flatFrames.push({ frame, beat, inIntro, minLuma: Math.round(minLuma), maxLuma: Math.round(maxLuma), minA })
      }
    }

    function tick() {
      const dealer = document.querySelector('.dealer-screen')
      const table = document.querySelector('.table')
      const dealerLeaving = dealer?.getAttribute('data-leaving') === 'true'
      if (dealer) state.sawDealer = true
      if (dealerLeaving) state.sawDealerLeaving = true

      const dealerStyle = dealer ? getComputedStyle(dealer) : null
      const dealerCovering = !!(
        dealer &&
        dealerStyle &&
        dealerStyle.display !== 'none' &&
        dealerStyle.visibility !== 'hidden' &&
        parseFloat(dealerStyle.opacity) > 0.05
      )

      if (state.sawDealer && !table && !dealerCovering) {
        state.emptyTableFrames++
        if (state.emptyTableDetails.length < 6) {
          state.emptyTableDetails.push({
            stage: 'post-dealer-gap',
            hasDealer: !!dealer,
            dealerLeaving,
            dealerOpacity: dealerStyle?.opacity ?? null,
          })
        }
      }

      if (table) {
        state.tableMountedFrames++
        const rendered = table.hasAttribute('data-rendered')
        const inIntro = table.getAttribute('data-intro') === 'true'
        if (rendered && !dealer) state.sawDealerGone = true

        if (!rendered) {
          if (!dealerCovering || !dealerLeaving) {
            state.emptyTableFrames++
            if (state.emptyTableDetails.length < 6) {
              state.emptyTableDetails.push({
                stage: 'unrendered-table',
                hasDealer: !!dealer,
                dealerLeaving,
                dealerOpacity: dealerStyle?.opacity ?? null,
                dealerDisplay: dealerStyle?.display ?? null,
                inIntro,
              })
            }
          }
        } else {
          const canvas = table.querySelector('canvas.physical-table')
          if (!canvas) {
            state.readbackErrors.push('missing canvas.physical-table while table[data-rendered]')
          } else {
            const env = canvas.dataset.environment || ''
            recordUnique(state.environments, env)
            if (env !== expected) state.wrongEnvFrames++
            const canvasOpacity = parseFloat(getComputedStyle(canvas).opacity)
            if (!(canvasOpacity > 0.99)) state.badCanvasOpacityFrames++
            const tr = table.getBoundingClientRect()
            const cr = canvas.getBoundingClientRect()
            if (
              Math.abs(cr.left - tr.left) > 2 ||
              Math.abs(cr.top - tr.top) > 2 ||
              Math.abs(cr.width - tr.width) > 2 ||
              Math.abs(cr.height - tr.height) > 2
            ) {
              state.badCanvasBoundsFrames++
            }
            const boardFrame = table.querySelector('.table-frame')
            if (boardFrame && parseFloat(getComputedStyle(boardFrame).opacity) > 0.05) {
              state.visibleBoardFallbackFrames++
            }
            const beatAttr = canvas.dataset.beat
            if (beatAttr !== undefined) recordUnique(state.beats, Number(beatAttr))
            const frame = Number(canvas.dataset.frames || 0)
            if (frame > state.maxRenderedFrame) state.maxRenderedFrame = frame
            if (frame > lastSampledFrame) {
              lastSampledFrame = frame
              try {
                sampleCanvas(canvas, inIntro)
              } catch (err) {
                state.readbackErrors.push(String(err))
              }
            }
          }
        }
      }
      if (rafActive) requestAnimationFrame(tick)
    }

    window.__startTeaProbe = () => {
      if (rafActive) return
      rafActive = true
      requestAnimationFrame(tick)
    }
    window.__stopTeaProbe = () => { rafActive = false }
    window.__startTeaProbe()
  },{venue,quality:process.argv.includes('--balanced')?'balanced':'hd'})

  await page.goto(base)
  await page.locator('.solo').waitFor()
  return page
}

async function saveDiagnosticShot(page, label) {
  mkdirSync(cacheDir, { recursive: true })
  const path = `${cacheDir}/test-${engine.name()}-${label}.png`
  await page.screenshot({ path })
  return path
}

async function verifyHandInteractive(page) {
  await humanTurn(page)
  const tiles = page.locator('.hand-tile')
  assert.equal(await tiles.count(), 14, 'Expected 14 hand tiles on human turn')
  const target = tiles.nth(4)
  await target.click()
  await page.waitForFunction(() => document.querySelectorAll('.hand-tile[aria-pressed="true"]').length === 1)
  assert.equal(await target.getAttribute('aria-pressed'), 'true', 'Hand tile should select cleanly')
}

async function runCase({ label, width, height, mode, venue='tea' }) {
  const issues = []
  const externalUrls = []
  const badResponses = []
  const page = await openPage(width, height, issues, externalUrls, badResponses, venue)

  try {
    await page.locator('.solo').click()
    await chooseDealer(page)

    await page.locator('.table[data-rendered]').waitFor({ timeout: 18000 })
    const env = await page.locator('canvas.physical-table').getAttribute('data-environment')
    assert.equal(env,venue==='tea'?'teahouse':venue)

    if (mode === 'skip') {
      // Wait for at least a few opening frames to render and be probed, then skip opening.
      await page.waitForFunction(() => (window.__teaProbe?.introSamples ?? 0) >= 4, null, { timeout: 12000 })
      const skipBtn = page.locator('.skip-deal')
      await skipBtn.waitFor({ state: 'visible', timeout: 8000 })
      await skipBtn.click()
      await page.locator('.table[data-rendered]:not([data-intro="true"])').waitFor({ timeout: 8000 })
      // Allow at least one post-skip frame to settle and be read back.
      await page.waitForTimeout(260)
      await verifyHandInteractive(page)
    } else {
      // Wait for the full immersive opening camera path to finish naturally.
      await page.locator('.table[data-rendered][data-intro="true"]').waitFor({ timeout: 8000 })
      await page.locator('.table[data-rendered]:not([data-intro="true"])').waitFor({ timeout: 22000 })
      await page.waitForTimeout(260)
      await verifyHandInteractive(page)
    }

    const report = await page.evaluate(() => {
      window.__stopTeaProbe()
      return {
        probe: window.__teaProbe,
        dealerCount: document.querySelectorAll('.dealer-screen').length,
        canvasDataset: { ...(document.querySelector('canvas.physical-table')?.dataset ?? {}) },
      }
    })

    if (saveShots || report.probe.alphaLeaks.length > 0 || report.probe.emptyTableFrames > 0 || report.probe.flatFrames.length > 0) {
      await saveDiagnosticShot(page, label)
    }

    assert.deepEqual(externalUrls, [], `[${label}] unexpected external requests: ${externalUrls.join(', ')}`)
    assert.deepEqual(badResponses, [], `[${label}] HTTP errors: ${badResponses.join(', ')}`)
    assert.deepEqual(issues, [], `[${label}] runtime errors: ${issues.join(' | ')}`)

    const p = report.probe
    assert.equal(report.dealerCount, 0, `[${label}] dealer screen remained mounted after opening`)
    assert.equal(p.readbackErrors.length, 0, `[${label}] canvas readback failed: ${p.readbackErrors.join('; ')}`)
    assert.equal(p.wrongEnvFrames, 0, `[${label}] unexpected environment: ${JSON.stringify(p.environments)}`)
    assert.equal(p.badCanvasOpacityFrames, 0, `[${label}] canvas rendered with opacity < 1`)
    assert.equal(p.badCanvasBoundsFrames, 0, `[${label}] canvas did not cover full .table viewport`)
    assert.equal(p.visibleBoardFallbackFrames, 0, `[${label}] 2D board fallback stayed visible`)
    assert.equal(p.emptyTableFrames, 0, `[${label}] empty table / old scenery exposed before WebGL ready: ${JSON.stringify(p.emptyTableDetails)}`)
    assert(p.samples >= 4, `[${label}] insufficient readback samples (${p.samples}); cannot skip content verification`)
    assert(p.introSamples >= 4, `[${label}] insufficient intro motion samples (${p.introSamples})`)
    assert(p.postIntroSamples >= 1, `[${label}] no post-intro frame read back after opening settled`)
    assert.equal(p.flatFrames.length, 0, `[${label}] flat/blank rendered frames detected: ${JSON.stringify(p.flatFrames)}`)
    assert.equal(p.alphaLeaks.length, 0, `[${label}] transparent alpha leak detected (minAlpha=${p.minAlpha}): ${JSON.stringify(p.alphaLeaks)}`)
    assert(p.maxFrameDiff > 0.4, `[${label}] opening canvas pixels never changed meaningfully (maxFrameDiff=${p.maxFrameDiff.toFixed(3)})`)
    if (mode === 'full') {
      assert(p.samples >= 18, `[${label}] expected continuous sampling across full opening, got only ${p.samples} frames`)
      assert(p.beats.length >= 4, `[${label}] expected multiple opening beats, saw ${JSON.stringify(p.beats)}`)
    }
    assert.equal(Number(report.canvasDataset.tiles), 136, `[${label}] expected 136 tiles on table`)

    console.log(
      `[PASS] ${engine.name()} ${label} (${width}x${height} ${mode}) ` +
      `samples=${p.samples}(intro=${p.introSamples},post=${p.postIntroSamples}) minA=${p.minAlpha} ` +
      `maxDiff=${p.maxFrameDiff.toFixed(2)} beats=${p.beats.length} env=${report.canvasDataset.environment}`
    )
  } catch (err) {
    const diag = await page.evaluate(() => ({
      probe: window.__teaProbe,
      hasTable: !!document.querySelector('.table'),
      rendered: document.querySelector('.table')?.getAttribute('data-rendered') ?? null,
      env: document.querySelector('canvas.physical-table')?.getAttribute('data-environment') ?? null,
    })).catch(() => null)
    console.error(`[FAIL] ${engine.name()} ${label}`, { issues, badResponses, externalUrls, diag })
    throw err
  } finally {
    await page.close()
  }
}

try {
  if(all){
    for(const venue of rooms){
      const phone=process.argv.includes('--phone')
      await runCase({label:venue,venue,width:phone?844:1280,height:phone?390:720,mode:'full'})
    }
  }else{
    await runCase({ label: 'desktop-full', width: 1280, height: 720, mode: 'full' })
    await runCase({ label: 'phone-full', width: 844, height: 390, mode: 'full' })
    await runCase({ label: 'phone-skip', width: 844, height: 390, mode: 'skip' })
    await runCase({ label: 'ultrawide-full', width: 740, height: 270, mode: 'full' })
    console.log(`${engine.name()} teahouse opening check passed (4/4 scenarios)`)
  }
} finally {
  await browser.close()
  server.closeAllConnections()
  server.close()
}
