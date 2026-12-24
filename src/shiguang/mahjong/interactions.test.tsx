import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Board } from './Board'
import { createMatch, play, type Match, type Move } from './engine'
import { SoundPanel } from './SoundPanel'
import { createSceneAmbience, MATERIAL_ACOUSTICS, playPropSound, playTableSting, SCENE_AMBIENCE_LABELS } from './tableAmbience'
import { useTableAudio } from './tableAudio'
import { dealtInSeat, deriveTableEasterEgg, TABLE_PROPS } from './tableInteractions'
import { deriveSeatPresence } from './tablePresence'
import type { Scene, TileBack } from './tableStyle'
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

function mockReducedMotion(matches: boolean) {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    configurable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: query === '(prefers-reduced-motion: reduce)' ? matches : false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  })
}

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

function AudioHarness({ g, scene, back }: { g: Match | null; scene: Scene; back: TileBack }) {
  const mix = useTableAudio(g, scene, back)
  return <SoundPanel mix={mix} />
}

describe('第六步：桌边像素人物、小猫互动、彩蛋与四路声景', () => {
  beforeEach(() => {
    localStorage.clear()
    mockReducedMotion(false)
  })

  afterEach(() => {
    vi.useRealTimers()
    localStorage.clear()
  })

  it('桌边渲染像素情侣与像素小猫，支持摸猫互动、养猫等级特效与追萤火虫', () => {
    vi.useFakeTimers()
    const onProp = vi.fn()
    const match = createMatch(0, undefined, 'miniature-cat-test')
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
          onProp={onProp}
          details={vi.fn()}
          sharedOutfit="hanfu"
          catLevel={3}
        />
      </>,
    )

    // Both seated characters and table kitten use crisp pixel SVGs synced to outfit
    expect(screen.getByTestId('mj-sitter-near').querySelector('svg.mj-sitter-svg')).not.toBeNull()
    expect(screen.getByTestId('mj-sitter-far').querySelector('svg.mj-sitter-svg')).not.toBeNull()
    const cat = screen.getByTestId('mj-table-cat')
    expect(cat.querySelector('svg.mj-cat-svg')).not.toBeNull()
    expect(cat).toHaveAttribute('data-cat-level', '3')

    // Petting the kitten triggers purr, floating hearts + Lv3 sparkle, and pet sound
    fireEvent.click(cat)
    expect(cat).toHaveAttribute('data-cat-state', 'purr')
    expect(cat.querySelector('.mj-cat-hearts')).not.toBeNull()
    expect(cat.querySelector('.mj-cat-heart-b')).not.toBeNull()
    expect(onProp).toHaveBeenCalledWith('pet')

    // After purr settles, ambient cycle reaches firefly chase state (9500 + 4200 + 8500 + 10500 = 32700ms)
    act(() => {
      vi.advanceTimersByTime(33000)
    })
    expect(cat).toHaveAttribute('data-cat-state', 'firefly')
    expect(screen.getByTestId('mj-firefly')).toBeInTheDocument()
  })

  it('放炮（接炮）触发点炮者专属失落状态 gun 与冷汗徽章，自摸则不触发 gun', () => {
    // Guest (seat 1) waits on 5-pin (13); dealer (seat 0) discards 5-pin -> guest wins by ron (接炮)!
    const ronDeck = buildDeck(
      [0, 1, 2, 3, 4, 5, 9, 10, 11, 18, 19, 20, 27, 13],
      [6, 7, 8, 12, 14, 15, 16, 17, 21, 22, 23, 29, 29],
    )
    let g = play(play(createMatch(0, ronDeck, 'ron-gun-test'), 0, skipSwap), 1, skipSwap)
    const tile13 = g.round.players[0].hand.find((t) => Math.floor(t / 4) === 13)!
    g = play(g, 0, { type: 'discard', tile: tile13 })
    expect(g.round.phase).toBe('reply')
    g = play(g, 1, { type: 'hu' })

    expect(g.round.wins[0]?.source).toBe('接炮')
    expect(dealtInSeat(g)).toBe(0)
    expect(deriveSeatPresence(g, 0, 0, '女生').mood).toBe('gun')
    expect(deriveSeatPresence(g, 0, 1, '男生').mood).toBe('win')

    const { unmount } = render(
      <>
        <TileSymbols />
        <Board g={g} seat={0} names={['女生', '男生']} act={vi.fn()} disabled={false} tap={vi.fn()} details={vi.fn()} />
      </>,
    )
    expect(screen.getByTestId('mj-sitter-near')).toHaveAttribute('data-mood', 'gun')
    expect(screen.getByTestId('mj-sitter-near').querySelector('.mj-mood-badge.gun')).not.toBeNull()
    unmount()

    // Self-draw win never marks opponent as gun
    const tsumoDeck = buildDeck(
      [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 27, 27],
      [12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 28],
    )
    const open = play(play(createMatch(0, tsumoDeck, 'tsumo-no-gun'), 0, skipSwap), 1, skipSwap)
    const afterTsumo = play(open, 0, { type: 'hu' })
    expect(dealtInSeat(afterTsumo)).toBeNull()
    expect(deriveSeatPresence(afterTsumo, 0, 1, '男生').mood).not.toBe('gun')
  })

  it('牌桌互动（倒茶、敲桌子、扔花生、做鬼脸）独立展示且绝不改动牌局状态', () => {
    vi.useFakeTimers()
    const actFn = vi.fn()
    const onProp = vi.fn()
    const match = createMatch(0, undefined, 'table-props-test')
    render(
      <>
        <TileSymbols />
        <Board
          g={match}
          seat={0}
          names={['我', '阿桃']}
          act={actFn}
          disabled={false}
          tap={vi.fn()}
          onProp={onProp}
          details={vi.fn()}
        />
      </>,
    )

    const trigger = screen.getByRole('button', { name: '牌桌互动' })
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByTestId('mj-prop-tray')).toBeNull()

    for (const item of TABLE_PROPS) {
      fireEvent.click(trigger)
      expect(screen.getByTestId('mj-prop-tray')).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: item.label }))
      expect(screen.getByTestId('mj-prop-stage')).toHaveAttribute('data-prop', item.id)
      expect(screen.getByTestId('mj-opponent-quip')).toHaveTextContent(item.byOpponent.peach)
      expect(onProp).toHaveBeenCalledWith(item.id)
      if (item.id === 'peanut') {
        expect(screen.getByTestId('mj-table-cat')).toHaveAttribute('data-cat-state', 'peek')
      }
      act(() => {
        vi.advanceTimersByTime(2300)
      })
    }

    expect(actFn).not.toHaveBeenCalled()
  })

  it('打出一索小鸟牌与大牌胡牌触发公开彩蛋，且严格不依赖对手暗牌或牌墙顺序', () => {
    // Deck A vs Deck B: identical dealer hand, completely different hidden guest hand & wall
    const deckA = buildDeck(
      [0, 1, 2, 3, 4, 5, 9, 10, 11, 18, 19, 20, 27, 28],
      [6, 7, 12, 14, 15, 21, 23, 24, 25, 29, 30, 31, 32],
      [33, 8, 16],
    )
    const deckB = buildDeck(
      [0, 1, 2, 3, 4, 5, 9, 10, 11, 18, 19, 20, 27, 28],
      [31, 31, 31, 32, 32, 32, 33, 33, 33, 14, 14, 15, 16],
      [14, 8, 17],
    )
    const openA = play(play(createMatch(0, deckA, 'egg-a'), 0, skipSwap), 1, skipSwap)
    const openB = play(play(createMatch(0, deckB, 'egg-b'), 0, skipSwap), 1, skipSwap)
    const birdA = openA.round.players[0].hand.find((t) => Math.floor(t / 4) === 18)!
    const birdB = openB.round.players[0].hand.find((t) => Math.floor(t / 4) === 18)!
    const afterBirdA = play(openA, 0, { type: 'discard', tile: birdA })
    const afterBirdB = play(openB, 0, { type: 'discard', tile: birdB })

    const eggA = deriveTableEasterEgg(afterBirdA)
    const eggB = deriveTableEasterEgg(afterBirdB)
    expect(eggA?.kind).toBe('bird-tile')
    expect(eggA?.text).toBe(eggB?.text)
    expect(eggA?.catInterest).toBe('peek')

    render(
      <>
        <TileSymbols />
        <Board g={afterBirdA} seat={0} names={['女生', '男生']} act={vi.fn()} disabled={false} tap={vi.fn()} details={vi.fn()} />
      </>,
    )
    expect(screen.getByTestId('mj-easter-egg')).toHaveAttribute('data-egg', 'bird-tile')
    expect(screen.getByTestId('mj-table-cat')).toHaveAttribute('data-cat-state', 'peek')
  })

  it('四路混音独立控制场景环境音、兼容旧三路存档，并支持四景声景与材质音效', () => {
    // Legacy 3-bus saved mix migrates cleanly with default ambience = 42
    localStorage.setItem('mj.mix.v1', JSON.stringify({ music: 60, voice: 90, effects: 75 }))
    const { rerender } = render(<AudioHarness g={null} scene="snow" back="bamboo" />)

    expect(screen.getByRole('switch', { name: '场景环境音' })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByText(SCENE_AMBIENCE_LABELS.snow)).toBeInTheDocument()

    const slider = screen.getByRole('slider', { name: '场景环境音音量' })
    expect(slider).toHaveValue('42')
    fireEvent.change(slider, { target: { value: '68' } })
    expect(JSON.parse(localStorage.getItem('mj.mix.v1')!).ambience).toBe(68)

    rerender(<AudioHarness g={null} scene="roof" back="porcelain" />)
    expect(screen.getByText(SCENE_AMBIENCE_LABELS.roof)).toBeInTheDocument()

    // Procedural ambience, material acoustics, props, and dramatic stings all run & dispose cleanly
    const ctx = fakeAudioContext()
    const dest = ctx.createGain()
    const amb = createSceneAmbience(ctx, dest, 'river')
    amb.setEnabled(true)
    for (const s of ['tea', 'snow', 'roof', 'river'] as Scene[]) {
      amb.setScene(s)
    }
    amb.setEnabled(false)
    amb.dispose()

    expect(Object.keys(MATERIAL_ACOUSTICS).sort()).toEqual(['amber', 'bamboo', 'jade', 'porcelain'])
    for (const p of ['tea', 'knock', 'peanut', 'face', 'pet'] as const) {
      expect(() => playPropSound(ctx, dest, p)).not.toThrow()
    }
    for (const st of ['chase', 'decider', 'bigWin'] as const) {
      expect(() => playTableSting(ctx, dest, st)).not.toThrow()
    }
  })
})
