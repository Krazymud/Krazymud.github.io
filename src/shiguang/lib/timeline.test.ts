import { describe, expect, it } from 'vitest'
import type { ListContent, VaultManifest } from '../../vault/types'
import { buildTimeline, plannedDates } from './timeline'

const date = '2026-12-18'
const photo = { source: 'p', hash: 'hp', thumb: 'thumb', full: 'full', width: 100, height: 80, caption: '公园', date }
const note = { source: 'n', hash: 'hn', blob: 'bn', title: '一封信', date }
const answer = { text: '答案正文', updatedAt: 1 }
const reply = { id: 'r', role: 'boy', text: '云朵', photoSource: 'p', createdAt: 2, updatedAt: 2 } as const
const lists = [{ title: '周末', source: 'l', hash: 'hash', blob: 'bl' }]
const wishes: ListContent = { items: [
  { text: '野餐', done: false, plan: { date: '2027-01-03', time: '10:30' } },
  { text: '短途旅行', done: false, plan: { date: '2027-01-03', time: '08:45' } },
  { text: '滑冰', done: false },
  { text: '看云', done: true, doneDate: '2026-12-03', memoryNote: '等到了晚霞', photoSource: 'p', plan: { date } },
  { text: '旧心愿', done: true },
] }
const data: VaultManifest = {
  photos: [photo], lists, notes: [note, { ...note, source: 'sealed', title: '封存信', unlockAt: '2027-01-01' }],
  qna: [{ question: '还没回答的问题', id: 'pending', date, girl: answer },
    { question: '一起写完的问题', id: 'done', date, girl: answer, boy: answer }],
  photoReplies: [reply, { ...reply, id: 'gone', deleted: true, text: '已撤回' },
    { ...reply, id: 'missing', photoSource: 'removed', text: '照片已删除' }],
  dailyPairs: [{ date, theme: '光影', girl: { photoSource: 'p', updatedAt: 1 } }],
}

describe('shared timeline', () => {
  it('keeps six kinds of activity, sorted with links, without leaking sealed or one-sided records', () => {
    const events = buildTimeline(data, { hash: wishes }, date)
    expect(new Set(events.map(e => e.kind)).size).toBe(6)
    expect(events.map(e => e.date)).toEqual(events.map(e => e.date).sort().reverse())
    expect(events.at(-1)).toMatchObject({ title: '旧心愿', date: '' })
    expect(events.find(e => e.kind === '回应')?.target).toEqual({ type: 'photo', index: 0, replySource: 'p' })
    expect(events.find(e => e.title === '看云')).toMatchObject({
      thumb: 'thumb', date: '2026-12-03', target: { type: 'wish', wish: { index: 3, source: 'l' } },
    })
    expect(JSON.stringify(events)).not.toMatch(/封存信|还没回答的问题|答案正文|已撤回|照片已删除|滑冰/)
    expect(buildTimeline(data, {}, '2027-01-01').some(e => e.title === '封存信')).toBe(true)
  })

  it('sorts unfinished plans and ignores content from an older list revision', () => {
    expect(plannedDates(lists, { hash: wishes }).map(entry => entry.text)).toEqual(['短途旅行', '野餐'])
    expect(plannedDates(lists, { stale: wishes })).toEqual([])
  })
})
