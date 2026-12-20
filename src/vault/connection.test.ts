// @vitest-environment node
import { expect, it } from 'vitest'
import { generateDek } from './crypto'
import { changeConnection } from './connection'
import { emptyWorking, mergeWorking, openWorking, saveNote, sealWorking } from './working'
import { catalog, decodeRows, inbox, receipt } from '../shiguang/connection/catalog'

const base = emptyWorking({ photos: [], lists: [], notes: [] })
const clock = (at: number) => ({ now: () => at, uuid: () => 'test-' + at })

it('merges concurrent gestures, role receipts and removal tombstones after encrypted offline restore', async () => {
  const key = await generateDek()
  const a = changeConnection(base,'boy',{ type: 'send', kind: 'hug' },clock(10))
  const b = changeConnection(base,'girl',{ type: 'send', kind: 'poke' },clock(11))
  const row = catalog(a.manifest,'girl','2026-12-20')[0]
  const read = changeConnection(a,'girl',{ type: 'read', ids: [receipt(row)] },clock(12))
  const star = changeConnection(read,'girl',{ type: 'star', id: row.id, on: true },clock(13))
  const off = changeConnection(star,'girl',{ type: 'star', id: row.id, on: false },clock(13))
  const other = changeConnection(b,'boy',{ type: 'star', id: row.id, on: true },clock(13))
  const sealed = await sealWorking(key,off)
  expect(sealed).not.toContain('test-10')
  const restored = await openWorking(key,sealed)
  const merged = mergeWorking(mergeWorking(other,restored),star).manifest.connection!
  expect(merged.signals?.map(s => s.kind)).toEqual(['poke','hug'])
  expect(merged.stars?.['girl/'+row.id].on).toBe(false)
  expect(merged.stars?.['boy/'+row.id].on).toBe(true)
  expect(inbox([row],'girl',merged.read)[0].unread).toBe(false)
  expect(catalog(a.manifest,'boy','2026-12-20')).toEqual([])
})

it('keeps note attribution through edits and excludes sealed content, withdrawn replies and unrevealed answers', async () => {
  const key = await generateDek()
  const date = '2026-12-20'
  const note = { title: 'sealed', body: 'secret', date, unlockAt: '2027-01-01' }
  const first = await saveNote(base,{ ...note, author: 'girl' },clock(15),key)
  const edited = await saveNote(first,{ ...note, author: 'boy', source: first.manifest.notes[0].source },clock(18),key)
  const v = { ...edited.manifest, moods: { girl: { text: '旧心情', updatedAt: 2 } },
    qna: [{ id: 'q', question: '天色', date, girl: { text: 'secret', updatedAt: 3, notify: true } }],
    photoReplies: [{ id: 'r', photoSource: 'gone', role: 'girl' as const, text: 'secret', createdAt: 4, updatedAt: 4, deleted: true }] }
  const rows = catalog(v,'boy',date)
  expect(JSON.stringify(rows)).not.toMatch(/sealed|secret/)
  expect(inbox(rows,'boy').map(m => m.unread)).toEqual([true,false])
  expect(inbox(catalog(v,'girl','2027-01-01'),'girl')).toHaveLength(0)
  expect(inbox(catalog(v,'boy','2027-01-01'),'boy')[0].at).toBe(15)
})

it('finds plan metadata and anchors a favorite after wish reordering', async () => {
  const list = { id: 'list/l', source: 'l', title: '旅行', kind: '清单' as const, date: '' }
  const get = (items: object[]) => decodeRows(list,new TextEncoder().encode(JSON.stringify({ items })))
  const item = { text: '看海', plan: { place: '大连', date: '2027-05-01' } }
  const [first] = await get([item])
  const [,second] = await get([{ text: '读书' }, item])
  expect(second.detail).toContain('大连')
  expect(second.wish?.index).toBe(1)
  expect(second.id).toBe(first.id)
  expect(second.id).not.toContain('看海')
})
