import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Board } from './Board'
import { createMatch, play, type Match, type Move } from './engine'
import { TileSymbols } from './Tiles'
import {
  deriveCatReaction,
  deriveSeatPresence,
  PET_OUTFIT_STORAGE_KEY,
  readCoupleOutfit,
  resolveCoupleOutfit,
} from './tablePresence'
import { MahjongGame } from './MahjongGame'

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

function renderBoard(
  g: Match,
  seat: 0 | 1 = 0,
  names: [string, string] = ['女生', '男生'],
  act = vi.fn(),
  sharedOutfit?: string | null,
) {
  return render(
    <>
      <TileSymbols />
      <Board
        g={g}
        seat={seat}
        names={names}
        act={act}
        disabled={false}
        tap={vi.fn()}
        details={vi.fn()}
        sharedOutfit={sharedOutfit}
      />
    </>,
  )
}

describe('麻将桌像素情侣与小猫视觉层', () => {
  beforeEach(() => {
    localStorage.clear()
    mockReducedMotion(false)
  })

  afterEach(() => {
    vi.useRealTimers()
    localStorage.clear()
  })

  it('严格遵守隐私：对手暗牌、暗换牌内容与摸牌牌面绝不影响视觉状态或 DOM', () => {
    // Deck A: guest holds a scattered non-winning hand.
    const deckA = buildDeck(
      [0, 1, 2, 3, 4, 5, 9, 10, 11, 18, 19, 20, 27, 28],
      [6, 7, 12, 14, 15, 21, 23, 24, 25, 29, 30, 31, 32],
      [33, 8, 16],
    )
    // Deck B: guest holds a massive concealed Big Three Dragons tenpai hand.
    const deckB = buildDeck(
      [0, 1, 2, 3, 4, 5, 9, 10, 11, 18, 19, 20, 27, 28],
      [31, 31, 31, 32, 32, 32, 33, 33, 33, 14, 14, 15, 16],
      [14, 8, 17],
    )

    // The other player's exchange decision stays private until both have voted.
    const swapA = createMatch(0, deckA, 'privacy-a')
    const swapB = createMatch(0, deckB, 'privacy-b')
    const oppSwapA = play(swapA, 1, skipSwap)
    const oppSwapB = play(swapB, 1, { type: 'swap', tiles: swapB.round.players[1].hand.filter((t) => Math.floor(t / 4) >= 14 && Math.floor(t / 4) <= 16).slice(0, 3) })

    expect(deriveSeatPresence(oppSwapA, 0, 1, '男生')).toEqual(deriveSeatPresence(oppSwapB, 0, 1, '男生'))
    expect(deriveCatReaction(oppSwapA)).toEqual(deriveCatReaction(oppSwapB))

    // 2. During discard phase when opponent just drew different hidden tiles:
    const openA = play(play(createMatch(0, deckA, 'draw-a'), 0, skipSwap), 1, skipSwap)
    const openB = play(play(createMatch(0, deckB, 'draw-b'), 0, skipSwap), 1, skipSwap)
    // Dealer discards 28 (South wind), which neither guest hand can pong/hu -> guest auto-draws a hidden tile.
    const tile28A = openA.round.players[0].hand.find((t) => Math.floor(t / 4) === 28)!
    const tile28B = openB.round.players[0].hand.find((t) => Math.floor(t / 4) === 28)!
    const turnA = play(openA, 0, { type: 'discard', tile: tile28A })
    const turnB = play(openB, 0, { type: 'discard', tile: tile28B })

    expect(turnA.round.actor).toBe(1)
    expect(turnB.round.actor).toBe(1)
    expect(turnA.round.drawn).not.toBe(turnB.round.drawn)
    expect(deriveSeatPresence(turnA, 0, 1, '男生')).toEqual(deriveSeatPresence(turnB, 0, 1, '男生'))

    const viewA = renderBoard(turnA, 0)
    const farHtmlA = viewA.getByTestId('mj-sitter-far').innerHTML
    const catHtmlA = viewA.getByTestId('mj-table-cat').innerHTML
    // Verify opponent rack remains fully masked (no revealed tile faces).
    expect(viewA.getByTestId('mj-opponent').querySelectorAll('.mj-cap use:not([href="#mj-back"])').length).toBe(0)
    viewA.unmount()

    const viewB = renderBoard(turnB, 0)
    expect(viewB.getByTestId('mj-sitter-far').innerHTML).toBe(farHtmlA)
    expect(viewB.getByTestId('mj-table-cat').innerHTML).toBe(catHtmlA)
    expect(viewB.getByTestId('mj-opponent').querySelectorAll('.mj-cap use:not([href="#mj-back"])').length).toBe(0)
    viewB.unmount()
  })

  it('男女像素角色分坐牌桌两端，具备椅背、躯干、手臂与桌沿，并复用换装配置', () => {
    localStorage.setItem(PET_OUTFIT_STORAGE_KEY, 'hanfu')
    expect(readCoupleOutfit()).toBe('hanfu')

    const match = createMatch(0, undefined, 'seats-check')
    const { rerender, container } = renderBoard(match, 0, ['女生', '男生'])

    const near0 = screen.getByTestId('mj-sitter-near')
    const far0 = screen.getByTestId('mj-sitter-far')
    expect(near0).toHaveAttribute('data-character', 'girl')
    expect(far0).toHaveAttribute('data-character', 'boy')
    expect(near0).toHaveAttribute('data-outfit', 'hanfu')
    expect(far0).toHaveAttribute('data-outfit', 'hanfu')
    expect(near0).toHaveAttribute('aria-hidden', 'true')
    expect(far0).toHaveAttribute('aria-hidden', 'true')

    // Seated body structure: chair back, torso body, both arms, and tabletop rim.
    for (const sitter of [near0, far0]) {
      expect(sitter.querySelector('.mj-chair')).not.toBeNull()
      expect(sitter.querySelector('.mj-sitter-body')).not.toBeNull()
      expect(sitter.querySelector('.mj-arm-l')).not.toBeNull()
      expect(sitter.querySelector('.mj-arm-r')).not.toBeNull()
      expect(sitter.querySelector('.mj-table-rim')).not.toBeNull()
    }

    // Switching viewer seat to 1 (Boy) swaps near/far characters cleanly.
    rerender(
      <>
        <TileSymbols />
        <Board g={match} seat={1} names={['女生', '男生']} act={vi.fn()} disabled={false} tap={vi.fn()} details={vi.fn()} />
      </>,
    )
    expect(screen.getByTestId('mj-sitter-near')).toHaveAttribute('data-character', 'boy')
    expect(screen.getByTestId('mj-sitter-far')).toHaveAttribute('data-character', 'girl')

    // Storage event updates outfit live; invalid outfit safely falls back to default.
    act(() => {
      localStorage.setItem(PET_OUTFIT_STORAGE_KEY, 'starlight')
      window.dispatchEvent(new StorageEvent('storage', { key: PET_OUTFIT_STORAGE_KEY }))
    })
    expect(screen.getByTestId('mj-sitter-near')).toHaveAttribute('data-outfit', 'starlight')

    localStorage.setItem(PET_OUTFIT_STORAGE_KEY, 'unknown-outfit')
    expect(readCoupleOutfit()).toBe('default')

    // Cat renders with tail group and decorative aria-hidden.
    const cat = screen.getByTestId('mj-table-cat')
    expect(cat).toHaveAttribute('aria-hidden', 'true')
    expect(cat.querySelector('.mj-cat-tail')).not.toBeNull()
    expect(container.querySelector('.mj-away-seated')).not.toBeNull()
  })

  it('根据思考、摸打、碰杠、胡牌与追胡切换自然情绪与小猫反应', () => {
    const deck = buildDeck(
      // Dealer (seat 0): ready to self-draw or discard 13 (5-pin) for guest to pong, plus concealed kong of 31 (Red Dragon)
      [0, 1, 2, 3, 4, 5, 6, 7, 8, 8, 8, 11, 12, 13],
      [7, 9, 9, 12, 13, 13, 14, 15, 15, 16, 16, 17, 21],
      [10, 13, 17],
    )
    let g = createMatch(0, deck, 'flow-test')
    // Swap phase: both thinking initially.
    expect(deriveSeatPresence(g, 0, 0, '女生').mood).toBe('think')
    expect(deriveSeatPresence(g, 0, 1, '男生').mood).toBe('think')

    // Seat 0 skips swap -> ready while seat 1 still thinks.
    g = play(g, 0, skipSwap)
    expect(deriveSeatPresence(g, 0, 0, '女生').mood).toBe('ready')
    expect(deriveSeatPresence(g, 0, 1, '男生').mood).toBe('think')

    // Seat 1 skips swap -> discard phase begins, dealer thinks.
    g = play(g, 1, skipSwap)
    expect(deriveSeatPresence(g, 0, 0, '女生').mood).toBe('think')
    expect(deriveSeatPresence(g, 0, 1, '男生').mood).toBe('watch')

    // Dealer discards 5-pin (face 13) -> guest can pong (reply phase)!
    const tile13 = g.round.players[0].hand.find((t) => Math.floor(t / 4) === 13)!
    g = play(g, 0, { type: 'discard', tile: tile13 })
    expect(g.round.phase).toBe('reply')
    expect(deriveSeatPresence(g, 0, 0, '女生').mood).toBe('discard')
    expect(deriveSeatPresence(g, 0, 1, '男生').mood).toBe('decide')

    // Guest calls pong -> pong animation + kitten peeks!
    g = play(g, 1, { type: 'pong' })
    expect(deriveSeatPresence(g, 0, 1, '男生').mood).toBe('pong')
    expect(deriveCatReaction(g).state).toBe('peek')

    // Guest discards 4-bamboo (face 21) -> dealer auto-draws 2-pin (face 10) -> wins!
    const tile21 = g.round.players[1].hand.find((t) => Math.floor(t / 4) === 21)!
    g = play(g, 1, { type: 'discard', tile: tile21 })
    expect(deriveSeatPresence(g, 0, 1, '男生').mood).toBe('discard')
    expect(deriveSeatPresence(g, 0, 0, '女生').mood).toBe('draw')

    // Dealer declares hu -> chase phase! Winner celebrates, opponent decides, kitten cheers!
    g = play(g, 0, { type: 'hu' })
    expect(g.round.phase).toBe('chase')
    expect(deriveSeatPresence(g, 0, 0, '女生').mood).toBe('win')
    expect(deriveSeatPresence(g, 0, 1, '男生').mood).toBe('decide')
    expect(deriveCatReaction(g).state).toBe('cheer')

    const { unmount } = renderBoard(g, 0, ['女生', '男生'])
    expect(screen.getByTestId('mj-sitter-near')).toHaveAttribute('data-mood', 'win')
    expect(screen.getByTestId('mj-sitter-near').querySelector('.mj-sitter-accents')).not.toBeNull()
    expect(screen.getByTestId('mj-table-cat')).toHaveAttribute('data-cat-state', 'cheer')
    unmount()

    // Concealed kong (暗杠) triggers kong mood + kitten cheer without exposing kong tile face.
    const kongDeck = buildDeck(
      [31, 31, 31, 31, 0, 1, 2, 3, 4, 5, 9, 10, 11, 14],
      [6, 7, 12, 13, 15, 16, 20, 21, 22, 24, 25, 27, 28],
    )
    const afterSwap = play(play(createMatch(0, kongDeck, 'kong-test'), 0, skipSwap), 1, skipSwap)
    const afterKong = play(afterSwap, 0, { type: 'kong', face: 31 })
    expect(deriveSeatPresence(afterKong, 1, 0, '女生').mood).toBe('kong')
    expect(deriveCatReaction(afterKong).state).toBe('cheer')
  })

  it('出牌和摸牌动作后自然回落到安静观战或思考状态', () => {
    vi.useFakeTimers()
    const deck = buildDeck(
      [0, 1, 2, 3, 4, 5, 9, 10, 11, 18, 19, 20, 27, 28],
      [6, 7, 12, 14, 15, 21, 23, 24, 25, 29, 30, 31, 32],
      [33],
    )
    const open = play(play(createMatch(0, deck, 'settle-mood'), 0, skipSwap), 1, skipSwap)
    const tile28 = open.round.players[0].hand.find((t) => Math.floor(t / 4) === 28)!
    const afterDiscard = play(open, 0, { type: 'discard', tile: tile28 })

    renderBoard(afterDiscard, 0, ['女生', '男生'])
    expect(screen.getByTestId('mj-sitter-near')).toHaveAttribute('data-mood', 'discard')
    expect(screen.getByTestId('mj-sitter-far')).toHaveAttribute('data-mood', 'draw')

    act(() => {
      vi.advanceTimersByTime(900)
    })
    expect(screen.getByTestId('mj-sitter-near')).toHaveAttribute('data-mood', 'watch')
    expect(screen.getByTestId('mj-sitter-far')).toHaveAttribute('data-mood', 'think')
  })

  it('小猫自然循环趴边、探头、打盹，且减少动态效果下保持安静静态', () => {
    vi.useFakeTimers()
    const match = createMatch(0, undefined, 'cat-cycle')
    const { unmount } = renderBoard(match, 0, ['女生', '男生'])

    const cat = screen.getByTestId('mj-table-cat')
    expect(cat).toHaveAttribute('data-cat-state', 'rest')

    act(() => {
      vi.advanceTimersByTime(9600)
    })
    expect(cat).toHaveAttribute('data-cat-state', 'peek')

    act(() => {
      vi.advanceTimersByTime(4300)
    })
    expect(cat).toHaveAttribute('data-cat-state', 'rest')

    act(() => {
      vi.advanceTimersByTime(8600)
    })
    expect(cat).toHaveAttribute('data-cat-state', 'nap')
    unmount()

    // Reduced motion: stays calmly resting without cycling timers.
    mockReducedMotion(true)
    renderBoard(match, 0, ['女生', '男生'])
    const calmCat = screen.getByTestId('mj-table-cat')
    expect(calmCat).toHaveAttribute('data-cat-state', 'rest')
    act(() => {
      vi.advanceTimersByTime(25000)
    })
    expect(calmCat).toHaveAttribute('data-cat-state', 'rest')
  })

  it('不遮挡也不干扰牌桌手牌点击与操作按钮', () => {
    const match = createMatch(0, undefined, 'interact-check')
    const actFn = vi.fn()
    renderBoard(match, 0, ['我', '阿竹'], actFn)

    // Practice opponent renders cleanly as opposite couple seat with bamboo accent.
    expect(screen.getByTestId('mj-sitter-far')).toHaveAttribute('data-character', 'boy')
    expect(screen.getByTestId('mj-sitter-near')).toHaveAttribute('data-character', 'girl')

    // Clicking "原手不换" works unimpeded.
    fireEvent.click(screen.getByRole('button', { name: '原手不换' }))
    expect(actFn).toHaveBeenCalledWith({ type: 'swap', tiles: [] })
  })

  it('优先同步共享小屋穿搭（含新设备默认空本地存储），响应更新与本机回退，并兼容陪练/试玩', async () => {
    // Pure priority check matching PixelRoomModal: sharedHome?.outfit?.value -> localStorage -> 'default'.
    expect(resolveCoupleOutfit('starlight', 'default')).toBe('starlight')
    expect(resolveCoupleOutfit('starlight', 'hanfu')).toBe('starlight')
    expect(resolveCoupleOutfit('not-an-outfit', 'hanfu')).toBe('hanfu')
    expect(resolveCoupleOutfit(undefined, 'cozy')).toBe('cozy')
    expect(resolveCoupleOutfit(null, 'default')).toBe('default')

    // 1. Fresh device (localStorage empty) with sharedHome outfit 'starlight': both sitters wear starlight.
    const match = createMatch(0, undefined, 'shared-outfit-check')
    const { rerender, unmount } = renderBoard(match, 0, ['女生', '男生'], vi.fn(), 'starlight')
    expect(screen.getByTestId('mj-sitter-near')).toHaveAttribute('data-outfit', 'starlight')
    expect(screen.getByTestId('mj-sitter-far')).toHaveAttribute('data-outfit', 'starlight')

    // Local storage change does NOT override a valid shared outfit.
    act(() => {
      localStorage.setItem(PET_OUTFIT_STORAGE_KEY, 'hanfu')
      window.dispatchEvent(new StorageEvent('storage', { key: PET_OUTFIT_STORAGE_KEY }))
    })
    expect(screen.getByTestId('mj-sitter-near')).toHaveAttribute('data-outfit', 'starlight')
    expect(screen.getByTestId('mj-sitter-far')).toHaveAttribute('data-outfit', 'starlight')

    // Shared update propagates immediately to both seats.
    rerender(
      <>
        <TileSymbols />
        <Board g={match} seat={1} names={['女生', '男生']} act={vi.fn()} disabled={false} tap={vi.fn()} details={vi.fn()} sharedOutfit="cozy" />
      </>,
    )
    expect(screen.getByTestId('mj-sitter-near')).toHaveAttribute('data-outfit', 'cozy')
    expect(screen.getByTestId('mj-sitter-far')).toHaveAttribute('data-outfit', 'cozy')

    // Invalid or absent shared outfit falls back to localStorage ('hanfu'), and updates live on storage event.
    rerender(
      <>
        <TileSymbols />
        <Board g={match} seat={0} names={['女生', '男生']} act={vi.fn()} disabled={false} tap={vi.fn()} details={vi.fn()} sharedOutfit="invalid-outfit" />
      </>,
    )
    expect(screen.getByTestId('mj-sitter-near')).toHaveAttribute('data-outfit', 'hanfu')
    expect(screen.getByTestId('mj-sitter-far')).toHaveAttribute('data-outfit', 'hanfu')
    act(() => {
      localStorage.setItem(PET_OUTFIT_STORAGE_KEY, 'pajamas')
      window.dispatchEvent(new StorageEvent('storage', { key: PET_OUTFIT_STORAGE_KEY }))
    })
    expect(screen.getByTestId('mj-sitter-near')).toHaveAttribute('data-outfit', 'pajamas')
    unmount()

    // 2. MahjongGame forwards sharedOutfit in practice mode and falls back cleanly when unauthenticated.
    localStorage.clear()
    const memoryIo = {
      loadLocal: vi.fn().mockResolvedValue(null),
      saveLocal: vi.fn().mockResolvedValue(undefined),
      read: vi.fn(),
      write: vi.fn(),
    }
    const gameView = render(<MahjongGame io={memoryIo} preferred={0} network={false} sharedOutfit="starlight" />)
    const practiceBtn = await screen.findByRole('button', { name: '与阿竹练习' })
    fireEvent.click(practiceBtn)
    expect(screen.getByTestId('mj-sitter-near')).toHaveAttribute('data-outfit', 'starlight')
    expect(screen.getByTestId('mj-sitter-far')).toHaveAttribute('data-outfit', 'starlight')
    gameView.unmount()
  })

  it('phase=rob 等待抢杠期间人物与小猫绝不提前庆祝；过牌后归实际杠者，抢杠胡只响应胡牌，含减少动态与过渡帧', () => {
    // Seat 0 (dealer) holds 14 tiles with 5-pin (13) to discard; after Seat 1 pongs 5-pin,
    // Seat 0 draws 2-pin (10) -> wins first (guard); Seat 1 chases, draws 4th 5-pin (13),
    // and can propose added kong of 5-pin which Seat 0 can rob!
    const guard = [0, 1, 2, 3, 4, 5, 6, 7, 8, 8, 8, 11, 12, 13]
    const attack = [7, 9, 9, 12, 13, 13, 14, 15, 15, 16, 16, 17, 21]
    const deck = buildDeck(guard, attack, [10, 13, 17])

    // Advance to the moment Seat 1 (chaser) is ready to propose added kong of 5-pin (face 13).
    let g = play(play(createMatch(0, deck, 'rob-branch'), 0, skipSwap), 1, skipSwap)
    const tile13 = g.round.players[0].hand.find((t) => Math.floor(t / 4) === 13)!
    g = play(g, 0, { type: 'discard', tile: tile13 })
    g = play(g, 1, { type: 'pong' })
    const tile21 = g.round.players[1].hand.find((t) => Math.floor(t / 4) === 21)!
    g = play(g, 1, { type: 'discard', tile: tile21 })
    g = play(g, 0, { type: 'hu' }) // Seat 0 wins first -> chase phase
    g = play(g, 1, { type: 'chase' }) // Seat 1 draws 4th 5-pin -> can added-kong 13

    // Propose added kong -> enters phase='rob' waiting for Seat 0 to pass or rob-hu!
    const robState = play(g, 1, { type: 'kong', face: 13 })
    expect(robState.round.phase).toBe('rob')
    expect(robState.round.actor).toBe(0)

    // Neither seat celebrates kong and kitten does NOT cheer during phase=rob.
    expect(deriveSeatPresence(robState, 0, 1, '男生').mood).toBe('watch')
    expect(deriveSeatPresence(robState, 1, 1, '男生').mood).toBe('watch')
    expect(deriveSeatPresence(robState, 0, 0, '女生').mood).toBe('decide')
    expect(deriveSeatPresence(robState, 1, 0, '女生').mood).toBe('decide')
    expect(deriveCatReaction(robState).state).toBeNull()

    // Branch A: Seat 0 passes -> added kong confirmed for Seat 1 (actual konger, NOT passer Seat 0)!
    const afterPass = play(robState, 0, { type: 'pass' })
    expect(afterPass.round.phase).toBe('discard')
    expect(afterPass.round.afterKong).toBe(true)
    expect(afterPass.round.actor).toBe(1)
    expect(deriveSeatPresence(afterPass, 0, 1, '男生').mood).toBe('kong')
    expect(deriveSeatPresence(afterPass, 1, 1, '男生').mood).toBe('kong')
    expect(deriveSeatPresence(afterPass, 0, 0, '女生').mood).toBe('ready') // guarding, never kong
    expect(deriveSeatPresence(afterPass, 1, 0, '女生').mood).toBe('ready')
    expect(deriveCatReaction(afterPass).state).toBe('cheer')

    // Branch B: Seat 0 robs (抢杠胡) -> Seat 0 wins, Seat 1 NEVER gets kong, cat cheers for hu only.
    const afterRobHu = play(robState, 0, { type: 'hu' })
    expect(deriveSeatPresence(afterRobHu, 0, 0, '女生').mood).toBe('win')
    expect(deriveSeatPresence(afterRobHu, 0, 1, '男生').mood).toBe('watch')
    expect(deriveSeatPresence(afterRobHu, 1, 1, '男生').mood).toBe('watch')
    expect(deriveCatReaction(afterRobHu).state).toBe('cheer')

    // Verify rendered DOM across transition frames (including from chase/peek -> rob -> pass/kong)
    // for BOTH viewer seats and BOTH normal and reduced motion!
    for (const reduced of [false, true]) {
      mockReducedMotion(reduced)
      for (const viewerSeat of [0, 1] as const) {
        vi.useFakeTimers()
        const { rerender, unmount } = renderBoard(g, viewerSeat)
        // Before rob: Seat 1 just declared chase (cat is peeking).
        expect(screen.getByTestId('mj-table-cat')).toHaveAttribute('data-cat-state', 'peek')

        // Let Seat 1's chase mood settle if not reduced motion, so we also catch stale settled transition frames.
        if (!reduced) {
          act(() => {
            vi.advanceTimersByTime(1100)
          })
        }

        // Transition immediately to phase=rob: ZERO stale cheer/peek/kong on the very first render frame!
        rerender(
          <>
            <TileSymbols />
            <Board g={robState} seat={viewerSeat} names={['女生', '男生']} act={vi.fn()} disabled={false} tap={vi.fn()} details={vi.fn()} />
          </>,
        )
        const nearRob = screen.getByTestId('mj-sitter-near')
        const farRob = screen.getByTestId('mj-sitter-far')
        expect(nearRob).not.toHaveAttribute('data-mood', 'kong')
        expect(farRob).not.toHaveAttribute('data-mood', 'kong')
        expect(viewerSeat === 0 ? nearRob : farRob).toHaveAttribute('data-mood', 'decide')
        expect(viewerSeat === 1 ? nearRob : farRob).toHaveAttribute('data-mood', 'watch')
        expect(screen.getByTestId('mj-table-cat')).not.toHaveAttribute('data-cat-state', 'cheer')
        expect(screen.getByTestId('mj-table-cat')).not.toHaveAttribute('data-cat-state', 'peek')

        expect(document.querySelector('.mj-callout')).toBeNull()
        if (viewerSeat === 1) expect(screen.getByTestId('mj-actions')).toHaveTextContent('补杠待确认')

        // Transition to pass (confirmed added kong): actual konger (seat 1) immediately shows 'kong', cat 'cheer'!
        rerender(
          <>
            <TileSymbols />
            <Board g={afterPass} seat={viewerSeat} names={['女生', '男生']} act={vi.fn()} disabled={false} tap={vi.fn()} details={vi.fn()} />
          </>,
        )
        const nearPass = screen.getByTestId('mj-sitter-near')
        const farPass = screen.getByTestId('mj-sitter-far')
        expect(viewerSeat === 1 ? nearPass : farPass).toHaveAttribute('data-mood', 'kong')
        expect(viewerSeat === 0 ? nearPass : farPass).toHaveAttribute('data-mood', 'ready')
        expect(screen.getByTestId('mj-table-cat')).toHaveAttribute('data-cat-state', 'cheer')
        expect(document.querySelector('.mj-callout')).toHaveTextContent('杠')

        unmount()
        vi.useRealTimers()
      }
    }

    // Reverse the dealer. Discard the drawn two of dots instead of winning
    // immediately, so the guest's added kong can be robbed as a first win.
    let reverse = play(play(createMatch(1, deck, 'first-rob'), 1, skipSwap), 0, skipSwap)
    reverse = play(reverse, 1, { type: 'discard', tile: tile13 })
    reverse = play(reverse, 0, { type: 'pong' })
    reverse = play(reverse, 0, { type: 'discard', tile: tile21 })
    reverse = play(reverse, 1, { type: 'discard', tile: reverse.round.drawn! })
    const firstWinRob = play(reverse, 0, { type: 'kong', face: 13 })
    expect(firstWinRob.round.phase).toBe('rob')
    expect(deriveCatReaction(firstWinRob).state).toBeNull()
    expect(deriveSeatPresence(firstWinRob, 0, 0, '女生').mood).toBe('watch')
    const robIntoChase = play(firstWinRob, 1, { type: 'hu' })
    expect(robIntoChase.round.phase).toBe('chase')
    expect(robIntoChase.round.points).toEqual([0, 4])
    expect(deriveSeatPresence(robIntoChase, 1, 1, '男生').mood).toBe('win')
    expect(deriveSeatPresence(robIntoChase, 1, 0, '女生').mood).toBe('decide')
    expect(deriveSeatPresence(robIntoChase, 0, 0, '女生').mood).toBe('decide')
    expect(deriveCatReaction(robIntoChase).state).toBe('cheer')
  })
})
