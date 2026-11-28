import { existsSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

describe('darkroom public assets', () => {
  it('ships self-hosted darkroom and reel-shell fonts', () => {
    const fontsDir = path.join(process.cwd(), 'public/darkroom/fonts')
    expect(existsSync(path.join(fontsDir, 'fraunces-normal.woff2'))).toBe(true)
    expect(existsSync(path.join(process.cwd(), 'public/reel-shell/font/MaShanZheng-Regular.woff2'))).toBe(true)
  })
})
