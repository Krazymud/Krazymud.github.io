import { describe, expect, it } from 'vitest'
import { decryptBytes, decryptJson } from './crypto'
import { COPY_NOTICE, mergeWishes, reconcileEdits } from './reconcileEdits'
import { makeTestVault } from './testVault'
import type { ListItem, VaultManifest } from './types'
import { deleteList, deleteNote, emptyWorking, mergeWorking, openWorking, saveList, saveNote, sealVaultFile, sealWorking, toggleListItem } from './working'

const clock = { now: () => 123, uuid: () => 'new-copy' }
const wish = (text: string, done = false): ListItem => ({ text, done })
async function pair() {
  const { file, dek, fetchBytes } = await makeTestVault()
  const original = await decryptJson<VaultManifest>(dek, file.manifest)
  const start = emptyWorking(original)
  const read = (name: string) => fetchBytes('blobs/' + name + '.bin')
  const edit = (body: string) => saveNote(start, { ...original.notes[0], body }, clock, dek)
  const list = (items: ListItem[]) => saveList(start, { ...original.lists[0], items }, clock, dek)
  const roundtrip = async (w: typeof start) => openWorking(dek, await sealWorking(dek, w))
  return { file, dek, start, original, read, edit, list, roundtrip }
}

describe('independent and overlapping edits', () => {
  it('merges independent changes, preserving attachments, completion dates and additions', () => {
    const base = [wish('旧心愿'), wish('散步'), wish('拍合照')]
    const done = { ...wish('散步', true), doneDate: '2026-01-02', photoSource: 'photo' }
    const planned = { ...wish('拍合照'), plan: { date: '2026-02-01' } }
    expect(mergeWishes(base, [done, base[2], wish('甲')], [base[0], base[1], planned, wish('乙')]))
      .toEqual([done, planned, wish('乙'), wish('甲')])
    expect(mergeWishes(base, [base[0], done, base[2]], [base[0], base[2]])).toBeNull()
    expect(mergeWishes(base, [...base, base[0]], base)).toBeNull()
  })

  it('keeps the first base across offline edits and never publishes that private bookkeeping', async () => {
    const { file, dek, original, edit, roundtrip } = await pair()
    const local = await edit('draft')
    const revised = await saveNote(local, { ...original.notes[0], body: 'later' }, clock, dek)
    const restored = await roundtrip(revised)
    expect(restored.editBases).toEqual({ 'notes/a.md': 'note-a' })
    const remote = await sealVaultFile(dek, restored, file)
    expect(await decryptJson(dek, remote.manifest)).not.toHaveProperty('editBases')
  })

  it('preserves concurrent bodies, attachments and a sealed date across acknowledgement loss', async () => {
    const { dek, start, original, edit, roundtrip, read } = await pair()
    const a = await saveNote(start, { ...original.notes[0], body: 'a', unlockAt: '2035-01-01',
      audio: { bytes: new Uint8Array([1, 2]), mime: 'audio/webm', duration: 2 } }, clock, dek)
    const b = await edit('b')
    const local = await roundtrip(a)
    const { edits, notice } = await reconcileEdits(local, b.manifest, dek, read)
    const result = mergeWorking(emptyWorking(b.manifest), edits)
    expect(notice).toBe(COPY_NOTICE)
    expect(result.manifest.notes).toHaveLength(2)
    const copy = result.manifest.notes.find(n => n.source !== original.notes[0].source)!
    expect(copy.unlockAt).toBe('2035-01-01')
    expect(new TextDecoder().decode(await decryptBytes(dek, result.dirtyBlobs[copy.blob]))).toBe('a')
    expect(await decryptBytes(dek, result.dirtyBlobs[copy.audioBlob!])).toEqual(new Uint8Array([1, 2]))
    const retried = await reconcileEdits(local, result.manifest, dek, read)
    expect(mergeWorking(emptyWorking(result.manifest), retried.edits).manifest.notes).toHaveLength(2)
    const newer = await saveNote(emptyWorking(result.manifest), { ...copy, body: 'newer' }, clock, dek)
    const replay = await reconcileEdits(local, newer.manifest, dek, read)
    expect(mergeWorking(emptyWorking(newer.manifest), replay.edits).manifest.notes).toEqual(newer.manifest.notes)
  })

  it('keeps an edit made in the other tab while a letter is open', async () => {
    const { dek, original, edit } = await pair()
    const remote = await edit('updated')
    const next = await saveNote(emptyWorking(remote.manifest), {
      ...original.notes[0], original: original.notes[0], body: 'my draft',
    }, clock, dek)
    expect(next.manifest.notes).toHaveLength(2)
    expect(next.manifest.notes[0]).toEqual(remote.manifest.notes[0])
    expect(next.manifest.notes[1].title).toContain('另一版')
  })

  it('keeps newer edits against stale deletes and does not restore a deleted original', async () => {
    const { dek, start, edit, list, roundtrip, read } = await pair()
    const remote = await edit('kept')
    remote.manifest.lists = (await list([wish('new')])).manifest.lists
    const deleted = deleteList(deleteNote(start, 'notes/a.md', 50), 'lists/a.md', 55)
    // The production hook passes only edited records.
    const { edits, notice } = await reconcileEdits(await roundtrip(deleted), remote.manifest, dek, read)
    expect(notice).toContain('删除')
    expect(mergeWorking(emptyWorking(remote.manifest), edits).manifest).toMatchObject(remote.manifest)
    const reversed = await reconcileEdits(await edit('changed'), deleted.manifest, dek, read)
    expect(reversed.edits.manifest.notes[0].source).not.toBe('notes/a.md')
  })

  it('does not reverse a remote addition when a pending toggle is replayed twice', async () => {
    const { dek, start, list, read, roundtrip } = await pair()
    const first = await list([wish('去看海', true), wish('去冰岛看极光'), wish('约会')])
    start.dirtyBlobs['list-a'] = (await read('list-a'))!
    const mine = await toggleListItem(start, 'lists/a.md', 1, true, 120, dek)
    const { edits } = await reconcileEdits(await roundtrip(mine), first.manifest, dek,
      async blob => first.dirtyBlobs[blob] ?? read(blob))
    const entry = edits.manifest.lists[0]
    const text = new TextDecoder().decode(await decryptBytes(dek, edits.dirtyBlobs[entry.blob]))
    expect(JSON.parse(text).items).toEqual([wish('去看海', true), wish('去冰岛看极光', true), wish('约会')])
    expect(edits.editBases?.['lists/a.md']).toBe(first.manifest.lists[0].blob)
    const next = await reconcileEdits(await roundtrip(edits), first.manifest, dek, read)
    expect(next.edits.manifest.lists[0]).toEqual(entry)
  })

  it('keeps two conflicting versions when both planned the same wish differently', async () => {
    const { dek, list, read } = await pair()
    const local = await list([wish('去看海', true), { ...wish('去冰岛看极光'), plan: { date: '2026-06-01' } }])
    const theirs = await list([wish('去看海', true), { ...wish('去冰岛看极光'), plan: { date: '2026-07-01' } }])
    const { edits, notice } = await reconcileEdits(local, theirs.manifest, dek,
      async blob => theirs.dirtyBlobs[blob] ?? read(blob))
    expect(notice).toBe(COPY_NOTICE)
    expect(mergeWorking(emptyWorking(theirs.manifest), edits).manifest.lists).toHaveLength(2)
  })
})
