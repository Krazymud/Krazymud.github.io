import { describe, expect, it } from 'vitest'
import { wrapPostcardLines } from './postcard'

describe('wrapPostcardLines', () => {
  it('wraps CJK and Latin text within unit budget and respects line limit', () => {
    const lines = wrapPostcardLines('那天我们在海边看完了整场日落，海风很软。', 16, 3)
    expect(lines.length).toBeGreaterThanOrEqual(2)
    expect(lines.length).toBeLessThanOrEqual(3)

    const capped = wrapPostcardLines(
      '第一行很长需要换行展示效果并且继续延展到第二行甚至超过最大行数限制以测试省略号截断逻辑',
      14,
      2,
    )
    expect(capped).toHaveLength(2)
    expect(capped[1].endsWith('…')).toBe(true)
  })

  it('returns empty array for blank input', () => {
    expect(wrapPostcardLines('   \n  ', 20, 3)).toEqual([])
  })
})
