import type { DealerResult } from './dealer.ts'
import { counts, faces, score, seats, sort, type Mode, type Player, type Tile } from './rules.ts'
import type { Win } from './patterns.ts'

type Call = { kind: '胡' | '碰' | '明杠' }
export type Move = Call | { kind: '过' } | { kind: '暗杠' | '补杠'; tile: Tile } | { kind: '打'; index: number }
interface Offer {
  tile: Tile
  rob: boolean
  waiting: { seat: number; calls: Call[] }[]
  best?: { seat: number; call: Call }
}
export interface Result {
  winner: number | null
  win: Win | null
  method: '自摸' | '点炮' | '抢杠胡' | '流局'
  delta: number[]
}
export interface Event {
  seat: number
  kind: '打' | '碰' | '明杠' | '暗杠' | '补杠' | '胡'
  tile: Tile
}
export interface Table {
  dice?: [number,number]
  series?: Series
  handId: string
  started: number
  initial: Tile[][]
  arrival?: number[][]
  draws: { after: number; seat: number; tile: Tile }[]
  mode: Mode
  dealer: number
  points: number[]
  players: Player[]
  wall: Tile[]
  active: number
  drawn: boolean
  offer: Offer | null
  result: Result | null
  history: Event[]
}

export function shuffle() {
  const deck = faces.flatMap(tile => [tile, tile, tile, tile])
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[deck[i], deck[j]] = [deck[j], deck[i]]
  }
  return deck
}

export const lengths = [4, 8, 16, 0] as const
export type Length = typeof lengths[number]
export interface Series { id: string; number: number; limit: Length; firstDraw?: DealerResult }
export function roundName(t: {dealer: number; series?: Series}) {
  const n = t.series?.number ?? t.dealer + 1
  return n > 16 ? '第' + n + '局' : '东南西北'[Math.floor((n-1)/4)] + '一二三四'[(n-1)%4] + '局'
}
export function lastHand(t: {dealer: number; series?: Series}) {
  return t.series ? t.series.number === t.series.limit : t.dealer === 3
}

// The winning seat takes East. A draw keeps East, even when the last
// discard came from another seat. A new table has its own opening roll.
export function nextDealer(t: Pick<Table, 'dealer' | 'series' | 'result'>) {
  if (!t.result || lastHand(t)) return null
  return t.result.winner ?? t.dealer
}

// Distance from the break is physical, independent of which player is watching.
export function breakIndex(dealer:number,dice:Table['dice']){
  if(!dice)return 0
  const sum=dice[0]+dice[1]
  return ((dealer+sum-1)*17+sum)%68
}
export function allocation(rank:number,owner:number,you=0){
  const seat=(owner-you+(rank<48?Math.floor(rank/4):rank<52?rank-48:0)+4)%4
  const spot=rank<48?Math.floor(rank/16)*4+rank%4:rank===52?13:12
  const batch=rank<48?Math.floor(rank/4):rank-36
  return {seat,spot,batch}
}
export function distribute(wall:Tile[],dealer:number) {
  const hands=seats.map(()=>Array<Tile>(13))
  for(let rank=0;rank<52;rank++){
    const {seat,spot}=allocation(rank,dealer)
    hands[seat][spot]=wall[rank]
  }
  return hands
}

export function deal(mode: Mode, previous?: Table, preset?: number[], limit: Length = 4, firstDraw?: DealerResult): Table {
  const successor = previous ? nextDealer(previous) : null
  const prior = successor === null ? undefined : previous
  const dealer = successor ?? firstDraw?.winner ?? 0
  // These two dice only break the wall. The four seats' rolls determined
  // the dealer before a new series was created.
  const roll = ()=>1+Math.floor(Math.random()*6)
  const dice:[number,number]=[roll(),roll()]
  const cut=2*breakIndex(dealer,dice)
  const deck=preset ?? shuffle()
  if (!preset) deck.push(...deck.splice(0,cut))
  const handId = crypto.getRandomValues(new Uint32Array(4)).join('-')
  // Fixture decks already contain four packed hands followed by a draw stack.
  const intake=preset ? seats.map(i=>deck.slice(13*i,13*i+13)) : distribute(deck,dealer)
  const initial=intake.map(row=>sort(row.slice()))
  const arrival=intake.map((row,seat)=>{
    const remaining=initial[seat].slice()
    return row.map(face=>{
      const i=remaining.indexOf(face)
      remaining[i]=-1
      return i
    })
  })
  const table: Table = {
    handId, started: Date.now(), initial, arrival, draws: [],
    series: { id: prior?.series?.id ?? handId, number: prior ? (prior.series?.number ?? prior.dealer + 1) + 1 : 1,
      limit: prior?.series?.limit ?? limit, firstDraw: prior?.series?.firstDraw ?? firstDraw },
    mode, dealer, dice, active: dealer, drawn: false,
    players: initial.map(hand => ({ hand: hand.slice(), melds: [], river: [] })),
    points: prior ? prior.points.slice() : [0, 0, 0, 0],
    wall: preset?deck.slice(52):deck.slice(52).reverse(), offer: null, result: null, history: [],
  }
  draw(table, dealer)
  return table
}

export const actor = (t: Table) => t.offer?.waiting[0].seat ?? t.active
export const wind = (t: Pick<Table, 'dealer'>, seat: number) => (seat - t.dealer + 4) % 4

function draw(t: Table, seat: number, supplement=false) {
  t.active = seat
  if (!t.wall.length) {
    t.result = { winner: null, win: null, method: '流局', delta: [0, 0, 0, 0] }
    return
  }
  t.drawn = true
  const player = t.players[seat]
  const tile = (supplement?t.wall.shift():t.wall.pop())!
  t.draws.push({ after: t.history.length, seat, tile })
  sort(player.hand).push(tile)
}

export function moves(t: Table): Move[] {
  if (t.result) return []
  if (t.offer) return [...t.offer.waiting[0].calls, { kind: '过' }]
  const { hand, melds } = t.players[t.active]
  const all: Move[] = hand.map((_, index) => ({ kind: '打', index }))
  if (!t.drawn) return all
  if (score(hand, melds, t.mode, true)) all.push({ kind: '胡' })
  if (t.wall.length) {
    const n = counts(hand)
    for (const tile of faces) {
      if (n[tile] === 4) all.push({ kind: '暗杠', tile })
      if (n[tile] && melds.some(m => m.kind === '碰' && m.tiles[0] === tile)) all.push({ kind: '补杠', tile })
    }
  }
  return all
}

function finish(t: Table, winner: number, rob = false) {
  const self = winner === t.active
  const { hand, melds } = t.players[winner]
  const win = score(hand, melds, t.mode, self)!
  const delta = seats.map(i => {
    if (i === winner) return win.points * (self ? 3 : 1)
    return self || i === t.active ? -win.points : 0
  })
  t.points = t.points.map((value, i) => value + delta[i])
  t.result = { winner, win, method: self ? '自摸' : rob ? '抢杠胡' : '点炮', delta }
  t.history.push({ seat: winner, kind: '胡', tile: hand.at(-1)! })
}

function remove(hand: Tile[], tile: Tile) {
  hand.splice(hand.indexOf(tile), 1)
}

// Ask each eligible seat once. A later win outranks an earlier pung, and
// equal claims keep the first seat in turn order. A kong can only be robbed.
function offer(t: Table, tile: Tile, rob: boolean) {
  const waiting: Offer['waiting'] = []
  for (let distance = 1; distance <= 3; distance++) {
    const seat = (t.active + distance) % 4
    const { hand, melds } = t.players[seat]
    const calls: Call[] = []
    if (score([...hand, tile], melds, t.mode, false)) calls.push({ kind: '胡' })
    if (!rob && t.wall.length) {
      const copies = hand.filter(item => item === tile).length
      if (copies === 3) calls.push({ kind: '明杠' })
      if (copies >= 2) calls.push({ kind: '碰' })
    }
    if (calls.length) waiting.push({ seat, calls })
  }
  t.offer = { tile, rob, waiting }
  if (!waiting.length) resolve(t)
}

function resolve(t: Table) {
  const { tile, rob, best } = t.offer!
  t.offer = null
  const source = t.players[t.active]
  if (rob) remove(source.hand, tile)
  if (!best) {
    if (!rob) return draw(t, (t.active + 1) % 4)
    const meld = source.melds.find(m => m.kind === '碰' && m.tiles[0] === tile)!
    meld.kind = '补杠'
    meld.tiles.push(tile)
    t.history.push({ seat: t.active, kind: '补杠', tile })
    return draw(t, t.active, true)
  }

  if (!rob) source.river.pop()
  const { seat, call } = best
  const player = t.players[seat]
  if (call.kind === '胡') {
    player.hand.push(tile)
    return finish(t, seat, rob)
  }

  const tiles = Array<Tile>(call.kind === '碰' ? 3 : 4).fill(tile)
  player.hand.push(tile)
  for (const item of tiles) remove(player.hand, item)
  player.melds.push({ kind: call.kind, tiles })
  t.history.push({ seat, kind: call.kind, tile })
  t.active = seat
  t.drawn = false
  if (call.kind === '明杠') draw(t, seat, true)
}

const priority = { 胡: 3, 明杠: 2, 碰: 2 }
export function play(current: Table, move: Move): Table {
  const valid = moves(current).some(option => option.kind === move.kind &&
    (!('index' in option) || ('index' in move && option.index === move.index)) &&
    (!('tile' in option) || ('tile' in move && option.tile === move.tile)))
  if (!valid) return current
  const t = structuredClone(current)
  const { kind } = move
  const player = t.players[t.active]
  if (t.offer) {
    const { seat } = t.offer.waiting.shift()!
    const best = t.offer.best
    if (kind === '碰' || kind === '明杠' || kind === '胡') {
      if (!best || priority[kind] > priority[best.call.kind]) t.offer.best = { seat, call: move }
    }
    // Seats are asked in turn order. Nobody can override a closer win.
    if (t.offer.best?.call.kind === '胡' || !t.offer.waiting.length) resolve(t)
  } else if (kind === '打') {
    const [tile] = player.hand.splice(move.index, 1)
    sort(player.hand)
    player.river.push(tile)
    t.drawn = false
    t.history.push({ seat: t.active, kind, tile })
    offer(t, tile, false)
  } else if (kind === '暗杠') {
    player.hand = player.hand.filter(item => item !== move.tile)
    player.melds.push({ kind, tiles: Array<Tile>(4).fill(move.tile) })
    t.history.push({ seat: t.active, kind, tile: move.tile })
    draw(t, t.active, true)
  } else if (kind === '补杠') {
    offer(t, move.tile, true)
  } else if (kind === '胡') {
    finish(t, t.active)
  }
  return t
}
