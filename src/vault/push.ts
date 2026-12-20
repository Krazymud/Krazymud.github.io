import type { PartnerRole, VaultManifest } from './types'
import { decryptJson, type VaultKey } from './crypto'

// Compare only with the exact encrypted base of a successful conditional write.
// This also handles an offline edit replayed after a merge, without notifying for reads or stars.
export function hasNewActivity(before: VaultManifest, after: VaultManifest, recipient: PartnerRole, today: string) {
  const author = recipient === 'girl' ? 'boy' : 'girl'
  const mood = after.moods?.[author]
  if (mood?.text && mood.updatedAt !== before.moods?.[author]?.updatedAt) return true
  const previous = new Set([
    ...before.photos.map(p => p.source), ...before.notes.map(n => n.source),
    ...(before.connection?.signals ?? []).map(s => s.id), ...(before.photoReplies ?? []).map(r => r.id),
  ])
  if (after.connection?.signals?.some(s => s.role === author && !previous.has(s.id)) ||
      after.photos.some(p => p.author === author && !previous.has(p.source)) ||
      after.notes.some(n => n.author === author && (!n.unlockAt || n.unlockAt <= today) && !previous.has(n.source)) ||
      after.photoReplies?.some(r => r.role === author && !r.deleted && !previous.has(r.id))) return true
  const answers = new Map(before.qna?.map(q => [q.id, q[author]?.updatedAt]))
  const pairs = new Map(before.dailyPairs?.map(p => [p.date, p[author]?.updatedAt]))
  return !!(after.qna?.some(q => q[author]?.text && q[author]?.updatedAt !== answers.get(q.id)) ||
    after.dailyPairs?.some(p => p[author] && p[author]?.updatedAt !== pairs.get(p.date)))
}

export async function wakeRecipients(api: typeof fetch, issuer: string, gate: string, dek: VaultKey,
  base: string, after: VaultManifest, today: string) {
  if (!after.connection?.push || new URL(issuer).protocol !== 'https:') return
  const before = await decryptJson<VaultManifest>(dek, base)
  for (const role of ['girl', 'boy'] as const) {
    const endpoint = after.connection.push[role]?.endpoint
    if (!endpoint || !hasNewActivity(before, after, role, today)) continue
    await api(issuer, {
      method: 'POST', credentials: 'omit', redirect: 'error', cache: 'no-store', keepalive: true,
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'notify', gate, endpoint }),
    })
  }
}
