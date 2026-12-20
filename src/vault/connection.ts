import type { PartnerRole } from './types.ts'
import type { WorkingVault } from './working.ts'

export type Gesture = 'poke' | 'hug' | 'heart'
type Signal = { id: string; role: PartnerRole; kind: Gesture; at: number }
type Star = { at: number; on: boolean }
export interface ConnectionData {
  push?: Partial<Record<PartnerRole, { endpoint: string; at: number }>>
  signals?: Signal[]
  read?: Record<string, number>
  stars?: Record<string, Star>
}
export type ConnectionChange =
  | { type: 'push'; endpoint: string }
  | { type: 'send'; kind: Gesture }
  | { type: 'read'; ids: string[] }
  | { type: 'star'; id: string; on: boolean }

export function mergeConnection(a?: ConnectionData, b?: ConnectionData) {
  if (!a && !b) return {}
  const signals = new Map([...(a?.signals ?? []), ...(b?.signals ?? [])].map(s => [s.id, s]))
  const read = { ...a?.read }
  const stars = { ...a?.stars }
  const push = { ...a?.push }
  for (const role of ['girl','boy'] as const) {
    const next = b?.push?.[role]
    const previous = push[role]
    if (next && (!previous || next.at > previous.at || (next.at === previous.at && !next.endpoint))) push[role] = next
  }
  for (const [id, at] of Object.entries(b?.read ?? {})) read[id] = Math.max(read[id] ?? 0, at)
  for (const [id, next] of Object.entries(b?.stars ?? {})) {
    const prev = stars[id]
    // Keep removals so a stale device cannot bring a favorite back.
    if (!prev || next.at > prev.at || (next.at === prev.at && !next.on)) stars[id] = next
  }
  return { connection: { ...(a?.push || b?.push ? { push } : {}), read, stars, signals: [...signals.values()].sort((x,y) => y.at-x.at || x.id.localeCompare(y.id)) } }
}

export function changeConnection(w: WorkingVault, role: PartnerRole, change: ConnectionChange,
  clock: { now(): number; uuid(): string }): WorkingVault {
  const current = w.manifest.connection
  const at = clock.now()
  const patch: ConnectionData = {}
  if (change.type === 'push') {
    patch.push = { [role]: { endpoint: change.endpoint, at: Math.max(at, (current?.push?.[role]?.at ?? 0) + 1) } }
  } else if (change.type === 'send') {
    patch.signals = [{ role, at, id: clock.uuid(), kind: change.kind }]
  } else if (change.type === 'read') {
    patch.read = Object.fromEntries(change.ids.map(id => [role + '/' + id, at]))
  } else {
    const key = role + '/' + change.id
    patch.stars = { [key]: { on: change.on, at: Math.max(at, (current?.stars?.[key]?.at ?? 0) + 1) } }
  }
  return { ...w, manifest: { ...w.manifest, ...mergeConnection(current, patch) },
    updatedAt: { ...w.updatedAt, connection: at } }
}
