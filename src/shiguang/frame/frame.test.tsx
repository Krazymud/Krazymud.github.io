// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mergeFrameLog, type FrameEvent, type FrameMove } from '../../vault/frameLog'
import { FrameGame } from './FrameGame'
import { MatchRoom } from './MatchRoom'
import { checkpointKey, clearCheckpoint, pruneCheckpoints, readCheckpoint, writeCheckpoint } from './checkpoint'
import { resetPhotoAssetsForTest } from './photoAssets'
import { photos } from './photoScenes'
import { action, COUNTDOWN, LEGACY_LIMIT, LIMIT, listGames, phaseOf, planFor, targets, type Match, type Mode } from './rules'
import { scenes } from './scenes'

// Deterministic marker-9 IDs where round 0 lands on a photo scene (>= 32) vs a vector scene (< 32).
function findMatchId(wantPhoto: boolean): string {
  for (let i = 0; i < 500; i++) {
    const id = `3aae2970-4021-9b22-80ce-e4fa21e4${i.toString(16).padStart(4, '0')}`
    const scene = planFor(id, 'blind', 0).scene
    if ((scene >= 32) === wantPhoto) return id
  }
  throw new Error('Could not find matching test id')
}
const PHOTO_MATCH_ID = findMatchId(true)
const VECTOR_MATCH_ID = findMatchId(false)
const LEGACY_MATCH_ID = '3aae2970-4021-4b22-80ce-e4fa21e45364'

type MockAssetPlan = {
  status?: number
  contentType?: string
  body?: Uint8Array<ArrayBuffer>
  decodeError?: boolean
  naturalWidth?: number
  naturalHeight?: number
}

function installAssetMocks(getPlan: (url: string, init?: RequestInit) => MockAssetPlan) {
  let blobSeq = 1
  const blobMeta = new Map<string, MockAssetPlan>()
  const fetchCalls: Array<{ url: string; cache?: RequestCache }> = []

  const origCreateObjectURL = URL.createObjectURL
  const origRevokeObjectURL = URL.revokeObjectURL
  const origImage = globalThis.Image

  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    fetchCalls.push({ url, cache: init?.cache })
    const atlas = photos.find(photo => photo.atlas === url)
    const plan = {
      naturalWidth: atlas?.atlasW ?? 960,
      naturalHeight: atlas?.atlasH ?? 640,
      ...getPlan(url, init),
    }
    const status = plan.status ?? 200
    const contentType = plan.contentType ?? 'image/webp'
    const bytes = plan.body ?? new Uint8Array([82, 73, 70, 70])
    const blob = new Blob([bytes], { type: contentType })
    ;(blob as unknown as { __plan?: MockAssetPlan }).__plan = plan
    return {
      ok: status >= 200 && status < 300,
      status,
      headers: { get: (k: string) => (k.toLowerCase() === 'content-type' ? contentType : null) },
      blob: async () => blob,
    } as unknown as Response
  }))

  URL.createObjectURL = vi.fn((blob: Blob | MediaSource) => {
    const url = `blob:frame-test-${blobSeq++}`
    const plan = (blob as unknown as { __plan?: MockAssetPlan }).__plan ?? {}
    blobMeta.set(url, plan)
    return url
  })
  URL.revokeObjectURL = vi.fn((url: string) => {
    blobMeta.delete(url)
  })

  class MockImage {
    decoding = 'async'
    naturalWidth = 0
    naturalHeight = 0
    onload: (() => void) | null = null
    onerror: (() => void) | null = null
    private _src = ''
    private _plan: MockAssetPlan = {}
    set src(value: string) {
      this._src = value
      const plan = blobMeta.get(value) ?? {}
      this._plan = plan
      queueMicrotask(() => {
        if (plan.decodeError) {
          this.onerror?.()
          return
        }
        this.naturalWidth = plan.naturalWidth ?? 0
        this.naturalHeight = plan.naturalHeight ?? 0
        this.onload?.()
      })
    }
    get src() {
      return this._src
    }
    decode() {
      if (this._plan.decodeError) return Promise.reject(new Error('decode failed'))
      return Promise.resolve()
    }
  }
  vi.stubGlobal('Image', MockImage)

  return {
    fetchCalls,
    restore() {
      URL.createObjectURL = origCreateObjectURL
      URL.revokeObjectURL = origRevokeObjectURL
      vi.stubGlobal('Image', origImage)
      vi.unstubAllGlobals()
    },
  }
}

function makeMatch(id: string, mode: Mode, extra: FrameEvent[] = []): Match {
  const events: FrameEvent[] = [
    { game: id, id: 'invite', role: 'girl', type: 'invite', round: 0, data: mode, at: 100 },
    ...extra,
  ]
  return listGames(mergeFrameLog(events))[0]
}

function tapBoardAt(x: number, y: number, sideIndex = 0) {
  const card = document.querySelectorAll('.df-card')[sideIndex] as HTMLElement
  const plane = card.firstElementChild as HTMLElement
  vi.spyOn(plane, 'getBoundingClientRect').mockReturnValue({
    left: 0,
    top: 0,
    width: 720,
    height: 480,
    right: 720,
    bottom: 480,
    x: 0,
    y: 0,
    toJSON: () => ({}),
  })
  card.setPointerCapture = vi.fn()
  fireEvent.pointerDown(card, { isPrimary: true, button: 0, pointerId: 1, clientX: x, clientY: y })
  fireEvent.pointerUp(card, { isPrimary: true, button: 0, pointerId: 1, clientX: x, clientY: y })
}

async function flushMicrotasks(n = 6) {
  for (let i = 0; i < n; i++) {
    await act(async () => {
      await Promise.resolve()
    })
  }
}

describe('Frame photo readiness gate, reload persistence, and legacy scoring UI', () => {
  let restoreAssets: (() => void) | null = null

  beforeEach(() => {
    localStorage.clear()
    resetPhotoAssetsForTest()
  })

  afterEach(() => {
    vi.useRealTimers()
    restoreAssets?.()
    restoreAssets = null
    resetPhotoAssetsForTest()
    localStorage.clear()
  })

  it('uses the same game name in the bar and heading and keeps the first scene playable', () => {
    render(<FrameGame log={[]} role="girl" setRole={vi.fn()} commit={vi.fn(async () => ({ ok: true }))} canWrite synced home={vi.fn()} />)
    const game = screen.getByTestId('frame-game')
    expect(game.querySelector('.df-bar strong')).toHaveTextContent('找不同')
    expect(game.querySelector('.df-bar .df-wordmark')).toBeNull()
    expect(screen.getByRole('heading', { level: 1, name: '找不同' })).toBeInTheDocument()
    expect(game).not.toHaveTextContent('差一帧')
    expect(game).not.toHaveTextContent('FRAME / 02')
    expect(game).not.toHaveTextContent('云鲸')
    expect(scenes[0].name).toBe('海湾晴休日')
    expect(scenes[0].spots).toHaveLength(18)
    expect(screen.getByRole('button', { name: '海湾晴休日' })).toBeInTheDocument()
  })

  it('keeps the clock stopped for a valid image of the wrong size and a stalled retry', async () => {
    vi.useFakeTimers()
    const mocks = installAssetMocks(url => url.endsWith('p.webp') ? { naturalWidth: 1 } : {})
    restoreAssets = mocks.restore
    render(<FrameGame log={[]} role="girl" setRole={vi.fn()} commit={vi.fn()} canWrite synced home={vi.fn()}/>)
    fireEvent.click(screen.getByRole('button', { name: '先练一局' }))
    await act(async () => { await vi.advanceTimersByTimeAsync(10) })
    expect(screen.getByRole('alert')).toHaveTextContent('尺寸不匹配')
    vi.mocked(fetch).mockImplementationOnce((_, init) => new Promise((_, reject) => {
      init?.signal?.addEventListener('abort', () => reject(new Error('timeout')))
    }))
    fireEvent.click(screen.getByRole('button', { name: '原题重试' }))
    await act(async () => { await vi.advanceTimersByTimeAsync(15_000) })
    expect(screen.getByRole('alert')).toHaveTextContent('加载超时')
    expect(screen.queryByTestId('frame-round')).not.toBeInTheDocument()
  })

  it('blocks solo photo practice on 503 atlas, retries same puzzle with reload cache, and uses decoded blob URLs without losing time', async () => {
    let atlasStatus = 503
    const mocks = installAssetMocks(url => (url.endsWith('p.webp') ? { status: atlasStatus } : { status: 200 }))
    restoreAssets = mocks.restore

    render(
      <FrameGame
        log={[]}
        role="girl"
        setRole={vi.fn()}
        commit={vi.fn(async () => ({ ok: true }))}
        canWrite
        synced
        home={vi.fn()}
      />,
    )

    // Default selected solo stage is scene 32 (photo scene p0).
    fireEvent.click(screen.getByRole('button', { name: '先练一局' }))

    await waitFor(() => {
      expect(screen.getByTestId('frame-asset-gate')).toBeInTheDocument()
      expect(screen.getByRole('alert')).toHaveTextContent(/HTTP 503/)
    })
    expect(screen.queryByTestId('frame-round')).not.toBeInTheDocument()

    const titleBeforeRetry = screen.getByText(/单人练习 · 托斯卡纳阳光咖啡座/)
    expect(titleBeforeRetry).toBeInTheDocument()

    // Now atlas succeeds; clicking 原题重试 reloads the failed atlas while reusing the decoded base image.
    atlasStatus = 200
    fireEvent.click(screen.getByRole('button', { name: '原题重试' }))

    await waitFor(() => {
      expect(screen.getByTestId('frame-round')).toBeInTheDocument()
    })
    expect(screen.getByTestId('frame-seconds')).toHaveTextContent('60 秒')
    // Base image fetched once, atlas retried with cache: 'reload'.
    expect(mocks.fetchCalls.filter(c => c.url === '/frame/p0.webp')).toHaveLength(1)
    const atlasCalls = mocks.fetchCalls.filter(c => c.url === '/frame/p0p.webp')
    expect(atlasCalls).toHaveLength(2)
    expect(atlasCalls[1].cache).toBe('reload')

    // All SVG <image> elements inside the playable board use decoded blob: URLs (no SVG re-fetch).
    const images = [...document.querySelectorAll('.df-pair svg image')]
    expect(images.length).toBeGreaterThanOrEqual(2)
    for (const img of images) {
      expect(img.getAttribute('href')).toMatch(/^blob:frame-test-/)
    }
  })

  it('blocks hide conceal and blind ready/countdown on decode error without forfeiting, then proceeds after retry', async () => {
    let failDecode = true
    const mocks = installAssetMocks(url => (url.endsWith('p.webp') ? { decodeError: failDecode } : { status: 200 }))
    restoreAssets = mocks.restore

    const send = vi.fn(async () => true)
    const hideMatch = makeMatch(PHOTO_MATCH_ID, 'hide')
    const { rerender } = render(
      <MatchRoom
        match={hideMatch}
        role="girl"
        swap={vi.fn()}
        send={send}
        busy={false}
        online
        couch={false}
        back={vi.fn()}
        beep={vi.fn()}
        rematch={vi.fn()}
      />,
    )

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/解码/)
    })
    expect(screen.queryByRole('button', { name: '藏好并准备' })).not.toBeInTheDocument()
    expect(send).not.toHaveBeenCalled()

    // Switch to blind mode where both players are ALREADY ready: must still block countdown until decoded!
    const readyBothMatch = makeMatch(PHOTO_MATCH_ID, 'blind', [
      { game: PHOTO_MATCH_ID, id: 'r1', role: 'girl', type: 'ready', round: 0, data: JSON.stringify({ n: 0 }), at: 200 },
      { game: PHOTO_MATCH_ID, id: 'r2', role: 'boy', type: 'ready', round: 0, data: JSON.stringify({ n: 0 }), at: 300 },
    ])
    rerender(
      <MatchRoom
        match={readyBothMatch}
        role="girl"
        swap={vi.fn()}
        send={send}
        busy={false}
        online
        couch={false}
        back={vi.fn()}
        beep={vi.fn()}
        rematch={vi.fn()}
      />,
    )

    await waitFor(() => {
      expect(screen.getByTestId('frame-asset-gate')).toBeInTheDocument()
    })
    expect(screen.queryByTestId('frame-countdown')).not.toBeInTheDocument()
    expect(screen.queryByTestId('frame-round')).not.toBeInTheDocument()
    expect(send).not.toHaveBeenCalled()

    // Fix decode and retry -> countdown starts now!
    failDecode = false
    fireEvent.click(screen.getByRole('button', { name: '原题重试' }))

    await waitFor(() => {
      expect(screen.getByTestId('frame-countdown')).toBeInTheDocument()
    })
  })

  it('keeps vector scenes immediately ready without fetching photos and preserves photo motion freeze', async () => {
    const mocks = installAssetMocks(() => ({ status: 200 }))
    restoreAssets = mocks.restore

    const vectorMatch = makeMatch(VECTOR_MATCH_ID, 'blind')
    render(
      <MatchRoom
        match={vectorMatch}
        role="girl"
        swap={vi.fn()}
        send={vi.fn(async () => true)}
        busy={false}
        online
        couch={false}
        back={vi.fn()}
        beep={vi.fn()}
        rematch={vi.fn()}
      />,
    )
    expect(screen.getByRole('button', { name: '准备开赛' })).toBeEnabled()
    expect(screen.getByText(/在「找不同」里进入同一场/)).toBeInTheDocument()
    expect(screen.queryByText(/差一帧/)).not.toBeInTheDocument()
    expect(mocks.fetchCalls).toHaveLength(0)

    // Photo motion solo: loads assets, renders .df-blink, freeze button locks as 已用.
    const { unmount } = render(
      <FrameGame
        log={[]}
        role="girl"
        setRole={vi.fn()}
        commit={vi.fn(async () => ({ ok: true }))}
        canWrite
        synced
        home={vi.fn()}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: '动态找茬' }))
    fireEvent.click(screen.getByRole('button', { name: '先练一局' }))
    await waitFor(() => {
      expect(screen.getByTestId('frame-round')).toBeInTheDocument()
    })
    expect(document.querySelectorAll('.df-card .df-blink')).toHaveLength(4)
    const freezeBtn = screen.getByRole('button', { name: '定格 2 秒' })
    fireEvent.click(freezeBtn)
    expect(screen.getByRole('button', { name: '已用' })).toBeDisabled()
    unmount()
  })

  it('preserves countdown, hits, miss penalty, and freeze across reload in motion duel without aborting peer or relying on peer clock', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-23T10:00:00.000Z'))

    // Peer ready timestamp is 5 minutes in the future (clock skew) — must NOT affect local timer.
    const peerClockSkew = Date.now() + 300_000
    const match = makeMatch(VECTOR_MATCH_ID, 'motion', [
      { game: VECTOR_MATCH_ID, id: 'r1', role: 'girl', type: 'ready', round: 0, data: JSON.stringify({ n: 0 }), at: Date.now() - 1000 },
      { game: VECTOR_MATCH_ID, id: 'r2', role: 'boy', type: 'ready', round: 0, data: JSON.stringify({ n: 0 }), at: peerClockSkew },
    ])
    const sent: FrameMove[] = []
    const send = vi.fn(async (move: FrameMove) => {
      sent.push(move)
      return true
    })

    const first = render(
      <MatchRoom
        match={match}
        role="girl"
        swap={vi.fn()}
        send={send}
        busy={false}
        online
        couch={false}
        back={vi.fn()}
        beep={vi.fn()}
        rematch={vi.fn()}
      />,
    )

    // 3s countdown -> active round
    expect(screen.getByTestId('frame-countdown')).toBeInTheDocument()
    await act(async () => {
      vi.advanceTimersByTime(COUNTDOWN + 50)
    })
    expect(screen.getByTestId('frame-round')).toBeInTheDocument()

    // Advance 10s, hit target 0, advance 2s, freeze, advance 0.5s, miss tap (starts 1.5s penalty).
    await act(async () => {
      vi.advanceTimersByTime(10_000)
    })
    const plan = phaseOf(match, 0).plan
    const spot0 = scenes[plan.scene].spots[targets(plan, 'girl')[0]]
    const spot1 = scenes[plan.scene].spots[targets(plan, 'girl')[1]]
    tapBoardAt(spot0.x, spot0.y)
    expect(screen.getByTestId('frame-found')).toHaveTextContent('1 / 7')

    await act(async () => {
      vi.advanceTimersByTime(2_000)
    })
    fireEvent.click(screen.getByRole('button', { name: '定格 2 秒' }))
    expect(screen.getByRole('button', { name: '已用' })).toBeDisabled()

    await act(async () => {
      vi.advanceTimersByTime(500)
    })
    // Tap an empty corner (guaranteed away from spots since spots stay inside radius margin).
    tapBoardAt(2, 2)
    expect(screen.getByRole('status')).toHaveTextContent(/误点 ·/)

    // Simulate reload: unmount, advance 500ms, remount.
    first.unmount()
    await act(async () => {
      vi.advanceTimersByTime(500)
    })
    // No abort was sent; peer is completely undisturbed.
    expect(sent).toHaveLength(0)

    const second = render(
      <MatchRoom
        match={match}
        role="girl"
        swap={vi.fn()}
        send={send}
        busy={false}
        online
        couch={false}
        back={vi.fn()}
        beep={vi.fn()}
        rematch={vi.fn()}
      />,
    )

    // Restored directly into PlayRound with ~47s left (NOT 60s!), 1/7 found, freeze still used, miss penalty still active!
    expect(second.getByTestId('frame-round')).toBeInTheDocument()
    const secText = second.getByTestId('frame-seconds').textContent ?? ''
    const remainingSec = Number.parseInt(secText, 10)
    expect(remainingSec).toBeGreaterThanOrEqual(46)
    expect(remainingSec).toBeLessThanOrEqual(48)
    expect(second.getByTestId('frame-found')).toHaveTextContent('1 / 7')
    expect(second.getByRole('button', { name: '已用' })).toBeDisabled()
    expect(second.getByRole('status')).toHaveTextContent(/误点 ·/)

    // Trying to tap spot1 during restored penalty is rejected!
    tapBoardAt(spot1.x, spot1.y)
    expect(second.getByTestId('frame-found')).toHaveTextContent('1 / 7')

    // After penalty finishes (1.1s later), spot1 registers.
    await act(async () => {
      vi.advanceTimersByTime(1_100)
    })
    tapBoardAt(spot1.x, spot1.y)
    expect(second.getByTestId('frame-found')).toHaveTextContent('2 / 7')

    // Now simulate background/reload expiry: unmount, advance past 60s, remount -> auto-submits 2 hits!
    second.unmount()
    await act(async () => {
      vi.advanceTimersByTime(55_000)
    })

    const third = render(
      <MatchRoom
        match={match}
        role="girl"
        swap={vi.fn()}
        send={send}
        busy={false}
        online
        couch={false}
        back={vi.fn()}
        beep={vi.fn()}
        rematch={vi.fn()}
      />,
    )
    await flushMicrotasks()

    expect(sent).toHaveLength(1)
    expect(sent[0].type).toBe('finish')
    const submitted = JSON.parse(sent[0].data).value
    expect(submitted.end).toBe(LIMIT)
    expect(submitted.taps.filter((t: number[]) => t[1] >= 0)).toHaveLength(2)
    expect(submitted.freeze).toBeTypeOf('number')

    // Once finish event is recorded in log (including offline local vault), re-entering cannot replay & checkpoint is cleared.
    const completedMatch = makeMatch(VECTOR_MATCH_ID, 'motion', [
      ...match.events.filter(e => e.type !== 'invite'),
      { ...sent[0], id: 'f1', role: 'girl', at: Date.now() },
    ])
    third.rerender(
      <MatchRoom
        match={completedMatch}
        role="girl"
        swap={vi.fn()}
        send={send}
        busy={false}
        online={false}
        couch={false}
        back={vi.fn()}
        beep={vi.fn()}
        rematch={vi.fn()}
      />,
    )
    expect(third.getByText('成绩已封存')).toBeInTheDocument()
    expect(third.queryByTestId('frame-round')).not.toBeInTheDocument()
    expect(localStorage.getItem(checkpointKey(VECTOR_MATCH_ID, 'girl', 0, 0))).toBeNull()
  })

  it('recovers ghost round on reload instead of forfeiting as interrupted, and skips prior round replay on round 2 reload', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-23T11:00:00.000Z'))

    // Ghost round 0 already completed by both; round 1 started by girl.
    const baseEvents: FrameEvent[] = [
      { game: VECTOR_MATCH_ID, id: 'f0g', role: 'girl', type: 'finish', round: 0, data: JSON.stringify({ n: 0, value: { taps: [], end: LIMIT } }), at: 200 },
      { game: VECTOR_MATCH_ID, id: 'f0b', role: 'boy', type: 'finish', round: 0, data: JSON.stringify({ n: 0, value: { taps: [], end: LIMIT } }), at: 300 },
      { game: VECTOR_MATCH_ID, id: 's1g', role: 'girl', type: 'start', round: 1, data: JSON.stringify({ n: 0 }), at: 400 },
    ]
    const match = makeMatch(VECTOR_MATCH_ID, 'ghost', baseEvents)
    const p1 = phaseOf(match, 1)
    const spot = scenes[p1.plan.scene].spots[targets(p1.plan, 'girl')[0]]

    // Saved local checkpoint for round 1 with 1 hit and 20s elapsed.
    writeCheckpoint({
      v: 1,
      game: VECTOR_MATCH_ID,
      role: 'girl',
      round: 1,
      attempt: 0,
      scene: p1.plan.scene,
      limit: LIMIT,
      startedAt: Date.now() - 20_000,
      taps: [[5_000, targets(p1.plan, 'girl')[0], spot.x, spot.y]],
      updatedAt: Date.now() - 10_000,
    })

    render(
      <MatchRoom
        match={match}
        role="girl"
        swap={vi.fn()}
        send={vi.fn(async () => true)}
        busy={false}
        online
        couch={false}
        back={vi.fn()}
        beep={vi.fn()}
        rematch={vi.fn()}
      />,
    )

    // Must resume round 1 PlayRound directly (neither round 0 Replay nor "这轮已中断")!
    expect(screen.getByTestId('frame-round')).toBeInTheDocument()
    expect(screen.queryByTestId('frame-review')).not.toBeInTheDocument()
    expect(screen.queryByText('这轮已中断')).not.toBeInTheDocument()
    expect(screen.getByTestId('frame-found')).toHaveTextContent('1 / 7')
    expect(screen.getByTestId('frame-seconds')).toHaveTextContent('40 秒')
  })

  it('locks failed finish submission across reload so user must retry submitting rather than replaying', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-23T12:00:00.000Z'))

    const match = makeMatch(VECTOR_MATCH_ID, 'ghost', [
      { game: VECTOR_MATCH_ID, id: 's0', role: 'girl', type: 'start', round: 0, data: JSON.stringify({ n: 0 }), at: 200 },
    ])
    const p0 = phaseOf(match, 0)
    const targetId = targets(p0.plan, 'girl')[0]
    const spot = scenes[p0.plan.scene].spots[targetId]

    writeCheckpoint({
      v: 1,
      game: VECTOR_MATCH_ID,
      role: 'girl',
      round: 0,
      attempt: 0,
      scene: p0.plan.scene,
      limit: LIMIT,
      startedAt: Date.now() - 15_000,
      taps: [[4_000, targetId, spot.x, spot.y]],
      updatedAt: Date.now() - 10_000,
    })

    let allowCommit = false
    const committed: FrameMove[] = []
    const send = vi.fn(async (move: FrameMove) => {
      if (!allowCommit) return false
      committed.push(move)
      return true
    })

    const first = render(
      <MatchRoom
        match={match}
        role="girl"
        swap={vi.fn()}
        send={send}
        busy={false}
        online={false}
        couch={false}
        back={vi.fn()}
        beep={vi.fn()}
        rematch={vi.fn()}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: '交卷' }))
    fireEvent.click(screen.getByRole('button', { name: '确认交卷' }))
    await flushMicrotasks()

    expect(screen.getByRole('button', { name: '重新提交' })).toBeInTheDocument()
    first.unmount()

    // Reload while commit still failing -> auto-tries pendingRun, fails into retry screen, NEVER opens PlayRound!
    const second = render(
      <MatchRoom
        match={match}
        role="girl"
        swap={vi.fn()}
        send={send}
        busy={false}
        online={false}
        couch={false}
        back={vi.fn()}
        beep={vi.fn()}
        rematch={vi.fn()}
      />,
    )
    await flushMicrotasks()
    expect(second.queryByTestId('frame-round')).not.toBeInTheDocument()
    expect(second.getByRole('button', { name: '重新提交' })).toBeInTheDocument()

    // Network/write recovers -> retry succeeds and clears checkpoint.
    allowCommit = true
    fireEvent.click(second.getByRole('button', { name: '重新提交' }))
    await flushMicrotasks()
    expect(committed).toHaveLength(1)
    expect(JSON.parse(committed[0].data).value.taps).toHaveLength(1)
    expect(localStorage.getItem(checkpointKey(VECTOR_MATCH_ID, 'girl', 0, 0))).toBeNull()
  })

  it('isolates checkpoints by match/role/round/attempt, rejects tampered data, and prunes stale entries', () => {
    const match = makeMatch(VECTOR_MATCH_ID, 'blind')
    const p0 = phaseOf(match, 0)
    const now = Date.now()
    const id0 = targets(p0.plan, 'girl')[0]
    const spot0 = scenes[p0.plan.scene].spots[id0]

    writeCheckpoint({
      v: 1,
      game: VECTOR_MATCH_ID,
      role: 'girl',
      round: 0,
      attempt: 0,
      scene: p0.plan.scene,
      limit: LIMIT,
      startedAt: now - 5000,
      taps: [[2000, id0, spot0.x, spot0.y]],
      updatedAt: now,
    })

    // Boy role & attempt 1 are strictly isolated from girl attempt 0.
    expect(readCheckpoint(VECTOR_MATCH_ID, 'boy', p0, LIMIT, now)).toBeNull()
    expect(readCheckpoint(VECTOR_MATCH_ID, 'girl', { ...p0, attempt: 1 }, LIMIT, now)).toBeNull()
    expect(readCheckpoint(VECTOR_MATCH_ID, 'girl', p0, LIMIT, now)?.taps).toHaveLength(1)

    // Tampered tap (duplicate hit) is rejected and deleted.
    localStorage.setItem(
      checkpointKey(VECTOR_MATCH_ID, 'boy', 0, 0),
      JSON.stringify({
        v: 1,
        game: VECTOR_MATCH_ID,
        role: 'boy',
        round: 0,
        attempt: 0,
        scene: p0.plan.scene,
        limit: LIMIT,
        startedAt: now - 5000,
        taps: [[1000, id0, spot0.x, spot0.y], [2000, id0, spot0.x, spot0.y]],
        updatedAt: now,
      }),
    )
    expect(readCheckpoint(VECTOR_MATCH_ID, 'boy', p0, LIMIT, now)).toBeNull()
    expect(localStorage.getItem(checkpointKey(VECTOR_MATCH_ID, 'boy', 0, 0))).toBeNull()

    // Prune cleans up checkpoints for aborted attempt.
    const aborted = makeMatch(VECTOR_MATCH_ID, 'blind', [
      { game: VECTOR_MATCH_ID, id: 'ab', role: 'girl', type: 'abort', round: 0, data: JSON.stringify({ n: 0 }), at: now },
    ])
    pruneCheckpoints([aborted], now)
    expect(localStorage.getItem(checkpointKey(VECTOR_MATCH_ID, 'girl', 0, 0))).toBeNull()
    clearCheckpoint(VECTOR_MATCH_ID, 'girl', 0, 0)
  })

  it('renders legacy match final score and per-spot hide replay without flipping winner or reopening', () => {
    const events: FrameEvent[] = []
    const base = makeMatch(LEGACY_MATCH_ID, 'hide')
    for (let r = 0; r < 3; r++) {
      const mNow = makeMatch(LEGACY_MATCH_ID, 'hide', events)
      const plan = phaseOf(mNow, r).plan
      events.push(
        { ...action(base, { round: r, attempt: 0 }, 'hide', plan.candidates.girl[0]), id: `hg${r}`, role: 'girl', at: 1000 + r * 100 },
        { ...action(base, { round: r, attempt: 0 }, 'hide', plan.candidates.boy[0]), id: `hb${r}`, role: 'boy', at: 1010 + r * 100 },
      )
      const afterHide = phaseOf(makeMatch(LEGACY_MATCH_ID, 'hide', events), r).plan
      const girlHits = [...afterHide.common.slice(0, 5), afterHide.bonus.girl!].map((id, k) => {
        const s = scenes[afterHide.scene].spots[id]
        return [1000 + k * 400, id, s.x, s.y]
      })
      const boyHits = [...afterHide.common, afterHide.bonus.boy!].map((id, k) => {
        const s = scenes[afterHide.scene].spots[id]
        return [15000 + k * 800, id, s.x, s.y]
      })
      events.push(
        { ...action(base, { round: r, attempt: 0 }, 'finish', { taps: girlHits, end: LEGACY_LIMIT }), id: `fg${r}`, role: 'girl', at: 2000 + r * 100 },
        { ...action(base, { round: r, attempt: 0 }, 'finish', { taps: boyHits, end: 25000 }), id: `fb${r}`, role: 'boy', at: 2010 + r * 100 },
      )
    }
    // Each round legacy points: girl wins 5 common (5) + her trap (2) = 7; boy wins 1 common (1) + his trap (2) = 3 => 21:9 girl wins!
    // Under new race scoring boy finished 7/7 vs girl 6/7 every round => would have flipped to 0:3 boy!
    const legacyMatch = makeMatch(LEGACY_MATCH_ID, 'hide', events)
    render(
      <MatchRoom
        match={legacyMatch}
        role="girl"
        swap={vi.fn()}
        send={vi.fn(async () => true)}
        busy={false}
        online
        couch={false}
        back={vi.fn()}
        beep={vi.fn()}
        rematch={vi.fn()}
      />,
    )

    expect(screen.getByTestId('frame-final')).toBeInTheDocument()
    expect(screen.getByText(/最终比分/)).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: '女生获胜' })).toBeInTheDocument()
    expect(screen.getByTestId('frame-final')).toHaveTextContent('21 ∶ 9')
    expect(screen.getByTestId('frame-review')).toHaveTextContent('她 7')
    expect(screen.getByTestId('frame-review')).toHaveTextContent('3 他')
    expect(screen.getByTestId('frame-review')).toHaveTextContent('×2')
  })

  it('auto-submits saved progress when a photo round expires while retrying a 503 reload, and preserves tiebreaker reload state', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-23T13:00:00.000Z'))

    // Photo round already active with 1 saved hit, reload encounters 503 -> does NOT reset timer, and auto-submits saved hit upon expiry.
    const mocks = installAssetMocks(() => ({ status: 503 }))
    restoreAssets = mocks.restore

    const photoMatch = makeMatch(PHOTO_MATCH_ID, 'blind', [
      { game: PHOTO_MATCH_ID, id: 'r1', role: 'girl', type: 'ready', round: 0, data: JSON.stringify({ n: 0 }), at: 100 },
      { game: PHOTO_MATCH_ID, id: 'r2', role: 'boy', type: 'ready', round: 0, data: JSON.stringify({ n: 0 }), at: 110 },
    ])
    const p0 = phaseOf(photoMatch, 0)
    const id0 = targets(p0.plan, 'girl')[0]
    const spot0 = scenes[p0.plan.scene].spots[id0]
    writeCheckpoint({
      v: 1,
      game: PHOTO_MATCH_ID,
      role: 'girl',
      round: 0,
      attempt: 0,
      scene: p0.plan.scene,
      limit: LIMIT,
      startedAt: Date.now() - 55_000,
      taps: [[8_000, id0, spot0.x, spot0.y]],
      updatedAt: Date.now() - 10_000,
    })

    const sent: FrameMove[] = []
    const send = vi.fn(async (move: FrameMove) => {
      sent.push(move)
      return true
    })

    const view = render(
      <MatchRoom
        match={photoMatch}
        role="girl"
        swap={vi.fn()}
        send={send}
        busy={false}
        online
        couch={false}
        back={vi.fn()}
        beep={vi.fn()}
        rematch={vi.fn()}
      />,
    )
    await flushMicrotasks()

    expect(view.getByTestId('frame-asset-gate')).toBeInTheDocument()
    expect(view.getByText(/比赛还剩 5 秒/)).toBeInTheDocument()
    expect(sent).toHaveLength(0)

    // Advance 6s past limit while still blocked on 503 -> auto-submits the 1 saved hit!
    await act(async () => {
      vi.advanceTimersByTime(6_000)
    })
    await flushMicrotasks()

    expect(sent).toHaveLength(1)
    expect(sent[0].type).toBe('finish')
    const submitted = JSON.parse(sent[0].data).value
    expect(submitted.end).toBe(LIMIT)
    expect(submitted.taps).toHaveLength(1)
    view.unmount()

    // Also verify sudden-death tiebreaker round (round 3) preserves countdown & miss penalty across reload.
    const tieEvents: FrameEvent[] = []
    for (let r = 0; r < 3; r++) {
      tieEvents.push(
        { game: VECTOR_MATCH_ID, id: `tg${r}`, role: 'girl', type: 'finish', round: r, data: JSON.stringify({ n: 0, value: { taps: [], end: LIMIT } }), at: 200 + r * 10 },
        { game: VECTOR_MATCH_ID, id: `tb${r}`, role: 'boy', type: 'finish', round: r, data: JSON.stringify({ n: 0, value: { taps: [], end: LIMIT } }), at: 205 + r * 10 },
      )
    }
    tieEvents.push(
      { game: VECTOR_MATCH_ID, id: 'tr1', role: 'girl', type: 'ready', round: 3, data: JSON.stringify({ n: 0 }), at: 500 },
      { game: VECTOR_MATCH_ID, id: 'tr2', role: 'boy', type: 'ready', round: 3, data: JSON.stringify({ n: 0 }), at: 510 },
    )
    const tieMatch = makeMatch(VECTOR_MATCH_ID, 'blind', tieEvents)
    const p3 = phaseOf(tieMatch, 3)
    expect(p3.plan.tie).toBe(true)
    expect(p3.plan.common).toHaveLength(1)
    writeCheckpoint({
      v: 1,
      game: VECTOR_MATCH_ID,
      role: 'girl',
      round: 3,
      attempt: 0,
      scene: p3.plan.scene,
      limit: LIMIT,
      startedAt: Date.now() - 12_000,
      taps: [[11_500, -1, 5, 5]],
      updatedAt: Date.now() - 500,
    })

    // Ensure round 3 scene (might be photo or vector) succeeds if photo
    mocks.restore()
    const okMocks = installAssetMocks(() => ({ status: 200 }))
    restoreAssets = okMocks.restore

    const tieView = render(
      <MatchRoom
        match={tieMatch}
        role="girl"
        swap={vi.fn()}
        send={vi.fn(async () => true)}
        busy={false}
        online
        couch={false}
        back={vi.fn()}
        beep={vi.fn()}
        rematch={vi.fn()}
      />,
    )
    await flushMicrotasks()
    expect(tieView.getByTestId('frame-round')).toBeInTheDocument()
    expect(tieView.getByTestId('frame-found')).toHaveTextContent('0 / 1')
    expect(tieView.getByTestId('frame-seconds')).toHaveTextContent('48 秒')
    expect(tieView.getByRole('status')).toHaveTextContent(/误点 ·/)
  })
})
