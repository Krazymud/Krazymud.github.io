import type { VaultManifest } from './types.ts'

// Older clients may still have queued events for retired features. Keep these
// opaque inside the encrypted manifest, without loading their game engines.
export function archivedLogs(manifest: VaultManifest, edits?: Record<string, number>) {
  const logs: Record<string, { id: string }[]> = {}
  for (const [key, value] of Object.entries(manifest)) {
    if (key === 'frameLog' || !key.endsWith('Log') || !Array.isArray(value)) continue
    if (!value.every(event => typeof event?.id === 'string')) continue
    const prefix = key.slice(0, -3) + '/'
    const events = edits ? value.filter(event => Object.hasOwn(edits, prefix + event.id)) : value
    if (events.length) logs[key] = events
  }
  return logs
}

export function mergeArchivedLogs(base: VaultManifest, incoming: VaultManifest) {
  const logs = archivedLogs(base)
  for (const [key, pending] of Object.entries(archivedLogs(incoming))) {
    const byId = new Map((logs[key] ?? []).map(event => [event.id, event]))
    for (const event of pending) if (!byId.has(event.id)) byId.set(event.id, event)
    logs[key] = [...byId.values()]
  }
  return logs
}
