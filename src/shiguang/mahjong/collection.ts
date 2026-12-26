import { record, replay, totals, type Match, type Round, type Win } from './engine'
import { catalogue } from './lessons'
import { face, other, tileName, type Face, type Pair, type Seat } from './rules'
import { hasCouplePortrait, seatCastRole, type CatPortraitPose, type HumanPose, type HumanRole } from './tableDrama'
import type { Scene } from './tableStyle'

export const MAX_MOMENT_CARDS = 36

export type MomentKind =
  | 'limit'
  | 'big-win'
  | 'rob-kong'
  | 'chase-flip'
  | 'chase-tie'
  | 'chase'
  | 'decider'
  | 'manual'

export interface HandSnapshot {
  melds: Face[][]
  hand: Face[]
  winTile: Face
}

export interface MomentCard {
  id: string
  matchId: string
  roundIndex: number
  winIndex: number
  kind: MomentKind
  title: string
  stamp: string
  subtitle: string
  quote: string
  points: number
  patterns: string[]
  source: Win['source']
  scene: Scene
  winnerSeat: Seat
  winnerRole: HumanRole
  winnerName: string
  winnerPose: HumanPose
  loserRole?: HumanRole
  loserName?: string
  catPose: CatPortraitPose
  dualPortrait?: boolean
  hand: HandSnapshot
  scores: Pair<number>
  createdAt: number
  pinned?: boolean
  editedAt?: number
  restoredAt?: number
}

export interface PatternRecord {
  count: number
  bestPoints: number
  firstAt: number
  lastAt: number
  unlockedBy: HumanRole[]
  sampleHand?: HandSnapshot
  // Per-win identities make simultaneous captures on both devices count once.
  winIds?: string[]
}

export interface MahjongCollection {
  v: 1
  moments: MomentCard[]
  patterns: Record<string, PatternRecord>
  recordedRounds?: string[]
  deleted?: Record<string, number>
}

export const ALL_CATALOGUE_PATTERNS: readonly string[] = catalogue.flatMap((section) =>
  section.items.map((item) => item.name),
)

export function emptyCollection(): MahjongCollection {
  return { v: 1, moments: [], patterns: {}, recordedRounds: [], deleted: {} }
}

function validHand(h: HandSnapshot | undefined): h is HandSnapshot {
  const tile = (f: number) => Number.isInteger(f) && f >= 0 && f < 34
  return (
    !!h &&
    Array.isArray(h.hand) &&
    h.hand.every(tile) &&
    tile(h.winTile) &&
    Array.isArray(h.melds) &&
    h.melds.every((m) => Array.isArray(m) && m.every(tile))
  )
}

function strings(list: unknown): string[] {
  return Array.isArray(list) ? list.filter((s): s is string => typeof s === 'string') : []
}

function keepCards(cards: MomentCard[]) {
  // The capacity applies only to ordinary cards. Never evict a favorite.
  const byDate = (a: MomentCard, b: MomentCard) => b.createdAt - a.createdAt || a.id.localeCompare(b.id)
  return [
    ...cards.filter((m) => m.pinned).sort(byDate),
    ...cards
      .filter((m) => !m.pinned)
      .sort(byDate)
      .slice(0, MAX_MOMENT_CARDS),
  ]
}

export function parseCollection(input: unknown): MahjongCollection {
  if (input == null) return emptyCollection()
  if (typeof input === 'object' && 'imports' in input && Array.isArray(input.imports)) {
    return input.imports.map(parseCollection).reduce(mergeCollection, emptyCollection())
  }
  const raw = input as MahjongCollection
  if (raw.v !== 1 || !Array.isArray(raw.moments) || !raw.patterns || typeof raw.patterns !== 'object') {
    throw Error('无法识别收藏，已保留原存档')
  }
  const moments = raw.moments
    .filter(
      (m) =>
        m &&
        typeof m.id === 'string' &&
        typeof m.title === 'string' &&
        typeof m.points === 'number' &&
        Array.isArray(m.patterns) &&
        Array.isArray(m.scores) &&
        validHand(m.hand),
    )
    .map((m) => {
      // Old releases labelled any second win a reversal, even when still behind.
      if (m.kind !== 'chase-flip' || m.scores[m.winnerSeat] > m.scores[other(m.winnerSeat)]) return m
      const tie = m.scores[0] === m.scores[1]
      return {
        ...m,
        kind: (tie ? 'chase-tie' : 'chase') as MomentKind,
        title: (tie ? '六巡追平' : '六巡追胡') + ' · ' + (m.patterns[0] ?? '胡牌'),
        quote: tie ? '追平啦，下一局再分胜负！' : '六巡之内胡到了，这一签没白用！',
      }
    })
  if (moments.length !== raw.moments.length) throw Error('收藏快照不完整，已保留原存档')
  const patterns: MahjongCollection['patterns'] = {}
  for (const name of ALL_CATALOGUE_PATTERNS) {
    const row = raw.patterns[name]
    if (!row || !Number.isFinite(row.count) || row.count < 1 || !Number.isFinite(row.bestPoints)) continue
    patterns[name] = {
      count: row.count,
      bestPoints: row.bestPoints,
      firstAt: row.firstAt || 0,
      lastAt: row.lastAt || 0,
      unlockedBy: strings(row.unlockedBy).filter((r): r is HumanRole => r === 'boy' || r === 'girl'),
      sampleHand: validHand(row.sampleHand) ? row.sampleHand : undefined,
      winIds: row.winIds
        ? strings(row.winIds)
        : moments
            .filter((m) => m.patterns.includes(name))
            .map((m) => m.id)
            .slice(0, row.count),
    }
  }
  // Old builds skipped multi-root labels. Recover only wins for which the
  // original stored card actually contains that evidence.
  if (!raw.patterns['带根']?.winIds) {
    for (const card of moments) {
      if (!card.patterns.some((name) => /^\d+ 根$/.test(name))) continue
      const row = (patterns['带根'] ??= {
        count: 0,
        bestPoints: 0,
        firstAt: card.createdAt,
        lastAt: card.createdAt,
        unlockedBy: [],
        winIds: [],
      })
      if (row.winIds?.includes(card.id)) continue
      row.count++
      row.winIds?.push(card.id)
      row.firstAt = Math.min(row.firstAt, card.createdAt)
      row.lastAt = Math.max(row.lastAt, card.createdAt)
      if (!row.unlockedBy.includes(card.winnerRole)) row.unlockedBy.push(card.winnerRole)
      if (card.points >= row.bestPoints) {
        row.bestPoints = card.points
        row.sampleHand = card.hand
      }
    }
  }
  const deleted = Object.fromEntries(
    Object.entries(raw.deleted ?? {}).filter(([k, v]) => k.startsWith('cg:') && Number.isFinite(v)),
  )
  const recorded = new Set(strings(raw.recordedRounds))
  for (const m of moments) recorded.add(m.matchId + ':r' + m.roundIndex)
  return { v: 1, moments: keepCards(moments), patterns, recordedRounds: [...recorded].sort(), deleted }
}

// Merge snapshots in either order. Edits are independent of automatic capture;
// reloading an old, still-starred copy cannot resurrect a deleted moment.
export function mergeCollection(a: MahjongCollection, b: MahjongCollection): MahjongCollection {
  const deleted = { ...a.deleted }
  for (const [id, time] of Object.entries(b.deleted ?? {})) deleted[id] = Math.max(deleted[id] ?? 0, time)
  const cards = new Map<string, MomentCard>()
  for (const m of [...a.moments, ...b.moments]) {
    if (deleted[m.id] && (m.restoredAt ?? 0) <= deleted[m.id]) continue
    const old = cards.get(m.id)
    if (!old) {
      cards.set(m.id, m)
      continue
    }
    const order = (m.editedAt ?? 0) - (old.editedAt ?? 0) || old.createdAt - m.createdAt
    if (order > 0 || (order === 0 && JSON.stringify(m) > JSON.stringify(old))) cards.set(m.id, m)
  }
  const patterns: MahjongCollection['patterns'] = {}
  for (const k of ALL_CATALOGUE_PATTERNS) {
    const x = a.patterns[k],
      y = b.patterns[k]
    if (!(x && y)) {
      if (x || y) patterns[k] = x || y
      continue
    }
    const winIds = [...new Set([...(x.winIds ?? []), ...(y.winIds ?? [])])].sort()
    // Legacy clients only persisted totals. Use their highest baseline, not the sum
    // of two overlapping copies of the same history.
    const baseline = Math.max(x.count - (x.winIds?.length ?? 0), y.count - (y.winIds?.length ?? 0), 0)
    const best =
      x.bestPoints - y.bestPoints ||
      x.lastAt - y.lastAt ||
      (JSON.stringify(x.sampleHand ?? null) >= JSON.stringify(y.sampleHand ?? null) ? 1 : -1)
    patterns[k] = {
      count: baseline + winIds.length,
      bestPoints: Math.max(x.bestPoints, y.bestPoints),
      firstAt: Math.min(x.firstAt, y.firstAt),
      lastAt: Math.max(x.lastAt, y.lastAt),
      unlockedBy: [...new Set([...x.unlockedBy, ...y.unlockedBy])].sort(),
      sampleHand: (best >= 0 ? x : y).sampleHand,
      winIds,
    }
  }
  const recordedRounds = [...new Set([...(a.recordedRounds ?? []), ...(b.recordedRounds ?? [])])].sort()
  return { v: 1, moments: keepCards([...cards.values()]), patterns, recordedRounds, deleted }
}

function extractHandSnapshot(game: Match, round: Round, winIndex: number): HandSnapshot {
  const win = round.wins[winIndex]
  // For the first win when a chase occurred later, recover the exact hand at the moment of win 0.
  let sourceRound = round
  if (winIndex === 0 && round.chaseTurns !== null) {
    const chaseFrame = replay(record(game)).find((frame) => frame.phase === 'chase')
    if (chaseFrame) sourceRound = chaseFrame
  }
  const p = sourceRound.players[win.seat]
  return {
    melds: p.melds.map((m) => m.tiles.map(face)),
    hand: p.hand.map(face),
    winTile: face(win.tile),
  }
}

function classifyMoment(game: Match, win: Win, winIndex: number, manual: boolean): MomentKind | null {
  const round = game.round
  if (round.suddenDeath) return 'decider'
  if (win.source === '抢杠') return 'rob-kong'
  if (winIndex === 1 && win.seat !== round.wins[0].seat) {
    const me = win.seat,
      rival = other(me)
    const scores = totals(game)
    const before = [...scores]
    for (let i = round.payments.length - 1; i >= 0; i--) {
      const p = round.payments[i]
      if (p.winIndex === 0) break
      before[p.seat] -= p.points
    }
    if (before[me] < before[rival]) {
      if (scores[me] > scores[rival]) return 'chase-flip'
      if (scores[me] === scores[rival]) return 'chase-tie'
    }
    return 'chase'
  }
  if (win.calculation.kind === 'limit' || win.points >= 16) return 'limit'
  if (win.points >= 4) return 'big-win'
  return manual ? 'manual' : null
}

function buildMomentMeta(
  kind: MomentKind,
  win: Win,
  winnerName: string,
  loserName: string,
): {
  title: string
  stamp: string
  subtitle: string
  quote: string
  winnerPose: HumanPose
  catPose: CatPortraitPose
  dualPortrait?: boolean
} {
  const lead = win.patterns[0] ?? '胡牌'
  const tile = tileName(win.tile)
  switch (kind) {
    case 'limit':
      return {
        title: `${lead} · 满贯封顶`,
        stamp: '稀世满贯',
        subtitle: `${winnerName} ${win.source}${tile} · +${win.points} 分`,
        quote: `传说级「${lead}」降临！这一局注定要载入拾光雀史～`,
        winnerPose: 'win',
        catPose: 'cheer',
      }
    case 'rob-kong':
      return {
        title: `半路截胡 · ${lead}`,
        stamp: '抢 杠 胡',
        subtitle: `${winnerName} 截下 ${loserName} 补杠 ${tile} · +${win.points} 分`,
        quote: `等一下！偷补杠的${tile}被我当场截胡啦！`,
        winnerPose: 'point',
        catPose: 'shock',
      }
    case 'decider':
      return {
        title: `决胜一锤定音 · ${lead}`,
        stamp: '决胜制胜',
        subtitle: `${winnerName} ${win.source}${tile} · 拿下平分加赛`,
        quote: `五局鏖战一锤定音！这张${tile}就是最好的句点！`,
        winnerPose: 'point',
        catPose: 'cheer',
        dualPortrait: true,
      }
    case 'chase':
    case 'chase-tie':
      return {
        title: (kind === 'chase-tie' ? '六巡追平' : '六巡追胡') + ' · ' + lead,
        stamp: '追胡成功',
        subtitle: winnerName + ' 追胡' + win.source + tile + ' · +' + win.points + ' 分',
        quote: kind === 'chase-tie' ? '追平啦，下一局再分胜负！' : '六巡之内胡到了，这一签没白用！',
        winnerPose: 'win',
        catPose: 'cheer',
      }
    case 'chase-flip':
      return {
        title: `六巡逆转 · ${lead}`,
        stamp: '追胡成功',
        subtitle: `${winnerName} 追胡${win.source}${tile} · +${win.points} 分`,
        quote: `才不认输呢！六巡之内绝地翻盘，痛快！`,
        winnerPose: 'win',
        catPose: 'cheer',
      }
    case 'big-win':
      return {
        title: `${lead} · 满堂彩`,
        stamp: win.source === '自摸' ? '大牌自摸' : '高番大牌',
        subtitle: `${winnerName} ${win.source}${tile} · +${win.points} 分`,
        quote: `一手漂亮的「${win.patterns.slice(0, 2).join(' × ')}」，手气旺到挡不住～`,
        winnerPose: 'win',
        catPose: 'cheer',
      }
    default:
      return {
        title: `${lead} · 牌桌留影`,
        stamp: '珍藏瞬间',
        subtitle: `${winnerName} ${win.source}${tile} · +${win.points} 分`,
        quote: `不管是大牌还是小胡，和你一起打的每一局都值得珍藏～`,
        winnerPose: 'smile',
        catPose: 'play',
      }
  }
}

export interface CaptureOutcome {
  collection: MahjongCollection
  newPatterns: string[]
  newMoments: MomentCard[]
}

export function momentCardId(matchId: string, roundIndex: number, winIndex: number): string {
  return `cg:${matchId}:r${roundIndex}:w${winIndex}`
}

/**
 * Ingests a finished round (`result` or `done`) into the player's local Collection:
 * - Unlocks all newly achieved canonical patterns in the 23-pattern compendium.
 * - Automatically captures legendary moments (`limit` / `rob-kong` / `decider` / `chase-flip` / `big-win >= 4pt`).
 * Strictly idempotent per (matchId, roundIndex, winIndex) and reads ONLY public settled round state.
 */
export function recordRoundOutcome(
  current: MahjongCollection,
  game: Match,
  viewerSeat: Seat,
  names: Pair<string>,
  scene: Scene,
  options?: { manual?: boolean; now?: number },
): CaptureOutcome {
  const round = game.round
  if ((round.phase !== 'result' && round.phase !== 'done') || !round.wins.length) {
    return { collection: current, newPatterns: [], newMoments: [] }
  }
  const now = options?.now ?? Date.now()
  const manual = Boolean(options?.manual)
  const roundIndex = game.past.length
  const roundKey = `${game.id}:r${roundIndex}`
  const recorded = new Set(current.recordedRounds ?? [])
  const alreadyRecordedRound = !manual && recorded.has(roundKey)
  if (alreadyRecordedRound) return { collection: current, newPatterns: [], newMoments: [] }
  const nextPatterns: Record<string, PatternRecord> = { ...current.patterns }
  const existingMomentIds = new Set(current.moments.map((m) => m.id))
  const newPatterns: string[] = []
  const newMoments: MomentCard[] = []
  const scores = totals(game)

  round.wins.forEach((win, winIndex) => {
    const isCoupleSeat = hasCouplePortrait(win.seat, names, viewerSeat)
    if (!isCoupleSeat) return
    const cardId = momentCardId(game.id, roundIndex, winIndex)
    const winnerRole = seatCastRole(win.seat)
    const hand = extractHandSnapshot(game, round, winIndex)

    // 1. Update 23-pattern compendium (count once per settled round, ignoring AI-only wins).
    if (!manual) {
      for (const pat of new Set(win.patterns.map((name) => (/^\d+ 根$/.test(name) ? '带根' : name)))) {
        if (!ALL_CATALOGUE_PATTERNS.includes(pat)) continue
        const prev = nextPatterns[pat]
        if (!prev) {
          newPatterns.push(pat)
          nextPatterns[pat] = {
            count: 1,
            winIds: [cardId],
            bestPoints: win.points,
            firstAt: now,
            lastAt: now,
            unlockedBy: [winnerRole],
            sampleHand: hand,
          }
        } else {
          const unlockedBy = prev.unlockedBy.includes(winnerRole)
            ? prev.unlockedBy
            : [...prev.unlockedBy, winnerRole]
          const better = win.points >= prev.bestPoints
          nextPatterns[pat] = {
            count: prev.count + 1,
            winIds: [...(prev.winIds ?? []), cardId],
            bestPoints: Math.max(prev.bestPoints, win.points),
            firstAt: prev.firstAt,
            lastAt: now,
            unlockedBy,
            sampleHand: better ? hand : prev.sampleHand,
          }
        }
      }
    }

    // 2. Capture commemorative CG card if qualified (or manually saved by user).
    if (existingMomentIds.has(cardId) || (!manual && current.deleted?.[cardId])) return
    const kind = classifyMoment(game, win, winIndex, manual)
    if (!kind) return

    const loserSeat = other(win.seat)
    const showLoser =
      (win.source === '接炮' || win.source === '抢杠') && hasCouplePortrait(loserSeat, names, viewerSeat)
    // A saved practice card must still identify its actual owner when opened
    // by the other partner, who would otherwise see the relative label “我”.
    const winnerName = names[win.seat] === '我' ? (win.seat === 0 ? '女生' : '男生') : names[win.seat]
    const meta = buildMomentMeta(kind, win, winnerName, names[loserSeat])
    const card: MomentCard = {
      id: cardId,
      matchId: game.id,
      roundIndex,
      winIndex,
      kind,
      title: meta.title,
      stamp: meta.stamp,
      subtitle: meta.subtitle,
      quote: meta.quote,
      points: win.points,
      patterns: [...win.patterns],
      source: win.source,
      scene,
      winnerSeat: win.seat,
      winnerRole,
      winnerName,
      winnerPose: meta.winnerPose,
      loserRole: showLoser ? seatCastRole(loserSeat) : undefined,
      loserName: showLoser ? names[loserSeat] : undefined,
      catPose: meta.catPose,
      dualPortrait: meta.dualPortrait && hasCouplePortrait(loserSeat, names, viewerSeat),
      hand,
      scores,
      createdAt: now,
      pinned: manual || win.points >= 16 || kind === 'decider',
      ...(manual
        ? {
            restoredAt: Math.max(now, (current.deleted?.[cardId] ?? 0) + 1),
            editedAt: Math.max(now, (current.deleted?.[cardId] ?? 0) + 1),
          }
        : {}),
    }
    existingMomentIds.add(cardId)
    newMoments.push(card)
  })

  const hasCoupleWin = round.wins.some((w) => hasCouplePortrait(w.seat, names, viewerSeat))
  if (!newPatterns.length && !newMoments.length && (manual || !hasCoupleWin)) {
    return { collection: current, newPatterns: [], newMoments: [] }
  }

  if (!manual) recorded.add(roundKey)
  const collection: MahjongCollection = {
    ...current,
    moments: keepCards([...newMoments, ...current.moments]),
    patterns: nextPatterns,
    recordedRounds: [...recorded].sort(),
  }
  return { collection, newPatterns, newMoments: newMoments.reverse() }
}

export function toggleMomentPin(current: MahjongCollection, id: string): MahjongCollection {
  return {
    ...current,
    moments: keepCards(
      current.moments.map((m) =>
        m.id === id ? { ...m, pinned: !m.pinned, editedAt: Math.max(Date.now(), (m.editedAt ?? 0) + 1) } : m,
      ),
    ),
  }
}

export function removeMomentCard(current: MahjongCollection, id: string): MahjongCollection {
  return {
    ...current,
    deleted: {
      ...current.deleted,
      [id]: Math.max(
        Date.now(),
        (current.deleted?.[id] ?? 0) + 1,
        (current.moments.find((m) => m.id === id)?.editedAt ?? 0) + 1,
      ),
    },
    moments: current.moments.filter((m) => m.id !== id),
  }
}

export function patternProgress(collection: MahjongCollection): {
  unlocked: number
  total: number
  percent: number
} {
  const total = ALL_CATALOGUE_PATTERNS.length
  const unlocked = ALL_CATALOGUE_PATTERNS.filter((name) => (collection.patterns[name]?.count ?? 0) > 0).length
  return { unlocked, total, percent: total ? Math.round((unlocked / total) * 100) : 0 }
}
