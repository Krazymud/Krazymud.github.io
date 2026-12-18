import { useEffect, useRef, useState } from 'react'
import type { StoryPage } from '../lib/memories'
import { paintFilm, type StoryMedia } from '../lib/storyRenderer'
import { createScore, downloadStory, videoType } from '../lib/storyExport'

interface Props {
  pages: StoryPage[]
  media: StoryMedia
  onRecording: (active: boolean) => void
}

function timer(seconds: number) {
  return Math.floor(seconds / 60) + ':' + String(Math.floor(seconds % 60)).padStart(2, '0')
}

export function PrivateFilm({ pages, media, onRecording }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const [seconds, setSeconds] = useState(4)
  const [position, setPosition] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [recording, setRecording] = useState(false)
  const [music, setMusic] = useState(false)
  const [error, setError] = useState('')
  const stop = useRef<(() => void) | null>(null)
  const total = seconds * pages.length
  const mode = videoType(music)
  const frame = Math.min(pages.length - 1, Math.floor(position / seconds))
  const ghost = 'sg-btn-ghost cursor-pointer rounded-full px-4 py-2 text-xs'
  const primary = 'sg-btn-primary cursor-pointer rounded-full px-5 py-2.5 text-sm'

  useEffect(() => {
    if (playing) return
    const ctx = canvas.current?.getContext('2d')
    if (ctx) paintFilm(ctx, pages[frame], media, .5, true)
  }, [pages, media, frame, playing])

  useEffect(() => {
    const pauseWhenHidden = () => {
      if (document.visibilityState === 'hidden') stop.current?.()
    }
    document.addEventListener('visibilitychange', pauseWhenHidden)
    return () => {
      document.removeEventListener('visibilitychange', pauseWhenHidden)
      stop.current?.()
    }
  }, [])

  function start(save: boolean) {
    stop.current?.()
    const screen = canvas.current!
    const ctx = screen.getContext('2d')
    if (!ctx) return
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    const from = save || position >= total ? 0 : position
    let raf = 0
    let recorder: MediaRecorder | undefined
    let stream: MediaStream | undefined
    let score: ReturnType<typeof createScore> | undefined
    const parts: Blob[] = []
    let disposed = false
    const release = () => {
      cancelAnimationFrame(raf)
      stream?.getTracks().forEach(track => track.stop())
      score?.close()
      setPlaying(false)
      setRecording(false)
      onRecording(false)
      stop.current = null
    }
    const cancel = () => {
      if (disposed) return
      disposed = true
      if (recorder?.state === 'recording') recorder.stop()
      release()
    }
    stop.current = cancel
    setError('')
    try {
      if (music) score = createScore()
      if (save) {
        stream = screen.captureStream(24)
        if (score) stream.addTrack(score.track)
        recorder = new MediaRecorder(stream, { mimeType: mode, videoBitsPerSecond: 3_000_000 })
        recorder.ondataavailable = e => { if (!disposed && e.data.size) parts.push(e.data) }
        recorder.onerror = () => { cancel(); setError('录制中断，请关闭配乐重试或换用其他浏览器。') }
        recorder.onstop = () => {
          if (disposed) return
          if (parts.length) {
            const ext = mode.includes('mp4') ? 'mp4' : 'webm'
            downloadStory(new Blob(parts, { type: mode }), '拾光-' + pages[0].date + '-私人影片.' + ext)
          } else setError('未能录制画面，请换用其他浏览器。')
          release()
        }
        paintFilm(ctx, pages[0], media, .25, true)
        recorder.start()
        setRecording(true)
        onRecording(true)
      }
      setPlaying(true)
      setPosition(from)
      const started = performance.now()
      let lastPaint = 0
      let lastProgress = 0
      const draw = (now: number) => {
        if (disposed) return
        // A callback can use the frame's timestamp from just before the click.
        const time = Math.min(total, from + Math.max(0, now - started) / 1000)
        if (now - lastPaint >= 1000 / 30 || time === total) {
          const index = Math.min(pages.length - 1, Math.floor(time / seconds))
          paintFilm(ctx, pages[index], media, time / seconds - index, reduced)
          lastPaint = now
        }
        if (now - lastProgress >= 100 || time === total) {
          setPosition(time)
          lastProgress = now
        }
        if (time < total) raf = requestAnimationFrame(draw)
        else if (recorder?.state === 'recording') recorder.stop()
        else release()
      }
      raf = requestAnimationFrame(draw)
    } catch {
      cancel()
      setError('这个浏览器暂时无法启用录制或配乐，请尝试静音播放。')
    }
  }

  return (
    <div data-testid="private-film" className="min-w-0">
      <div ref={panel} className="relative overflow-hidden rounded-2xl bg-[#1a1418] shadow-lg">
        <canvas ref={canvas} width="1280" height="720" className="block h-full w-full object-contain"
          aria-label={'影片画面 · ' + pages[frame].title} />
        <button type="button" className="absolute inset-0 cursor-pointer" disabled={recording}
          aria-label={playing ? '暂停画面' : '播放画面'} onClick={() => playing ? stop.current?.() : start(false)} />
        {document.fullscreenEnabled && (
          <button className="absolute right-3 top-3 cursor-pointer rounded-full bg-black/50 px-3 py-1.5 text-xs text-white"
            onClick={() => void (document.fullscreenElement ? document.exitFullscreen() : panel.current?.requestFullscreen())?.catch(() => setError('此设备暂时无法全屏。'))}>
            全屏
          </button>
        )}
      </div>
      <div className="mt-4 flex items-center gap-3 font-mono text-xs text-[var(--sg-ink-soft)]">
        <span>{timer(position)}</span>
        <input className="min-w-0 flex-1 accent-[var(--sg-rose)]" type="range" aria-label="影片进度" min="0"
          max={total} step=".1" value={position} disabled={recording}
          onChange={e => { stop.current?.(); setPosition(Number(e.target.value)) }} />
        <span>{timer(total)}</span>
      </div>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm">
        <button type="button" className={primary} onClick={() => playing ? stop.current?.() : start(false)}>
          {recording ? '取消录制' : playing ? '暂停' : position >= total ? '重新放映' : position > 0 ? '继续放映' : '开始放映'}
        </button>
        <label className="flex items-center gap-1.5 text-xs">
          <input type="checkbox" checked={music} disabled={playing} onChange={e => setMusic(e.target.checked)} />铃音配乐
        </label>
        <select aria-label="每幕时长" disabled={playing} value={seconds} className="sg-input rounded-full px-2 py-1.5 text-xs"
          onChange={e => { setSeconds(Number(e.target.value)); setPosition(0) }}>
          {[2, 4, 6].map(n => <option key={n} value={n}>每幕 {n} 秒</option>)}
        </select>
        {mode && <button type="button" className={ghost} disabled={playing || media.missing.size > 0}
          onClick={() => start(true)}>导出影片</button>}
      </div>
      <p role="status" className="mt-4 text-xs leading-relaxed text-[var(--sg-ink-soft)]">
        {error || (recording ? '正在本机录制，请保持此页可见。切到后台或离开将取消导出。'
          : mode ? `导出会从头实时录制为 ${mode.includes('mp4') ? 'MP4' : 'WebM'}，默认静音。文件保存到本机后不再加密。`
          : '当前浏览器支持播放，暂不支持视频录制。')}
      </p>
    </div>
  )
}
