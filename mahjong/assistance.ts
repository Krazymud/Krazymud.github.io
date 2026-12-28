import { counts, faces, red, score, type Meld, type Mode, type Tile } from './rules'
import { visibleTiles } from './strategy'
import type { RoomView } from './protocol'

type GameView = NonNullable<RoomView['table']>
export interface Shape { hand: Tile[]; melds: Meld[]; mode: Mode }
export interface Wait { tile: Tile; selfOnly: boolean }
export type WaitCount = Wait & { unseen: number }
export type Analysis = Shape & { seen?: number[] }
export type Report = { waits: Wait[]; ready: Tile[] }

export function publicCounts(table: GameView, you: number) {
  // Count the proposed discard too. It will move into the river, not become
  // an extra unknown tile. A proposed added kong isn't in either pile yet.
  const shown = visibleTiles(table, you)
  if (table.offer?.rob && table.active !== you) shown.push(table.offer.tile)
  return counts([...table.players[you].hand, ...shown])
}

export function waitingShape(table: GameView, you: number, picked: number): Shape | null {
  const { hand, melds } = table.players[you]
  const size = hand.length + melds.length * 3
  if (table.result || (size !== 13 && size !== 14)) return null
  if (size === 14 && (picked < 0 || picked >= hand.length)) return null
  return { hand: size === 14 ? hand.toSpliced(picked, 1) : hand, melds, mode: table.mode }
}

export function slowShape(shape: Shape) {
  return shape.mode === 'red' && shape.hand.filter(f => f === red).length >= 2
}

export function winningTiles({ hand, melds, mode }: Shape): Wait[] {
  const waits: Wait[] = []
  if (hand.length + melds.length * 3 !== 13) return waits
  for (const tile of faces) {
    const completed = [...hand, tile]
    // Use the same two judgments as an actual draw and an actual claim.
    if (!score(completed, melds, mode, true)) continue
    waits.push({ tile, selfOnly: !score(completed, melds, mode, false) })
  }
  return waits
}

export function withUnseen(waits: Wait[], seen: Uint8Array): WaitCount[] {
  return waits.map(w => ({ ...w, unseen: Math.max(0, 4 - seen[w.tile]) }))
}

// Before choosing a discard we only need the first live wait for each face.
// After choosing, enumerate every wait and its allowed claim type.
export function analyze(shape: Analysis): Report {
  if (!shape.seen) return { waits: winningTiles(shape), ready: [] }
  const { hand, melds, mode, seen } = shape
  const available = faces.filter(f => seen[f] < 4)
  const ready = [...new Set(hand)].filter(f => {
    const rest = hand.toSpliced(hand.indexOf(f), 1)
    return available.some(draw => score([...rest, draw], melds, mode, true))
  })
  return { ready, waits: [] }
}

export function hintReason(hand: Tile[], selected: Tile, mode: Mode, seen: Uint8Array) {
  const copies = hand.filter(f => f === selected).length
  if (copies === 1 && selected >= 27) {
    if (seen[selected] >= 3) return '这张字牌最多还有一张未见，难以凑成刻子。'
    return '单张字牌不能组成顺子，优先保留相连的数牌。'
  }
  const connected = hand.some(f => f !== selected && Math.floor(f / 9) === Math.floor(selected / 9)
    && Math.abs(f - selected) <= 2)
  if (copies === 1 && !connected) return '这张牌附近没有相连或隔一张的同门牌，较难组成顺子。'
  if (mode === 'red' && selected !== red && hand.includes(red)) return '留住百搭红中，后面更容易补成顺子或对子。'
  if (mode === 'big') return '优先考虑七对、碰碰胡或同一门的牌，大牌桌不能胡鸡胡。'
  return '综合成牌距离和可见牌，优先保留后续能接上的牌。'
}
