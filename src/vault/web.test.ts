// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { generateDek } from './crypto'
import {
  emptyWebDoc,
  isRealDate,
  localCalendarToday,
  mergeWebDocs,
  openWebFile,
  sealWebFile,
  WebFileError,
  type WebDoc,
  type WebList,
  type WebNote,
} from './web'

const note = (id: string, updatedAt: number, title = id): WebNote => ({
  id,
  title,
  date: '2026-10-13',
  body: '',
  updatedAt,
})

const list = (id: string, updatedAt: number, items: WebList['items']): WebList => ({
  id,
  title: id,
  items,
  updatedAt,
})

describe('web document', () => {
  it('starts empty', () => {
    expect(emptyWebDoc()).toEqual({ notes: [], lists: [], checks: {}, tombstones: { notes: [], lists: [] } })
    expect(emptyWebDoc()).not.toBe(emptyWebDoc())
  })

  it('accepts a real calendar date and rejects an impossible one', () => {
    expect(isRealDate('2026-10-13')).toBe(true)
    expect(isRealDate('2024-02-29')).toBe(true)
    expect(isRealDate('2026-02-31')).toBe(false)
    expect(isRealDate('2026-13-01')).toBe(false)
    expect(isRealDate('2026-1-01')).toBe(false)
    expect(localCalendarToday(new Date(2026, 9, 13, 3, 30))).toBe('2026-10-13')
  })

  it('merges by updatedAt and keeps base on a tie', () => {
    const base: WebDoc = {
      ...emptyWebDoc(),
      notes: [note('same', 5, 'base'), note('only-base', 1, '留下')],
      lists: [list('same-list', 5, [{ id: 'old', text: '旧', done: false }])],
      checks: { 'lists/a.md': { '0': { done: false, updatedAt: 5 } } },
      tombstones: { notes: [{ id: 'gone', updatedAt: 8 }], lists: [] },
    }
    const incoming: WebDoc = {
      ...emptyWebDoc(),
      notes: [note('same', 5, 'incoming'), note('only-incoming', 2, '新的')],
      lists: [list('same-list', 9, [{ id: 'new', text: '新', done: true }])],
      checks: {
        'lists/a.md': { '0': { done: true, updatedAt: 5 }, '1': { done: true, updatedAt: 6 } },
        'lists/b.md': { '0': { done: true, updatedAt: 1 } },
      },
      tombstones: { notes: [], lists: [] },
    }
    const merged = mergeWebDocs(base, incoming)
    expect(merged.notes.map((item) => item.title).sort()).toEqual(['base', '新的', '留下'])
    expect(merged.lists[0].items).toEqual([{ id: 'new', text: '新', done: true }])
    expect(merged.checks['lists/a.md']['0']).toEqual({ done: false, updatedAt: 5 })
    expect(merged.checks['lists/a.md']['1']).toEqual({ done: true, updatedAt: 6 })
    expect(merged.checks['lists/b.md']['0'].done).toBe(true)
    expect(merged.tombstones.notes).toEqual([{ id: 'gone', updatedAt: 8 }])
  })

  it('lets the newer tombstone or the newer record win', () => {
    const base: WebDoc = { ...emptyWebDoc(), tombstones: { notes: [{ id: 'n1', updatedAt: 5 }], lists: [] } }
    const older = mergeWebDocs(base, { ...emptyWebDoc(), notes: [note('n1', 4)] })
    expect(older.notes).toEqual([])
    expect(older.tombstones.notes).toEqual([{ id: 'n1', updatedAt: 5 }])

    const won = mergeWebDocs(base, { ...emptyWebDoc(), notes: [note('n1', 9, '更新的编辑')] })
    expect(won.notes.map((item) => item.title)).toEqual(['更新的编辑'])
    expect(won.tombstones.notes).toEqual([])
  })

  it('seals a version 1 file and refuses another version or another key', async () => {
    const dek = await generateDek()
    const other = await generateDek()
    const text = await sealWebFile(dek, emptyWebDoc())
    expect(JSON.parse(text)).toMatchObject({ version: 1 })
    expect(await openWebFile(dek, text)).toEqual(emptyWebDoc())
    await expect(openWebFile(other, text)).rejects.toBeInstanceOf(WebFileError)
    await expect(openWebFile(dek, JSON.stringify({ version: 2, sealed: 'x' }))).rejects.toThrow('网页上的笔记打不开')
    await expect(openWebFile(dek, JSON.stringify({ version: 1, sealed: 'not-valid' }))).rejects.toBeInstanceOf(WebFileError)
    await expect(openWebFile(dek, JSON.stringify({ version: 1, sealed: 'not-valid' }))).rejects.toThrow('网页上的笔记打不开')
  })
})
