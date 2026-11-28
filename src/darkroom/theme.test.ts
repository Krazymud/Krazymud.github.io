import { describe, expect, it } from 'vitest'
import { DR_COLORS } from './theme'

describe('DR_COLORS', () => {
  it('matches unified darkroom palette tokens', () => {
    expect(DR_COLORS.cream).toBe('#F2E6D4')
    expect(DR_COLORS.ink).toBe('#070504')
    expect(DR_COLORS.accent).toBe('#D94E3B')
    expect(DR_COLORS.bg).toBe('#120D0A')
    expect(DR_COLORS.amber).toBe('#E5A96D')
    expect(DR_COLORS.paper).toBe('#F4ECDF')
    expect(DR_COLORS.woodTint).toBe('#6e4a38')
  })
})
