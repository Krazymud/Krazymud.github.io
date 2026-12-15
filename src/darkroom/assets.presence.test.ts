import { existsSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

describe('shiguang self-hosted assets', () => {
  it('ships self-hosted fonts and piano music recordings', () => {
    const root = process.cwd()
    expect(existsSync(path.join(root, 'public/fonts/lxgw-wenkai-regular.woff2'))).toBe(true)
    expect(existsSync(path.join(root, 'public/fonts/source-serif-4-latin-400.woff2'))).toBe(true)
    expect(existsSync(path.join(root, 'public/darkroom/fonts/fraunces-normal.woff2'))).toBe(true)
    expect(existsSync(path.join(root, 'public/darkroom/fonts/jb-mono-normal.woff2'))).toBe(true)
    expect(existsSync(path.join(root, 'public/darkroom/music/satie-gymnopedie-1.mp3'))).toBe(true)
    expect(existsSync(path.join(root, 'public/darkroom/music/chopin-nocturne-op37-1.mp3'))).toBe(true)
    expect(existsSync(path.join(root, 'public/darkroom/music/debussy-clair-de-lune.mp3'))).toBe(true)
  })
})
