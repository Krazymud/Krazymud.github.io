import type { DailyPair, PhotoEntry, PhotoReply, VaultManifest } from './types.ts'

type Activity = Pick<VaultManifest, 'dailyPairs' | 'photoReplies'>
const roles = ['girl', 'boy'] as const

// During an ETag rebase send only the half or reply that this device actually changed.
export function editedActivity(manifest: VaultManifest, changes: Record<string, number>): Activity {
  const dailyPairs: DailyPair[] = []
  for (const pair of manifest.dailyPairs ?? []) {
    const local: DailyPair = { date: pair.date, theme: pair.theme }
    for (const role of roles) {
      if (pair[role] && changes[`pair/${pair.date}/${role}`] !== undefined) local[role] = pair[role]
    }
    if (local.girl || local.boy) dailyPairs.push(local)
  }
  const photoReplies = manifest.photoReplies?.filter(r => changes[`reply/${r.id}`] !== undefined)
  return { dailyPairs, photoReplies }
}

// References are tied to the stable source, never a position in the sorted album.
// Recheck them after merging photos so an offline edit cannot resurrect a removed photo.
export function mergePhotoActivity(photos: PhotoEntry[], base: Activity, incoming: Activity = {}): Activity {
  if (!base.dailyPairs && !base.photoReplies && !incoming.dailyPairs && !incoming.photoReplies) return {}
  const sources = new Set(photos.map(p => p.source))
  const pairs = new Map<string, DailyPair>()
  const replies = new Map<string, PhotoReply>()
  for (const side of [base, incoming]) {
    for (const entry of side.dailyPairs ?? []) {
      const pair: DailyPair = pairs.get(entry.date) ?? { date: entry.date, theme: entry.theme }
      for (const role of roles) {
        const half = entry[role]
        if (!half || !sources.has(half.photoSource)) continue
        if (!pair[role] || half.updatedAt > pair[role].updatedAt) pair[role] = { ...half }
      }
      if (pair.girl || pair.boy) pairs.set(pair.date, pair)
    }
    for (const reply of side.photoReplies ?? []) {
      if (!sources.has(reply.photoSource)) continue
      const previous = replies.get(reply.id)
      // Withdrawal is final. Its tombstone carries no message text.
      if (!previous || (!previous.deleted && (reply.deleted || reply.updatedAt > previous.updatedAt))) {
        replies.set(reply.id, { ...reply })
      }
    }
  }
  return {
    ...(pairs.size ? { dailyPairs: [...pairs.values()].sort((a, b) => b.date.localeCompare(a.date)) } : {}),
    ...(replies.size ? { photoReplies: [...replies.values()].sort((a, b) =>
      a.createdAt - b.createdAt || a.id.localeCompare(b.id)) } : {}),
  }
}
