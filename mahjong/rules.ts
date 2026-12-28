import { combine, type Pattern, type Win } from './patterns.ts'

// Face IDs are shared by the four copies. A hand keeps its draw at the end.
export type Tile = number
export const modes = ['classic', 'big', 'red'] as const
export type Mode = typeof modes[number]
export const titles = { classic: '大众麻将', big: '大牌麻将', red: '红中变' }
export interface Meld {
  kind: '吃' | '碰' | '明杠' | '暗杠' | '补杠'
  tiles: Tile[]
}
export interface Player {
  hand: Tile[]
  melds: Meld[]
  river: Tile[]
}

export const winds = ['东', '南', '西', '北']
export const seats = [0, 1, 2, 3]
export const names = ['松风', '阿竹', '小满', '白露']
export const faces = Array.from({ length: 34 }, (_, i) => i)
export const terminals = [0, 8, 9, 17, 18, 26, 27, 28, 29, 30, 31, 32, 33]
export const tileName = (tile: Tile) => tile < 27
  ? '一二三四五六七八九'[tile % 9] + '万筒条'[Math.floor(tile / 9)]
  : ['东风', '南风', '西风', '北风', '红中', '发财', '白板'][tile - 27]
export const sort = (tiles: Tile[]) => tiles.sort((a, b) => a - b)

export function counts(tiles: Tile[]) {
  const result = new Uint8Array(34)
  for (const tile of tiles) result[tile]++
  return result
}

// After the pair is removed the smallest tile must begin a run or a triplet.
function groups(n: Uint8Array, i = 0): boolean {
  while (i < 34 && !n[i]) i++
  if (i === 34) return true
  if (n[i] >= 3) {
    n[i] -= 3
    const ok = groups(n, i)
    n[i] += 3
    if (ok) return true
  }
  if (i >= 27 || i % 9 > 6 || !n[i + 1] || !n[i + 2]) return false
  n[i]--; n[i + 1]--; n[i + 2]--
  const ok = groups(n, i)
  n[i]++; n[i + 1]++; n[i + 2]++
  return ok
}

function regular(n: Uint8Array) {
  for (const pair of faces) {
    if (n[pair] < 2) continue
    n[pair] -= 2
    const ok = groups(n)
    n[pair] += 2
    if (ok) return true
  }
  return false
}

const green = [19, 20, 21, 23, 25, 32] // 23468 bamboo and green dragon
const blue = [16, 27, 28, 29, 30, 33] // eight circles, winds and white dragon
const pairRanks: Pattern[] = ['七小对', '龙七对', '双龙七', '三龙七']
export const red = 31

function evaluate(n: Uint8Array, total: Uint8Array, melds: Meld[], self: boolean, last: number, wild: number[]) {
  const closed = !melds.length
  const orphans = closed && terminals.every(tile => n[tile]) && terminals.some(tile => n[tile] === 2)
  const seven = closed && n.every(count => count % 2 === 0)
  if (!orphans && !seven && !regular(n)) return null
  const found = new Set<Pattern>()
  const tiles = faces.filter(i => total[i])
  const suits = new Set(tiles.filter(i => i < 27).map(i => Math.floor(i / 9)))
  const honors = tiles.some(i => i >= 27)
  const allTriplets = !melds.some(m => m.kind === '吃') && n.filter(c => c === 2).length === 1
    && n.every(c => !c || c === 2 || c === 3)
  if (orphans) found.add('十三幺')
  if (seven) found.add(pairRanks[n.filter(c => c === 4).length])
  if (seven && tiles.length === 7 && !suits.size) found.add('大七星')
  if (allTriplets) {
    const pairWait = last === red && wild.length ? wild.some(f => n[f] === 2) : n[last] === 2
    if (melds.every(m => m.kind === '暗杠') && (self || pairWait)) found.add('四暗刻')
    else found.add('碰碰胡')
  }
  if (melds.length === 4 && melds.every(m => m.tiles.length === 4)) found.add('十八罗汉')
  if (!suits.size) found.add('字一色')
  if (suits.size === 1) found.add(honors ? '混一色' : '清一色')
  if (tiles.every(i => green.includes(i))) found.add('绿一色')
  if (tiles.every(i => blue.includes(i))) found.add('蓝一色')
  if (suits.size && tiles.every(i => terminals.includes(i))) found.add(honors ? '混幺九' : '清幺九')
  if (closed && !honors && suits.size === 1 && tiles.length === 9 && n[tiles[0]] >= 3 && n[tiles[8]] >= 3) {
    found.add('九莲宝灯')
  }
  const dragons = total.slice(31)
  const directions = total.slice(27, 31)
  const triples = (row: Uint8Array) => row.filter(c => c >= 3).length
  if (triples(dragons) === 3) found.add('大三元')
  if (triples(dragons) === 2 && dragons.includes(2)) found.add('小三元')
  if (triples(directions) === 4) found.add('大四喜')
  if (triples(directions) === 3 && directions.includes(2)) found.add('小四喜')
  if (!found.size) found.add('鸡胡')
  return combine(found, wild.slice())
}

export function score(hand: Tile[], melds: Meld[], mode: Mode, self: boolean): Win | null {
  if (hand.length + 3 * melds.length !== 14) return null
  const n = counts(hand)
  const total = counts([...hand, ...melds.flatMap(m => m.tiles)])
  if (total.some(count => count > 4)) return null
  const last = hand.at(-1)!
  const jokers = mode === 'red' ? n[red] : 0
  n[red] -= jokers
  total[red] -= jokers
  const wild: Tile[] = []
  let best: Win | null = null
  // Enumerate unordered substitutions, including natural red dragons. A
  // choice is legal only if it produces a real shape and no fifth copy.
  function substitute(start: number) {
    if (wild.length === jokers) {
      const win = evaluate(n, total, melds, self, last, wild)
      if (!win || (win.points === 1 && (!self || mode === 'big'))) return
      if (!best || win.points > best.points) best = win
      return
    }
    for (let i = start; i < 34; i++) {
      if (total[i] === 4) continue
      wild.push(i)
      n[i]++; total[i]++
      substitute(i)
      n[i]--; total[i]--
      wild.pop()
    }
  }
  substitute(0)
  return best
}

export function sequences(hand: Tile[], discard: Tile) {
  const starts: number[] = []
  if (discard >= 27) return starts
  for (let first = discard - 2; first <= discard; first++) {
    if (first < 0 || first % 9 > 6) continue
    if ([first, first + 1, first + 2].every(tile => tile === discard || hand.includes(tile))) {
      starts.push(first)
    }
  }
  return starts
}
