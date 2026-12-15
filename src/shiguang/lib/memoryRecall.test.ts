import { describe, expect, it } from 'vitest'
import type { NoteEntry, PhotoEntry } from '../../vault/types'
import { computeMemoryRecall } from './memoryRecall'

function photo(source: string, date: string, caption = ''): PhotoEntry {
  return {
    source,
    date,
    caption,
    width: 1000,
    height: 800,
    thumb: `t-${source}`,
    full: `f-${source}`,
    hash: `h-${source}`,
  }
}

function note(source: string, date: string, title: string): NoteEntry {
  return {
    source,
    date,
    title,
    blob: `b-${source}`,
    hash: `h-${source}`,
  }
}

describe('computeMemoryRecall', () => {
  it('returns null when both photos and notes are empty', () => {
    expect(computeMemoryRecall([], [], '2026-12-15')).toBeNull()
  })

  it('picks exact previous-year On This Day matches over same-year entries', () => {
    const photos = [
      photo('p-today', '2026-12-15', '今年今天'),
      photo('p-last-year', '2025-12-15', '去年初雪'),
      photo('p-near', '2024-12-14', '前年昨天'),
    ]
    const notes = [note('n-2yrs', '2024-12-15', '两年前的信')]

    const res = computeMemoryRecall(photos, notes, '2026-12-15')!
    expect(res.mode).toBe('on-this-day')
    expect(res.badge).toBe('那年今日')
    expect(res.items).toHaveLength(2)
    expect(res.items[0].yearsAgo).toBe(1)
    expect(res.items[1].yearsAgo).toBe(2)
  })

  it('falls back to ±3 day window across year boundary (Dec 30 <-> Jan 01)', () => {
    const photos = [photo('p-nye', '2024-12-30', '跨年前夜')]
    const notes = [note('n-far', '2024-08-01', '盛夏来信')]

    const res = computeMemoryRecall(photos, notes, '2026-01-01')!
    expect(res.mode).toBe('around-this-day')
    expect(res.badge).toBe('往年此时')
    expect(res.items).toHaveLength(1)
    expect(res.items[0].key).toBe('photo:p-nye')
  })

  it('falls back to deterministic daily-pick when no anniversary window matches', () => {
    const photos = [photo('p1', '2026-10-01', '海边日落')]
    const notes = [note('n1', '2026-09-10', '秋天第一封信')]

    const first = computeMemoryRecall(photos, notes, '2026-12-15')!
    const again = computeMemoryRecall(photos, notes, '2026-12-15')!
    expect(first.mode).toBe('daily-pick')
    expect(first.badge).toBe('今日拾光')
    expect(first.items).toHaveLength(2)
    expect(first.items[0].key).toBe(again.items[0].key)
  })

  it('excludes future sealed time-capsule notes from recall until unlockAt date arrives', () => {
    const futureSealed: NoteEntry = { ...note('n-future', '2024-12-15', '未来胶囊'), unlockAt: '2099-12-15' }
    const matured: NoteEntry = { ...note('n-past', '2024-12-15', '如约开启'), unlockAt: '2025-12-15' }

    const res = computeMemoryRecall([], [futureSealed, matured], '2026-12-15')!
    expect(res.items.map((i) => i.key)).toEqual(['note:n-past'])
  })
})
