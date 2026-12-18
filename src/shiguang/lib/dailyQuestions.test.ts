import { describe, expect, it } from 'vitest'
import { DAILY_QUESTIONS, pickQuestionForDate } from './dailyQuestions'

describe('dailyQuestions', () => {
  it('keeps the original ids and gives each day a different prompt, including leap years', () => {
    expect(DAILY_QUESTIONS).toHaveLength(365)
    expect(DAILY_QUESTIONS.find(q => q.id === 'q24')?.prompt).toContain('退休')
    for (const [year, length] of [[2027, 365], [2028, 366]]) {
      const questions = Array.from({ length }, (_, day) =>
        pickQuestionForDate(new Date(Date.UTC(year, 0, day + 1)).toISOString().slice(0, 10)))
      expect(new Set(questions.map(q => q.id)).size).toBe(length)
      expect(new Set(questions.map(q => q.prompt)).size).toBe(length)
    }
    expect(pickQuestionForDate('2028-12-18')).toEqual(pickQuestionForDate('2027-12-18'))
  })

  it('picks a deterministic question for a calendar date and cycles cleanly with offset', () => {
    const first = pickQuestionForDate('2026-12-15')
    const again = pickQuestionForDate('2026-12-15')
    const next = pickQuestionForDate('2026-12-15', 1)

    expect(first.id).toBe(again.id)
    expect(next.id).not.toBe(first.id)
    expect(DAILY_QUESTIONS.some((q) => q.id === next.id)).toBe(true)
  })
})
