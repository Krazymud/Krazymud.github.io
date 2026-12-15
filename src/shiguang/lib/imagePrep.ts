export interface PreparedPhoto {
  full: Uint8Array
  thumb: Uint8Array
  width: number
  height: number
}

const MONTH_NAMES = ['一月', '二月', '三月', '四月', '五月', '六月', '七月', '八月', '九月', '十月', '十一月', '十二月']

async function decodeImageSource(file: File): Promise<{ source: CanvasImageSource; width: number; height: number; release: () => void }> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bmp = await createImageBitmap(file)
      return {
        source: bmp,
        width: bmp.width,
        height: bmp.height,
        release: () => bmp.close(),
      }
    } catch {
      /* fallback to HTMLImageElement below */
    }
  }

  const url = URL.createObjectURL(file)
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image()
      el.onload = () => resolve(el)
      el.onerror = () => reject(new Error('无法读取这张照片'))
      el.src = url
    })
    return {
      source: img,
      width: img.naturalWidth || img.width || 1200,
      height: img.naturalHeight || img.height || 900,
      release: () => URL.revokeObjectURL(url),
    }
  } catch (err) {
    URL.revokeObjectURL(url)
    throw err
  }
}

async function encodeScaled(
  source: CanvasImageSource,
  sw: number,
  sh: number,
  maxLong: number,
  quality: number,
): Promise<{ bytes: Uint8Array; width: number; height: number }> {
  const ratio = Math.min(1, maxLong / Math.max(1, sw, sh))
  const width = Math.max(1, Math.round(sw * ratio))
  const height = Math.max(1, Math.round(sh * ratio))
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('浏览器暂不支持画布压缩')
  ctx.drawImage(source, 0, 0, width, height)

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('照片编码失败'))),
      'image/jpeg',
      quality,
    )
  })
  return {
    bytes: new Uint8Array(await blob.arrayBuffer()),
    width,
    height,
  }
}

export async function preparePhotoUpload(file: File): Promise<PreparedPhoto> {
  if (file.type && !file.type.startsWith('image/')) {
    throw new Error('请选择图片文件（JPG / PNG / WebP 等）')
  }
  const decoded = await decodeImageSource(file)
  try {
    const full = await encodeScaled(decoded.source, decoded.width, decoded.height, 1800, 0.86)
    const thumb = await encodeScaled(decoded.source, decoded.width, decoded.height, 600, 0.8)
    return {
      full: full.bytes,
      thumb: thumb.bytes,
      width: full.width,
      height: full.height,
    }
  } finally {
    decoded.release()
  }
}

export async function extractDominantColor(url: string): Promise<string | null> {
  if (!url || typeof document === 'undefined') return null
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image()
      if (/^https?:/i.test(url)) el.crossOrigin = 'anonymous'
      el.onload = () => resolve(el)
      el.onerror = () => reject(new Error('load error'))
      el.src = url
    })
    const canvas = document.createElement('canvas')
    canvas.width = 12
    canvas.height = 12
    const ctx = canvas.getContext('2d')
    if (!ctx) return null
    ctx.drawImage(img, 0, 0, 12, 12)
    const data = ctx.getImageData(0, 0, 12, 12).data
    let r = 0
    let g = 0
    let b = 0
    let count = 0
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] < 32) continue
      r += data[i]
      g += data[i + 1]
      b += data[i + 2]
      count++
    }
    if (count === 0) return null
    return `${Math.round(r / count)}, ${Math.round(g / count)}, ${Math.round(b / count)}`
  } catch {
    return null
  }
}

export function formatDisplayDate(iso: string): string {
  const trimmed = iso.trim()
  if (!trimmed) return ''
  return trimmed.replace(/-/g, '.')
}

export function monthKeyAndLabel(iso: string): { key: string; label: string } {
  const m = iso.match(/^(\d{4})-(\d{2})/)
  if (!m) return { key: 'other', label: '未注明日期' }
  const year = m[1]
  const monthIdx = Math.max(1, Math.min(12, Number(m[2]))) - 1
  return {
    key: `${year}-${m[2]}`,
    label: `${year} · ${MONTH_NAMES[monthIdx]}`,
  }
}

export function formatLocalIsoDate(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export function todayLocalIso(): string {
  return formatLocalIsoDate(new Date())
}

function validCalendarYmd(y: number, m: number, d: number): string | null {
  if (!Number.isInteger(y) || !Number.isInteger(m) || !Number.isInteger(d)) return null
  if (y < 1990 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return null
  const dt = new Date(y, m - 1, d)
  if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) return null
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
}

export function parseExifDateToIso(raw: unknown): string | null {
  if (raw instanceof Date) {
    if (Number.isNaN(raw.getTime())) return null
    return validCalendarYmd(raw.getFullYear(), raw.getMonth() + 1, raw.getDate())
  }
  if (typeof raw === 'string') {
    const match = raw.trim().match(/^(\d{4})[:/-](\d{2})[:/-](\d{2})/)
    if (!match) return null
    return validCalendarYmd(Number(match[1]), Number(match[2]), Number(match[3]))
  }
  return null
}

export function parseFilenameDateToIso(name: string): string | null {
  const sepMatch = name.match(/(?:^|[^\d])((?:19|20)\d{2})[-_.](\d{2})[-_.](\d{2})(?:$|[^\d])/)
  if (sepMatch) {
    const parsed = validCalendarYmd(Number(sepMatch[1]), Number(sepMatch[2]), Number(sepMatch[3]))
    if (parsed) return parsed
  }
  const compactMatch = name.match(/(?:^|[^\d])((?:19|20)\d{2})(\d{2})(\d{2})(?:$|[^\d])/)
  if (compactMatch) {
    const parsed = validCalendarYmd(Number(compactMatch[1]), Number(compactMatch[2]), Number(compactMatch[3]))
    if (parsed) return parsed
  }
  return null
}

export type DetectedDateSource = 'exif' | 'filename' | 'file' | 'today'
export type DetectedLocationSource = 'gps' | 'none'

export interface DetectedPhotoDate {
  date: string
  source: DetectedDateSource
}

export interface DetectedPhotoMeta {
  date: string
  dateSource: DetectedDateSource
  location: string
  locationSource: DetectedLocationSource
}

type ExifrLike = {
  parse?: (data: File, options?: { pick?: string[] }) => Promise<Record<string, unknown> | undefined>
  gps?: (data: File) => Promise<{ latitude?: number; longitude?: number } | undefined>
  default?: {
    parse?: (data: File, options?: { pick?: string[] }) => Promise<Record<string, unknown> | undefined>
    gps?: (data: File) => Promise<{ latitude?: number; longitude?: number } | undefined>
  }
}

async function loadExifr(): Promise<{
  parse?: (data: File, options?: { pick?: string[] }) => Promise<Record<string, unknown> | undefined>
  gps?: (data: File) => Promise<{ latitude?: number; longitude?: number } | undefined>
}> {
  const mod = (await import('exifr')) as ExifrLike
  return {
    parse: mod.parse ?? mod.default?.parse,
    gps: mod.gps ?? mod.default?.gps,
  }
}

function resolveFallbackDate(
  exifTags: Record<string, unknown> | undefined,
  file: File,
): DetectedPhotoDate {
  const exifDate =
    parseExifDateToIso(exifTags?.DateTimeOriginal) ??
    parseExifDateToIso(exifTags?.CreateDate) ??
    parseExifDateToIso(exifTags?.ModifyDate)
  if (exifDate) return { date: exifDate, source: 'exif' }

  const fromName = parseFilenameDateToIso(file.name)
  if (fromName) return { date: fromName, source: 'filename' }

  if (typeof file.lastModified === 'number' && Number.isFinite(file.lastModified) && file.lastModified > 0) {
    const dt = new Date(file.lastModified)
    const y = dt.getFullYear()
    if (!Number.isNaN(dt.getTime()) && y >= 1990 && y <= 2100) {
      return { date: formatLocalIsoDate(dt), source: 'file' }
    }
  }

  return { date: todayLocalIso(), source: 'today' }
}

export async function detectPhotoDate(file: File): Promise<DetectedPhotoDate> {
  let tags: Record<string, unknown> | undefined
  try {
    const { parse } = await loadExifr()
    if (typeof parse === 'function') {
      tags = await parse(file, {
        pick: ['DateTimeOriginal', 'CreateDate', 'ModifyDate'],
      }).catch(() => undefined)
    }
  } catch {
    /* ignore EXIF failure */
  }
  return resolveFallbackDate(tags, file)
}

export async function detectPhotoMeta(file: File): Promise<DetectedPhotoMeta> {
  let tags: Record<string, unknown> | undefined
  let coords: { latitude?: number; longitude?: number } | undefined
  try {
    const { parse, gps } = await loadExifr()
    const [parsedTags, parsedGps] = await Promise.all([
      typeof parse === 'function'
        ? parse(file, { pick: ['DateTimeOriginal', 'CreateDate', 'ModifyDate'] }).catch(() => undefined)
        : Promise.resolve(undefined),
      typeof gps === 'function' ? gps(file).catch(() => undefined) : Promise.resolve(undefined),
    ])
    tags = parsedTags
    coords = parsedGps
  } catch {
    /* ignore EXIF failure */
  }

  const { date, source: dateSource } = resolveFallbackDate(tags, file)

  let location = ''
  let locationSource: DetectedLocationSource = 'none'
  if (
    coords &&
    typeof coords.latitude === 'number' &&
    typeof coords.longitude === 'number'
  ) {
    const { lookupCityByCoords } = await import('./cityLookup')
    const city = lookupCityByCoords(coords.latitude, coords.longitude)
    if (city) {
      location = city
      locationSource = 'gps'
    }
  }

  return { date, dateSource, location, locationSource }
}
