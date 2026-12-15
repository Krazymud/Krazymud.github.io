import { existsSync, readFileSync } from 'node:fs'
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

  it('ships valid PWA webmanifest and PNG app icons', () => {
    const root = process.cwd()
    const manifestPath = path.join(root, 'public/manifest.webmanifest')
    expect(existsSync(manifestPath)).toBe(true)
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as {
      display: string
      short_name: string
      icons: { src: string }[]
    }
    expect(manifest.display).toBe('standalone')
    expect(manifest.short_name).toBe('拾光')
    expect(existsSync(path.join(root, 'public/icons/apple-touch-icon.png'))).toBe(true)
    expect(existsSync(path.join(root, 'public/icons/icon-192.png'))).toBe(true)
    expect(existsSync(path.join(root, 'public/icons/icon-512.png'))).toBe(true)
    expect(existsSync(path.join(root, 'public/icons/icon-maskable-512.png'))).toBe(true)
  })
})
