import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Board } from './Board'
import { Settlement } from './Panels'
import { LookPanel } from './Scenery'
import { TileSymbols } from './Tiles'
import { createMatch, play, type Match } from './engine'
import { feelKey, haptic, initialFeel, paceScale, useTableFeel } from './motion'
import { tileName } from './rules'
import { useTableStyle } from './tableStyle'

function mockAnimate() {
  const created: { finish: ReturnType<typeof vi.fn>; cancel: ReturnType<typeof vi.fn>; onfinish: null | (() => void); oncancel: null | (() => void) }[] = []
  const animate = vi.fn(function () {
    const handle = {
      finish: vi.fn(() => handle.onfinish?.()),
      cancel: vi.fn(() => handle.oncancel?.()),
      onfinish: null as null | (() => void),
      oncancel: null as null | (() => void),
    }
    created.push(handle)
    return handle as unknown as Animation
  })
  HTMLElement.prototype.animate = animate
  return { animate, created }
}

function discardMatch(): Match {
  const deck = Array.from({ length: 136 }, (_, i) => i)
  let g = createMatch(0, deck, 'motion-test')
  g = play(g, 0, { type: 'swap', tiles: [] })
  g = play(g, 1, { type: 'swap', tiles: [] })
  return g
}

function drawResultMatch(): Match {
  const g = discardMatch()
  g.round.wall = []
  g.round.phase = 'result'
  g.round.finish = '流局'
  g.round.prompt = '流局'
  g.round.drawn = null
  g.round.offered = null
  return g
}

function winResultMatch(): Match {
  const deck = Array.from({ length: 136 }, (_, i) => i)
  const pool = deck.slice()
  const take = (face: number) => {
    const idx = pool.findIndex(t => Math.floor(t / 4) === face)
    if (idx < 0) throw Error('missing tile ' + face)
    return pool.splice(idx, 1)[0]
  }
  const winningHand = [0, 0, 0, 1, 2, 3, 4, 5, 6, 7, 7, 31, 31, 31]
  const dealerTiles = winningHand.map(take)
  const wanted = Array.from({ length: 27 }, (_, i) => (i % 2 === 0 ? dealerTiles[i >> 1] : pool.pop()!))
  const ordered = wanted.concat(pool)
  let g = createMatch(0, ordered, 'win-test')
  g = play(g, 0, { type: 'swap', tiles: [] })
  g = play(g, 1, { type: 'swap', tiles: [] })
  g = play(g, 0, { type: 'hu' })
  return g
}

const originalAnimate = HTMLElement.prototype.animate
const originalVibrate = navigator.vibrate
const originalElementFromPoint = document.elementFromPoint

beforeEach(() => {
  localStorage.clear()
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.useRealTimers()
  HTMLElement.prototype.animate = originalAnimate
  Object.defineProperty(navigator, 'vibrate', { value: originalVibrate, configurable: true, writable: true })
  document.elementFromPoint = originalElementFromPoint
  localStorage.clear()
})

describe('mahjong motion preferences & haptics', () => {
  it('computes pace scales and respects prefers-reduced-motion', () => {
    expect(paceScale('standard', false)).toBe(1)
    expect(paceScale('slow', false)).toBe(1.5)
    expect(paceScale('slow', true)).toBe(0)
    expect(paceScale('fast', false)).toBe(0.52)
    expect(paceScale('instant', false)).toBe(0)
    expect(paceScale('standard', true)).toBe(0)
    expect(paceScale('fast', true)).toBe(0)
  })

  it('persists animation pace and haptics toggle through LookPanel and recovers from bad storage', () => {
    function PanelHarness() {
      const look = useTableStyle()
      const feel = useTableFeel()
      return (
        <>
          <TileSymbols back={look.back} />
          <LookPanel look={look} feel={feel} />
        </>
      )
    }

    const { unmount } = render(<PanelHarness />)
    expect(screen.getByRole('button', { name: '标准' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('switch', { name: '触觉轻震' })).toHaveAttribute('aria-checked', 'true')

    fireEvent.click(screen.getByRole('button', { name: '快速' }))
    fireEvent.click(screen.getByRole('switch', { name: '触觉轻震' }))
    unmount()

    render(<PanelHarness />)
    expect(screen.getByRole('button', { name: '快速' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('switch', { name: '触觉轻震' })).toHaveAttribute('aria-checked', 'false')
    expect(JSON.parse(localStorage.getItem(feelKey)!)).toEqual({ pace: 'fast', haptics: false })

    cleanup()
    localStorage.setItem(feelKey, JSON.stringify({ pace: 'turbo', haptics: 'nope' }))
    const { result } = renderHook(useTableFeel)
    expect(result.current.feel).toEqual(initialFeel)
  })

  it('dispatches graded vibration patterns safely when supported and enabled', () => {
    const vibrate = vi.fn(() => true)
    Object.defineProperty(navigator, 'vibrate', { value: vibrate, configurable: true, writable: true })
    expect(haptic('tick', true)).toBe(true)
    expect(haptic('call', true)).toBe(true)
    expect(haptic('win', true)).toBe(true)
    expect(haptic('drop', false)).toBe(false)
    expect(vibrate.mock.calls).toEqual([[8], [[14, 26, 20]], [[18, 34, 24, 42, 34]]])

    Object.defineProperty(navigator, 'vibrate', { value: undefined, configurable: true, writable: true })
    expect(haptic('drop', true)).toBe(false)
  })
})

describe('mahjong gestures & opening ceremony', () => {
  it('runs the opening shuffle ritual in standard mode, skips cleanly, and stays off in instant mode', () => {
    vi.useFakeTimers()
    const { created } = mockAnimate()
    const opening = createMatch(0, Array.from({ length: 136 }, (_, i) => i), 'ceremony')
    const { rerender } = render(
      <>
        <TileSymbols />
        <Board g={opening} seat={0} names={['女生', '男生']} act={vi.fn()} disabled={false} tap={vi.fn()} details={vi.fn()}
          feel={{ pace: 'standard', haptics: false, scale: 1 }} />
      </>,
    )
    expect(screen.getByTestId('mj-ritual')).toBeInTheDocument()
    const skipBtn = screen.getByRole('button', { name: '跳过动画' })
    fireEvent.click(skipBtn)
    expect(screen.queryByTestId('mj-ritual')).toBeNull()
    expect(created.some(a => a.finish.mock.calls.length > 0)).toBe(true)

    const instantOpening = createMatch(0, Array.from({ length: 136 }, (_, i) => i), 'ceremony-instant')
    rerender(
      <>
        <TileSymbols />
        <Board g={instantOpening} seat={0} names={['女生', '男生']} act={vi.fn()} disabled={false} tap={vi.fn()} details={vi.fn()}
          feel={{ pace: 'instant', haptics: false, scale: 0 }} />
      </>,
    )
    expect(screen.queryByTestId('mj-ritual')).toBeNull()
  })

  it('supports long-press magnification loupe, slide-to-select across tiles, and drag-out recall without discarding', () => {
    vi.useFakeTimers()
    mockAnimate()
    const vibrate = vi.fn(() => true)
    Object.defineProperty(navigator, 'vibrate', { value: vibrate, configurable: true, writable: true })
    const onAct = vi.fn()
    const g = discardMatch()

    render(
      <>
        <TileSymbols />
        <Board g={g} seat={0} names={['女生', '男生']} act={onAct} disabled={false} tap={vi.fn()} details={vi.fn()}
          feel={{ pace: 'standard', haptics: true, scale: 1 }} />
      </>,
    )

    const board = screen.getByTestId('mj-board')
    const field = board.querySelector('.mj-field') as HTMLElement
    vi.spyOn(field, 'getBoundingClientRect').mockReturnValue({
      left: 0, right: 400, top: 80, bottom: 320, width: 400, height: 240, x: 0, y: 80, toJSON: () => ({}),
    })

    const tiles = Array.from(screen.getByTestId('mj-hand').querySelectorAll<HTMLButtonElement>('button[data-place]'))
    const first = tiles[0]
    const second = tiles[1]
    const firstId = Number(first.dataset.place)
    const secondId = Number(second.dataset.place)

    function sendPointer(
      target: Element,
      type: 'pointerdown' | 'pointermove' | 'pointerup' | 'pointercancel',
      init: { pointerId: number; clientX: number; clientY: number; button?: number; isPrimary?: boolean },
    ) {
      const event = new MouseEvent(type, {
        bubbles: true,
        cancelable: true,
        clientX: init.clientX,
        clientY: init.clientY,
        button: init.button ?? 0,
      })
      Object.defineProperty(event, 'pointerId', { value: init.pointerId })
      Object.defineProperty(event, 'isPrimary', { value: init.isPrimary ?? true })
      act(() => {
        target.dispatchEvent(event)
      })
    }

    // 1. Long-press magnification loupe opens after 260ms and closes on release without discarding.
    sendPointer(first, 'pointerdown', { pointerId: 1, clientX: 60, clientY: 420 })
    act(() => { vi.advanceTimersByTime(270) })
    expect(screen.getByTestId('mj-loupe')).toHaveTextContent(tileName(firstId))
    sendPointer(first, 'pointerup', { pointerId: 1, clientX: 60, clientY: 420 })
    expect(screen.queryByTestId('mj-loupe')).toBeNull()
    expect(onAct).not.toHaveBeenCalled()

    // 2. Horizontal scrub switches selection to the neighboring tile and clears the starting tile.
    document.elementFromPoint = vi.fn(() => second)
    sendPointer(first, 'pointerdown', { pointerId: 2, clientX: 60, clientY: 420 })
    sendPointer(first, 'pointermove', { pointerId: 2, clientX: 112, clientY: 416 })
    expect(screen.getByTestId('mj-loupe')).toHaveTextContent(tileName(secondId))
    expect(second).toHaveAttribute('aria-pressed', 'true')
    expect(first).toHaveAttribute('aria-pressed', 'false')
    sendPointer(first, 'pointerup', { pointerId: 2, clientX: 112, clientY: 416 })
    expect(second).toHaveAttribute('aria-pressed', 'true')
    expect(onAct).not.toHaveBeenCalled()

    // 3. Push into felt -> release state -> pull back out -> recall state -> release cancels safely.
    sendPointer(second, 'pointerdown', { pointerId: 3, clientX: 112, clientY: 420 })
    sendPointer(second, 'pointermove', { pointerId: 3, clientX: 118, clientY: 220 })
    expect(board).toHaveAttribute('data-push', 'release')
    sendPointer(second, 'pointermove', { pointerId: 3, clientX: 118, clientY: 410 })
    expect(board).toHaveAttribute('data-push', 'recall')
    sendPointer(second, 'pointerup', { pointerId: 3, clientX: 118, clientY: 410 })
    expect(board).not.toHaveAttribute('data-push')
    expect(onAct).not.toHaveBeenCalled()
    expect(vibrate).toHaveBeenCalledWith(12)
    expect(vibrate).toHaveBeenCalledWith(10)
    expect(vibrate).toHaveBeenCalledWith(6)
  })
})

describe('mahjong settlement animations', () => {
  it('presents winning hand push-down, pattern ribbon, stepwise scoring and skip control', () => {
    const g = winResultMatch()
    render(
      <>
        <TileSymbols />
        <Settlement game={g} names={['女生', '男生']} seat={0} ready={vi.fn()} home={vi.fn()} review={vi.fn()}
          busy={false} rematch={vi.fn()} scale={1} />
      </>,
    )
    const end = screen.getByTestId('mj-end')
    expect(end).toHaveAttribute('data-settle-kind', 'win')
    expect(end.className).toContain('mj-end-animated')
    expect(screen.getByTestId('mj-patterns')).toBeInTheDocument()
    expect(end.querySelector('.mj-mini-rack.mj-reveal-win')).not.toBeNull()
    expect(end.querySelector('.mj-ledger-animated')).not.toBeNull()
    expect(end.querySelectorAll('.mj-step-item').length).toBeGreaterThan(0)

    fireEvent.click(screen.getByRole('button', { name: '跳过动画' }))
    expect(end.className).toContain('mj-end-static')
    expect(screen.queryByRole('button', { name: '跳过动画' })).toBeNull()
  })

  it('presents draw hand reveal animation and wait status on a wall-exhausted draw', () => {
    const g = drawResultMatch()
    render(
      <>
        <TileSymbols />
        <Settlement game={g} names={['女生', '男生']} seat={0} ready={vi.fn()} home={vi.fn()} review={vi.fn()}
          busy={false} rematch={vi.fn()} scale={1} />
      </>,
    )
    const end = screen.getByTestId('mj-end')
    expect(end).toHaveAttribute('data-settle-kind', 'draw')
    expect(screen.getByTestId('mj-draw-reveal')).toHaveTextContent('流局亮牌')
    expect(end.querySelectorAll('.mj-mini-rack.mj-reveal-draw')).toHaveLength(2)
  })
})
