import type { Pattern } from './patterns'
import type { Replay } from './replay'
import { counts, red, type Meld, type Tile } from './rules'

export const description: Record<Pattern,string> = {
  鸡胡:'四组牌和一对将，没有其他番型，只能自摸。',
  碰碰胡:'除了将牌，其余都是刻子或杠。',
  混一色:'只有一种花色的数牌和字牌。', 清一色:'所有牌都属于同一种花色。',
  七小对:'没有副露，十四张牌组成七个对子。',
  龙七对:'七对中有一组四张相同的牌。', 双龙七:'七对中有两组四张相同的牌。',
  三龙七:'七对中有三组四张相同的牌。', 小三元:'中发白中两种成刻或杠，第三种成对。',
  大三元:'中发白全部成刻或杠。', 小四喜:'三种风牌成刻或杠，另一种风牌成对。',
  大四喜:'东南西北都成刻或杠。', 四暗刻:'四组暗刻或暗杠，接炮时须单骑胡将。',
  十三幺:'六种一九牌及七种字牌各一张，其中一种再配成对。',
  字一色:'只使用风牌和中发白。', 大七星:'东南西北中发白各一对。',
  混幺九:'同时有一九牌与字牌，且没有其他牌。', 清幺九:'只用各门数牌的一和九。',
  蓝一色:'只用风牌、白板和八筒。', 绿一色:'只用二三四六八条及发财。',
  九莲宝灯:'一门数牌，一和九各至少三张，二至八各至少一张，无副露。',
  十八罗汉:'四副杠，另有一对将。',
}

export interface Mark { original: Tile; face: Tile; winning: boolean }
type GroupKind = Meld['kind'] | '顺子' | '暗刻' | '将' | '对子' | '四张' | '单张'
export interface Group { kind: GroupKind; tiles: Mark[] }
type Shape = {kind:GroupKind; faces:Tile[]}

function findGroups(n: Uint8Array, pair = false): Shape[] | null {
  const i = n.findIndex(count => count > 0)
  if (i < 0) return pair ? [] : null
  const options: Shape[] = []
  if (n[i] >= 3) options.push({ kind:'暗刻', faces:[i,i,i] })
  if (!pair && n[i] >= 2) options.push({ kind:'将', faces:[i,i] })
  if (i < 27 && i%9 < 7 && n[i+1] && n[i+2]) options.push({ kind:'顺子', faces:[i,i+1,i+2] })
  for (const option of options) {
    for (const f of option.faces) n[f]--
    const rest = findGroups(n,pair || option.kind === '将')
    for (const f of option.faces) n[f]++
    if (rest) return [option,...rest]
  }
  return null
}

export function breakdown(record: Replay): Group[] {
  const win = record.result.win
  if (!record.winning || !win) return []
  const { hand, melds } = record.winning
  let wild = 0
  const pool = hand.map((original,i) => ({
    original, face: original === red && record.mode === 'red' ? win.wild[wild++] ?? red : original,
    winning:i === hand.length - 1,
  }))
  const n = counts(pool.map(t=>t.face))
  const names = win.parts.map(part => part.name)
  // Substitutions are stored in sorted order. Assign a winning joker to
  // the pair when that is the reason a claimed hand scores four concealed sets.
  const last = pool.at(-1)!
  if (last.original === red && record.result.method !== '自摸' && names.includes('四暗刻')) {
    const eye = pool.find(t => t.original === red && n[t.face] === 2)
    if (eye) [last.face,eye.face] = [eye.face,last.face]
  }
  const groups: Group[] = melds.map(m => ({
    kind: m.kind, tiles: m.tiles.map(face => ({original:face, face, winning:false})),
  }))
  const special = names.some(p=>['十三幺','大七星','七小对','龙七对','双龙七','三龙七'].includes(p))
  const shapes = special ? null : findGroups(n)
  const layout: Shape[] = shapes ?? Array.from(n, (count, f): Shape => ({
    kind: count === 1 ? '单张' : count === 4 ? '四张' : '对子', faces: Array<Tile>(count).fill(f),
  })).filter(g=>g.faces.length)
  for (const group of layout) {
    const tiles = group.faces.map(f => pool.splice(pool.findIndex(t => t.face === f),1)[0])
    groups.push({kind:group.kind, tiles})
  }
  return groups
}

export function contributes(name: Pattern, group: Group, tile: Mark): boolean {
  switch (name) {
    case '大三元': case '小三元': return tile.face >= 31
    case '大四喜': case '小四喜': return tile.face >= 27 && tile.face <= 30
    case '龙七对': case '双龙七': case '三龙七': return group.kind === '四张'
    case '四暗刻': return group.kind === '暗刻' || group.kind === '暗杠'
    case '碰碰胡': return group.kind !== '将'
    case '十八罗汉': return group.kind.endsWith('杠')
    default: return true
  }
}
