import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useDarkroomVault } from '../../darkroom/VaultBridge'
import type { PhotoEntry } from '../../vault/types'
import { extForMime, getOrCreateBlobUrl, peekBlobUrl } from '../lib/blobUrlCache'
import { extractDominantColor, formatDisplayDate } from '../lib/imagePrep'
import { usePet } from '../pet/PetContext'

interface PhotoLightboxProps {
  photos: PhotoEntry[]
  index: number
  thumbUrls: Record<string, string>
  onStep: (nextIndex: number) => void
  onClose: () => void
}

export function PhotoLightbox({ photos, index, thumbUrls, onStep, onClose }: PhotoLightboxProps) {
  const { readBlob, deletePhoto, canEdit } = useDarkroomVault()
  const { setLightboxOpen } = usePet()
  const photo = photos[index]

  const [fullEntries, setFullEntries] = useState<Record<string, { url: string; mime: string }>>(() => {
    const initial: Record<string, { url: string; mime: string }> = {}
    if (photo) {
      const cached = peekBlobUrl(photo.full)
      if (cached) initial[photo.full] = cached
    }
    return initial
  })
  const [failedFull, setFailedFull] = useState<Record<string, boolean>>({})
  const [retryTick, setRetryTick] = useState(0)
  const [auraRgb, setAuraRgb] = useState<string | null>(null)
  const [armedDelete, setArmedDelete] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  const mountedRef = useRef(true)
  const touchStartRef = useRef<{ x: number; y: number } | null>(null)
  const armTimerRef = useRef<number | null>(null)

  useEffect(() => {
    mountedRef.current = true
    setLightboxOpen(true)
    return () => {
      mountedRef.current = false
      setLightboxOpen(false)
      if (armTimerRef.current !== null) window.clearTimeout(armTimerRef.current)
    }
  }, [setLightboxOpen])

  // Reset delete confirmation when switching photo
  useEffect(() => {
    setArmedDelete(false)
    setErr(null)
    if (armTimerRef.current !== null) {
      window.clearTimeout(armTimerRef.current)
      armTimerRef.current = null
    }
  }, [photo?.source])

  // Decrypt full-res photo via StrictMode-safe shared blob cache
  useEffect(() => {
    if (!photo) return
    const cached = peekBlobUrl(photo.full)
    if (cached) {
      setFullEntries((prev) => (prev[photo.full]?.url === cached.url ? prev : { ...prev, [photo.full]: cached }))
      return
    }
    let cancelled = false
    getOrCreateBlobUrl(photo.full, () => readBlob(photo.full))
      .then((entry) => {
        if (cancelled || !mountedRef.current || !entry) return
        setFailedFull((prev) => {
          if (!prev[photo.full]) return prev
          const next = { ...prev }
          delete next[photo.full]
          return next
        })
        setFullEntries((prev) => ({ ...prev, [photo.full]: entry }))
      })
      .catch(() => {
        if (cancelled || !mountedRef.current) return
        setFailedFull((prev) => ({ ...prev, [photo.full]: true }))
      })
    return () => {
      cancelled = true
    }
  }, [photo, readBlob, retryTick])

  const fullEntry = photo ? fullEntries[photo.full] ?? peekBlobUrl(photo.full) : undefined
  const thumbUrl = photo ? thumbUrls[photo.thumb] ?? peekBlobUrl(photo.thumb)?.url ?? '' : ''
  const activeUrl = fullEntry?.url || thumbUrl
  const activeMime = fullEntry?.mime || 'image/jpeg'
  const isLoadingFull = Boolean(photo && !fullEntry && !failedFull[photo.full])

  // Extract ambient halo color from active image
  useEffect(() => {
    if (!activeUrl) {
      setAuraRgb(null)
      return
    }
    let alive = true
    extractDominantColor(activeUrl).then((rgb) => {
      if (alive) setAuraRgb(rgb)
    })
    return () => {
      alive = false
    }
  }, [activeUrl])

  // Keyboard navigation
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose()
      } else if (e.key === 'ArrowLeft' && photos.length > 1) {
        onStep((index - 1 + photos.length) % photos.length)
      } else if (e.key === 'ArrowRight' && photos.length > 1) {
        onStep((index + 1) % photos.length)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [index, photos.length, onClose, onStep])

  if (!photo || typeof document === 'undefined') return null

  const handleDownload = () => {
    if (!activeUrl) return
    const a = document.createElement('a')
    a.href = activeUrl
    const safeTitle = (photo.caption || 'shiguang').replace(/[\\/:*?"<>|]/g, '').slice(0, 24)
    a.download = `${photo.date || 'photo'}-${safeTitle}.${extForMime(activeMime)}`
    document.body.appendChild(a)
    a.click()
    a.remove()
  }

  const handleDelete = async () => {
    if (deleting) return
    if (!armedDelete) {
      setArmedDelete(true)
      armTimerRef.current = window.setTimeout(() => setArmedDelete(false), 3200)
      return
    }
    if (armTimerRef.current !== null) window.clearTimeout(armTimerRef.current)
    setDeleting(true)
    setErr(null)
    const res = await deletePhoto(photo.source)
    setDeleting(false)
    if (!res.ok) {
      setArmedDelete(false)
      setErr(res.reason === 'locked' ? '还在同步或尚未校验，请稍等再试' : '移出失败，请稍后重试')
      return
    }
    if (photos.length <= 1) {
      onClose()
    } else if (index >= photos.length - 1) {
      onStep(Math.max(0, photos.length - 2))
    }
  }

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="照片详情"
      data-testid="photo-lightbox"
      onClick={onClose}
      onTouchStart={(e) => {
        if (e.touches.length === 1) {
          touchStartRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }
        }
      }}
      onTouchEnd={(e) => {
        const start = touchStartRef.current
        touchStartRef.current = null
        if (!start || photos.length <= 1 || !e.changedTouches[0]) return
        const dx = e.changedTouches[0].clientX - start.x
        const dy = e.changedTouches[0].clientY - start.y
        if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.2) {
          onStep(dx < 0 ? (index + 1) % photos.length : (index - 1 + photos.length) % photos.length)
        }
      }}
      className="fixed inset-0 z-50 flex flex-col items-center justify-center px-4 py-6 sm:px-8"
      style={{
        backgroundColor: 'rgba(14, 11, 12, 0.9)',
        backgroundImage: auraRgb
          ? `radial-gradient(circle at 50% 42%, rgba(${auraRgb}, 0.34) 0%, rgba(${auraRgb}, 0.12) 38%, transparent 72%)`
          : 'radial-gradient(circle at 50% 42%, rgba(201, 151, 91, 0.16) 0%, transparent 65%)',
        backdropFilter: 'blur(18px)',
        WebkitBackdropFilter: 'blur(18px)',
        transition: 'background-image 0.6s ease',
      }}
    >
      {/* Top control bar */}
      <div
        onClick={(e) => e.stopPropagation()}
        className="mb-4 flex w-full max-w-4xl items-center justify-between text-xs text-[#F4ECE4]/80"
      >
        <div className="flex items-center gap-2">
          <span className="rounded-full border border-white/15 bg-white/8 px-3 py-1 font-[var(--font-mono)] tracking-widest">
            {String(index + 1).padStart(2, '0')} / {String(photos.length).padStart(2, '0')}
          </span>
          {isLoadingFull && activeUrl && (
            <span className="text-[11px] tracking-wider text-[#F4ECE4]/55">原图显影中…</span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {activeUrl && (
            <button
              type="button"
              onClick={handleDownload}
              className="cursor-pointer rounded-full border border-white/15 bg-white/8 px-3.5 py-1.5 text-xs tracking-wider text-[#F4ECE4] transition-colors hover:bg-white/16"
            >
              下载原图
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭大图"
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-white/15 bg-white/8 text-sm text-[#F4ECE4] transition-colors hover:bg-white/16"
          >
            ✕
          </button>
        </div>
      </div>

      {/* Main frame + side arrows */}
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative flex w-full max-w-4xl flex-1 items-center justify-center overflow-hidden"
      >
        {photos.length > 1 && (
          <button
            type="button"
            onClick={() => onStep((index - 1 + photos.length) % photos.length)}
            aria-label="上一张"
            className="absolute left-1 z-10 flex h-10 w-10 cursor-pointer items-center justify-center rounded-full border border-white/15 bg-black/35 text-lg text-[#F4ECE4] backdrop-blur-md transition-colors hover:bg-black/55 sm:left-3"
          >
            ‹
          </button>
        )}

        <div className="flex max-h-[68vh] w-full items-center justify-center px-10 sm:px-14">
          {activeUrl ? (
            <img
              src={activeUrl}
              alt={photo.caption || '拾光照片'}
              className="max-h-[66vh] max-w-full rounded-2xl object-contain shadow-2xl ring-1 ring-white/12 transition-opacity duration-300"
            />
          ) : failedFull[photo.full] ? (
            <div className="flex h-64 w-80 flex-col items-center justify-center gap-3 rounded-2xl bg-white/5 px-6 text-center text-xs text-[#F4ECE4]/80">
              <span>这张照片暂未读取成功</span>
              <button
                type="button"
                onClick={() => {
                  setFailedFull((prev) => {
                    const next = { ...prev }
                    delete next[photo.full]
                    return next
                  })
                  setRetryTick((t) => t + 1)
                }}
                className="cursor-pointer rounded-full border border-white/25 px-4 py-1.5 text-xs hover:bg-white/10"
              >
                重新加载
              </button>
            </div>
          ) : (
            <div className="flex h-64 w-80 items-center justify-center rounded-2xl bg-white/5 text-xs tracking-widest text-[#F4ECE4]/55">
              正在显影…
            </div>
          )}
        </div>

        {photos.length > 1 && (
          <button
            type="button"
            onClick={() => onStep((index + 1) % photos.length)}
            aria-label="下一张"
            className="absolute right-1 z-10 flex h-10 w-10 cursor-pointer items-center justify-center rounded-full border border-white/15 bg-black/35 text-lg text-[#F4ECE4] backdrop-blur-md transition-colors hover:bg-black/55 sm:right-3"
          >
            ›
          </button>
        )}
      </div>

      {/* Bottom caption + metadata + delete */}
      <div
        onClick={(e) => e.stopPropagation()}
        className="mt-4 flex w-full max-w-2xl flex-col items-center gap-2 text-center text-[#F4ECE4]"
      >
        <p className="text-base leading-relaxed tracking-wide text-[#F4ECE4]/95">
          {photo.caption || '安静定格的一刻'}
        </p>

        <div className="flex flex-wrap items-center justify-center gap-3 text-xs text-[#F4ECE4]/60">
          {photo.location && (
            <span className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/8 px-2.5 py-0.5 text-[11px] tracking-wider text-[#E2B278]">
              <svg viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.35" className="h-3 w-3 shrink-0" aria-hidden="true">
                <path d="M6 10.5s3.5-2.9 3.5-5.7a3.5 3.5 0 1 0-7 0c0 2.8 3.5 5.7 3.5 5.7Z" />
                <circle cx="6" cy="4.8" r="1.1" />
              </svg>
              <span>{photo.location}</span>
            </span>
          )}
          <span className="font-[var(--font-mono)] tracking-wider">{formatDisplayDate(photo.date)}</span>
          {canEdit && (
            <button
              type="button"
              onClick={() => void handleDelete()}
              disabled={deleting}
              className={`cursor-pointer rounded-full border px-3 py-1 text-[11px] tracking-wider transition-colors ${
                armedDelete
                  ? 'border-[#E38474] bg-[#E38474] text-[#100D0E]'
                  : 'border-white/20 text-[#F4ECE4]/75 hover:border-[#E38474] hover:text-[#E38474]'
              }`}
            >
              {deleting ? '正在移出…' : armedDelete ? '确认移出？' : '移出相册'}
            </button>
          )}
        </div>

        {err && <p className="text-xs text-[#E38474]">{err}</p>}
      </div>
    </div>,
    document.body,
  )
}
