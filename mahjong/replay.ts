import type { Event, Result, Table } from './game.ts'
import { seats, sort, type Meld, type Mode, type Tile } from './rules.ts'

export type Step = Event | { kind: '摸' | '流局'; seat: number; tile: Tile }
export interface Replay {
  series?: Table['series']
  id: string
  started: number
  mode: Mode
  practice: boolean
  dealer: number
  you: number
  source: number
  initial: Tile[]
  steps: Step[]
  points: number[]
  result: Result
  winning?: { hand: Tile[]; melds: Meld[] }
}

// An archive entry is generated only after settlement and independently for
// each viewer. Never put a deck, a room token or another seat's draws here.
export function recordHand(game: Table, you: number, practice: boolean): Replay {
  const result = game.result
  if (!result) throw Error('未结算的对局不能归档')
  const steps: Step[] = []
  let draw = 0
  for (let index = 0; index <= game.history.length; index++) {
    while (game.draws[draw]?.after === index) {
      const { seat, tile } = game.draws[draw++]
      steps.push({ seat, kind: '摸', tile: seat === you ? tile : -1 })
    }
    const event = game.history[index]
    if (event) steps.push({
      seat: event.seat, kind: event.kind,
      tile: event.kind === '暗杠' && event.seat !== you ? -1 : event.tile,
    })
  }
  if (result.method === '流局') steps.push({ seat: game.active, kind: '流局', tile: -1 })
  const winner = result.winner === null ? null : game.players[result.winner]
  return {
    id: game.handId + '.' + you, series: game.series, started: game.started, mode: game.mode, practice,
    dealer: game.dealer, you, source: game.active, initial: game.initial[you].slice(),
    steps, points: game.points.slice(), result: structuredClone(result),
    winning: winner ? structuredClone({hand: winner.hand, melds: winner.melds}) : undefined,
  }
}

export interface Frame {
  hand: Tile[]
  rivers: Tile[][]
  melds: Meld[][]
  remaining: number
  step?: Step
}

export function atStep(record: Replay, count: number): Frame {
  const hand = record.initial.slice()
  const rivers: Tile[][] = seats.map(() => [])
  const melds: Meld[][] = seats.map(() => [])
  const limit = Math.min(count,record.steps.length)
  let remaining = 84
  function take(tile: number) {
    const i = hand.indexOf(tile)
    if (i >= 0) hand.splice(i,1)
  }
  for (let i=0; i<limit; i++) {
    const { seat, kind, tile } = record.steps[i]
    const mine = seat === record.you
    if (kind === '摸') {
      remaining--
      if (mine) sort(hand).push(tile)
    } else if (kind === '打') {
      rivers[seat].push(tile)
      if (mine) { take(tile); sort(hand) }
    } else if (kind === '补杠') {
      const pung = melds[seat].find(m => m.kind === '碰' && m.tiles[0] === tile)
      if (pung) { pung.kind = '补杠'; pung.tiles.push(tile) }
      if (mine) take(tile)
    } else if (kind === '碰' || kind === '明杠' || kind === '暗杠') {
      const size = kind === '碰' ? 3 : 4
      const claimed = kind !== '暗杠'
      if (claimed) rivers[record.steps[i-1].seat].pop()
      if (mine) {
        // Match the live hand's order even when a player with three copies
        // elects to pung instead of taking the exposed kong.
        if (claimed) hand.push(tile)
        for (let n = 0; n < size; n++) take(tile)
      }
      melds[seat].push({ kind, tiles: Array<Tile>(size).fill(tile) })
    } else if (kind === '胡' && record.result.method !== '自摸') {
      if (record.result.method === '抢杠胡') {
        if (record.source === record.you) take(tile)
      } else rivers[record.source].pop()
      if (mine) hand.push(tile)
    }
  }
  return { hand, rivers, melds, remaining, step: record.steps[limit-1] }
}

export function statistics(records: Replay[]) {
  const stats = { hands: records.length, wins:0, self:0, dealtIn:0, draws:0, points:0 }
  for (const { result, you, source } of records) {
    if (result.winner === you) {
      stats.wins++
      if (result.method === '自摸') stats.self++
    } else if (result.winner === null) stats.draws++
    else if (source === you) stats.dealtIn++
    stats.points += result.delta[you]
  }
  return stats
}
