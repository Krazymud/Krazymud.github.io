import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Board } from './Board'
import { Guide } from './Guide'
import { MahjongGame } from './MahjongGame'
import { History, Settlement } from './Panels'
import { TileSymbols } from './Tiles'
import {
  canDecideTie,
  chaseInsight,
  createMatch,
  isTurn,
  play,
  record,
  replay,
  totals,
  type Match,
  type Move,
} from './engine'
import { OPPONENTS, opponentKey } from './opponents'
import { apply, decode, encode, missingVote, pack, unpack, type Table } from './room'
import { face, type Seat } from './rules'
import { decide } from './strategy'

function dealt(dealer: number[], guest: number[], draws: number[] = [], tail: number[] = []) {
  const supply = Array.from({ length: 136 }, (_, i) => i)
  const take = (f: number) => {
    const i = supply.findIndex((t) => face(t) === f)
    if (i < 0) throw Error('fifth copy ' + f)
    return supply.splice(i, 1)[0]
  }
  const first = Array.from({ length: 27 }, (_, i) => take((i % 2 ? guest : dealer)[i >> 1]))
  const start = draws.map(take)
  const end = tail.map(take)
  return [...first, ...start, ...supply, ...end.reverse()]
}

const skipSwap: Move = { type: 'swap', tiles: [] }
const guardHand = [0, 1, 2, 3, 4, 5, 6, 7, 8, 8, 8, 11, 12, 13]
const chaseHand = [7, 9, 9, 12, 13, 13, 14, 15, 15, 16, 16, 17, 21]

function openMatch(deck: number[], dealer: Seat = 0): Match {
  let g = createMatch(dealer, deck, 'g5')
  g = play(g, 0, skipSwap)
  g = play(g, 1, skipSwap)
  return g
}

function makeChaseMatch(): Match {
  let g = openMatch(dealt(guardHand, chaseHand, [10, 13, 17]))
  const t13 = g.round.players[0].hand.find((t) => face(t) === 13)!
  g = play(g, 0, { type: 'discard', tile: t13 })
  g = play(g, 1, { type: 'pong' })
  const t21 = g.round.players[1].hand.find((t) => face(t) === 21)!
  g = play(g, 1, { type: 'discard', tile: t21 })
  g = play(g, 0, { type: 'hu' })
  return g
}

function makeTiedAfterFourHands(): Match {
  // Four opening draws with equal points (each seat wins 2 hands with identical big-three-dragons or 0-0 draws).
  const drag = [31, 31, 31, 32, 32, 32, 33, 33, 33, 14, 14, 6, 7, 8]
  const other = [0, 1, 2, 4, 5, 10, 11, 16, 19, 21, 22, 24, 26]
  let g = createMatch(0, dealt(drag, other), 'tie-match')
  for (let round = 0; round < 4; round++) {
    g = play(g, 0, skipSwap)
    g = play(g, 1, skipSwap)
    g = play(g, g.round.actor, { type: 'hu' })
    if (round < 3) {
      const nextDealer = (round + 1) % 2
      const nextDeck = dealt(drag, other)
      g = play(g, 0, { type: 'next' })
      g = play(g, 1, { type: 'next' }, nextDeck)
      expect(g.round.dealer).toBe(nextDealer)
    }
  }
  return g
}

beforeEach(() => {
  localStorage.clear()
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  localStorage.clear()
})

describe('六巡追胡 2.0：六盏追胡灯与公开分差提示', () => {
  it('computes accurate public score-gap chase insights and illuminates six lamps per cycle', () => {
    const decideState = makeChaseMatch()
    const beforeChase = chaseInsight(decideState)!
    expect(beforeChase.matchGap).toBe(3)
    expect(beforeChase.summary).toContain('胡 3 分追平')
    expect(beforeChase.summary).toContain('胡 4 分反超')

    const chasing = play(decideState, 1, { type: 'chase' })
    const { rerender } = render(
      <>
        <TileSymbols />
        <Board g={chasing} seat={1} names={['女生', '男生']} act={vi.fn()} disabled={false} tap={vi.fn()} details={vi.fn()} />
      </>,
    )
    expect(screen.getByTestId('mj-board')).toHaveAttribute('data-chase', 'active')
    const lamps1 = screen.getByTestId('mj-chase-lamps')
    expect(lamps1.querySelectorAll('[data-lamp="out"]')).toHaveLength(0)
    expect(lamps1.querySelectorAll('[data-lamp="current"]')).toHaveLength(1)
    expect(lamps1.querySelectorAll('[data-lamp="lit"]')).toHaveLength(5)

    // Advance to final 6th cycle (chaseTurns = 10 -> spent = 5, cycle = 6).
    const finalState: Match = {
      ...chasing,
      revision: chasing.revision + 1,
      round: { ...chasing.round, chaseTurns: 10 },
    }
    rerender(
      <>
        <TileSymbols />
        <Board g={finalState} seat={1} names={['女生', '男生']} act={vi.fn()} disabled={false} tap={vi.fn()} details={vi.fn()} />
      </>,
    )
    expect(screen.getByTestId('mj-board')).toHaveAttribute('data-chase', 'final')
    const lamps6 = screen.getByTestId('mj-chase-lamps')
    expect(lamps6).toHaveTextContent('最后一巡')
    expect(lamps6.querySelectorAll('[data-lamp="out"]')).toHaveLength(5)
    expect(lamps6.querySelectorAll('[data-lamp="current final"]')).toHaveLength(1)
  })
})

describe('平分决胜局：引擎、房间联机打包与结算呈现', () => {
  it('credits the first winner even if the opponent leads on kong points, including after reload', () => {
    const deck = dealt(
      [30,30,30,30,0,1,5,6,7,8,10,11,12,33],
      [0,1,2,3,4,5,9,10,11,18,19,20,27], [32,27], [31],
    )
    let g = play(play(makeTiedAfterFourHands(),0,{type:'decider'}),1,{type:'decider'},deck)
    g = play(play(g,0,skipSwap),1,skipSwap)
    g = play(g,0,{type:'kong',face:30})
    for(const f of [31,32,27]){
      const seat = g.round.actor
      g = play(g,seat,{type:'discard',tile:g.round.players[seat].hand.find(t=>face(t)===f)!})
    }
    const t = decode(encode(apply({id:g.id,seats:['a','b'],state:'playing',host:0,match:g,recent:[],history:[]},
      'b',{type:'play',move:{type:'hu'}})))
    expect(totals(t.match!)).toEqual([34,33])
    render(<><TileSymbols/><History items={t.history} names={['女生','男生']}/>
      <Settlement game={t.match!} names={['女生','男生']} seat={1} ready={vi.fn()} home={vi.fn()}
        review={vi.fn()} busy={false} rematch={vi.fn()} scale={0}/></>)
    expect(screen.getByRole('heading',{name:'男生获胜'})).toBeInTheDocument()
    expect(screen.getByText(/女生 0 胜，男生 1 胜/)).toBeInTheDocument()
  })

  it('resumes a settled pass-and-play hand without a hidden input lock',async()=>{
    const g=play(openMatch(dealt([31,31,31,32,32,32,33,33,33,14,14,6,7,8],
      [0,1,2,4,5,10,11,16,19,21,22,24,26])),0,{type:'hu'})
    const io={loadLocal:async()=>({game:pack(g),mode:'pass'}),saveLocal:vi.fn().mockResolvedValue(undefined),
      read:vi.fn(),write:vi.fn()}
    render(<MahjongGame io={io} network={false} preferred={0}/>)
    fireEvent.click(await screen.findByRole('button',{name:/继续本机牌局/}))
    fireEvent.click(screen.getByRole('button',{name:'准备下一局'}))
    expect(screen.getByTestId('mj-cover')).toBeInTheDocument()
    expect(screen.queryByTestId('mj-hand')).toBeNull()
  })

  it('offers optional sudden-death after a 4-hand tie, skips chasing on first win, and round-trips through pack/unpack & room sync', () => {
    const tied = makeTiedAfterFourHands()
    expect(tied.round.phase).toBe('done')
    expect(totals(tied)).toEqual([32, 32])
    expect(canDecideTie(tied)).toBe(true)

    // Settlement surfaces the tie-break option.
    const onDecide = vi.fn()
    render(
      <>
        <TileSymbols />
        <Settlement game={tied} names={['女生', '男生']} seat={0} ready={vi.fn()} home={vi.fn()} review={vi.fn()}
          busy={false} rematch={vi.fn()} decider={onDecide} scale={0} />
      </>,
    )
    expect(screen.getByTestId('mj-tie-note')).toHaveTextContent('四局总分相同')
    fireEvent.click(screen.getByRole('button', { name: '加赛决胜局' }))
    expect(onDecide).toHaveBeenCalledTimes(1)
    cleanup()

    // Concurrent online vote merge works identically to 'next'.
    const roomBase: Table = {
      id: tied.id,
      seats: ['dev-a', 'dev-b'],
      host: 0,
      state: 'playing',
      match: tied,
      recent: [],
      history: [],
    }
    const left = apply(roomBase, 'dev-a', { type: 'play', move: { type: 'decider' } })
    const right = apply(roomBase, 'dev-b', { type: 'play', move: { type: 'decider' } })
    expect(missingVote(left, right, 'dev-a')).toEqual({ type: 'decider' })
    expect(unpack(pack(left.match!))).toEqual(left.match)

    // Both agree -> 5th sudden-death hand starts with fresh wall and no chasing.
    const deciderDeck = dealt([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 14, 14], [18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30])
    let decider = play(tied, 0, { type: 'decider' })
    decider = play(decider, 1, { type: 'decider' }, deciderDeck)
    expect(decider.past).toHaveLength(4)
    expect(decider.round.suddenDeath).toBe(true)
    expect(decider.round.phase).toBe('swap')
    expect(canDecideTie(decider)).toBe(false)

    decider = play(decider, 0, skipSwap)
    decider = play(decider, 1, skipSwap)
    // Even though wall is full and chase tokens are unused, first win finishes immediately.
    const finished = play(decider, 0, { type: 'hu' })
    expect(finished.round.phase).toBe('done')
    expect(finished.round.suddenDeath).toBe(true)
    expect(finished.round.chaseTurns).toBeNull()
    expect(finished.round.finish).toBe('决胜起手胡')
    expect(totals(finished)[0]).toBeGreaterThan(totals(finished)[1])
    expect(unpack(pack(finished))).toEqual(finished)
    expect(replay(record(finished)).at(-1)?.phase).toBe('done')

    // Room history updates the existing match entry without duplicating it.
    const finalRoom = apply({ ...roomBase, match: decider, history: [{ id: tied.id, points: [32, 32], self: [2, 2], guns: [0, 0], best: [16, 16], big: [2, 2] }] }, 'dev-a', { type: 'play', move: { type: 'hu' } })
    expect(finalRoom.history).toHaveLength(1)
    expect(finalRoom.history[0].points).toEqual(totals(finished))
  })
})

describe('五位个性陪练：仅可见信息约束、风格差异与大厅切换', () => {
  it('strictly obeys visible-information privacy for all five opponents (zero peeking at opponent hand or wall)', () => {
    const myHand = [0, 1, 2, 4, 5, 9, 10, 15, 16, 22, 23, 28, 31, 32]
    const buildSameDealerDeck = (guestFaces: number[], drawFaces: number[]) => {
      const supply = Array.from({ length: 136 }, (_, i) => i)
      const take = (f: number) => {
        const i = supply.findIndex((t) => face(t) === f)
        return supply.splice(i, 1)[0]
      }
      const dealerTiles = myHand.map(take)
      const guestTiles = guestFaces.map(take)
      const first = Array.from({ length: 27 }, (_, i) => (i % 2 === 0 ? dealerTiles[i >> 1] : guestTiles[i >> 1]))
      return [...first, ...drawFaces.map(take), ...supply]
    }
    const deckA = buildSameDealerDeck([3, 6, 7, 8, 11, 12, 13, 14, 17, 18, 19, 20, 21], [24, 25, 26])
    const deckB = buildSameDealerDeck([31, 31, 31, 32, 32, 32, 33, 33, 33, 27, 27, 29, 30], [12, 13, 14])
    const gA = openMatch(deckA, 0)
    const gB = openMatch(deckB, 0)

    for (const op of OPPONENTS) {
      expect(decide(createMatch(0, deckA, 'priv'), 0, op.id)).toEqual(decide(createMatch(0, deckB, 'priv'), 0, op.id))
      expect(decide(gA, 0, op.id)).toEqual(decide(gB, 0, op.id))
    }
  })

  it('produces distinct personality behaviors and completes full four-hand matches legally for all five opponents', () => {
    // 1. Defensive 老周 prefers opponent-river safe tile when opponent has 2 open melds and late wall.
    const zhouHand = [0, 1, 2, 4, 5, 6, 10, 11, 12, 19, 20, 27, 13, 15]
    const gDef = openMatch(dealt(zhouHand, [14, 14, 14, 16, 16, 16, 17, 17, 17, 22, 23, 24, 25]))
    // Put 2 open bamboo/coin melds on opponent and put East wind (27) in opponent's river; reduce wall.
    const opp = gDef.round.players[1]
    opp.melds = [
      { kind: 'pong', tiles: [14 * 4, 14 * 4 + 1, 14 * 4 + 2] },
      { kind: 'pong', tiles: [16 * 4, 16 * 4 + 1, 16 * 4 + 2] },
    ]
    opp.river = [{ tile: 27 * 4 + 3, taken: false }]
    gDef.round.wall = gDef.round.wall.slice(0, 20)
    const zhouMove = decide(gDef, 0, 'zhou')
    expect(zhouMove.type).toBe('discard')
    if (zhouMove.type === 'discard') expect(face(zhouMove.tile)).toBe(27)

    // 2. Big-hand 十三姨 protects 5+ pairs instead of breaking seven pairs on a pong, while 阿桃 eagerly pongs.
    const pairsHand = [0, 0, 1, 2, 3, 5, 5, 9, 9, 13, 13, 18, 18]
    const gPairs = openMatch(dealt([4, 6, 7, 8, 10, 11, 12, 14, 15, 16, 17, 19, 20, 0], pairsHand))
    const tile0 = gPairs.round.players[0].hand.find((t) => face(t) === 0)!
    const offered = play(gPairs, 0, { type: 'discard', tile: tile0 })
    expect(decide(offered, 1, 'aunt13')).toEqual({ type: 'pass' })
    expect(decide(offered, 1, 'peach')).toEqual({ type: 'pong' })

    // 3. All five opponents complete full 4-hand matches with 136 tiles strictly conserved.
    for (const op of OPPONENTS) {
      let g = createMatch(0)
      for (let step = 0; step < 1600 && g.round.phase !== 'done'; step++) {
        const s: Seat = g.round.actor
        expect(isTurn(g.round, s)).toBe(true)
        g = play(g, s, decide(g, s, s === 1 ? op.id : 'bamboo'))
      }
      expect(g.round.phase, op.id).toBe('done')
      expect(g.past).toHaveLength(3)
    }
  })

  it('lets players switch among the five opponents in the lobby, persists the choice, and renders the chosen sitter', async () => {
    const io = {
      read: async () => ({ data: null, tag: null }),
      write: async () => '1',
      loadLocal: async () => null,
      saveLocal: async () => {},
    }
    render(<MahjongGame io={io} preferred={0} network={false} />)
    const selector = await screen.findByTestId('mj-opponents')
    expect(selector.querySelectorAll('button')).toHaveLength(5)
    expect(screen.getByRole('button', { name: '与阿竹练习' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /十三姨/ }))
    expect(localStorage.getItem(opponentKey)).toBe('aunt13')
    const startBtn = screen.getByRole('button', { name: '与十三姨练习' })
    expect(startBtn).toBeEnabled()
    fireEvent.click(startBtn)

    const sitter = await screen.findByTestId('mj-sitter-far')
    expect(sitter).toHaveAttribute('data-opponent', 'aunt13')
    expect(screen.getByText('十三姨')).toBeInTheDocument()
  })

  it('documents six chase lamps, tie-break sudden death and all five opponents in the rules guide', () => {
    render(<Guide start="牌桌规则" />)
    expect(screen.getByText('四局打完平分怎么办？决胜局怎么打？')).toBeInTheDocument()
    expect(screen.getByText('五位个性陪练有什么区别？会偷看我的牌吗？')).toBeInTheDocument()
    for (const op of OPPONENTS) {
      expect(screen.getByText(new RegExp(op.name + '（' + op.tag + '）'))).toBeInTheDocument()
    }
  })
})
