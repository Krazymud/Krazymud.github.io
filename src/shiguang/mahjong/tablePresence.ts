import { isTurn, type Match, type Move } from './engine'
import { opponentByName, type OpponentId } from './opponents'
import { other, type Seat } from './rules'
import { PET_OUTFITS, type PetOutfit } from '../pet/sprites'
import { dealtInSeat } from './tableInteractions'

export const PET_OUTFIT_STORAGE_KEY = 'shiguang.petOutfit'

const VALID_OUTFITS = new Set<string>(PET_OUTFITS.map((o) => o.id))

export type CharacterKind = 'girl' | 'boy'

export type SeatMood =
  | 'watch'
  | 'ready'
  | 'think'
  | 'decide'
  | 'draw'
  | 'discard'
  | 'pong'
  | 'kong'
  | 'chase'
  | 'win'
  | 'gun'

export type CatState = 'rest' | 'peek' | 'nap' | 'cheer' | 'firefly' | 'purr'

export interface SeatPresence {
  kind: CharacterKind
  mood: SeatMood
  active: boolean
  /** Changes only when this seat has a fresh public visual beat to animate. */
  actionKey: string
  /** True when this seat already won the first hand and is guarding in a chase. */
  guarding: boolean
  /** True when the seat is a local practice partner (阿竹 / 阿桃 / 老周 / 十三姨 / 小狸). */
  practicePartner: boolean
  /** Matched practice opponent ID, or null for couple seats. */
  opponent: OpponentId | null
}

export interface CatReaction {
  state: CatState | null
  burstKey: string
}

/**
 * Safely reads the shared couple outfit preference from localStorage.
 * Falls back to 'default' whenever storage is unavailable or invalid.
 */
export function readCoupleOutfit(): PetOutfit {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(PET_OUTFIT_STORAGE_KEY) : null
    if (raw && VALID_OUTFITS.has(raw)) return raw as PetOutfit
  } catch {
    // Ignore storage restriction in private / sandboxed environments.
  }
  return 'default'
}

/**
 * Resolves the active couple outfit with the same priority as PixelRoomModal:
 * valid sharedHome outfit first, otherwise local storage fallback ('default' if unset/invalid).
 */
export function resolveCoupleOutfit(
  sharedOutfit?: string | null,
  localOutfit: PetOutfit = readCoupleOutfit(),
): PetOutfit {
  if (sharedOutfit && VALID_OUTFITS.has(sharedOutfit)) return sharedOutfit as PetOutfit
  return VALID_OUTFITS.has(localOutfit) ? localOutfit : 'default'
}

/**
 * Seat 0 is always Girl and Seat 1 is always Boy, matching MahjongView & MahjongGame.
 */
export function characterForSeat(seat: Seat): CharacterKind {
  return seat === 0 ? 'girl' : 'boy'
}

/**
 * Strictly public snapshot extracted from Match so opponent concealed tiles,
 * swap tile contents, drawn tile identities, or hidden waits can NEVER be read.
 */
interface PublicSeatSnapshot {
  revision: number
  phase: Match['round']['phase']
  actor: Seat
  hasDrawn: boolean
  whoSwapped: boolean
  whoWon: boolean
  lastStepSeat: Seat | null
  lastMoveType: Move['type'] | null
  confirmedKongBy: Seat | null
  dealtIn: Seat | null
  isWhoTurn: boolean
  chaseActive: boolean
}

export function confirmedKongSeat(g: Match): Seat | null {
  const last = g.steps.at(-1)
  if (!last) return null
  const r = g.round
  if (last.move.type === 'kong' && r.phase !== 'rob') return last.seat
  if (last.move.type === 'pass' && r.phase === 'discard' && r.afterKong && r.actor === other(last.seat)) {
    return r.actor
  }
  return null
}

function extractPublicSnapshot(g: Match, who: Seat): PublicSeatSnapshot {
  const r = g.round
  const lastStep = g.steps.at(-1)
  return {
    revision: g.revision,
    phase: r.phase,
    actor: r.actor,
    hasDrawn: r.drawn !== null,
    whoSwapped: r.swaps[who] !== null,
    whoWon: r.wins.some((w) => w.seat === who),
    // Only record seat and move.type — NEVER move.tiles / move.face / tile values.
    lastStepSeat: lastStep ? lastStep.seat : null,
    lastMoveType: lastStep ? lastStep.move.type : null,
    confirmedKongBy: confirmedKongSeat(g),
    dealtIn: dealtInSeat(g),
    isWhoTurn: isTurn(r, who),
    chaseActive: r.chaseTurns !== null,
  }
}

/**
 * Derives a player's seated visual mood purely from public table state.
 * For the opponent (`who !== viewerSeat`), `localSelectedCount` is ignored.
 */
export function deriveSeatPresence(
  g: Match,
  viewerSeat: Seat,
  who: Seat,
  displayName: string,
  localSelectedCount = 0,
): SeatPresence {
  const pub = extractPublicSnapshot(g, who)
  const kind = characterForSeat(who)
  const isLocal = who === viewerSeat
  const matchedOpponent = !isLocal ? opponentByName(displayName)?.id ?? null : null
  const practicePartner = matchedOpponent !== null
  const guarding = pub.whoWon && (pub.phase === 'chase' || pub.chaseActive)

  let mood: SeatMood = 'watch'
  let actionKey = `${who}-idle`

  // 1. Immediate celebration if this seat just won, or chagrin if this seat just dealt into a ron/rob.
  if (pub.lastStepSeat === who && pub.lastMoveType === 'hu') {
    mood = 'win'
    actionKey = `${who}-win-${pub.revision}`
  } else if (pub.dealtIn === who) {
    mood = 'gun'
    actionKey = `${who}-gun-${pub.revision}`
  } else if (pub.phase === 'swap') {
    if (pub.whoSwapped) {
      mood = 'ready'
      actionKey = `${who}-swap-ready`
    } else {
      mood = 'think'
      actionKey = isLocal && localSelectedCount > 0 ? `${who}-swap-pick` : `${who}-swap-think`
    }
  } else if (pub.phase === 'chase') {
    if (pub.whoWon) {
      mood = 'win'
      actionKey = `${who}-guard-win`
    } else if (pub.isWhoTurn) {
      mood = 'decide'
      actionKey = `${who}-chase-decide`
    }
  } else if (pub.lastStepSeat === who && pub.lastMoveType === 'pong') {
    mood = 'pong'
    actionKey = `${who}-pong-${pub.revision}`
  } else if (pub.confirmedKongBy === who) {
    mood = 'kong'
    actionKey = `${who}-kong-${pub.revision}`
  } else if (pub.lastStepSeat === who && pub.lastMoveType === 'chase') {
    mood = 'chase'
    actionKey = `${who}-chase-${pub.revision}`
  } else if (pub.lastStepSeat === who && pub.lastMoveType === 'discard') {
    // Player just pushed a tile into the river.
    mood = 'discard'
    actionKey = `${who}-discard-${pub.revision}`
  } else if (pub.isWhoTurn && (pub.phase === 'reply' || pub.phase === 'rob')) {
    mood = 'decide'
    actionKey = `${who}-reply-${pub.revision}`
  } else if (pub.isWhoTurn && pub.phase === 'discard') {
    // Publicly visible draw: either opponent just discarded & auto-drew, or passed to draw.
    const freshDraw =
      pub.hasDrawn &&
      ((pub.lastStepSeat === other(who) && pub.lastMoveType === 'discard') ||
        (pub.lastStepSeat === who && pub.lastMoveType === 'pass'))
    mood = freshDraw ? 'draw' : 'think'
    actionKey = freshDraw ? `${who}-draw-${pub.revision}` : `${who}-think`
  } else if (guarding) {
    mood = 'ready'
    actionKey = `${who}-guard`
  }

  return {
    kind,
    mood,
    active: pub.isWhoTurn,
    actionKey,
    guarding,
    practicePartner,
    opponent: matchedOpponent,
  }
}

/**
 * Derives a purely public kitten reaction burst from the latest table move.
 * Returns state=null when no special beat occurred so the kitten follows its calm idle cycle.
 */
export function deriveCatReaction(g: Match): CatReaction {
  const last = g.steps.at(-1)
  if (!last) return { state: null, burstKey: 'init' }
  const type = last.move.type
  if (type === 'hu' || confirmedKongSeat(g) !== null) {
    return { state: 'cheer', burstKey: `cat-cheer-${g.revision}` }
  }
  if (type === 'pong' || type === 'chase') {
    return { state: 'peek', burstKey: `cat-peek-${g.revision}` }
  }
  return { state: null, burstKey: `cat-calm-${g.revision}` }
}
