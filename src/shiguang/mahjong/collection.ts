import { record, replay, totals, type Match, type Round, type Win } from './engine'
import { catalogue } from './lessons'
import { face, other, tileName, type Face, type Pair, type Seat } from './rules'
import { hasCouplePortrait, seatCastRole, type CatPortraitPose, type HumanPose, type HumanRole } from './tableDrama'
import type { Scene } from './tableStyle'

export const collectionKey = 'shiguang.mahjong.collection.v1'
export const MAX_MOMENT_CARDS = 36

export type MomentKind = 'limit' | 'big-win' | 'rob-kong' | 'chase-flip' | 'decider' | 'manual'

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
}

export interface PatternRecord {
  count: number
  bestPoints: number
  firstAt: number
  lastAt: number
  unlockedBy: HumanRole[]
  sampleHand?: HandSnapshot
}

export interface MahjongCollection {
  v: 1
  moments: MomentCard[]
  patterns: Record<string, PatternRecord>
  recordedRounds?: string[]
}

export const ALL_CATALOGUE_PATTERNS: readonly string[] = catalogue.flatMap((section) =>
  section.items.map((item) => item.name),
)

export function emptyCollection(): MahjongCollection {
  return { v: 1, moments: [], patterns: {}, recordedRounds: [] }
}

export function readCollection(): MahjongCollection {
  try {
    const raw = JSON.parse(localStorage.getItem(collectionKey) ?? 'null')
    if (!raw || raw.v !== 1 || !Array.isArray(raw.moments) || typeof raw.patterns !== 'object' || !raw.patterns) {
      return emptyCollection()
    }
    const moments = (raw.moments as MomentCard[])
      .filter(
        (m) =>
          m &&
          typeof m.id === 'string' &&
          typeof m.title === 'string' &&
          typeof m.points === 'number' &&
          Array.isArray(m.patterns) &&
          m.hand &&
          Array.isArray(m.hand.hand),
      )
      .slice(0, MAX_MOMENT_CARDS)
    const patterns: Record<string, PatternRecord> = {}
    for (const [k, v] of Object.entries(raw.patterns as Record<string, PatternRecord>)) {
      if (v && typeof v.count === 'number' && v.count > 0 && typeof v.bestPoints === 'number') {
        patterns[k] = {
          count: v.count,
          bestPoints: v.bestPoints,
          firstAt: typeof v.firstAt === 'number' ? v.firstAt : Date.now(),
          lastAt: typeof v.lastAt === 'number' ? v.lastAt : Date.now(),
          unlockedBy: Array.isArray(v.unlockedBy)
            ? v.unlockedBy.filter((r): r is HumanRole => r === 'girl' || r === 'boy')
            : [],
          sampleHand: v.sampleHand,
        }
      }
    }
    const recordedRounds = Array.isArray(raw.recordedRounds)
      ? (raw.recordedRounds as unknown[]).filter((s): s is string => typeof s === 'string').slice(-80)
      : []
    return { v: 1, moments, patterns, recordedRounds }
  } catch {
    return emptyCollection()
  }
}

export function saveCollection(data: MahjongCollection): void {
  try {
    localStorage.setItem(collectionKey, JSON.stringify(data))
  } catch {
    /* Storage optional in private browsing. */
  }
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

function classifyMoment(round: Round, win: Win, winIndex: number, manual: boolean): MomentKind | null {
  if (win.calculation.kind === 'limit' || win.points >= 16) return 'limit'
  if (win.source === '抢杠') return 'rob-kong'
  if (round.suddenDeath) return 'decider'
  if (winIndex === 1 && round.wins[0] && win.seat !== round.wins[0].seat) return 'chase-flip'
  if (win.points >= 4) return 'big-win'
  return manual ? 'manual' : null
}

function buildMomentMeta(
  kind: MomentKind,
  win: Win,
  winnerName: string,
  loserName: string,
): { title: string; stamp: string; subtitle: string; quote: string; winnerPose: HumanPose; catPose: CatPortraitPose; dualPortrait?: boolean } {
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
  const nextPatterns: Record<string, PatternRecord> = { ...current.patterns }
  const existingMomentIds = new Set(current.moments.map((m) => m.id))
  const newPatterns: string[] = []
  const newMoments: MomentCard[] = []
  const scores = totals(game)

  round.wins.forEach((win, winIndex) => {
    const isCoupleSeat = hasCouplePortrait(win.seat, names, viewerSeat)
    const winnerRole = seatCastRole(win.seat)
    const hand = extractHandSnapshot(game, round, winIndex)

    // 1. Update 23-pattern compendium (count once per settled round, ignoring AI-only wins).
    if (isCoupleSeat && !manual && !alreadyRecordedRound) {
      for (const pat of win.patterns) {
        if (!ALL_CATALOGUE_PATTERNS.includes(pat)) continue
        const prev = nextPatterns[pat]
        if (!prev) {
          newPatterns.push(pat)
          nextPatterns[pat] = {
            count: 1,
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
    const cardId = momentCardId(game.id, roundIndex, winIndex)
    if (existingMomentIds.has(cardId)) return
    if (!isCoupleSeat) return
    const kind = classifyMoment(round, win, winIndex, manual)
    if (!kind) return

    const loserSeat = other(win.seat)
    const showLoser = (win.source === '接炮' || win.source === '抢杠') && hasCouplePortrait(loserSeat, names, viewerSeat)
    const meta = buildMomentMeta(kind, win, names[win.seat], names[loserSeat])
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
      winnerName: names[win.seat],
      winnerPose: meta.winnerPose,
      loserRole: showLoser ? seatCastRole(loserSeat) : undefined,
      loserName: showLoser ? names[loserSeat] : undefined,
      catPose: meta.catPose,
      dualPortrait: meta.dualPortrait && hasCouplePortrait(loserSeat, names, viewerSeat),
      hand,
      scores,
      createdAt: now,
      pinned: manual || kind === 'limit' || kind === 'decider',
    }
    existingMomentIds.add(cardId)
    newMoments.push(card)
  })

  if (!newPatterns.length && !newMoments.length && alreadyRecordedRound) {
    return { collection: current, newPatterns: [], newMoments: [] }
  }
  const hasCoupleWin = round.wins.some((w) => hasCouplePortrait(w.seat, names, viewerSeat))
  if (!newPatterns.length && !newMoments.length && (manual || !hasCoupleWin)) {
    return { collection: current, newPatterns: [], newMoments: [] }
  }

  // Keep pinned cards prioritized when pruning beyond MAX_MOMENT_CARDS.
  const merged = [...newMoments.reverse(), ...current.moments]
  const pinned = merged.filter((m) => m.pinned)
  const regular = merged.filter((m) => !m.pinned)
  const trimmed = [...pinned, ...regular].slice(0, MAX_MOMENT_CARDS)
  if (!manual) recorded.add(roundKey)

  const collection: MahjongCollection = {
    v: 1,
    moments: trimmed,
    patterns: nextPatterns,
    recordedRounds: [...recorded].slice(-80),
  }
  return { collection, newPatterns, newMoments }
}

export function toggleMomentPin(current: MahjongCollection, id: string): MahjongCollection {
  return {
    ...current,
    moments: current.moments.map((m) => (m.id === id ? { ...m, pinned: !m.pinned } : m)),
  }
}

export function removeMomentCard(current: MahjongCollection, id: string): MahjongCollection {
  return {
    ...current,
    moments: current.moments.filter((m) => m.id !== id),
  }
}

export function patternProgress(collection: MahjongCollection): { unlocked: number; total: number; percent: number } {
  const total = ALL_CATALOGUE_PATTERNS.length
  const unlocked = ALL_CATALOGUE_PATTERNS.filter((name) => (collection.patterns[name]?.count ?? 0) > 0).length
  return { unlocked, total, percent: total ? Math.round((unlocked / total) * 100) : 0 }
}
