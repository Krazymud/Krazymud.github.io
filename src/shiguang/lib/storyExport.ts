import type { StoryPage } from './memories'
import { BOOK_HEIGHT, BOOK_WIDTH, paintBook, type StoryMedia } from './storyRenderer'

export function downloadStory(blob: Blob, name: string) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = name
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(link.href), 30_000)
}

function jpeg(canvas: HTMLCanvasElement) {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('无法生成图片')), 'image/jpeg', .94)
  })
}

function sheet(width: number, height: number) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('此浏览器无法绘制图片')
  return ctx
}

export async function bookImage(pages: StoryPage[], media: StoryMedia, signal: AbortSignal) {
  // Bound both the long edge and total memory on mobile browsers.
  const width = Math.min(720, Math.floor(14_000 / pages.length * BOOK_WIDTH / BOOK_HEIGHT))
  const height = Math.round(width * BOOK_HEIGHT / BOOK_WIDTH)
  const roll = sheet(width, height * pages.length)
  const one = sheet(width, height)
  for (const [i, page] of pages.entries()) {
    signal.throwIfAborted()
    paintBook(one, page, i, pages.length, media)
    roll.drawImage(one.canvas, 0, i * height)
    await new Promise(resolve => window.setTimeout(resolve, 0))
  }
  return jpeg(roll.canvas)
}

// One JPEG XObject per page preserves the rendered Chinese type and layout.
// Only static PDF syntax and numbers enter the document; no private text, source
// paths, hidden fields or scripts are copied into its metadata.
export async function bookPdf(pages: StoryPage[], media: StoryMedia, signal: AbortSignal) {
  const parts: Blob[] = []
  const offsets = [0]
  let length = 0
  function append(...data: (string | Blob | Uint8Array<ArrayBuffer>)[]) {
    const part = new Blob(data)
    parts.push(part)
    length += part.size
  }
  function object(...data: (string | Blob)[]) {
    const id = offsets.length
    offsets.push(length)
    append(id + ' 0 obj\n', ...data, '\nendobj\n')
  }
  append('%PDF-1.4\n%', new Uint8Array([226, 227, 207, 211]), '\n')
  object('<< /Type /Catalog /Pages 2 0 R >>')
  const refs = pages.map((_, i) => (4 + 2 * i) + ' 0 R').join(' ')
  object(`<< /Type /Pages /Count ${pages.length} /Kids [${refs}] >>`)
  const w = BOOK_WIDTH * .6, h = BOOK_HEIGHT * .6
  const commands = `q ${w} 0 0 ${h} 0 0 cm /Photo Do Q\n`
  object(`<< /Length ${commands.length} >>\nstream\n${commands}endstream`)
  const ctx = sheet(BOOK_WIDTH, BOOK_HEIGHT)
  for (const [i, page] of pages.entries()) {
    signal.throwIfAborted()
    paintBook(ctx, page, i, pages.length, media)
    const image = await jpeg(ctx.canvas)
    signal.throwIfAborted()
    const imageId = offsets.length + 1
    object(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Contents 3 0 R /Resources << /XObject << /Photo ${imageId} 0 R >> >> >>`)
    object(`<< /Type /XObject /Subtype /Image /Width ${BOOK_WIDTH} /Height ${BOOK_HEIGHT} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${image.size} >>\nstream\n`, image, '\nendstream')
  }
  const xref = length
  append(`xref\n0 ${offsets.length}\n0000000000 65535 f \n`)
  for (const offset of offsets.slice(1)) append(String(offset).padStart(10, '0') + ' 00000 n \n')
  append(`trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`)
  return new Blob(parts, { type: 'application/pdf' })
}

export function videoType(music = false) {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function' ||
      typeof HTMLCanvasElement.prototype.captureStream !== 'function') return ''
  const mp4 = music ? 'video/mp4;codecs=avc1.42E01F,mp4a.40.2' : 'video/mp4;codecs=avc1.42E01F'
  const webm = music ? 'video/webm;codecs=vp8,opus' : 'video/webm;codecs=vp8'
  return [mp4, webm, 'video/mp4', 'video/webm'].find(mime => MediaRecorder.isTypeSupported(mime)) ?? ''
}

// A small original bell score. Only synthesized sound goes into the recording.
export function createScore() {
  const audio = new AudioContext()
  const output = audio.createMediaStreamDestination()
  const gain = audio.createGain()
  gain.gain.value = .11
  gain.connect(audio.destination)
  gain.connect(output)
  const tones = [50, 57, 62, 66, 69, 66, 62, 57, 47, 54, 59, 62, 66, 62, 59, 54,
    43, 50, 55, 59, 62, 67, 66, 62, 45, 52, 57, 61, 64, 69, 64, 57]
  let tick = 0
  let next = audio.currentTime
  const schedule = () => {
    if (next < audio.currentTime) next = audio.currentTime
    while (next < audio.currentTime + 1) {
      const note = audio.createOscillator()
      const envelope = audio.createGain()
      note.frequency.value = 440 * 2 ** ((tones[tick++ % tones.length] - 69) / 12)
      envelope.gain.setValueAtTime(0, next)
      envelope.gain.linearRampToValueAtTime(.65, next + .04)
      envelope.gain.exponentialRampToValueAtTime(.001, next + 2.2)
      note.connect(envelope).connect(gain)
      note.start(next)
      note.stop(next + 2.3)
      next += .43
    }
  }
  schedule()
  const timer = window.setInterval(schedule, 350)
  return {
    track: output.stream.getAudioTracks()[0],
    close() {
      window.clearInterval(timer)
      output.stream.getTracks().forEach(track => track.stop())
      void audio.close()
    },
  }
}
