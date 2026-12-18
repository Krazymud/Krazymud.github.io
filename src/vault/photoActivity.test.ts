import { describe, expect, it } from 'vitest'
import { decryptBytes, generateDek } from './crypto'
import { editedActivity, mergePhotoActivity } from './photoActivity'
import type { ListContent, VaultManifest } from './types'
import {
  deletePhoto, deletePhotoReply, emptyWorking, mergeWorking, openWorking, rebasePlans, saveList,
  savePairHalf, sealWorking, sendPhotoReply, toggleListItem, WorkingValidationError,
} from './working'

const date = '2026-09-09'
const theme = '窗外的平行世界'
const clock = (id: string, at: number) => ({ uuid: () => id, now: () => at })
const photo = { caption: '河岸', date, width: 320, height: 220, thumb: new Uint8Array([1]), full: new Uint8Array([2]) }
const album: VaultManifest = {
  photos: ['a', 'b'].map(source => ({ source, caption: source, date, hash: source, thumb: source + 'T',
    full: source + 'F', width: 10, height: 10 })),
  notes: [], lists: [],
}

describe('shared photo activity in the encrypted manifest', () => {
  it('seals pending local uploads, then merges two halves without cloning the selected photo', async () => {
    const key = await generateDek()
    const a = await savePairHalf(emptyWorking(album), { date, theme, role: 'girl', photoSource: 'a', location: '杭州' }, clock('a', 10), key)
    const b = await savePairHalf(emptyWorking(album), { date, theme, role: 'boy', photo, caption: '傍晚' }, clock('c', 11), key)
    const sealed = await sealWorking(key, b)
    expect(sealed).not.toContain('傍晚')
    const restored = await openWorking(key, sealed)
    const merged = mergeWorking(a, restored)
    expect(merged.manifest.photos).toHaveLength(3)
    expect(merged.manifest.dailyPairs).toEqual(mergeWorking(b, a).manifest.dailyPairs)
    expect(merged.manifest.dailyPairs?.[0]).toMatchObject({
      girl: { photoSource: 'a', location: '杭州' }, boy: { photoSource: 'web/photos/c', caption: '傍晚' },
    })
    const entry = merged.manifest.photos.find(p => p.source === 'web/photos/c')!
    expect(await decryptBytes(key, merged.dirtyBlobs[entry.full])).toEqual(photo.full)
    expect(await decryptBytes(key, merged.dirtyBlobs[entry.thumb])).toEqual(photo.thumb)
    const edit = await savePairHalf(emptyWorking(merged.manifest), { date, theme, role: 'girl', photoSource: 'b' }, clock('d', 12), key)
    const patch = editedActivity(edit.manifest, edit.updatedAt)
    expect(patch.dailyPairs?.[0].boy).toBeUndefined()
    expect(mergePhotoActivity(album.photos, album, patch).dailyPairs?.[0].girl?.photoSource).toBe('b')
  })

  it('preserves concurrent replies, and a withdrawal wins over all stale copies', () => {
    const base = emptyWorking(album)
    const a = sendPhotoReply(base, 'a', 'girl', ' 一起去 ', clock('r1', 100))
    const b = sendPhotoReply(base, 'a', 'boy', '❤️', clock('r2', 101))
    const merged = mergeWorking(a, b)
    expect(merged.manifest.photoReplies?.map(r => r.text)).toEqual(['一起去', '❤️'])
    expect(() => deletePhotoReply(merged, 'r1', 'boy', 200)).toThrow(WorkingValidationError)
    const withdrawn = deletePhotoReply(emptyWorking(merged.manifest), 'r1', 'girl', 90)
    const patch = editedActivity(withdrawn.manifest, withdrawn.updatedAt)
    expect(patch.photoReplies).toHaveLength(1)
    for (const result of [mergeWorking(withdrawn, a), mergeWorking(a, withdrawn)]) {
      expect(result.manifest.photoReplies?.[0]).toMatchObject({ id: 'r1', deleted: true, text: '' })
      expect(result.manifest.photoReplies?.[1].text).toBe('❤️')
    }
  })

  it('discards stale links after photo deletion without affecting the other half', async () => {
    const key = await generateDek()
    let w = await savePairHalf(emptyWorking(album), { date, theme, role: 'girl', photoSource: 'a' }, clock('a', 1), key)
    w = await savePairHalf(w, { date, theme, role: 'boy', photoSource: 'b' }, clock('b', 2), key)
    w = sendPhotoReply(w, 'a', 'girl', '晚安', clock('r', 3))
    const removed = deletePhoto(w, 'a', 4)
    expect(removed.manifest.photoReplies).toBeUndefined()
    expect(removed.manifest.dailyPairs?.[0].girl).toBeUndefined()
    expect(removed.manifest.dailyPairs?.[0].boy?.photoSource).toBe('b')
    const patch = editedActivity(w.manifest, w.updatedAt)
    expect(mergePhotoActivity(removed.manifest.photos, removed.manifest, patch)).toEqual({ dailyPairs: removed.manifest.dailyPairs })
    expect(deletePhoto(removed, 'b', 5).manifest.dailyPairs).toBeUndefined()
    expect(() => sendPhotoReply(removed, 'a', 'boy', '晚安', clock('z', 6))).toThrow()
    await expect(savePairHalf(removed, { date, theme, role: 'girl', photoSource: 'a' }, clock('x', 7), key)).rejects.toThrow()
  })

  it('stores the plan in the list blob, not the manifest index, and tracks completion and undo', async () => {
    const key = await generateDek()
    const plan = { date, time: '16:20', place: '河边', note: '带相机' }
    const created = await saveList(emptyWorking(album), { title: '一起去', items: [{ text: '散步', done: false, plan }] }, clock('l', 3), key)
    const entry = created.manifest.lists[0]
    expect(entry.hasPlans).toBe(true)
    expect(JSON.stringify(entry)).not.toContain('带相机')
    const done = await toggleListItem(created, entry.source, 0, true, 4, key, '2026-09-11')
    expect(done.manifest.lists[0].hasPlans).toBeUndefined()
    const getItem = async (w: typeof created) => {
      const bytes = await decryptBytes(key, w.dirtyBlobs[w.manifest.lists[0].blob])
      return (JSON.parse(new TextDecoder().decode(bytes)) as ListContent).items[0]
    }
    expect(await getItem(done)).toMatchObject({ done: true, doneDate: '2026-09-11', plan })
    const reopened = await toggleListItem(done, entry.source, 0, false, 5, key)
    expect(reopened.manifest.lists[0].hasPlans).toBe(true)
    expect(await getItem(reopened)).toEqual({ text: '散步', done: false, plan })
    await expect(saveList(created, { title: '测试', items: [{ text: '散步', done: false, plan: { date, time: '25:17' } }] }, clock('x', 6), key)).rejects.toThrow()
  })

  it('replays a pending date onto a reordered list without undoing the other device’s plan', async () => {
    const key = await generateDek()
    const items = [{ text: '野餐', done: false }, { text: '散步', done: false }]
    const original = await saveList(emptyWorking(album), { title: '一起', items }, clock('list', 1), key)
    const base = emptyWorking(original.manifest)
    const source = base.manifest.lists[0].source
    const local = await saveList(base, { source, title: '一起', planIndex: 0,
      items: [{ ...items[0], plan: { date, place: '公园' } }, items[1]] }, clock('me', 2), key)
    const remote = await saveList(base, { source, title: '一起',
      items: [{ ...items[1], plan: { date, place: '老桥' } }, items[0]] }, clock('you', 3), key)
    const pending = await openWorking(key, await sealWorking(key, local))
    const rebased = await rebasePlans(pending, remote.manifest, key, async blob => remote.dirtyBlobs[blob])
    const bytes = await decryptBytes(key, rebased.dirtyBlobs[rebased.manifest.lists[0].blob])
    const result = JSON.parse(new TextDecoder().decode(bytes)) as ListContent
    expect(result.items.map(item => [item.text, item.plan?.place])).toEqual([['散步', '老桥'], ['野餐', '公园']])
    const deleted = await rebasePlans(pending, album, key, async () => null)
    expect(deleted.manifest.lists).toEqual([])
  })
})
