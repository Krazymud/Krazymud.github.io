import type { PartnerRole } from './types.ts'

export type FrameMove = {
  game: string
  type: 'invite' | 'ready' | 'start' | 'finish' | 'abort' | 'hide' | 'leave'
  round: number
  data: string
}
export type FrameEvent = FrameMove & { id: string; role: PartnerRole; at: number }

const actions = new Set(['invite', 'ready', 'start', 'finish', 'abort', 'hide', 'leave'])
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i

export function validFrameEvent(e: FrameEvent): boolean {
  return !!e && typeof e.game === 'string' && uuid.test(e.game) && actions.has(e.type) &&
    typeof e.id === 'string' && e.id.length > 0 && (e.role === 'girl' || e.role === 'boy') &&
    Number.isSafeInteger(e.at) && e.at >= 0 &&
    Number.isInteger(e.round) && e.round >= 0 && e.round <= 99 &&
    typeof e.data === 'string' && e.data.length <= 4096
}

export function mergeFrameLog(a: FrameEvent[] = [], b: FrameEvent[] = []): FrameEvent[] {
  const byId = new Map<string, FrameEvent>()
  for (const log of [a, b]) {
    for (const e of log) {
      if (!validFrameEvent(e)) continue
      const old = byId.get(e.id)
      if (!old || compare(e, old) < 0) byId.set(e.id, e)
    }
  }
  const events = [...byId.values()].sort(compare)
  // A pending delta can omit the invitation. Evict only games known to be older.
  const invited = new Set<string>()
  const expired = new Set<string>()
  for (let i = events.length - 1; i >= 0; i--) {
    const e = events[i]
    if (e.type !== 'invite' || invited.has(e.game)) continue
    invited.add(e.game)
    if (invited.size > 12) expired.add(e.game)
  }
  return events.filter(e => !expired.has(e.game))
}

function lexical(a: string, b: string) {
  return a < b ? -1 : a > b ? 1 : 0
}

function compare(a: FrameEvent, b: FrameEvent) {
  return a.at - b.at || lexical(a.id, b.id) || lexical(a.game, b.game) ||
    lexical(a.role, b.role) || lexical(a.type, b.type) || a.round - b.round || lexical(a.data, b.data)
}
