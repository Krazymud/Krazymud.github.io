import { describe, expect, it } from 'vitest'
import { isPerfEnabled } from './perf'

describe('perf diagnostics', () => {
  it('turns on only with ?perf in the address', () => {
    expect(isPerfEnabled('?perf')).toBe(true)
    expect(isPerfEnabled('?a=1&perf=1')).toBe(true)
    expect(isPerfEnabled('')).toBe(false)
  })
})
