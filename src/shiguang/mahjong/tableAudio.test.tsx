import { act, fireEvent, render, renderHook, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createNativeMixer, useTableAudio, type AudioIssue } from './tableAudio'
import { SoundPanel } from './SoundPanel'
import { createMatch, play, type Match } from './engine'

class FakeAudioElement {
  src: string
  preload = ''
  loop = false
  volume = 1
  muted = false
  paused = true
  ended = false
  seeking = false
  readyState = 0
  currentTime = 0
  error: { code: number; message?: string } | null = null
  onloadedmetadata: (() => void) | null = null
  onloadeddata: (() => void) | null = null
  oncanplay: (() => void) | null = null
  onplaying: (() => void) | null = null
  onseeked: (() => void) | null = null
  ontimeupdate: (() => void) | null = null
  onended: (() => void) | null = null
  onerror: (() => void) | null = null
  playMock: () => Promise<void>
  pauseCalls = 0
  playCalls = 0

  constructor(src: string, playBehavior?: (el: FakeAudioElement) => Promise<void>) {
    this.src = src
    this.playMock = () => {
      this.playCalls += 1
      this.paused = false
      return playBehavior ? playBehavior(this) : Promise.resolve()
    }
  }

  play() {
    return this.playMock()
  }

  pause() {
    this.paused = true
    this.pauseCalls += 1
  }

  removeAttribute(name: string) {
    if (name === 'src') this.src = ''
  }
}

function SoundPanelHarness() {
  const mix = useTableAudio(null)
  return <SoundPanel mix={mix} />
}

describe('麻将牌桌原生播放与报牌', () => {
  const created: FakeAudioElement[] = []
  let playFactory: ((el: FakeAudioElement) => Promise<void>) | undefined
  let originalAudioContext: typeof AudioContext | undefined

  beforeEach(() => {
    created.length = 0
    playFactory = undefined
    localStorage.clear()
    originalAudioContext = globalThis.AudioContext
    // Force native audio path (matching Windows Playwright WebKit without AudioContext).
    vi.stubGlobal('AudioContext', undefined)
    vi.stubGlobal(
      'Audio',
      class {
        constructor(src: string) {
          const el = new FakeAudioElement(src, (inst) =>
            playFactory ? playFactory(inst) : Promise.resolve(),
          )
          created.push(el)
          return el
        }
      },
    )
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    if (originalAudioContext) globalThis.AudioContext = originalAudioContext
    localStorage.clear()
  })

  it('原生播放器轮播两首配乐，禁用时停止，离开后不再切歌', () => {
    vi.useFakeTimers()
    const levels = {music:25,effects:0,voice:0}
    const changed = vi.fn()
    const mixer = createNativeMixer(levels,vi.fn(),{trackChanged:changed})
    mixer.unlock()
    const bed=created[0]
    expect(bed.loop).toBe(false)
    expect(bed.src).toContain('riverside.mp3')
    const firstEnd=bed.onended!
    firstEnd()
    expect(bed.src).toContain('lanterns.mp3')
    firstEnd()
    expect(changed).toHaveBeenCalledTimes(1)
    bed.onended!()
    expect(bed.src).toContain('riverside.mp3')
    mixer.set({...levels,music:0})
    expect(bed.paused).toBe(true)
    mixer.set(levels)
    mixer.nextTrack()
    expect(bed.src).toContain('lanterns.mp3')
    const stale=bed.onended!
    mixer.dispose()
    stale()
    expect(changed.mock.calls).toEqual([[1],[0],[1]])
    expect(vi.getTimerCount()).toBe(0)
  })

  it('快速追胡进入抢杠判定时取消上一次胡牌的猫叫，保留配乐', async () => {
    vi.useFakeTimers()
    const guard = [0,1,2,3,4,5,6,7,8,8,8,11,12,13]
    const chasing = [7,9,9,12,13,13,14,15,15,16,16,17,21]
    const pool = Array.from({length:136}, (_,i)=>i)
    const take = (f:number)=>pool.splice(pool.findIndex(t=>Math.floor(t/4)===f),1)[0]
    const deck = Array.from({length:27}, (_,i)=>take((i%2 ? chasing : guard)[i>>1]))
    deck.push(take(10),take(13),take(17),...pool)
    let g = createMatch(0,deck)
    for(const s of [0,1] as const)g=play(g,s,{type:'swap',tiles:[]})
    g=play(g,0,{type:'discard',tile:g.round.players[0].hand.at(-1)!})
    g=play(g,1,{type:'pong'})
    g=play(g,1,{type:'discard',tile:g.round.players[1].hand.at(-1)!})
    const hook = renderHook((match:Match)=>useTableAudio(match),{initialProps:g})
    act(()=>hook.result.current.unlock())
    const first=play(g,0,{type:'hu'})
    hook.rerender(first)
    await vi.advanceTimersByTimeAsync(180)
    const chase=play(first,1,{type:'chase'})
    hook.rerender(chase)
    const rob=play(chase,1,{type:'kong',face:13})
    expect(rob.round.phase).toBe('rob')
    hook.rerender(rob)
    await vi.advanceTimersByTimeAsync(1300)
    expect(created.some(el=>el.src.includes('hu.mp3'))).toBe(true)
    expect(created.some(el=>/mew|kong/.test(el.src))).toBe(false)
    expect(created.find(el=>el.src.includes('riverside'))?.paused).toBe(false)
    hook.rerender(play(rob,0,{type:'pass'}))
    await vi.advanceTimersByTimeAsync(100)
    expect(created.filter(el=>el.src.includes('kong.mp3'))).toHaveLength(1)
    const reel=created.find(el=>el.src.includes('bamboo'))!
    expect(reel.playCalls).toBe(1)
    // A cold WebKit player must not seek or emit the first slot before metadata.
    expect(reel.currentTime).toBe(0)
    expect(reel.muted).toBe(true)
    reel.readyState=2
    reel.onloadedmetadata?.()
    expect(reel.currentTime).toBe(14)
    reel.onseeked?.()
    reel.onplaying?.()
    expect(reel.muted).toBe(false)
    hook.unmount()
  })

  it('元数据前静音，定位成功后播放指定报牌并在段尾停止', () => {
    vi.useFakeTimers()
    const issues: AudioIssue[] = []
    const mixer = createNativeMixer({ music: 0, voice: 80, effects: 0 }, (issue) => issues.push(issue), {
      timeoutMs: 1200,
    })

    // Simulate an audio element whose currentTime stays 0 until readyState >= 1.
    playFactory = (el) => {
      // Simulate browser ignoring currentTime write before loadedmetadata
      if (el.readyState === 0) el.currentTime = 0
      return Promise.resolve()
    }

    mixer.play({ seat: 1, call: '杠' }) // bamboo slot 1 -> offset 2.0s
    vi.advanceTimersByTime(70)
    expect(created).toHaveLength(1)
    const voiceEl = created[0]
    // Before metadata loads, seek has not landed -> muted so slot 0 never bleeds.
    expect(voiceEl.volume).toBe(0)
    expect(voiceEl.muted).toBe(true)

    // Metadata arrives -> delayed seek moves to offset 2.0s and enters seeking.
    voiceEl.readyState = 2
    voiceEl.seeking = true
    voiceEl.onloadedmetadata?.()
    expect(voiceEl.currentTime).toBe(2)
    expect(voiceEl.volume).toBe(0)
    expect(voiceEl.muted).toBe(true)

    // Seek completes & playing fires at 2.0s -> unmutes; time advances -> clears timeout.
    voiceEl.seeking = false
    voiceEl.onseeked?.()
    voiceEl.onplaying?.()
    expect(voiceEl.volume).toBeCloseTo(0.8)
    expect(voiceEl.muted).toBe(false)

    voiceEl.currentTime = 2.2
    voiceEl.ontimeupdate?.()
    // Advance past timeoutMs: must NOT timeout because real time progression occurred.
    vi.advanceTimersByTime(1300)
    expect(issues).toEqual([])

    // Reaching end of 2s voice slot (2.0 + 1.80 = 3.80s) pauses automatically.
    voiceEl.currentTime = 3.81
    voiceEl.ontimeupdate?.()
    expect(voiceEl.paused).toBe(true)

    mixer.dispose()
  })

  it('手指点试听的同一次操作内就请求报牌，普通牌局仍保留音效和人声间隔', () => {
    vi.useFakeTimers()
    const mixer = createNativeMixer({ music: 0, voice: 80, effects: 0 }, vi.fn())
    mixer.play({ seat: 0, call: '自摸' }, true)
    expect(created[0]?.playCalls).toBe(1)
    mixer.play({ seat: 1, call: '杠' })
    expect(created).toHaveLength(1)
    vi.advanceTimersByTime(60)
    expect(created[1]?.playCalls).toBe(1)
    mixer.dispose()
  })

  it('无法启动 Web Audio 时，仍然能在本次手势内试播', () => {
    vi.stubGlobal('AudioContext', class { constructor() { throw new DOMException('unavailable', 'NotSupportedError') } })
    const hook = renderHook(() => useTableAudio(null))
    act(() => hook.result.current.preview({ seat: 0, call: '自摸' }))
    expect(created.find(el => el.src.includes('jade'))?.playCalls).toBe(1)
    expect(hook.result.current.error).toBe(false)
    expect(hook.result.current.webAudio).toBe(false)
    hook.unmount()
  })

  it('页面缓存恢复时重新启动配乐，不重放离开前的报牌', () => {
    vi.useFakeTimers()
    const hook = renderHook(() => useTableAudio(null))
    act(() => hook.result.current.preview({ seat: 1, call: '胡了' }))
    const bed = created.find(el => el.src.includes('riverside'))!
    expect(bed.playCalls).toBe(1)
    act(() => { window.dispatchEvent(new Event('pagehide')) })
    expect(bed.paused).toBe(true)
    act(() => { window.dispatchEvent(new Event('pageshow')) })
    expect(bed.playCalls).toBe(2)
    vi.advanceTimersByTime(1500)
    expect(created.some(el => el.src.includes('mew'))).toBe(false)
    hook.unmount()
  })

  it('readyState=0 卡死以及未推进时间的 playing 均会触发 timeout，而不是误判出声', () => {
    vi.useFakeTimers()
    const issues: AudioIssue[] = []
    const mixer = createNativeMixer({ music: 0, voice: 80, effects: 0 }, (issue) => issues.push(issue), {
      timeoutMs: 800,
    })

    // Case 1: stuck at readyState=0, play() hangs forever.
    playFactory = () => new Promise<void>(() => {})
    mixer.play({ seat: 0, call: '碰' })
    vi.advanceTimersByTime(70)
    const stuckEl = created[0]
    expect(stuckEl.readyState).toBe(0)
    vi.advanceTimersByTime(820)
    expect(issues).toEqual(['timeout'])
    expect(stuckEl.paused).toBe(true)

    // Case 2: playing fires at readyState=2, but currentTime stays frozen (no advancement).
    issues.length = 0
    playFactory = () => Promise.resolve()
    mixer.retry()
    mixer.play({ seat: 0, call: '碰' })
    vi.advanceTimersByTime(70)
    const frozenEl = created[1]
    expect(frozenEl).not.toBe(stuckEl) // retry discarded dead element
    frozenEl.readyState = 2
    frozenEl.currentTime = 0
    frozenEl.onplaying?.()
    // Fire timeupdate with NO time progression!
    frozenEl.ontimeupdate?.()
    vi.advanceTimersByTime(820)
    expect(issues).toEqual(['timeout'])
    expect(frozenEl.paused).toBe(true)

    mixer.dispose()
  })

  it('区分主动试听 NotAllowedError（blocked）、主动停止 AbortError（静默）与 NotSupportedError（unsupported）', async () => {
    vi.useFakeTimers()
    const issues: AudioIssue[] = []
    const mixer = createNativeMixer({ music: 25, voice: 80, effects: 0 }, (issue) => issues.push(issue), {
      timeoutMs: 1200,
    })

    // 1. Passive background unlock NotAllowedError must NOT report error.
    playFactory = () => Promise.reject(Object.assign(new Error('blocked'), { name: 'NotAllowedError' }))
    mixer.unlock()
    await vi.advanceTimersByTimeAsync(0)
    expect(issues).toEqual([])

    // 2. Non-interactive cue NotAllowedError must NOT report network/load error.
    mixer.play({ seat: 0, call: '碰' }, false)
    await vi.advanceTimersByTimeAsync(70)
    expect(issues).toEqual([])

    // 3. Explicit interactive preview NotAllowedError MUST report 'blocked' (not silent, not 'load').
    mixer.play({ seat: 0, call: '碰' }, true)
    await vi.advanceTimersByTimeAsync(70)
    expect(issues).toEqual(['blocked'])

    // 4. AbortError is always ignored (e.g. superseded by stop/another cue).
    issues.length = 0
    playFactory = () => Promise.reject(Object.assign(new Error('aborted'), { name: 'AbortError' }))
    mixer.play({ seat: 0, call: '碰' }, true)
    await vi.advanceTimersByTimeAsync(70)
    expect(issues).toEqual([])

    // 5. NotSupportedError (e.g. inline data: MP3 on WebKit) reports 'unsupported' and retry recreates element.
    playFactory = () => Promise.reject(Object.assign(new Error('no codec'), { name: 'NotSupportedError' }))
    mixer.play({ seat: 1, call: '杠' }, true)
    await vi.advanceTimersByTimeAsync(70)
    expect(issues).toEqual(['unsupported'])

    const beforeRetryCount = created.length
    playFactory = () => Promise.resolve()
    mixer.retry()
    mixer.play({ seat: 1, call: '杠' }, true)
    await vi.advanceTimersByTimeAsync(70)
    expect(created.length).toBeGreaterThan(beforeRetryCount)

    mixer.dispose()
  })

  it('SoundPanel 在主动试听被拦截时显示策略拦截提示并提供重试按钮，不误报网络失败', async () => {
    vi.useFakeTimers()
    playFactory = () => Promise.reject(Object.assign(new Error('autoplay blocked'), { name: 'NotAllowedError' }))

    const { container } = render(<SoundPanelHarness />)
    fireEvent.click(screen.getByRole('button', { name: '碰' }))
    await act(async () => {
      await vi.advanceTimersByTimeAsync(80)
    })

    const notice = container.querySelector('[data-audio-issue]')
    expect(notice).not.toBeNull()
    expect(notice).toHaveAttribute('data-audio-issue', 'blocked')
    expect(notice?.textContent).toContain('拦截')
    expect(notice?.textContent).not.toContain('请联网')

    // Retry the requested clip even when a background track is also active.
    const voice=created.find(el=>el.src.includes('jade'))!
    const attempts=voice.playCalls
    playFactory = () => Promise.resolve()
    fireEvent.click(screen.getByRole('button', { name: '重试声音' }))
    await act(async()=>{await vi.advanceTimersByTimeAsync(80)})
    expect(voice.playCalls).toBe(attempts+1)
    expect(container.querySelector('[data-audio-issue]')).toBeNull()
  })
})
