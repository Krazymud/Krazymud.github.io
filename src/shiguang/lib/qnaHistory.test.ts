import { describe, expect, it } from 'vitest'
import { emptyWorking, mergeWorking, saveQnaAnswer } from '../../vault/working'
import { questionKey, roundId, previousRounds } from './qnaHistory'

describe('daily answer history', () => {
  const old = {
    id: 'q24', question: '散步去哪里？', date: '2025-07-18',
    girl: { text: '公园', updatedAt: 1 }, boy: { text: '河边', updatedAt: 2 },
  }

  it('reuses an existing legacy entry only on its original date', () => {
    expect(roundId([old], old.id, old.date)).toBe('q24')
    expect(roundId([old], old.id, '2026-07-18')).toBe('q24@2026-07-18')
    expect(questionKey('custom-123@2026-09-20')).toBe('custom-123')
  })

  it('merges two devices on a new round, preserves old rounds, and edits only the selected answer', () => {
    const base = emptyWorking({ photos: [], notes: [], lists: [], qna: [old] })
    const date = '2026-07-18'
    const round = { id: roundId([old], old.id, date), question: old.question, date }
    const a = saveQnaAnswer(base, { ...round, role: 'girl', text: '老桥' }, 3)
    const b = saveQnaAnswer(base, { ...round, role: 'boy', text: '码头' }, 4)
    const combined = mergeWorking(a, b)
    const edited = saveQnaAnswer(combined, { ...round, role: 'boy', text: '新码头' }, 5)
    const entries = edited.manifest.qna!
    expect(entries).toHaveLength(2)
    expect(entries[0].girl?.text).toBe('老桥')
    expect(entries[0].boy?.text).toBe('新码头')
    expect(entries[1]).toEqual(old)
    expect(previousRounds(entries, round.id, date)).toEqual([old])
    expect(previousRounds(a.manifest.qna!, old.id, '2027-01-01')).toEqual([old])
    expect(roundId(entries, round.id, '2027-07-18')).toBe('q24@2027-07-18')
  })
})
