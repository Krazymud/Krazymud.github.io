// A tile is a physical copy (0..135). Its face (0..33) is used only for matching.
// Keeping the copies distinct also lets the table follow one tile through a call.
export type Tile = number
export type Face = number
export type Seat = 0 | 1
export type Pair<T> = [T, T]
export type Meld = { kind: 'pong' | 'open' | 'concealed' | 'added'; tiles: Tile[] }
export type Bonus = '杠上花' | '杠上炮' | '抢杠胡' | '海底捞月' | '海底炮'
// The guide, hand previews and final ledger all use this table. A fan doubles
// the hand value. Kong payments and the defender's second win are flat points.
export const FAN = {
  鸡胡:0, 平胡:1, 碰碰胡:1, 七对:2,
  混一色:1, 清一色:2, 混幺九:1, 小三元:2, 小四喜:3,
  带根:1, 金钩钓:1, 杠上花:1, 杠上炮:1, 抢杠胡:1, 海底捞月:1, 海底炮:1,
} as const
export const LIMIT_HANDS = ['十三幺','大三元','大四喜','字一色','清幺九','十八罗汉'] as const
export const LIMIT = 16
export const GUARD_WIN = 2
export const KONG_POINTS = {明杠:1,补杠:1,暗杠:2} as const
export type Pattern = keyof typeof FAN | typeof LIMIT_HANDS[number]
export type Factor = {name:keyof typeof FAN; fans:number}
export type Calculation =
  | {kind:'multiply'; factors:Factor[]; self:boolean}
  | {kind:'limit'}
  | {kind:'guard'}
export type Value = { points: number; patterns: string[]; calculation: Calculation }
export const face = (tile: Tile) => Math.floor(tile / 4)
export const suit = (f: Face) => Math.min(3, Math.floor(f / 9))
export const rank = (f: Face) => f % 9 + 1
export const winds = ['东风', '南风', '西风', '北风', '红中', '发财', '白板']
export const nameOf = (f: Face) => f >= 27 ? winds[f - 27] : '一二三四五六七八九'[f % 9] + '万筒条'[suit(f)]
export const tileName = (t: Tile) => nameOf(face(t))
export const other = (s: Seat): Seat => s === 0 ? 1 : 0
export const sortTiles = (tiles: Tile[]) => tiles.sort((a,b) => a-b)
export const terminals = [0,8,9,17,18,26,27,28,29,30,31,32,33]
export const allFaces = Array.from({length:34}, (_,i) => i)

export function counts(tiles: Tile[]) {
  const a = new Uint8Array(34)
  for (const t of tiles) a[face(t)]++
  return a
}

function groups(a: Uint8Array, eye: boolean, runsOnly: boolean): boolean {
  const i = a.findIndex(n=>n>0)
  if (i<0) return !eye
  let ok = false
  if (eye && a[i]>=2 && (!runsOnly || i<27)) {
    a[i]-=2
    ok = groups(a,false,runsOnly)
    a[i]+=2
  }
  if (!ok && !runsOnly && a[i]>=3) {
    a[i]-=3
    ok = groups(a,eye,false)
    a[i]+=3
  }
  if (!ok && i<27 && i%9<=6 && a[i+1] && a[i+2]) {
    a[i]--; a[i+1]--; a[i+2]--
    ok = groups(a,eye,runsOnly)
    a[i]++; a[i+1]++; a[i+2]++
  }
  return ok
}

export function valueOf(hand: Tile[], melds: Meld[], self = false, bonus?: Bonus): Value | null {
  if (hand.length+3*melds.length!==14 || melds.length>4) return null
  const all=hand.concat(melds.flatMap(m=>m.tiles))
  if (all.some(t=>!Number.isInteger(t)||t<0||t>=136) || new Set(all).size!==all.length) return null
  if (melds.some(m=>m.tiles.length!==(m.kind==='pong'?3:4)||m.tiles.some(t=>face(t)!==face(m.tiles[0])))) return null
  const a=counts(hand)
  const orphans=!melds.length && terminals.every(i=>a[i]>0) && terminals.some(i=>a[i]===2)
  const seven=!melds.length && a.every(n=>n%2===0)
  if (!orphans && !seven && !groups(a,true,false)) return null
  const total=counts(all)
  const faces=allFaces.filter(i=>total[i])
  const colors=new Set(faces.map(suit))
  const dragons=total.slice(31),windsCount=total.slice(27,31)
  const triples=(row:Uint8Array)=>row.filter(n=>n>=3).length
  const honors=colors.has(3)
  const ends=faces.every(i=>terminals.includes(i))
  const top:(typeof LIMIT_HANDS[number])[]=[]
  if (orphans) top.push('十三幺')
  // In seven pairs a four-of-a-kind is two pairs, never an exposed or
  // concealed set of dragons/winds.
  if (!seven && triples(dragons)===3) top.push('大三元')
  if (!seven && triples(windsCount)===4) top.push('大四喜')
  if (honors && colors.size===1) top.push('字一色')
  if (ends && !honors) top.push('清幺九')
  if (melds.length===4 && melds.every(m=>m.kind!=='pong')) top.push('十八罗汉')
  const patterns:string[]=[]
  const factors:Factor[]=[]
  function add(name:keyof typeof FAN, count=1, label:string=name){
    patterns.push(label)
    if(FAN[name])factors.push({name,fans:FAN[name]*count})
  }
  if (top.length) {
    patterns.push(...top)
    if (bonus) patterns.push(bonus)
  } else {
    const roots=total.filter(n=>n===4).length
    if (seven) add('七对',1,roots?'龙七对':'七对')
    else if (a.filter(n=>n===2).length===1 && a.every(n=>!n||n===2||n===3)) add('碰碰胡')
    else if (!melds.length && groups(a,true,true)) add('平胡')
    if (colors.size===1) add('清一色')
    if (honors && colors.size===2) add('混一色')
    if (ends) add('混幺九')
    if (!seven && triples(dragons)===2 && dragons.includes(2)) add('小三元')
    if (!seven && triples(windsCount)===3 && windsCount.includes(2)) add('小四喜')
    if (roots) add('带根',roots,roots===1?'带根':roots+' 根')
    if (melds.length===4) add('金钩钓')
    if (!patterns.length) add('鸡胡')
    if (bonus) add(bonus)
  }
  if (self && bonus!=='杠上花') patterns.push('自摸')
  if (top.length) return {points:LIMIT,patterns,calculation:{kind:'limit'}}
  const calculation={kind:'multiply',factors,self} as const
  return {points:Math.min(LIMIT,rawPoints(calculation)),patterns,calculation}
}

type Multiplied = Extract<Calculation,{kind:'multiply'}>
export function fanCount(score:Multiplied){
  return score.factors.reduce((total,f)=>total+f.fans,0)
}
export function rawPoints(score:Multiplied){
  return 2**fanCount(score) + Number(score.self)
}
export function factorLabel({name,fans}:Factor){
  return name==='带根' && fans>1 ? fans+' 根' : name
}
export function scoreHint(value: Value){
  const c=value.calculation
  if(c.kind==='guard')return '守方再胡，固定 '+GUARD_WIN+' 分'
  if(c.kind==='limit')return value.patterns[0]+' · 直接 '+LIMIT+' 分'
  const parts=c.factors.map(f=>factorLabel(f)+' ×'+2**f.fans)
  if(!parts.length)parts.push('鸡胡 1 分')
  if(c.self)parts.push('自摸 +1')
  if(rawPoints(c)>LIMIT)parts.push('封顶 '+LIMIT+' 分')
  return parts.join(' · ')
}

export type Wait = { face: Face; points: number; unseen: number; patterns: string[] }

// Only count visible copies. A tile in the other player's hand or the wall is unknown.
export function waits(hand:Tile[], melds:Meld[], publicTiles:Tile[]=[]): Wait[] {
  if (hand.length+3*melds.length!==13) return []
  const own=new Set(hand.concat(melds.flatMap(m=>m.tiles)))
  const shown=counts([...new Set([...own,...publicTiles])])
  const result:Wait[]=[]
  for (const f of allFaces) {
    let next=f*4
    while (own.has(next)) next++
    if (face(next)!==f) continue
    const value=valueOf([...hand,next],melds)
    if (value) result.push({ face:f,points:value.points,unseen:4-shown[f],patterns:value.patterns })
  }
  return result
}
