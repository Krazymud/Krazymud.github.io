import { describe, expect, it } from 'vitest'
import { detectFestival } from './festival'

describe('detectFestival', () => {
  it('recognizes key romantic and seasonal dates', () => {
    expect(detectFestival('2026-01-01')?.id).toBe('new-year')
    expect(detectFestival('2026-02-14')?.id).toBe('valentine')
    expect(detectFestival('2026-05-20')?.id).toBe('520')
    expect(detectFestival('2026-12-25')?.id).toBe('christmas')
  })

  it('returns null for ordinary or malformed dates', () => {
    expect(detectFestival('2026-08-03')).toBeNull()
    expect(detectFestival('invalid')).toBeNull()
  })
})
