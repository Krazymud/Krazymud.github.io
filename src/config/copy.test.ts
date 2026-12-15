import { describe, expect, it } from 'vitest'
import { copy } from './copy'

describe('copy', () => {
  it('exposes 拾光 naming without legacy brand chrome', () => {
    expect(copy.siteName).toBe('拾光')
    expect(copy.nav).toEqual({ home: '拾光', unlock: '启封', lock: '锁上' })
    expect(JSON.stringify(copy)).not.toMatch(/青庐|日课|锦匣|案头/)
  })

  it('exposes key greeting and validation strings', () => {
    expect(copy.darkroom.tagline).toBe('拾起每一帧有你的光')
    expect(copy.darkroom.unseal).toBe('进入')
    expect(copy.darkroom.badTitle).toBe('请先写个标题')
  })
})
