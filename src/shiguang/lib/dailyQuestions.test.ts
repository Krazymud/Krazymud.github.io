import { describe, expect, it } from 'vitest'
import { DAILY_QUESTIONS, pickQuestionForDate } from './dailyQuestions'

describe('dailyQuestions', () => {
  it('picks a deterministic question for a calendar date and cycles cleanly with offset', () => {
    const first = pickQuestionForDate('2026-12-15')
    const again = pickQuestionForDate('2026-12-15')
    const next = pickQuestionForDate('2026-12-15', 1)

    expect(first.id).toBe(again.id)
    expect(next.id).not.toBe(first.id)
    expect(DAILY_QUESTIONS.some((q) => q.id === next.id)).toBe(true)
  })
})
