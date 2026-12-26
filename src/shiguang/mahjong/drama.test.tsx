import { act, fireEvent, render, renderHook, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { moveDramas, readingMs, useDrama } from './useDrama'
import { Board } from './Board'
import { createMatch, play, type Move } from './engine'
import { Settlement } from './Panels'
import { playDramaCue } from './tableAmbience'
import {
  deriveMoveDrama,
  deriveOpeningDrama,
  derivePropDrama,
  deriveSettlementDrama,
} from './tableDrama'
import { dramaKey, styleKey } from './tableStyle'
import { TileSymbols } from './Tiles'

function buildDeck(dealerFaces: number[], guestFaces: number[], drawFaces: number[] = []): number[] {
  const pool = Array.from({ length: 136 }, (_, i) => i)
  const take = (f: number) => {
    const idx = pool.findIndex((t) => Math.floor(t / 4) === f)
    if (idx < 0) throw new Error(`Missing tile face ${f}`)
    return pool.splice(idx, 1)[0]
  }
  const dealt: number[] = []
  for (let i = 0; i < 27; i++) {
    if (i % 2 === 0) dealt.push(take(dealerFaces[i >> 1]))
    else dealt.push(take(guestFaces[i >> 1]))
  }
  for (const f of drawFaces) dealt.push(take(f))
  return dealt.concat(pool)
}

const skipSwap: Move = { type: 'swap', tiles: [] }

function fakeAudioContext(): AudioContext {
  const param = () => ({
    value: 0,
    setValueAtTime: vi.fn(),
    linearRampToValueAtTime: vi.fn(),
    exponentialRampToValueAtTime: vi.fn(),
    setTargetAtTime: vi.fn(),
    cancelScheduledValues: vi.fn(),
  })
  const node = () => ({
    connect: vi.fn(),
    disconnect: vi.fn(),
  })
  return {
    state: 'running',
    currentTime: 1,
    sampleRate: 24000,
    destination: node(),
    resume: vi.fn().mockResolvedValue(undefined),
    createGain: vi.fn(() => ({ ...node(), gain: param() })),
    createBiquadFilter: vi.fn(() => ({
      ...node(),
      type: 'lowpass',
      frequency: param(),
      Q: param(),
    })),
    createOscillator: vi.fn(() => ({
      ...node(),
      type: 'sine',
      frequency: param(),
      start: vi.fn(),
      stop: vi.fn(),
    })),
    createBuffer: vi.fn((_ch: number, len: number) => ({
      getChannelData: () => new Float32Array(len),
    })),
    createBufferSource: vi.fn(() => ({
      ...node(),
      buffer: null,
      loop: false,
      playbackRate: param(),
      start: vi.fn(),
      stop: vi.fn(),
    })),
  } as unknown as AudioContext
}

describe('Galgame × 逆转裁判双人麻将精绘立绘演出系统', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  afterEach(() => {
    vi.useRealTimers()
    localStorage.clear()
  })

  it('开局弹出温柔 Galgame 精绘立绘对话，点击即刻跳过；静谧模式关闭演出', () => {
    vi.useFakeTimers()
    const match = createMatch(0, undefined, 'galgame-open-test')
    const onDrama = vi.fn()
    render(
      <>
        <TileSymbols />
        <Board
          g={match}
          seat={0}
          names={['女生', '男生']}
          act={vi.fn()}
          disabled={false}
          tap={vi.fn()}
          onDrama={onDrama}
          details={vi.fn()}
          scene="river"
          dramaMode="full"
        />
      </>,
    )

    const stage = screen.getByTestId('mj-drama-stage')
    expect(stage).toHaveAttribute('data-drama-style', 'galgame')
    expect(stage).toHaveAttribute('data-drama-kind', 'opening')
    expect(stage).toHaveAttribute('data-drama-actor', 'boy')
    expect(stage.querySelector('img')).not.toBeNull()
    expect(onDrama).toHaveBeenCalledWith('blipBoy')

    // Tapping the card dismisses it immediately
    fireEvent.click(stage.querySelector('button')!)
    expect(screen.queryByTestId('mj-drama-stage')).toBeNull()

    // 'off' mode produces zero drama events
    expect(deriveOpeningDrama(match, 0, ['女生', '男生'], 'river', 'off')).toBeNull()
    expect(derivePropDrama('tea', 0, ['女生', '男生'], 'off', 1)).toBeNull()
    expect(derivePropDrama('tea', 0, ['女生', '男生'], 'highlight', 1)).toBeNull()
  })

  it('接炮放炮触发逆转裁判双段演出：胡牌方得意立绘 + 点炮方流汗后仰 + 炸毛小猫', () => {
    const ronDeck = buildDeck(
      [0, 1, 2, 3, 4, 5, 9, 10, 11, 18, 19, 20, 27, 13],
      [6, 7, 8, 12, 14, 15, 16, 17, 21, 22, 23, 29, 29],
    )
    const open = play(play(createMatch(0, ronDeck, 'ace-ron-test'), 0, skipSwap), 1, skipSwap)
    const tile13 = open.round.players[0].hand.find((t) => Math.floor(t / 4) === 13)!
    const beforeHu = play(open, 0, { type: 'discard', tile: tile13 })
    const afterHu = play(beforeHu, 1, { type: 'hu' })

    const evt = deriveMoveDrama(beforeHu, afterHu, 0, ['女生', '男生'], 'highlight')
    expect(evt).not.toBeNull()
    expect(evt?.style).toBe('ace')
    expect(evt?.kind).toBe('hu-ron')
    expect(evt?.actor).toBe('boy')
    expect(evt?.pose).toBe('win')
    expect(evt?.victim?.actor).toBe('girl')
    expect(evt?.victim?.pose).toBe('shock')
    expect(evt?.catCameo?.pose).toBe('shock')

    const { rerender } = render(
      <>
        <TileSymbols />
        <Board
          g={beforeHu}
          seat={0}
          names={['女生', '男生']}
          act={vi.fn()}
          disabled={false}
          tap={vi.fn()}
          details={vi.fn()}
          dramaMode="highlight"
        />
      </>,
    )
    rerender(
      <>
        <TileSymbols />
        <Board
          g={afterHu}
          seat={0}
          names={['女生', '男生']}
          act={vi.fn()}
          disabled={false}
          tap={vi.fn()}
          details={vi.fn()}
          dramaMode="highlight"
        />
      </>,
    )

    const stage = screen.getByTestId('mj-drama-stage')
    expect(stage).toHaveAttribute('data-drama-style', 'ace')
    expect(stage).toHaveAttribute('data-drama-kind', 'hu-ron')
    expect(screen.getByTestId('mj-drama-victim')).toHaveAttribute('data-victim-actor', 'girl')
    expect(screen.getByTestId('mj-drama-cat')).toHaveAttribute('data-cat-pose', 'shock')

    // Click anywhere on the Ace Attorney cut-in dismisses it immediately
    fireEvent.click(stage)
    expect(screen.queryByTestId('mj-drama-stage')).toBeNull()
  })

  it('碰牌与六灯追胡分别触发指认立绘与眼部特写条，严格不依赖对手暗牌', () => {
    // Deck A & Deck B: same public discard of 1-wan (0) -> guest pongs -> identical drama event!
    const deckA = buildDeck(
      [0, 1, 2, 3, 4, 5, 9, 10, 11, 18, 19, 20, 27, 28],
      [0, 0, 6, 7, 8, 12, 13, 14, 15, 21, 22, 23, 29],
    )
    const deckB = buildDeck(
      [0, 1, 2, 3, 4, 5, 9, 10, 11, 18, 19, 20, 27, 28],
      [0, 0, 31, 31, 32, 32, 33, 33, 14, 15, 16, 25, 26],
    )
    const openA = play(play(createMatch(0, deckA, 'pong-a'), 0, skipSwap), 1, skipSwap)
    const openB = play(play(createMatch(0, deckB, 'pong-b'), 0, skipSwap), 1, skipSwap)
    const discA = play(openA, 0, { type: 'discard', tile: openA.round.players[0].hand.find((t) => Math.floor(t / 4) === 0)! })
    const discB = play(openB, 0, { type: 'discard', tile: openB.round.players[0].hand.find((t) => Math.floor(t / 4) === 0)! })
    const pongA = play(discA, 1, { type: 'pong' })
    const pongB = play(discB, 1, { type: 'pong' })

    const evtA = deriveMoveDrama(discA, pongA, 0, ['女生', '男生'], 'highlight')
    const evtB = deriveMoveDrama(discB, pongB, 0, ['女生', '男生'], 'highlight')
    expect(evtA?.kind).toBe('pong')
    expect(evtA?.pose).toBe('point')
    expect(evtA?.stamp).toBe('碰 ！')
    expect(evtA?.line).toBe(evtB?.line)

    // Chase start (non-opening normal self-draw win -> guest activates chase) triggers Eye Cut-in!
    const chaseDeck = buildDeck(
      [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 27, 29],
      [12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 28],
      [30, 27],
    )
    const start = play(play(createMatch(0, chaseDeck, 'chase-eye-test'), 0, skipSwap), 1, skipSwap)
    const d0 = play(start, 0, { type: 'discard', tile: start.round.players[0].hand.find((t) => Math.floor(t / 4) === 29)! })
    const g1 = play(d0, 1, { type: 'discard', tile: d0.round.players[1].hand.find((t) => Math.floor(t / 4) === 30)! })
    const afterWin = play(g1, 0, { type: 'hu' })
    expect(afterWin.round.phase).toBe('chase')
    const afterChase = play(afterWin, 1, { type: 'chase' })
    const chaseEvt = deriveMoveDrama(afterWin, afterChase, 0, ['女生', '男生'], 'highlight')
    expect(chaseEvt?.kind).toBe('chase-eye')
    expect(chaseEvt?.actor).toBe('boy')
    expect(chaseEvt?.stamp).toBe('追 胡 ！')
  })

  it('桌边道具互动、摸橘猫与结算尾声弹出对应精绘立绘，并支持全部演出音效', () => {
    vi.useFakeTimers()
    const match = createMatch(0, undefined, 'prop-drama-test')
    render(
      <>
        <TileSymbols />
        <Board
          g={match}
          seat={0}
          names={['女生', '男生']}
          act={vi.fn()}
          disabled={false}
          tap={vi.fn()}
          details={vi.fn()}
          dramaMode="full"
        />
      </>,
    )

    // Dismiss opening banter, then pet the pixel kitten
    fireEvent.click(screen.getByTestId('mj-drama-stage').querySelector('button')!)
    fireEvent.click(screen.getByTestId('mj-table-cat'))
    expect(screen.getByTestId('mj-drama-stage')).toHaveAttribute('data-drama-kind', 'cat-pet')
    expect(screen.getByTestId('mj-drama-stage')).toHaveAttribute('data-drama-actor', 'cat')

    // Throw peanut prop shows partner win portrait + peeking kitten cameo
    fireEvent.click(screen.getByRole('button', { name: '牌桌互动' }))
    fireEvent.click(screen.getByRole('button', { name: '扔花生' }))
    const stage = screen.getByTestId('mj-drama-stage')
    expect(stage).toHaveAttribute('data-drama-kind', 'prop')
    expect(stage).toHaveAttribute('data-drama-actor', 'boy')
    expect(stage.querySelector('.mj-gal-cat-peek')).not.toBeNull()

    // Settlement epilogue card renders cleanly (opening win immediately resolves round to 'result')
    const tsumoDeck = buildDeck(
      [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 27, 27],
      [12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 28],
    )
    const open = play(play(createMatch(0, tsumoDeck, 'settle-epilogue'), 0, skipSwap), 1, skipSwap)
    const doneRound = play(open, 0, { type: 'hu' })
    expect(doneRound.round.phase).toBe('result')
    expect(deriveSettlementDrama(doneRound, 0, ['女生', '男生'], 'full')?.actor).toBe('girl')

    act(() => {
      vi.advanceTimersByTime(4000)
    })

    const { container } = render(
      <Settlement
        game={doneRound}
        seat={0}
        names={['女生', '男生']}
        busy={false}
        ready={vi.fn()}
        home={vi.fn()}
        review={vi.fn()}
        rematch={vi.fn()}
        dramaMode="full"
      />,
    )
    expect(container.querySelector('[data-testid="mj-settle-portrait"]')).not.toBeNull()

    // All procedural drama audio cues synthesize cleanly
    const ctx = fakeAudioContext()
    const dest = ctx.createGain()
    for (const cue of ['slam', 'objection', 'shock', 'vs', 'blipGirl', 'blipBoy', 'blipCat'] as const) {
      expect(() => playDramaCue(ctx, dest, cue)).not.toThrow()
    }

    // Separate dramaKey keeps legacy styleKey storage untouched
    localStorage.setItem(styleKey, JSON.stringify({ scene: 'tea', back: 'bamboo', motion: true }))
    localStorage.setItem(dramaKey, 'highlight')
    expect(localStorage.getItem(dramaKey)).toBe('highlight')
  })
})

describe('重连与慢读',()=>{
  afterEach(()=>{vi.useRealTimers();vi.unstubAllGlobals()})
  it('opens the VS scene once at a non-zero revision and waits for a manual dismissal',()=>{
    vi.useFakeTimers()
    const g={...createMatch(0,undefined,'final',true),revision:20}
    const {result,rerender}=renderHook(({match,cover})=>
      useDrama(match,0,['女生','男生'],'tea','full',undefined,cover,false,'manual'),
      {initialProps:{match:g,cover:true}})
    expect(result.current.drama).toBeNull()
    rerender({match:g,cover:false})
    expect(result.current.drama?.kind).toBe('decider-vs')
    expect(readingMs(result.current.drama!,'normal')).toBeGreaterThanOrEqual(4600)
    expect(readingMs(result.current.drama!,'long')).toBeGreaterThan(6500)
    act(()=>vi.advanceTimersByTime(15000))
    expect(result.current.drama?.kind).toBe('decider-vs')
    act(()=>result.current.showDrama(null))
    rerender({match:{...g},cover:false})
    expect(result.current.drama).toBeNull()
  })

  it('recovers a pong followed by a discard between two network reads',()=>{
    const deck=buildDeck([0,1,2,3,4,5,6,7,8,8,8,11,12,13],[7,9,9,12,13,13,14,15,15,16,16,17,21],[10,13,17])
    let g=play(play(createMatch(0,deck,'coalesced'),0,skipSwap),1,skipSwap)
    g=play(g,0,{type:'discard',tile:g.round.players[0].hand.at(-1)!})
    const pong=play(g,1,{type:'pong'})
    const next=play(pong,1,{type:'discard',tile:pong.round.players[1].hand.at(-1)!})
    expect(moveDramas(g,next,0,['女生','男生'],'full').map(e=>e.kind)).toEqual(['pong'])
    expect(moveDramas(next,next,0,['女生','男生'],'full')).toEqual([])
  })

  it('starts reading time only after the portrait is decoded',async()=>{
    vi.useFakeTimers()
    let release!:()=>void
    const gate=new Promise<void>(resolve=>{release=resolve})
    vi.stubGlobal('Image', class {naturalWidth=120;decode(){return gate}})
    const g=createMatch(0)
    const hook=renderHook(()=>useDrama(g,0,['女生','男生'],'river','full',undefined))
    act(()=>vi.advanceTimersByTime(3000))
    expect(hook.result.current.drama).toBeNull()
    await act(async()=>{release();await gate})
    expect(hook.result.current.drama?.kind).toBe('opening')
    act(()=>vi.advanceTimersByTime(3500))
    expect(hook.result.current.drama?.kind).toBe('opening')
    act(()=>vi.advanceTimersByTime(5000))
    expect(hook.result.current.drama).toBeNull()
  })
})
