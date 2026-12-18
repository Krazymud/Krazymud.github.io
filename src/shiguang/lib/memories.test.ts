import { describe, expect, it } from 'vitest'
import type { VaultManifest } from '../../vault/types'
import { collectMemories, highlightKeys, periods, storyPages, type Memory } from './memories'

const date = '2026-02-02'
const photo = { source: 'p', date, caption: '河畔', hash: 'hash', width: 128, height: 96, full: 'f', thumb: 't' }
const answer = { text: '保密回答', updatedAt: 1 }
const data: VaultManifest = {
  photos: [photo], lists: [{ title: '出去玩', hash: 'h', source: 'l', blob: 'l' }],
  notes: [
    { title: '还不能看的信', date, source: 'n', hash: 'hash', blob: 'locked', unlockAt: '2027-01-01' },
    { title: '已开信', date, source: 'other', hash: 'other', blob: 'open' },
  ],
  qna: [{ id: 'q', question: '未完成的问题', girl: answer, date }],
  dailyPairs: [{ date, theme: '还没拼好', girl: { photoSource: 'p', updatedAt: 5 } }],
  sharedHome: { furniture: {}, care: [
    { date, action: 'play', role: 'boy', at: 1 }, { date, action: 'pet', role: 'girl', at: 2 },
  ] },
}

describe('private editions', () => {
  it('does not load sealed letters, one-sided answers, incomplete pairs or future plans', () => {
    const entries = collectMemories(data, { h: { items: [
      { text: '未来', plan: { date: '2026-12-20' }, done: false },
      { text: '已完成', done: true, doneDate: date, photoSource: 'p' },
    ] } }, '2026-12-18')
    expect(entries.map(entry => entry.kind).sort()).toEqual(['信件', '小窝', '心愿', '照片'].sort())
    expect(JSON.stringify(entries)).not.toMatch(/还不能看|未完成|锁|locked|保密回答|还没拼好|未来/)
    expect(periods(entries, false, '2026-12-18')).toEqual(['2026-12', '2026-02'])
    expect(periods(entries, true, '2026-12-18')).toEqual(['2026'])
    expect(collectMemories(data, {}, '2027-01-01').some(m => m.noteBlob === 'locked')).toBe(true)
  })

  it('picks a chronological spread across months and keeps cover choices within the selection', () => {
    const items: Memory[] = Array.from({ length: 120 }, (_, i) => ({
      key: String(i), kind: i === 119 ? '问答' : '照片',
      date: '2026-' + String(1 + Math.floor(i / 10)).padStart(2, '0') + '-12',
      title: '片段', text: '', pictures: i === 119 ? [] : [{ ...photo, source: String(i) }],
    }))
    const selected = highlightKeys(items, true)
    expect(selected).toHaveLength(24)
    expect(selected).toContain('119')
    expect(new Set(selected.map(id => items[+id].date.slice(0, 7))).size).toBe(12)
    expect(highlightKeys(items, false)).toHaveLength(12)
    const pages = storyPages(items.slice(1, 4), '2026', '0', '明年再来')
    expect(pages).toHaveLength(5)
    expect(pages[0].pictures[0].source).toBe('1')
    expect(pages.at(-1)?.text).toBe('明年再来')
    expect(storyPages([], '2026', '', '')).toEqual([])
  })
})
