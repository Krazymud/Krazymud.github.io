// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { decryptBytes, encryptBytes, generateDek } from './crypto'
import { unlockWithKey } from './repo'
import { makeTestVault } from './testVault'
import {
  absorbWebDoc,
  addPhoto,
  addPhotos,
  deletePhoto,
  emptyWorking,
  mergeWorking,
  saveList,
  saveNote,
  saveQnaAnswer,
  deleteNote,
  sealVaultFile,
  setPartnerMood,
  updatePhoto,
  webNoteSource,
  webPhotoSource,
  WorkingValidationError,
} from './working'
import type { PhotoEntry, VaultManifest } from './types'
import type { WebDoc } from './web'

const baseManifest = (): VaultManifest => ({
  photos: [],
  notes: [{ title: '晚安', date: '2024-05-21', blob: 'note-a', source: 'notes/a.md', hash: 'n' }],
  lists: [],
})

describe('mergeWorking', () => {
  it('lets a newer edit replace a published note by source', async () => {
    const dek = await generateDek()
    const clock = { now: () => 10, uuid: () => 'u1' }
    const base = emptyWorking(baseManifest())
    const edited = await saveNote(
      emptyWorking(baseManifest()),
      { source: 'notes/a.md', title: '改过', date: '2024-05-21', body: '新正文' },
      clock,
      dek,
    )
    const merged = mergeWorking(base, edited)
    expect(merged.manifest.notes).toHaveLength(1)
    expect(merged.manifest.notes[0].title).toBe('改过')
    expect(merged.dirtyBlobs[merged.manifest.notes[0].blob]).toBeInstanceOf(Uint8Array)
  })

  it('hides a published note when the tombstone is newer', () => {
    const base = emptyWorking(baseManifest())
    const incoming = deleteNote(emptyWorking(baseManifest()), 'notes/a.md', 20)
    expect(mergeWorking(base, incoming).manifest.notes).toEqual([])
  })

  it('assigns web/notes/<uuid> for a new note', async () => {
    const dek = await generateDek()
    const next = await saveNote(
      emptyWorking({ photos: [], notes: [], lists: [] }),
      { title: '网页', date: '2026-10-13', body: '' },
      { now: () => 1, uuid: () => 'abc' },
      dek,
    )
    expect(next.manifest.notes[0].source).toBe(webNoteSource('abc'))
  })
})

describe('addPhoto and deletePhoto', () => {
  it('assigns web/photos/<uuid> and seals full and thumb blobs', async () => {
    const dek = await generateDek()
    const full = new Uint8Array([1, 2, 3])
    const thumb = new Uint8Array([4, 5])
    const next = await addPhoto(
      emptyWorking({ photos: [], notes: [], lists: [] }),
      { caption: '海边', date: '2026-10-13', full, thumb, width: 800, height: 600 },
      { now: () => 5, uuid: () => 'pic1' },
      dek,
    )
    const photo = next.manifest.photos[0]
    expect(photo.source).toBe(webPhotoSource('pic1'))
    expect(photo.caption).toBe('海边')
    expect(next.updatedAt[photo.source]).toBe(5)
    expect(next.dirtyBlobs[photo.full]).toBeInstanceOf(Uint8Array)
    expect(next.dirtyBlobs[photo.thumb]).toBeInstanceOf(Uint8Array)
  })

  it('removes a photo and records a tombstone', () => {
    const manifest: VaultManifest = {
      photos: [
        {
          caption: '',
          date: '2024-05-20',
          width: 100,
          height: 100,
          thumb: 't',
          full: 'f',
          source: 'photos/a.jpg',
          hash: 'h',
        },
      ],
      notes: [],
      lists: [],
    }
    const next = deletePhoto(emptyWorking(manifest), 'photos/a.jpg', 99)
    expect(next.manifest.photos).toEqual([])
    expect(next.tombstones.photos).toEqual([{ source: 'photos/a.jpg', updatedAt: 99 }])
  })

  it('hides a published photo when merge sees a newer tombstone', () => {
    const manifest: VaultManifest = {
      photos: [
        {
          caption: '',
          date: '2024-05-20',
          width: 100,
          height: 100,
          thumb: 't',
          full: 'f',
          source: 'photos/a.jpg',
          hash: 'h',
        },
      ],
      notes: [],
      lists: [],
    }
    const base = emptyWorking(manifest)
    const incoming = deletePhoto(emptyWorking(manifest), 'photos/a.jpg', 20)
    expect(mergeWorking(base, incoming).manifest.photos).toEqual([])
  })
})

describe('sealVaultFile', () => {
  it('re-encrypts manifest while keeping kdf and wrappedKey', async () => {
    const vault = await makeTestVault()
    const session = await unlockWithKey(vault.file, vault.dek)
    const working = {
      ...emptyWorking(session.manifest),
      manifest: {
        ...session.manifest,
        notes: [
          ...session.manifest.notes,
          { title: '新', date: '2026-10-13', blob: 'note-new', source: 'web/notes/n1', hash: 'x' },
        ],
      },
    }
    const sealed = await sealVaultFile(vault.dek, working, vault.file)
    expect(sealed.kdf).toEqual(vault.file.kdf)
    expect(sealed.wrappedKey).toBe(vault.file.wrappedKey)
    expect(sealed.manifest).not.toBe(vault.file.manifest)
    const roundTrip = await unlockWithKey(sealed, vault.dek)
    expect(roundTrip.manifest.notes).toHaveLength(2)
    expect(roundTrip.manifest.notes.some((n) => n.title === '新')).toBe(true)
  })

  it('seals photos newest first even when the working order is not', async () => {
    const vault = await makeTestVault()
    const working = emptyWorking({
      photos: [photo('photos/old.jpg', '2023-01-02'), photo('photos/new.jpg', '2025-07-01'), photo('photos/mid.jpg', '2024-03-04')],
      notes: [],
      lists: [],
    })
    const sealed = await sealVaultFile(vault.dek, working, vault.file)
    const roundTrip = await unlockWithKey(sealed, vault.dek)
    expect(roundTrip.manifest.photos.map((p) => p.source)).toEqual(['photos/new.jpg', 'photos/mid.jpg', 'photos/old.jpg'])
  })
})

function photo(source: string, date: string): PhotoEntry {
  return { caption: '', date, width: 1, height: 1, thumb: `${source}-t`, full: `${source}-f`, source, hash: 'h' }
}

describe('photo order', () => {
  const published = (): VaultManifest => ({
    photos: [photo('photos/b.jpg', '2025-05-01'), photo('photos/a.jpg', '2024-05-20')],
    notes: [],
    lists: [],
  })

  it('places an added photo by date, newest first', async () => {
    const dek = await generateDek()
    const bytes = { full: new Uint8Array([1]), thumb: new Uint8Array([2]), width: 1, height: 1, caption: '' }
    let next = await addPhoto(emptyWorking(published()), { ...bytes, date: '2026-10-13' }, { now: () => 1, uuid: () => 'new' }, dek)
    next = await addPhoto(next, { ...bytes, date: '2024-12-01' }, { now: () => 2, uuid: () => 'mid' }, dek)
    expect(next.manifest.photos.map((p) => p.date)).toEqual(['2026-10-13', '2025-05-01', '2024-12-01', '2024-05-20'])
  })

  it('keeps photos newest first after a merge appends incoming records', async () => {
    const dek = await generateDek()
    const bytes = { full: new Uint8Array([1]), thumb: new Uint8Array([2]), width: 1, height: 1, caption: '' }
    const incoming = await addPhoto(
      emptyWorking({ photos: [], notes: [], lists: [] }),
      { ...bytes, date: '2025-01-01' },
      { now: () => 3, uuid: () => 'inc' },
      dek,
    )
    const merged = mergeWorking(emptyWorking(published()), incoming)
    expect(merged.manifest.photos.map((p) => p.date)).toEqual(['2025-05-01', '2025-01-01', '2024-05-20'])
  })
})

describe('absorbWebDoc', () => {
  const doc = (): WebDoc => ({
    notes: [{ id: 'n1', title: '网页笔记', date: '2024-06-01', body: '正文', updatedAt: 50 }],
    lists: [
      {
        id: 'l1',
        title: '网页清单',
        items: [
          { id: 'i1', text: '甲', done: true },
          { id: 'i2', text: '乙', done: false },
        ],
        updatedAt: 60,
      },
    ],
    checks: {},
    tombstones: { notes: [{ id: 'gone', updatedAt: 70 }], lists: [] },
  })
  const clock = { now: () => 999, uuid: () => 'x' }

  it('turns web notes and lists into web/ sources with their own timestamps', async () => {
    const dek = await generateDek()
    const next = await absorbWebDoc(emptyWorking(baseManifest()), doc(), dek, clock)
    const note = next.manifest.notes.find((n) => n.source === 'web/notes/n1')
    const list = next.manifest.lists.find((l) => l.source === 'web/lists/l1')
    expect(note?.title).toBe('网页笔记')
    expect(next.updatedAt['web/notes/n1']).toBe(50)
    expect(list?.title).toBe('网页清单')
    const plain = await decryptBytes(dek, next.dirtyBlobs[list!.blob])
    expect(JSON.parse(new TextDecoder().decode(plain))).toEqual({
      items: [
        { text: '甲', done: true },
        { text: '乙', done: false },
      ],
    })
    expect(next.tombstones.notes).toEqual([{ source: 'web/notes/gone', updatedAt: 70 }])
  })

  it('keeps a newer working record over the web copy', async () => {
    const dek = await generateDek()
    const first = await absorbWebDoc(emptyWorking(baseManifest()), doc(), dek, clock)
    const edited = await saveNote(
      first,
      { source: 'web/notes/n1', title: '更新', date: '2024-06-01', body: 'b' },
      { now: () => 500, uuid: () => 'u' },
      dek,
    )
    const again = await absorbWebDoc(edited, doc(), dek, clock)
    expect(again.manifest.notes.find((n) => n.source === 'web/notes/n1')?.title).toBe('更新')
  })

  it('writes checks into a published list blob by index', async () => {
    const dek = await generateDek()
    const sealed = await encryptBytes(dek, new TextEncoder().encode(JSON.stringify({ items: [{ text: 'a', done: false }, { text: 'b', done: false }] })))
    const manifest: VaultManifest = {
      photos: [],
      notes: [],
      lists: [{ title: '清单', blob: 'lb', source: 'lists/a.md', hash: 'h' }],
    }
    const web = doc()
    web.checks = { 'lists/a.md': { '1': { done: true, updatedAt: 80 }, '9': { done: true, updatedAt: 80 } } }
    const next = await absorbWebDoc(emptyWorking(manifest), web, dek, clock, async (name) => (name === 'lb' ? sealed : null))
    const entry = next.manifest.lists.find((l) => l.source === 'lists/a.md')!
    expect(entry.blob).not.toBe('lb')
    expect(next.updatedAt['lists/a.md']).toBe(80)
    const plain = await decryptBytes(dek, next.dirtyBlobs[entry.blob])
    expect(JSON.parse(new TextDecoder().decode(plain)).items).toEqual([
      { text: 'a', done: false },
      { text: 'b', done: true },
    ])
  })
})

describe('addPhotos batch mutation', () => {
  it('adds multiple photos atomically sorted newest-first', async () => {
    const dek = await generateDek()
    let seq = 0
    const next = await addPhotos(
      emptyWorking({ photos: [], notes: [], lists: [] }),
      [
        { caption: '老照片', date: '2024-02-14', location: '  大理  ', full: new Uint8Array([1]), thumb: new Uint8Array([2]), width: 100, height: 100 },
        { caption: '新照片', date: '2025-11-08', location: '   ', full: new Uint8Array([3]), thumb: new Uint8Array([4]), width: 200, height: 150 },
      ],
      { now: () => 123, uuid: () => `b-${++seq}` },
      dek,
    )
    expect(next.manifest.photos.map((p) => p.caption)).toEqual(['新照片', '老照片'])
    expect(next.manifest.photos[0].location).toBeUndefined()
    expect(next.manifest.photos[1].location).toBe('大理')
    expect(Object.keys(next.dirtyBlobs)).toHaveLength(4)
  })

  it('rejects the whole batch without mutating when any photo date is invalid', async () => {
    const dek = await generateDek()
    const base = emptyWorking(baseManifest())
    await expect(
      addPhotos(
        base,
        [
          { caption: 'ok', date: '2025-05-20', full: new Uint8Array([1]), thumb: new Uint8Array([2]), width: 10, height: 10 },
          { caption: 'bad', date: '2025-02-30', full: new Uint8Array([3]), thumb: new Uint8Array([4]), width: 10, height: 10 },
        ],
        { now: () => 1, uuid: () => 'u' },
        dek,
      ),
    ).rejects.toBeInstanceOf(WorkingValidationError)
  })
})

describe('updatePhoto and time-capsule notes', () => {
  it('updates photo caption, date, location, and backNote without rewriting blobs', async () => {
    const dek = await generateDek()
    const added = await addPhoto(
      emptyWorking({ photos: [], notes: [], lists: [] }),
      { caption: '旧标题', date: '2024-05-20', full: new Uint8Array([7]), thumb: new Uint8Array([8]), width: 400, height: 300 },
      { now: () => 10, uuid: () => 'p1' },
      dek,
    )
    const photo = added.manifest.photos[0]
    const updated = updatePhoto(
      added,
      {
        source: photo.source,
        caption: '  海边日落  ',
        date: '2025-06-01',
        location: '  厦门  ',
        backNote: '  那天的风很好。 ',
      },
      99,
    )
    const next = updated.manifest.photos[0]
    expect(next.thumb).toBe(photo.thumb)
    expect(next.full).toBe(photo.full)
    expect(next.caption).toBe('海边日落')
    expect(next.date).toBe('2025-06-01')
    expect(next.location).toBe('厦门')
    expect(next.backNote).toBe('那天的风很好。')
    expect(updated.updatedAt[photo.source]).toBe(99)

    expect(() =>
      updatePhoto(updated, { source: photo.source, caption: 'bad', date: '2025-02-30' }, 100),
    ).toThrow(WorkingValidationError)
  })

  it('stores valid unlockAt on time-capsule notes and rejects invalid unlockAt', async () => {
    const dek = await generateDek()
    const ok = await saveNote(
      emptyWorking({ photos: [], notes: [], lists: [] }),
      { title: '未来的信', date: '2026-12-15', unlockAt: '2027-05-20', body: '生日快乐' },
      { now: () => 50, uuid: () => 'n1' },
      dek,
    )
    expect(ok.manifest.notes[0].unlockAt).toBe('2027-05-20')

    await expect(
      saveNote(
        emptyWorking({ photos: [], notes: [], lists: [] }),
        { title: '无效日期', date: '2026-12-15', unlockAt: '2027-02-30', body: 'test' },
        { now: () => 51, uuid: () => 'n2' },
        dek,
      ),
    ).rejects.toBeInstanceOf(WorkingValidationError)
  })
})

describe('Phase 3 partner moods and wish memories', () => {
  it('merges partner moods independently by LWW timestamp per role', async () => {
    const base = setPartnerMood(
      emptyWorking({ photos: [], notes: [], lists: [] }),
      'girl',
      { text: '想你了' },
      100,
    )
    const incoming = setPartnerMood(
      emptyWorking({ photos: [], notes: [], lists: [] }),
      'boy',
      { text: '在买奶茶' },
      110,
    )
    const merged = mergeWorking(base, incoming)
    expect(merged.manifest.moods).toEqual({
      girl: { text: '想你了', updatedAt: 100 },
      boy: { text: '在买奶茶', updatedAt: 110 },
    })

    // Clearing girl at newer timestamp wins without overwriting boy
    const cleared = setPartnerMood(merged, 'girl', { text: '' }, 200)
    const afterClear = mergeWorking(merged, cleared)
    expect(afterClear.manifest.moods).toEqual({
      girl: { text: '', updatedAt: 200 },
      boy: { text: '在买奶茶', updatedAt: 110 },
    })
  })

  it('preserves list item photoSource, memoryNote, and doneDate across saveList', async () => {
    const dek = await generateDek()
    const next = await saveList(
      emptyWorking({ photos: [], notes: [], lists: [] }),
      {
        title: '一起旅行',
        items: [
          {
            text: '看海',
            done: true,
            photoSource: 'web/photos/1',
            memoryNote: '  阳光刚刚好  ',
            doneDate: '2025-05-20',
          },
          { text: '吃早茶', done: false, memoryNote: '   ' },
        ],
      },
      { now: () => 10, uuid: () => 'l1' },
      dek,
    )
    const entry = next.manifest.lists[0]
    const plain = await decryptBytes(dek, next.dirtyBlobs[entry.blob])
    expect(JSON.parse(new TextDecoder().decode(plain))).toEqual({
      items: [
        { text: '看海', done: true, photoSource: 'web/photos/1', memoryNote: '阳光刚刚好', doneDate: '2025-05-20' },
        { text: '吃早茶', done: false },
      ],
    })
  })
})

describe('Phase 4 QnA mutual merge and voice postcard notes', () => {
  it('merges girl and boy QnA answers independently by LWW timestamp', () => {
    const base = saveQnaAnswer(
      emptyWorking({ photos: [], notes: [], lists: [] }),
      { id: 'q01', question: '最喜欢哪一天？', date: '2026-12-15', role: 'girl', text: '海边看日落那天' },
      100,
    )
    const incoming = saveQnaAnswer(
      emptyWorking({ photos: [], notes: [], lists: [] }),
      { id: 'q01', question: '最喜欢哪一天？', date: '2026-12-15', role: 'boy', text: '去冰岛的那天' },
      120,
    )
    const merged = mergeWorking(base, incoming)
    expect(merged.manifest.qna).toHaveLength(1)
    expect(merged.manifest.qna![0]).toEqual({
      id: 'q01',
      question: '最喜欢哪一天？',
      date: '2026-12-15',
      girl: { text: '海边看日落那天', updatedAt: 100 },
      boy: { text: '去冰岛的那天', updatedAt: 120 },
    })
  })

  it('encrypts voice attachment on saveNote, preserves it on text edit, and removes when audio is null', async () => {
    const dek = await generateDek()
    const created = await saveNote(
      emptyWorking({ photos: [], notes: [], lists: [] }),
      {
        title: '晚安语音',
        date: '2026-12-15',
        body: '听一听',
        audio: { bytes: new Uint8Array([9, 8, 7]), mime: 'audio/webm', duration: 5 },
      },
      { now: () => 10, uuid: () => 'v1' },
      dek,
    )
    const note = created.manifest.notes[0]
    expect(note.audioBlob).toBeTruthy()
    expect(note.audioMime).toBe('audio/webm')
    expect(note.audioDuration).toBe(5)
    expect(created.dirtyBlobs[note.audioBlob!]).toBeTruthy()

    const editedText = await saveNote(
      created,
      { source: note.source, title: '晚安语音', date: '2026-12-15', body: '改了一句话' },
      { now: () => 20, uuid: () => 'v1' },
      dek,
    )
    expect(editedText.manifest.notes[0].audioBlob).toBe(note.audioBlob)

    const removedAudio = await saveNote(
      editedText,
      { source: note.source, title: '晚安语音', date: '2026-12-15', body: '删掉语音', audio: null },
      { now: () => 30, uuid: () => 'v1' },
      dek,
    )
    expect(removedAudio.manifest.notes[0].audioBlob).toBeUndefined()
  })
})
