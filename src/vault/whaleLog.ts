import type { PartnerRole } from './types.ts'

export type WhaleMove = { day: number; kind: string; target: string; value?: string; arrival?: string }
export type WhaleEvent = WhaleMove & { id: string; role: PartnerRole; seq: number; batch?: number }

export function mergeWhaleLog(a: WhaleEvent[] = [], b: WhaleEvent[] = []): WhaleEvent[] {
  const events = new Map<string, WhaleEvent>()
  for (const log of [a, b]) {
    for (const event of log) {
      if (!events.has(event.id)) events.set(event.id, event)
    }
  }
  return [...events.values()].sort((x, y) =>
    x.day - y.day ||
    (x.batch ?? 0) - (y.batch ?? 0) ||
    Number(x.kind === 'sail') - Number(y.kind === 'sail') ||
    x.seq - y.seq ||
    (x.id < y.id ? -1 : x.id > y.id ? 1 : 0))
}

// A reconnect cannot insert a booking into an already settled trip. Append
// late work after the published departure, preserving its ID for retries.
export function rebaseWhaleLog(base: WhaleEvent[] = [], pending: WhaleEvent[] = []) {
  if (!pending.length || !base.length) return mergeWhaleLog(base, pending)
  const closed = new Map<number, number>()
  for (const e of base) {
    if (e.kind === 'sail') closed.set(e.day, Math.max(closed.get(e.day) ?? 0, (e.batch ?? 0) + 1))
  }
  return mergeWhaleLog(base, pending.map(e => {
    const batch = closed.get(e.day) ?? 0
    return batch > (e.batch ?? 0) ? { ...e, batch } : e
  }))
}
