import { sniffImageMime } from './blobUrlCache'
import type { Memory, StoryPage } from './memories'

type Context = CanvasRenderingContext2D
type Reader = (name: string) => Promise<Uint8Array<ArrayBuffer>>
export interface StoryMedia {
  images: Map<string, HTMLImageElement>
  letters: Map<string, string>
  missing: Set<string>
}

async function decode(bytes: Uint8Array<ArrayBuffer>) {
  const url = URL.createObjectURL(new Blob([bytes], { type: sniffImageMime(bytes) }))
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    return img
  } finally {
    URL.revokeObjectURL(url)
  }
}

// This short-lived cache is private to the open edition. No public URLs, remote
// renderers or file names are passed to a sharing service.
export async function loadStoryMedia(items: Memory[], read: Reader, signal: AbortSignal, previous?: StoryMedia): Promise<StoryMedia> {
  const images = new Map<string, HTMLImageElement>()
  const letters = new Map<string, string>()
  const missing = new Set<string>()
  const work = new Map<string, () => Promise<void>>()
  for (const item of items) {
    const note = item.noteBlob
    if (note && previous?.letters.has(note)) letters.set(note, previous.letters.get(note)!)
    else if (note) work.set(note, async () => {
      const body = new TextDecoder().decode(await read(note))
      letters.set(note, body.replace(/[*_~`]+/g, '').trim())
    })
    for (const p of item.pictures) {
      const cached = previous?.images.get(p.thumb)
      if (cached) {
        images.set(p.thumb, cached)
        continue
      }
      work.set(p.thumb, async () => {
        try {
          images.set(p.thumb, await decode(await read(p.thumb)))
        } catch {
          if (!signal.aborted) images.set(p.thumb, await decode(await read(p.full)))
        }
      })
    }
  }
  const queue = [...work]
  async function worker() {
    while (!signal.aborted) {
      const task = queue.shift()
      if (!task) return
      try { await task[1]() } catch { missing.add(task[0]) }
    }
  }
  await Promise.all([worker(), worker(), worker()])
  return { images, letters, missing }
}

const serif = '"LXGW WenKai", "Kaiti SC", "KaiTi", "Songti SC", serif'
const ink = '#46312b'
const gold = '#966749'
const rose = '#a34938'

function line(ctx: Context, x: number, y: number, x2: number, y2: number, color: string) {
  ctx.beginPath()
  ctx.moveTo(x, y)
  ctx.lineTo(x2, y2)
  ctx.strokeStyle = color
  ctx.lineWidth = 1.5
  ctx.stroke()
}

function star(ctx: Context, x: number, y: number, r: number) {
  ctx.beginPath()
  for (let i = 0; i < 8; i++) {
    const a = Math.PI * i / 4
    const d = i % 2 ? r * .26 : r
    ctx.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d)
  }
  ctx.closePath()
  ctx.fill()
}

function label(ctx: Context, text: string, x: number, y: number, size: number, color: string, width: number, font = serif) {
  ctx.fillStyle = color
  ctx.font = size + 'px ' + font
  ctx.fillText(text, x, y, width)
}

function paragraph(ctx: Context, text: string, x: number, y: number, width: number, size: number, max: number, color: string) {
  ctx.font = size + 'px ' + serif
  ctx.fillStyle = color
  const lines: string[] = []
  let row = ''
  for (const ch of text) {
    if (ch === '\n' || ctx.measureText(row + ch).width > width) {
      lines.push(row)
      row = ''
    }
    if (ch !== '\n') row += ch
    if (lines.length >= max) break
  }
  if (row) lines.push(row)
  lines.slice(0, max).forEach((s, i) => {
    const clipped = lines.length > max && i === max - 1
    ctx.fillText(clipped ? Array.from(s).slice(0, -1).join('') + '…' : s, x, y + i * size * 1.58, width)
  })
}

function paper(ctx: Context, w: number, h: number, dark = false) {
  const gradient = ctx.createLinearGradient(0, 0, w, h)
  gradient.addColorStop(0, dark ? '#182e3b' : '#fffaf0')
  gradient.addColorStop(.65, dark ? '#584554' : '#f7ead8')
  gradient.addColorStop(1, dark ? '#9b6855' : '#ecd0b9')
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, w, h)
}

function hills(ctx: Context, w: number, h: number, night = false) {
  ctx.save()
  ctx.scale(w / 900, h / 550)
  const sky = ctx.createLinearGradient(0, 0, 0, 550)
  sky.addColorStop(0, night ? '#242b48' : '#748499')
  sky.addColorStop(1, night ? '#be846c' : '#ffd396')
  ctx.fillStyle = sky
  ctx.fillRect(0, 0, 900, 550)
  ctx.fillStyle = '#fff0bc'
  ctx.beginPath()
  ctx.arc(635, 240, 72, 0, Math.PI * 2)
  ctx.fill()
  for (const [x, y, r] of [[220, 112, 12], [173, 240, 6], [288, 158, 5], [755, 132, 11], [516, 89, 8]]) star(ctx, x, y, r)
  for (const [i, color] of ['#996d70', '#675467', '#333b51'].entries()) {
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.moveTo(0, 550)
    for (let x = 0; x <= 910; x += 10) ctx.lineTo(x, 327 + i * 65 + 46 * Math.sin(x / 148 + i * 2.1) + 17 * Math.sin(x / 56 + i))
    ctx.lineTo(910, 550)
    ctx.fill()
  }
  ctx.restore()
}

function crop(ctx: Context, image: HTMLImageElement, x: number, y: number, w: number, h: number, zoom = 1) {
  const scale = Math.max(w / image.naturalWidth, h / image.naturalHeight) * zoom
  const sw = w / scale, sh = h / scale
  ctx.drawImage(image, (image.naturalWidth - sw) / 2, (image.naturalHeight - sh) / 2, sw, sh, x, y, w, h)
}

function body(page: StoryPage, media: StoryMedia) {
  return page.noteBlob ? media.letters.get(page.noteBlob) ?? '信件读取失败' : page.text
}

function pictures(page: StoryPage, media: StoryMedia) {
  return page.pictures.map(p => media.images.get(p.thumb)).filter((img): img is HTMLImageElement => Boolean(img))
}

export const BOOK_WIDTH = 900
export const BOOK_HEIGHT = 1170

export function paintBook(ctx: Context, page: StoryPage, index: number, total: number, media: StoryMedia) {
  ctx.save()
  ctx.scale(ctx.canvas.width / BOOK_WIDTH, ctx.canvas.height / BOOK_HEIGHT)
  paper(ctx, BOOK_WIDTH, BOOK_HEIGHT)
  const cover = page.kind === '封面'
  const photos = pictures(page, media)
  ctx.strokeStyle = '#bc9677'
  ctx.lineWidth = 1.5
  ctx.strokeRect(27, 27, 846, 1116)
  label(ctx, '拾 光    /    F O R   T W O', 70, 92, 24, rose, 440)
  ctx.textAlign = 'right'
  label(ctx, cover ? page.date.length === 4 ? '年 度 纪 念 刊' : '月 度 纪 念 刊' : page.kind, 830, 92, 24, gold, 300)
  ctx.textAlign = 'left'
  line(ctx, 70, 120, 830, 120, '#d8bda3')
  const subtitle = body(page, media)
  if (cover || photos.length || page.kind === '封底') {
    const h = cover ? 650 : 494
    ctx.save()
    ctx.translate(70, 168)
    if (!photos.length) {
      ctx.beginPath()
      ctx.rect(0, 0, 760, h)
      ctx.clip()
      hills(ctx, 760, h, !cover)
    } else {
      const w = photos.length === 1 ? 760 : 373
      photos.forEach((photo, i) => crop(ctx, photo, (w + 14) * i, 0, w, h))
    }
    ctx.restore()
    if (cover) {
      label(ctx, page.title, 70, 943, 78, ink, 760)
      label(ctx, page.text, 72, 1018, 32, gold, 750)
    } else {
      paragraph(ctx, page.title, 72, 746, 750, 45, 2, ink)
      paragraph(ctx, subtitle, 72, 884, 750, 32, 4, gold)
    }
  } else {
    ctx.fillStyle = rose
    star(ctx, 96, 212, 20)
    paragraph(ctx, page.title, 74, 316, 750, 49, 3, ink)
    const split = page.kind === '问答' ? subtitle.indexOf('\n他 · ') : -1
    if (split !== -1) {
      paragraph(ctx, subtitle.slice(0, split), 74, 573, 750, 33, 4, rose)
      line(ctx, 74, 778, 822, 778, '#d8bda3')
      paragraph(ctx, subtitle.slice(split + 1), 74, 846, 750, 33, 4, '#40665d')
    } else paragraph(ctx, subtitle, 74, 555, 750, 32, 10, '#624c40')
  }
  line(ctx, 70, 1060, 830, 1060, '#d8bda3')
  label(ctx, page.date.replaceAll('-', '  /  '), 72, 1112, 23, gold, 460)
  ctx.textAlign = 'right'
  label(ctx, String(index + 1).padStart(2, '0') + '   —   ' + String(total).padStart(2, '0'), 829, 1112, 23, gold, 180)
  ctx.restore()
}

export function paintFilm(ctx: Context, page: StoryPage, media: StoryMedia, t: number, reduced: boolean) {
  const w = ctx.canvas.width, h = ctx.canvas.height
  const photos = pictures(page, media)
  const special = page.kind === '封面' || page.kind === '封底'
  const ease = t * t * (3 - 2 * t)
  const zoom = reduced ? 1 : 1 + ease * .075
  paper(ctx, w, h, true)
  if (!photos.length) hills(ctx, w, h, true)
  else {
    const frame = photos.length === 2 ? w / 2 - 3 : w
    photos.forEach((pic, i) => crop(ctx, pic, i * (frame + 6), 0, frame, h, zoom))
  }
  const mask = ctx.createLinearGradient(0, 0, 0, h)
  mask.addColorStop(0, 'rgba(19,16,24,.42)')
  mask.addColorStop(.32, special || !photos.length ? 'rgba(20,15,24,.42)' : 'rgba(20,15,24,.04)')
  mask.addColorStop(1, 'rgba(19,14,19,.82)')
  ctx.fillStyle = mask
  ctx.fillRect(0, 0, w, h)
  ctx.save()
  ctx.scale(w / 1280, h / 720)
  ctx.textAlign = 'center'
  ctx.fillStyle = '#f3cca1'
  star(ctx, 640, 90, 14)
  label(ctx, special ? '拾 光     /     F O R   T W O' : page.kind + '    ·    ' + page.date.replaceAll('-', '.'), 640, 150, 25, '#ffe4ba', 1040)
  const offset = reduced ? 0 : (1 - ease) * 13
  const titleY = (special || !photos.length ? 323 : 458) + offset
  paragraph(ctx, page.title, 640, titleY, 1100, special ? 72 : 50, 2, '#fff8ea')
  const subtitle = body(page, media)
  const split = page.kind === '问答' ? subtitle.indexOf('\n他 · ') : -1
  if (split !== -1) {
    paragraph(ctx, subtitle.slice(0, split), 640, 473, 1090, 32, 1, '#ffebcf')
    paragraph(ctx, subtitle.slice(split + 1), 640, 538, 1090, 32, 1, '#ffebcf')
  } else paragraph(ctx, subtitle, 640, titleY + 139, 1100, 32, photos.length && !special ? 2 : 4, '#ffebcf')
  ctx.restore()
  if (!reduced) {
    const opacity = 1 - Math.min(1, t * 8, (1 - t) * 8)
    if (opacity > 0) {
      ctx.fillStyle = `rgba(26,20,24,${opacity})`
      ctx.fillRect(0, 0, w, h)
    }
  }
}
