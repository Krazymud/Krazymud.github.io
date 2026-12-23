import { COUNTDOWN, limitFor, parseRun, progress, type Match, type Phase, type Role, type Run, type Tap } from './rules'

const PREFIX = 'df.round.v1:'
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000
const MAX_ENTRIES = 32
const CLOCK_SKEW_TOLERANCE = 5_000

export type RoundCheckpoint = {
  v: 1
  game: string
  role: Role
  round: number
  attempt: number
  scene: number
  limit: number
  countdownAt?: number
  startedAt?: number
  taps: Tap[]
  freeze?: number
  pendingRun?: Run
  updatedAt: number
}

function storage(): Storage | null {
  try {
    return typeof window !== 'undefined' && window.localStorage ? window.localStorage : null
  } catch {
    return null
  }
}

export function checkpointKey(game: string, role: Role, round: number, attempt: number): string {
  return `${PREFIX}${game}:${role}:${round}:${attempt}`
}

export function clearCheckpoint(game: string, role: Role, round: number, attempt: number): void {
  const store = storage()
  if (!store) return
  try {
    store.removeItem(checkpointKey(game, role, round, attempt))
  } catch { /* ignore storage errors */ }
}

export function clearRoundCheckpoints(game: string, role: Role, round: number): void {
  const store = storage()
  if (!store) return
  const head = `${PREFIX}${game}:${role}:${round}:`
  try {
    const remove: string[] = []
    for (let i = 0; i < store.length; i++) {
      const k = store.key(i)
      if (k && k.startsWith(head)) remove.push(k)
    }
    for (const k of remove) store.removeItem(k)
  } catch { /* ignore storage errors */ }
}

export function writeCheckpoint(cp: RoundCheckpoint): void {
  const store = storage()
  if (!store) return
  try {
    store.setItem(checkpointKey(cp.game, cp.role, cp.round, cp.attempt), JSON.stringify(cp))
  } catch { /* ignore quota or private mode */ }
}

export function readCheckpoint(
  game: string,
  role: Role,
  phase: Phase,
  limit = limitFor(game),
  now = Date.now(),
): RoundCheckpoint | null {
  const store = storage()
  if (!store) return null
  const key = checkpointKey(game, role, phase.round, phase.attempt)
  let raw: string | null = null
  try {
    raw = store.getItem(key)
  } catch {
    return null
  }
  if (!raw) return null
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    clearCheckpoint(game, role, phase.round, phase.attempt)
    return null
  }
  if (!parsed || typeof parsed !== 'object') {
    clearCheckpoint(game, role, phase.round, phase.attempt)
    return null
  }
  const cp = parsed as Partial<RoundCheckpoint>
  if (
    cp.v !== 1 ||
    cp.game !== game ||
    cp.role !== role ||
    cp.round !== phase.round ||
    cp.attempt !== phase.attempt ||
    cp.scene !== phase.plan.scene ||
    cp.limit !== limit ||
    typeof cp.updatedAt !== 'number' ||
    !Number.isFinite(cp.updatedAt) ||
    now - cp.updatedAt > MAX_AGE_MS
  ) {
    clearCheckpoint(game, role, phase.round, phase.attempt)
    return null
  }

  let pendingRun: Run | undefined
  if (cp.pendingRun !== undefined) {
    const valid = parseRun(cp.pendingRun, phase.plan, role, limit)
    if (!valid) {
      clearCheckpoint(game, role, phase.round, phase.attempt)
      return null
    }
    pendingRun = valid
  }

  const taps = Array.isArray(cp.taps) ? cp.taps : null
  if (!taps) {
    clearCheckpoint(game, role, phase.round, phase.attempt)
    return null
  }
  const validated = parseRun(
    { taps, end: limit, ...(cp.freeze !== undefined ? { freeze: cp.freeze } : {}) },
    phase.plan,
    role,
    limit,
  )
  if (!validated) {
    clearCheckpoint(game, role, phase.round, phase.attempt)
    return null
  }

  let startedAt = cp.startedAt
  let countdownAt = cp.countdownAt
  if (startedAt !== undefined && (!Number.isFinite(startedAt) || startedAt <= 0)) {
    clearCheckpoint(game, role, phase.round, phase.attempt)
    return null
  }
  if (countdownAt !== undefined && (!Number.isFinite(countdownAt) || countdownAt <= 0)) {
    clearCheckpoint(game, role, phase.round, phase.attempt)
    return null
  }
  if (pendingRun === undefined && startedAt === undefined && countdownAt === undefined) {
    clearCheckpoint(game, role, phase.round, phase.attempt)
    return null
  }

  const minElapsed = Math.max(0, validated.taps.at(-1)?.[0] ?? 0, validated.freeze ?? 0)
  if (startedAt !== undefined) {
    if (startedAt > now - minElapsed || startedAt > now + CLOCK_SKEW_TOLERANCE) {
      startedAt = Math.min(startedAt, now - minElapsed)
    }
  } else if (countdownAt !== undefined) {
    if (countdownAt > now + COUNTDOWN + CLOCK_SKEW_TOLERANCE) {
      countdownAt = now + COUNTDOWN
    }
  }

  return {
    v: 1,
    game,
    role,
    round: phase.round,
    attempt: phase.attempt,
    scene: phase.plan.scene,
    limit,
    ...(countdownAt !== undefined ? { countdownAt } : {}),
    ...(startedAt !== undefined ? { startedAt } : {}),
    taps: validated.taps,
    ...(validated.freeze !== undefined ? { freeze: validated.freeze } : {}),
    ...(pendingRun ? { pendingRun } : {}),
    updatedAt: cp.updatedAt,
  }
}

export function buildAutoSubmitRun(cp: RoundCheckpoint, limit: number): Run {
  if (cp.pendingRun) return cp.pendingRun
  return {
    taps: cp.taps,
    end: limit,
    ...(cp.freeze !== undefined ? { freeze: cp.freeze } : {}),
  }
}

export function pruneCheckpoints(matches: Match[], now = Date.now()): void {
  const store = storage()
  if (!store) return
  const byId = new Map(matches.map(m => [m.id, m]))
  const kept: Array<{ key: string; updatedAt: number }> = []
  try {
    const keys: string[] = []
    for (let i = 0; i < store.length; i++) {
      const k = store.key(i)
      if (k && k.startsWith(PREFIX)) keys.push(k)
    }
    for (const key of keys) {
      let remove = false
      let updatedAt = 0
      try {
        const parsed = JSON.parse(store.getItem(key) ?? '') as Partial<RoundCheckpoint>
        if (
          !parsed ||
          parsed.v !== 1 ||
          typeof parsed.game !== 'string' ||
          (parsed.role !== 'girl' && parsed.role !== 'boy') ||
          !Number.isInteger(parsed.round) ||
          !Number.isInteger(parsed.attempt) ||
          typeof parsed.updatedAt !== 'number' ||
          now - parsed.updatedAt > MAX_AGE_MS
        ) {
          remove = true
        } else {
          updatedAt = parsed.updatedAt
          const match = byId.get(parsed.game)
          if (match) {
            const status = progress(match)
            const phase = status.rounds.find(p => p.round === parsed.round)
            if (
              status.done ||
              status.closed ||
              (phase && (phase.attempt > parsed.attempt! || !!phase.runs[parsed.role]))
            ) {
              remove = true
            }
          }
        }
      } catch {
        remove = true
      }
      if (remove) store.removeItem(key)
      else kept.push({ key, updatedAt })
    }
    if (kept.length > MAX_ENTRIES) {
      kept.sort((a, b) => a.updatedAt - b.updatedAt)
      for (const item of kept.slice(0, kept.length - MAX_ENTRIES)) {
        store.removeItem(item.key)
      }
    }
  } catch { /* ignore storage errors */ }
}
