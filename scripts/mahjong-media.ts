import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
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

// Choose sizes by use, retaining exact cell boundaries for sprite strips.
// Only override a source if the encoded file is smaller.
export function imageBudget(folder:string,name:string) {
  if (name==='room-previews.webp' || name==='brush-calls.webp') return null
  if (folder==='art/cast'){
    if(name==='keeper.webp')return {width:1296,quality:84}
    if(name==='counter.webp')return {width:1152,quality:82}
    return {width:640,quality:84}
  }
  if (folder==='art/rooms'){
    if(name==='gifts.webp'||name==='stickers.webp')return {width:528,quality:86}
    return {width:1024,quality:78}
  }
  if (folder==='art/spirits')return name.endsWith('-sky.webp')?
    {width:1086,quality:81}:{width:896,quality:85}
  if (folder==='art/venues' || name.endsWith('-host.webp'))return {width:1280,quality:79}
  if (name.startsWith('faces-'))return {width:672,quality:84}
  if (name.startsWith('felt-'))return {width:1200,quality:81}
  switch(name){
    case 'cats.webp':return {width:384,quality:84}
    case 'sign-gold.webp':return {width:896,quality:81}
    case 'tea-inlay.webp':return {width:832,quality:80}
    case 'tea-garden.webp':return {width:1024,quality:82}
    case 'victory-silk.webp':return {width:1056,quality:81}
    default:return {width:1360,quality:78}
  }
}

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
      function use(path: string, target=join(out,path)) {
        const replacement = normalizePath(target)
        for (const prefix of ['./', '../']) alias.push({ find: prefix + path, replacement })
      }

      for (const folder of ['art','art/venues','art/cast','art/rooms','art/spirits']) {
        for (const name of await readdir(join(root, folder))) {
          if(!name.endsWith('.webp'))continue
          const spec=imageBudget(folder,name)
          if(!spec)continue
          const path=folder+'/'+name
          const input=await readFile(join(root,path))
          const options={quality:spec.quality,alphaQuality:82,effort:5}
          const id=createHash('sha256').update(input)
            .update(JSON.stringify([spec.width,options,sharp.versions.sharp])).digest('hex').slice(0,20)
          const target=join(out,id,name)
          if(!existsSync(target)){
            const data=await sharp(input).resize({width:spec.width,withoutEnlargement:true})
              .webp(options).toBuffer()
            await mkdir(dirname(target),{recursive:true})
            await writeFile(target,data.length<input.length?data:input)
          }
          use(path,target)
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
