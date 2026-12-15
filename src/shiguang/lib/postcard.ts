import { formatDisplayDate } from './imagePrep'

export interface PostcardRenderOptions {
  imageUrl: string
  date: string
  caption?: string
  location?: string
  backNote?: string
  theme: 'day' | 'night'
}

function charUnits(ch: string): number {
  const code = ch.codePointAt(0) ?? 0
  if (code > 0x2e7f) return 2
  if (/[A-Z0-9MW]/.test(ch)) return 1.15
  return 1
}

/** CJK-aware line wrapper capped at maxLines with clean ellipsis. */
export function wrapPostcardLines(text: string, maxUnits: number, maxLines: number): string[] {
  const paragraphs = text
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((p) => p.trim())
    .filter(Boolean)

  if (paragraphs.length === 0 || maxLines <= 0) return []

  const lines: string[] = []
  let truncated = false

  for (let pIdx = 0; pIdx < paragraphs.length; pIdx += 1) {
    const para = paragraphs[pIdx]
    let current = ''
    let units = 0

    for (const ch of para) {
      const u = charUnits(ch)
      if (units + u > maxUnits && current.length > 0) {
        if (lines.length + 1 >= maxLines) {
          lines.push(`${current.trimEnd()}…`)
          return lines
        }
        lines.push(current.trimEnd())
        current = ch === ' ' ? '' : ch
        units = ch === ' ' ? 0 : u
      } else {
        current += ch
        units += u
      }
    }

    if (current.trim().length > 0) {
      if (lines.length + 1 >= maxLines && pIdx < paragraphs.length - 1) {
        lines.push(`${current.trimEnd()}…`)
        return lines
      }
      lines.push(current.trimEnd())
      if (lines.length >= maxLines) {
        if (pIdx < paragraphs.length - 1) truncated = true
        break
      }
    }
  }

  if (truncated && lines.length > 0) {
    const last = lines[lines.length - 1]
    if (!last.endsWith('…')) lines[lines.length - 1] = `${last.slice(0, -1)}…`
  }

  return lines.slice(0, maxLines)
}

function loadImageElement(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    if (/^https?:/i.test(url)) img.crossOrigin = 'anonymous'
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('无法载入照片用于印制明信片'))
    img.src = url
  })
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.lineTo(x + w - r, y)
  ctx.quadraticCurveTo(x + w, y, x + w, y + r)
  ctx.lineTo(x + w, y + h - r)
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h)
  ctx.lineTo(x + r, y + h)
  ctx.quadraticCurveTo(x, y + h, x, y + h - r)
  ctx.lineTo(x, y + r)
  ctx.quadraticCurveTo(x, y, x + r, y)
  ctx.closePath()
}

function drawPostmarkStamp(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  dateText: string,
  color: string,
) {
  ctx.save()
  ctx.translate(cx, cy)
  ctx.rotate(-0.14)
  ctx.strokeStyle = color
  ctx.fillStyle = color
  ctx.globalAlpha = 0.72

  ctx.lineWidth = 2.4
  ctx.beginPath()
  ctx.arc(0, 0, 62, 0, Math.PI * 2)
  ctx.stroke()

  ctx.lineWidth = 1.1
  ctx.setLineDash([4, 4])
  ctx.beginPath()
  ctx.arc(0, 0, 50, 0, Math.PI * 2)
  ctx.stroke()
  ctx.setLineDash([])

  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.font = '600 16px "LXGW WenKai", serif'
  ctx.fillText('拾光邮局', 0, -22)
  ctx.font = '600 13px "JB Mono", monospace'
  ctx.fillText(dateText || 'TIMELESS', 0, 2)
  ctx.font = '500 10px "Fraunces", serif'
  ctx.fillText('FOR TWO', 0, 24)
  ctx.restore()
}

export async function renderPhotoPostcardBlob(options: PostcardRenderOptions): Promise<Blob> {
  if (typeof document === 'undefined') {
    throw new Error('当前环境不支持生成明信片')
  }

  const img = await loadImageElement(options.imageUrl)
  const W = 1080
  const H = 1620
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('浏览器暂不支持画布绘制')

  const isNight = options.theme === 'night'
  const palette = isNight
    ? {
        paper: '#161214',
        paperInner: '#1E181B',
        matte: '#261F22',
        ink: '#F4ECE4',
        inkSoft: '#B9ABA0',
        inkFaint: '#7E7068',
        rose: '#E38474',
        gold: '#E2B278',
        line: 'rgba(244, 232, 220, 0.14)',
        shadow: 'rgba(0, 0, 0, 0.45)',
      }
    : {
        paper: '#FAF6F0',
        paperInner: '#FFFDF9',
        matte: '#FFFFFF',
        ink: '#2A211C',
        inkSoft: '#66584E',
        inkFaint: '#9C8D82',
        rose: '#C8685A',
        gold: '#C9975B',
        line: 'rgba(116, 92, 74, 0.18)',
        shadow: 'rgba(88, 60, 42, 0.14)',
      }

  // Background paper
  ctx.fillStyle = palette.paper
  ctx.fillRect(0, 0, W, H)

  // Inner editorial card sheet
  const margin = 48
  ctx.save()
  ctx.shadowColor = palette.shadow
  ctx.shadowBlur = 32
  ctx.shadowOffsetY = 12
  drawRoundedRectPath(ctx, margin, margin, W - margin * 2, H - margin * 2, 34)
  ctx.fillStyle = palette.paperInner
  ctx.fill()
  ctx.restore()

  ctx.strokeStyle = palette.line
  ctx.lineWidth = 2
  drawRoundedRectPath(ctx, margin, margin, W - margin * 2, H - margin * 2, 34)
  ctx.stroke()

  // Fine inner hairline frame
  ctx.strokeStyle = palette.line
  ctx.lineWidth = 1
  drawRoundedRectPath(ctx, margin + 20, margin + 20, W - (margin + 20) * 2, H - (margin + 20) * 2, 22)
  ctx.stroke()

  // Header metadata
  ctx.fillStyle = palette.inkFaint
  ctx.font = '500 20px "Fraunces", serif'
  ctx.textAlign = 'left'
  ctx.fillText('SHIGUANG · FOR TWO', 102, 128)

  ctx.fillStyle = palette.rose
  ctx.textAlign = 'right'
  ctx.font = '500 24px "LXGW WenKai", serif'
  ctx.fillText('拾光留念', W - 102, 128)

  // Photo matte frame
  const frameX = 102
  const frameY = 166
  const frameW = W - 204
  const frameH = 920

  ctx.save()
  ctx.shadowColor = palette.shadow
  ctx.shadowBlur = 24
  ctx.shadowOffsetY = 8
  drawRoundedRectPath(ctx, frameX, frameY, frameW, frameH, 18)
  ctx.fillStyle = palette.matte
  ctx.fill()
  ctx.restore()

  const innerPad = 24
  const imgBoxX = frameX + innerPad
  const imgBoxY = frameY + innerPad
  const imgBoxW = frameW - innerPad * 2
  const imgBoxH = frameH - innerPad * 2

  const iw = img.naturalWidth || img.width || 1200
  const ih = img.naturalHeight || img.height || 900
  const scale = Math.min(imgBoxW / iw, imgBoxH / ih)
  const drawW = iw * scale
  const drawH = ih * scale
  const drawX = imgBoxX + (imgBoxW - drawW) / 2
  const drawY = imgBoxY + (imgBoxH - drawH) / 2

  ctx.save()
  drawRoundedRectPath(ctx, drawX, drawY, drawW, drawH, 10)
  ctx.clip()
  ctx.drawImage(img, drawX, drawY, drawW, drawH)
  ctx.restore()

  // Date & Location line
  const dateDisplay = formatDisplayDate(options.date)
  const metaTextY = frameY + frameH + 74
  ctx.textAlign = 'left'
  ctx.fillStyle = palette.gold
  ctx.font = '600 26px "JB Mono", monospace'
  const metaPrefix = options.location?.trim()
    ? `${options.location.trim()}  ·  ${dateDisplay}`
    : dateDisplay
  ctx.fillText(metaPrefix || 'SHIGUANG ARCHIVE', 104, metaTextY)

  // Divider below metadata
  ctx.strokeStyle = palette.line
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.moveTo(104, metaTextY + 26)
  ctx.lineTo(W - 260, metaTextY + 26)
  ctx.stroke()

  // Circular postmark stamp
  drawPostmarkStamp(ctx, W - 166, frameY + frameH + 86, dateDisplay, palette.rose)

  // Caption & back note
  const captionText = options.caption?.trim() || '这一帧温柔的光影'
  const captionLines = wrapPostcardLines(captionText, 30, 3)
  let textY = metaTextY + 86
  ctx.fillStyle = palette.ink
  ctx.font = '400 38px "LXGW WenKai", "Songti SC", serif'
  for (const line of captionLines) {
    ctx.fillText(line, 104, textY)
    textY += 54
  }

  if (options.backNote?.trim()) {
    const noteLines = wrapPostcardLines(options.backNote.trim(), 38, 3)
    textY += 16
    ctx.fillStyle = palette.inkSoft
    ctx.font = '400 26px "LXGW WenKai", "Songti SC", serif'
    for (const line of noteLines) {
      ctx.fillText(line, 104, textY)
      textY += 38
    }
  }

  // Footer signature with mini sun mark
  const footerY = H - 108
  ctx.fillStyle = palette.rose
  ctx.beginPath()
  ctx.arc(118, footerY - 8, 9, 0, Math.PI * 2)
  ctx.fill()

  ctx.fillStyle = palette.inkFaint
  ctx.textAlign = 'left'
  ctx.font = '400 22px "LXGW WenKai", serif'
  ctx.fillText('拾起每一帧有你的光', 142, footerY)

  ctx.textAlign = 'right'
  ctx.font = '400 20px "JB Mono", monospace'
  ctx.fillText('PRIVATE ARCHIVE', W - 104, footerY)

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('明信片导出失败'))),
      'image/png',
    )
  })
}

export async function downloadPhotoPostcard(options: PostcardRenderOptions): Promise<void> {
  const blob = await renderPhotoPostcardBlob(options)
  const url = URL.createObjectURL(blob)
  try {
    const a = document.createElement('a')
    a.href = url
    a.download = `shiguang-postcard-${options.date || 'memory'}.png`
    document.body.appendChild(a)
    a.click()
    a.remove()
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
}
