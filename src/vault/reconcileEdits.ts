import { decryptBytes, type VaultKey } from './crypto'
import type { ListContent, ListItem, VaultManifest } from './types'
import { rebasePlans, saveList, webListSource, webNoteSource, type WorkingVault } from './working'

// Wishes have no permanent item IDs. Merge only unambiguous edits. If a
// duplicate or overlapping edit makes identity unclear, preserve both lists.
export function mergeWishes(base: ListItem[], local: ListItem[], remote: ListItem[]): ListItem[] | null {
  const groups = [base, local, remote]
  const [before, mine, theirs] = groups.map(items => new Map(items.map(item => [item.text, item])))
  if (before.size !== base.length || mine.size !== local.length || theirs.size !== remote.length) return null
  const equal = (a?: ListItem, b?: ListItem) => JSON.stringify(a) === JSON.stringify(b)
  const result: ListItem[] = []
  for (const key of new Set([...theirs.keys(), ...mine.keys()])) {
    const old = before.get(key), a = mine.get(key), b = theirs.get(key)
    const keep = equal(a, old) ? b : equal(b, old) || equal(a, b) ? a : null
    if (keep === null) return null
    if (keep) result.push(keep)
  }
  return result
}

export const COPY_NOTICE = '两个人改到了同一处。你的内容已另存为「另一版」，可以对照查看。'
const DELETE_NOTICE = '对方刚更新了你想删除的内容，已保留对方的更新。'

export async function reconcileEdits(
  local: WorkingVault, remote: VaultManifest, dek: VaultKey,
  read: (blob: string) => Promise<Uint8Array | null>,
) {
  const bases = { ...local.editBases }
  // Older encrypted pending documents have only plan-level history.
  const legacyPlans = local.planEdits?.filter(p => !Object.hasOwn(bases, p.source))
  const rebased = await rebasePlans({ ...local, planEdits: legacyPlans }, remote, dek, read)
  let edits: WorkingVault = {
    ...rebased, manifest: { ...rebased.manifest }, updatedAt: { ...rebased.updatedAt },
    tombstones: { ...rebased.tombstones }, editBases: bases,
  }
  let copied = false, kept = false
  async function items(blob: string) {
    const bytes = edits.dirtyBlobs[blob] ?? await read(blob)
    if (!bytes) return null
    const content = JSON.parse(new TextDecoder().decode(await decryptBytes(dek, bytes))) as ListContent
    return content.items
  }
  for (const [source, base] of Object.entries(bases)) {
    const note = edits.manifest.notes.find(n => n.source === source)
    const list = edits.manifest.lists.find(l => l.source === source)
    const kind = note || edits.tombstones.notes.some(t => t.source === source) ? 'notes' : 'lists'
    const latest = remote[kind].find(r => r.source === source)
    if (latest?.blob === base || latest?.blob === (note ?? list)?.blob) continue
    if (!note && !list) {
      // Never apply an old delete to a newer version of the same record.
      edits.tombstones[kind] = edits.tombstones[kind].filter(t => t.source !== source)
      delete edits.updatedAt[source]
      delete bases[source]
      kept = true
      continue
    }
    if (list && latest) {
      const [before, mine, theirs] = await Promise.all([items(base), items(list.blob), items(latest.blob)])
      const merged = before && mine && theirs && mergeWishes(before, mine, theirs)
      if (merged) {
        const at = edits.updatedAt[source]
        edits = await saveList(edits, { source, title: latest.title, items: merged },
          { now: () => at, uuid: () => source }, dek)
        bases[source] = latest.blob
        continue
      }
    }
    // Derive a stable ID from the local encrypted blob so an acknowledgement
    // lost during retry cannot create multiple copies of the same draft.
    const id = note ? webNoteSource('conflict-' + note.blob) : webListSource('conflict-' + list!.blob)
    if (remote[kind].some(entry => entry.source === id)) {
      // A previous retry reached the server. Its copy may already have been
      // edited by the other device. Preserve that later edit as well.
      edits.manifest.notes = edits.manifest.notes.filter(n => n !== note)
      edits.manifest.lists = edits.manifest.lists.filter(l => l !== list)
    } else if (note) {
      edits.manifest.notes = edits.manifest.notes.map(n => n === note
        ? { ...n, source: id, title: n.title + '（另一版）' } : n)
      edits.updatedAt[id] = edits.updatedAt[source]
    } else {
      edits.manifest.lists = edits.manifest.lists.map(l => l === list
        ? { ...l, source: id, title: l.title + '（另一版）' } : l)
      edits.updatedAt[id] = edits.updatedAt[source]
    }
    delete edits.updatedAt[source]
    delete bases[source]
    copied = true
  }
  const notice = [copied && COPY_NOTICE, kept && DELETE_NOTICE].filter(Boolean).join(' ')
  return { edits, notice }
}
