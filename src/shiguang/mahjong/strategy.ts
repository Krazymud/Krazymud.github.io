import { allFaces, counts, face, other, rank, suit, type Face, type Seat, type Tile } from './rules'
import { choices, publicWaits, revealed, totals, visibleTiles, type Match, type Move, type Round } from './engine'
import { DEFAULT_OPPONENT, type OpponentId } from './opponents'

// Per suit and number of melds/eyes, keep the maximum usable partial groups.
// The 5-based key fits in a JS integer. Honors have pairs and triples only.
const memo = new Map<number, Int8Array>()
const keys = allFaces.map((f) => 5 ** (f % 9))

function shapes(code: number, honor: boolean): Int8Array {
  const key = code + (honor ? 2_000_000 : 0)
  const old = memo.get(key)
  if (old) return old
  if (!code) {
    const base = new Int8Array(10).fill(-1)
    base[0] = 0
    memo.set(key, base)
    return base
  }
  let i = 0
  while (Math.floor(code / keys[i]) % 5 === 0) i++
  const p = keys[i]
  const copies = Math.floor(code / p) % 5
  const best = shapes(code - p, honor).slice()
  function extend(left: number, inc: number, partial = 0) {
    const a = shapes(left, honor)
    for (let j = 0; j < 10 - inc; j += inc === 1 ? 2 : 1) {
      if (a[j] >= 0) best[j + inc] = Math.max(best[j + inc], a[j] + partial)
    }
  }
  if (copies >= 2) {
    extend(code - 2 * p, 1)
    extend(code - 2 * p, 0, 1)
  }
  if (copies >= 3) extend(code - 3 * p, 2)
  if (!honor) {
    const b = i <= 7 && Math.floor(code / (p * 5)) % 5 > 0
    const c = i <= 6 && Math.floor(code / (p * 25)) % 5 > 0
    if (b) extend(code - 6 * p, 0, 1)
    if (c) extend(code - 26 * p, 0, 1)
    if (b && c) extend(code - 31 * p, 2)
  }
  if (memo.size > 50000) memo.clear()
  memo.set(key, best)
  return best
}

// Heuristic for the practice partner only. All real wins are checked in rules.ts.
export function distance(tiles: Tile[], open: number) {
  const v = [0, 0, 0, 0]
  const a = counts(tiles)
  let pairs = 0
  let unique = 0
  let eye = 0
  for (const f of allFaces) {
    if (a[f]) {
      v[suit(f)] += keys[f] * a[f]
      pairs += a[f] >> 1
      if (f >= 27 || f % 9 === 0 || f % 9 === 8) {
        unique++
        if (a[f] > 1) eye = 1
      }
    }
  }
  let best = open ? 8 : Math.min(6 - pairs, 13 - unique - eye)
  const parts = v.map((code, i) => shapes(code, i === 3))
  function visit(i: number, m: number, e: number, d: number) {
    if (i === 4) {
      best = Math.min(best, 8 - 2 * m - Math.min(d, 4 - m) - e)
      return
    }
    const t = parts[i]
    for (let j = 0; j < 10; j++) if (t[j] >= 0 && !(e & (j & 1))) visit(i + 1, m + (j >> 1), e + (j & 1), d + t[j])
  }
  visit(0, open, 0, 0)
  return best
}

function pairCount(tiles: Tile[]): number {
  const a = counts(tiles)
  let total = 0
  for (const f of allFaces) total += a[f] >> 1
  return total
}

function suitCounts(tiles: Tile[]): [number, number, number, number] {
  const n: [number, number, number, number] = [0, 0, 0, 0]
  for (const t of tiles) n[suit(face(t))]++
  return n
}

// Deterministic public-only jitter for 小狸 so plays are lively & unpredictable
// yet strictly independent of any hidden wall or opponent concealed tiles.
function foxHash(revision: number, wallLen: number, seat: Seat, f: number): number {
  let x = (revision * 1103515245 + wallLen * 12345 + seat * 97 + f * 2654435761) >>> 0
  x ^= x >>> 16
  x = Math.imul(x, 0x45d9f3b) >>> 0
  x ^= x >>> 16
  return (x % 1000) / 1000
}

function suggestSwap(hand: Tile[], style: OpponentId = DEFAULT_OPPONENT): Tile[] {
  const a = counts(hand)
  const n = suitCounts(hand)
  const pools = [0, 1, 2, 3].filter((s) => n[s] >= 3)
  if (!pools.length) return []
  const majorSuit = [0, 1, 2].reduce((best, s) => (n[s] > n[best] ? s : best), 0)
  const cost = (tile: Tile) => {
    const f = face(tile)
    const s = suit(f)
    const around =
      f >= 27 ? 0 : [-2, -1, 1, 2].reduce((v, i) => v + (suit(f + i) === s && a[f + i] ? 3 - Math.abs(i) : 0), 0)
    let value = (a[f] - 1) * 5 + around + (s === 3 ? 0 : 1)
    if (style === 'aunt13') {
      // Strongly protect major suit and pairs to build flush / seven pairs.
      if (s === majorSuit && n[majorSuit] >= 5) value += 10
      if (a[f] >= 2) value += 6
    } else if (style === 'peach') {
      // Protect pairs/triplets for fast pongs & kongs.
      if (a[f] >= 2) value += 5
    } else if (style === 'fox') {
      // Keep honors and terminals a little longer for quirky builds.
      if (s === 3 || rank(f) === 1 || rank(f) === 9) value += 3
    }
    return value
  }
  const sets = pools.map((s) =>
    hand
      .filter((t) => suit(face(t)) === s)
      .sort((x, y) => cost(x) - cost(y))
      .slice(0, 3),
  )
  const score = (t: Tile[]) => t.reduce((v, x) => v + cost(x), 0)
  const result = sets.sort((x, y) => score(x) - score(y))[0]
  const keepLimit = style === 'aunt13' ? 16 : style === 'zhou' ? 9 : style === 'peach' ? 12 : 11
  return score(result) > keepLimit || distance(hand, 0) <= 1 ? [] : result
}

export function swapSuggestion(r: Round, seat: Seat, style: OpponentId = DEFAULT_OPPONENT) {
  return suggestSwap(r.players[seat].hand, style)
}

// Public safety evaluation using strictly opponent river, opponent open melds,
// publicly revealed waits (if guard), and visible tile counts.
function publicSafety(r: Round, seat: Seat, f: Face, seen: Uint8Array, unsafe: Set<Face>): number {
  if (unsafe.has(f)) return -500
  const opp = other(seat)
  const oppRiver = r.players[opp].river
  const oppOpen = r.players[opp].melds.filter((m) => m.kind !== 'concealed')
  const oppRiverFaces = new Set(oppRiver.map((d) => face(d.tile)))
  const s = suit(f)

  let safety = 0
  // Opponent's own discards are strongly safer (especially recent ones).
  if (oppRiverFaces.has(f)) safety += 26
  const lastOpp = oppRiver.at(-1)
  if (lastOpp && face(lastOpp.tile) === f) safety += 14

  // Tiles already nearly exhausted on the visible board are much safer.
  if (seen[f] >= 4) safety += 20
  else if (seen[f] === 3) safety += 12
  else if (seen[f] === 0 && r.wall.length < 55) safety -= 10

  // Terminals & honors are safer than middle tiles in late hands.
  if (s === 3) safety += seen[f] >= 2 ? 12 : 4
  else {
    const num = rank(f)
    if (num === 1 || num === 9) safety += 6
    else if (num >= 4 && num <= 6 && r.wall.length < 60) safety -= 8
    // Suji hint from opponent's own discard (e.g. opp discarded 4 -> 1/7 slightly safer).
    if ((num >= 4 && oppRiverFaces.has((f - 3) as Face)) || (num <= 6 && oppRiverFaces.has((f + 3) as Face))) {
      safety += 6
    }
  }

  // Beware feeding a single-suit open flush when opponent has 2+ open melds in that suit.
  if (oppOpen.length >= 2 && s < 3 && oppOpen.every((m) => suit(face(m.tiles[0])) === s)) {
    safety -= 22
  } else if (oppOpen.length >= 1 && s < 3 && oppOpen.some((m) => suit(face(m.tiles[0])) === s)) {
    safety -= 5
  }
  return safety
}

function bestDiscard(g: Match, seat: Seat, style: OpponentId): Tile {
  const r = g.round
  const p = r.players[seat]
  const opp = other(seat)
  const seen = counts(visibleTiles(r, seat))
  const unsafe = new Set<Face>(revealed(r, opp) ? publicWaits(r, opp).map((w) => w.face) : [])
  const theirSets = r.players[opp].melds.filter((m) => m.kind !== 'concealed')
  const allMine = p.hand.concat(p.melds.flatMap((m) => m.tiles))
  const suits = suitCounts(allMine)
  const major = Math.max(suits[0], suits[1], suits[2])
  const myPairs = pairCount(p.hand)
  const handCounts = counts(p.hand)
  const scores = totals(g)
  const leading = scores[seat] > scores[opp]
  const lateGame = r.wall.length < 44 || r.chaseTurns !== null || r.suddenDeath

  const tried = new Set<number>()
  let best = -Infinity
  let out = p.hand.at(-1)!

  for (const t of p.hand) {
    const f = face(t)
    if (tried.has(f)) continue
    tried.add(f)
    const left = p.hand.filter((x) => x !== t)
    const steps = distance(left, p.melds.length)
    let score = -100 * steps

    if (unsafe.has(f)) score -= 500
    const s = suit(f)

    if (style === 'bamboo') {
      if (major >= 9 && s < 3 && suits[s] !== major) score += major >= 11 ? 111 : 29
      if (theirSets.length >= 2 && s < 3 && theirSets.every((m) => suit(face(m.tiles[0])) === s)) score -= 12
      if (seen[f] === 4) score += 5
    } else if (style === 'peach') {
      // Aggressive: prioritize speed, pairs/triplets for pong/kong, low fear of danger.
      if (handCounts[f] === 2) score -= 24
      if (handCounts[f] >= 3) score -= 45
      if (major >= 10 && s < 3 && suits[s] !== major) score += 32
      if (seen[f] === 4) score += 4
    } else if (style === 'zhou') {
      // Defensive master: heavily weigh public safety especially late / when leading / opponent melded.
      const safety = publicSafety(r, seat, f, seen, unsafe)
      const defenseWeight = lateGame || theirSets.length >= 2 || leading ? 1.55 : 0.85
      score += safety * defenseWeight
      if (major >= 10 && s < 3 && suits[s] !== major) score += 35
    } else if (style === 'aunt13') {
      // Big-hand connoisseur: strongly push flush / half-flush / seven pairs / roots.
      if (major >= 7 && s < 3 && suits[s] !== major) {
        score += major >= 10 ? 155 : major >= 8 ? 82 : 42
      }
      // Prefer pure flush over half-flush when main suit already dominates.
      if (major >= 10 && s === 3) score += 48
      // Protect seven pairs when closed hand already has 4+ pairs.
      if (p.melds.length === 0 && myPairs >= 4) {
        if (handCounts[f] === 1) score += 38
        else if (handCounts[f] === 2) score -= 44
        else if (handCounts[f] === 4) score -= 52
      }
      // Value roots (4 of a kind) and triplets for high multipliers.
      if (handCounts[f] >= 3) score -= 34
      score += publicSafety(r, seat, f, seen, unsafe) * 0.25
    } else if (style === 'fox') {
      // Unpredictable trickster: quirky pair/honor retention + deterministic public-state variation.
      const jitter = (foxHash(g.revision, r.wall.length, seat, f) - 0.5) * 44
      score += jitter
      if (p.melds.length === 0 && myPairs >= 3 && handCounts[f] === 2) score -= 22
      if (s === 3 && handCounts[f] >= 2) score -= 18
      if (major >= 9 && s < 3 && suits[s] !== major) score += 45
      score += publicSafety(r, seat, f, seen, unsafe) * 0.4
    }

    const lookaheadThreshold = style === 'aunt13' || style === 'zhou' ? 140 : 85
    if (score + lookaheadThreshold < best) continue

    if (steps === 0) {
      const waitWeight = style === 'aunt13' ? 3.2 : style === 'peach' ? 1.1 : 1.4
      for (const w of publicWaits(r, seat, t)) {
        score += w.unseen * (4 + w.points * waitWeight)
      }
    } else {
      for (const i of allFaces) {
        if (seen[i] !== 4 && distance([...left, i * 4], p.melds.length) < steps) {
          score += 4 - seen[i]
        }
      }
    }
    if (score > best) {
      best = score
      out = t
    }
  }
  return out
}

function shouldChase(g: Match, seat: Seat, style: OpponentId): boolean {
  const r = g.round
  const p = r.players[seat]
  const dist = distance(p.hand, p.melds.length)
  const score = totals(g)
  const opp = other(seat)
  const gap = score[opp] - score[seat]
  const lastRegularHand = g.past.length === 3
  const suits = suitCounts(p.hand.concat(p.melds.flatMap((m) => m.tiles)))
  const major = Math.max(suits[0], suits[1], suits[2])

  switch (style) {
    case 'peach':
      // Loves chasing whenever within 2 shanten or trailing.
      return dist <= 2 || lastRegularHand || gap > 0
    case 'zhou':
      // Only chases when already tenpai, or trailing on the final hand within 1 shanten.
      return dist === 0 || (lastRegularHand && gap > 0 && dist <= 1)
    case 'aunt13':
      // Chases for big hands (flush / pairs potential) or final-hand comeback.
      return dist <= 1 || (dist <= 2 && (major >= 9 || pairCount(p.hand) >= 5)) || (lastRegularHand && gap > 0)
    case 'fox': {
      const whim = foxHash(g.revision, r.wall.length, seat, 99)
      return dist <= 1 || lastRegularHand || (dist === 2 && whim > 0.42)
    }
    default:
      return dist < 2 || lastRegularHand
  }
}

function shouldPong(g: Match, seat: Seat, style: OpponentId): boolean {
  const r = g.round
  const p = r.players[seat]
  const offered = r.offered!
  const f = face(offered)
  const same = p.hand.filter((t) => face(t) === f).slice(0, 2)
  const afterHand = p.hand.filter((t) => !same.includes(t))
  const after = distance(afterHand, p.melds.length + 1)
  const before = distance(p.hand, p.melds.length)
  const allMine = p.hand.concat(p.melds.flatMap((m) => m.tiles))
  const suits = suitCounts(allMine)
  const major = Math.max(suits[0], suits[1], suits[2])

  switch (style) {
    case 'peach':
      // Eager pong whenever it improves or holds pace.
      return after <= before
    case 'zhou': {
      // Conservative: avoid shrinking hand defense unless reaching tenpai or strong honor meld.
      const oppOpen = r.players[other(seat)].melds.filter((m) => m.kind !== 'concealed').length
      if (after === 0 && before > 0) return true
      if (oppOpen >= 2 && after > 1) return false
      return after < before && (f >= 27 || after <= 1)
    }
    case 'aunt13': {
      // Never break a strong seven-pairs hand with a pong.
      if (p.melds.length === 0 && pairCount(p.hand) >= 5) return false
      // Refuse off-suit pongs when building a flush.
      const s = suit(f)
      if (major >= 8 && s < 3 && suits[s] !== major) return false
      return after < before || (after === before && (f >= 27 || (s < 3 && suits[s] === major && major >= 8)))
    }
    case 'fox': {
      const whim = foxHash(g.revision, r.wall.length, seat, f)
      if (after < before) return true
      return after === before && whim > 0.55
    }
    default:
      return after < before || (after === before && before > 0 && f >= 27)
  }
}

export function decide(g: Match, seat: Seat, style: OpponentId = DEFAULT_OPPONENT): Move {
  const r = g.round
  if (r.phase === 'swap') return { type: 'swap', tiles: swapSuggestion(r, seat, style) }
  if (r.phase === 'chase') return { type: shouldChase(g, seat, style) ? 'chase' : 'settle' }
  if (r.phase === 'result') return { type: 'next' }

  const c = choices(r)
  if (c.hu) return { type: 'hu' }

  const op = other(seat)
  const safeKong = c.kongs.find((k) => {
    if (k.kind === 'added' && revealed(r, op) && publicWaits(r, op).some((w) => w.face === k.face)) return false
    // 老周 avoids risky open/added kongs in late chase if opponent has 2+ melds and we aren't tenpai.
    if (style === 'zhou' && k.kind === 'added' && r.chaseTurns !== null && r.players[op].melds.length >= 2) return false
    // 十三姨 protects seven pairs by skipping concealed kongs when hand has 5+ pairs.
    if (style === 'aunt13' && k.kind === 'concealed' && r.players[seat].melds.length === 0 && pairCount(r.players[seat].hand) >= 5) {
      return false
    }
    return true
  })
  if (safeKong) return { type: 'kong', face: safeKong.face }

  if (r.phase === 'discard') return { type: 'discard', tile: bestDiscard(g, seat, style) }
  if (c.pong && shouldPong(g, seat, style)) return { type: 'pong' }
  return { type: 'pass' }
}
