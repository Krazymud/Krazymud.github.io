import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import { promisify } from 'node:util'
import sharp from 'sharp'
import { normalizePath, type Plugin } from 'vite'

const run = promisify(execFile)
const ffmpegStatic = createRequire(import.meta.url)('ffmpeg-static') as string | null
const music = ['brook', 'lanterns', 'plum']
const ambient = ['water', 'grove', 'shore', 'rain']

// Keep the source art, music and frame-accurate voice/effects reels untouched.
// Resolve the lighter files before Vite hashes them, including CSS URLs.
export function tableMedia(): Plugin {
  return {
    name: 'table-media',
    apply: 'build',
    async config() {
      const root = resolve('mahjong')
      const out = resolve('node_modules/.cache/mahjong-media')
      const alias: { find: string; replacement: string }[] = []
      function use(path: string) {
        const replacement = normalizePath(join(out, path))
        for (const prefix of ['./', '../']) alias.push({ find: prefix + path, replacement })
      }

      for (const folder of ['art', 'art/venues']) {
        for (const name of await readdir(join(root, folder))) {
          if (!name.endsWith('.webp') || name === 'brush-calls.webp' || name === 'room-previews.webp') continue
          const path = folder + '/' + name
          const input = await readFile(join(root, path))
          const width = name === 'cats.webp' ? 384 : name === 'sign-gold.webp' ? 896 :
            name.endsWith('-host.webp') ? 1440 : undefined
          const image = sharp(input)
          if (width) image.resize({ width, withoutEnlargement: true })
          const quality = name.startsWith('faces-') || name === 'cats.webp' ? 84 : 79
          const data = await image.webp({ quality, alphaQuality: 85, effort: 5 }).toBuffer()
          if (data.length >= input.length) continue
          await mkdir(dirname(join(out, path)), { recursive: true })
          await writeFile(join(out, path), data)
          use(path)
        }
      }

      // npm ci --ignore-scripts can leave ffmpeg-static without its binary.
      const ffmpeg = ffmpegStatic && existsSync(ffmpegStatic) ? ffmpegStatic : 'ffmpeg'
      await mkdir(join(out, 'sounds'), { recursive: true })
      try {
        for (const name of [...music, ...ambient]) {
          const path = 'sounds/' + name + '.mp3'
          // A seekable output lets the encoder write gapless loop metadata.
          await run(ffmpeg, [
            '-nostdin', '-y', '-v', 'error', '-i', join(root, path), '-map', '0:a:0', '-map_metadata', '-1',
            '-codec:a', 'libmp3lame', '-b:a', music.includes(name) ? '112k' : '96k', join(out, path),
          ], { windowsHide: true })
          use(path)
        }
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
        this.warn('FFmpeg unavailable. Keeping the original table music and ambience.')
      }
      return { resolve: { alias } }
    },
  }
}
