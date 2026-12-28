import { actor, moves, type Move, type Table } from './game.ts'
import { counts, faces, red, terminals, type Meld, type Mode, type Tile } from './rules.ts'

// Minimum tiles away from ready. Split on the first remaining tile so
// overlapping pairs, triplets and runs are all considered.
export function distance(hand: Tile[], open: number): number {
  const n = counts(hand)
  let best = 8
  if (!open) {
    best = Math.min(6 - n.reduce((sum, count) => sum + Math.floor(count / 2), 0),
      13 - terminals.filter(tile => n[tile]).length - Number(terminals.some(tile => n[tile] >= 2)))
  }
  function search(i: number, complete: number, partial: number, pair: number) {
    if (best === -1) return
    while (i < 34 && !n[i]) i++
    if (i === 34) {
      best = Math.min(best, 8 - 2 * complete - Math.min(4 - complete, partial) - pair)
      return
    }
    const one = i < 27 && i % 9 < 8 && n[i + 1]
    const two = i < 27 && i % 9 < 7 && n[i + 2]
    n[i]--
    if (n[i] >= 2) {
      n[i] -= 2
      search(i, complete + 1, partial, pair)
      n[i] += 2
    }
    if (one && two) {
      n[i + 1]--; n[i + 2]--
      search(i, complete + 1, partial, pair)
      n[i + 1]++; n[i + 2]++
    }
    if (n[i]) {
      n[i]--
      if (!pair) search(i, complete, partial, 1)
      if (complete + partial < 4) search(i, complete, partial + 1, pair)
      n[i]++
    }
    if (complete + partial < 4) {
      if (one) {
        n[i + 1]--
        search(i, complete, partial + 1, pair)
        n[i + 1]++
      }
      if (two) {
        n[i + 2]--
        search(i, complete, partial + 1, pair)
        n[i + 2]++
      }
    }
    search(i, complete, partial, pair)
    n[i]++
  }
  search(0, open, 0, 0)
  return best
}

export function visibleTiles(t: Pick<Table, 'players'>, seat: number) {
  return t.players.flatMap((p, i) => [
    ...p.river, ...p.melds.flatMap(m => m.kind === '暗杠' && seat !== i ? [] : m.tiles),
  ])
}

function target(hand: Tile[], melds: Meld[], mode: Mode) {
  if (mode === 'classic') return distance(hand, melds.length)
  if (mode === 'red') {
    const plain = hand.filter(f => f !== red)
    return Math.max(-1, distance(plain, melds.length) - (hand.length - plain.length))
  }
  // In a big hand, avoid improving towards a cheap mixed run hand that
  // cannot win. Compare pairs, triplets, orphans and possible flushes.
  const n = counts(hand)
  let best = 14
  if (!melds.length) {
    best = Math.min(6 - n.reduce((sum, count) => sum + Math.floor(count / 2), 0),
      13 - terminals.filter(tile => n[tile]).length - Number(terminals.some(tile => n[tile] >= 2)))
  }
  if (!melds.some(m => m.kind === '吃')) {
    const sets = melds.length + n.filter(c => c >= 3).length
    best = Math.min(best, 8 - sets * 2 - Math.min(5 - sets, n.filter(c => c === 2).length))
  }
  for (let suit = 0; suit < 3; suit++) {
    const fits = (tile: Tile) => tile >= 27 || Math.floor(tile / 9) === suit
    if (melds.every(m => fits(m.tiles[0]))) best = Math.min(best, distance(hand.filter(fits), melds.length))
  }
  return best
}

export function discard(hand: Tile[], melds: Meld[], visible: Tile[], mode: Mode) {
  const known = counts([...hand, ...visible])
  const tried = new Set<Tile>()
  let best = -Infinity
  let index = 0
  for (let i = hand.length - 1; i >= 0; i--) {
    const tile = hand[i]
    if (tried.has(tile) || (mode === 'red' && tile === red && hand.some(f => f !== red))) continue
    tried.add(tile)
    const rest = hand.toSpliced(i, 1)
    const away = target(rest, melds, mode)
    if (-away * 200 + 136 < best) continue
    let outs = 0
    for (const draw of faces) {
      if (known[draw] < 4 && target([...rest, draw], melds, mode) < away) outs += 4 - known[draw]
    }
    const value = outs - away * 200
    if (value > best) {
      best = value
      index = i
    }
  }
  return { kind: '打' as const, index }
}

export function suggest(t: Table): Move {
  const options = moves(t)
  const win = options.find(m => m.kind === '胡')
  if (win) return win
  const seat = actor(t)
  const { hand, melds } = t.players[seat]
  if (!t.offer) {
    const kong = options.find(m => (m.kind === '补杠' || m.kind === '暗杠') && !(t.mode === 'red' && m.tile === red))
    return kong ?? discard(hand, melds, visibleTiles(t, seat), t.mode)
  }

  const { tile } = t.offer
  if (t.mode === 'red' && tile === red) return { kind: '过' }
  let best = target(hand, melds, t.mode)
  let choice: Move = { kind: '过' }
  for (const move of options) {
    if (move.kind !== '吃' && move.kind !== '碰' && move.kind !== '明杠') continue
    const used = move.kind === '吃'
      ? [move.first, move.first + 1, move.first + 2].filter(f => f !== tile)
      : Array<Tile>(move.kind === '碰' ? 2 : 3).fill(tile)
    const rest = hand.slice()
    for (const f of used) rest.splice(rest.indexOf(f), 1)
    const away = target(rest, [...melds, { kind: move.kind, tiles: [tile, ...used] }], t.mode)
    if (away < best || (away === best && move.kind === '明杠')) {
      best = away
      choice = move
    }
  }
  return choice
}
