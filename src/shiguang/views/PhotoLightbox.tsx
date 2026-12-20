import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { PhotoReplies } from '../components/PhotoReplies'
import { Favorite } from '../connection/Favorite'
import { useCompanion } from '../components/Companion'
import { copy } from '../../config/copy'
import { useDarkroomVault } from '../../darkroom/VaultBridge'
import type { PhotoEntry } from '../../vault/types'
import { extForMime, getOrCreateBlobUrl, peekBlobUrl } from '../lib/blobUrlCache'
import { extractDominantColor, formatDisplayDate } from '../lib/imagePrep'
import { downloadPhotoPostcard } from '../lib/postcard'
import { usePet } from '../pet/PetContext'
import { useTheme } from '../theme'

interface PhotoLightboxProps {
  photos: PhotoEntry[]
  index: number
  onStep: (nextIndex: number) => void
  onClose: () => void
}

export function PhotoLightbox({ photos, index, onStep: changePhoto, onClose }: PhotoLightboxProps) {
  const { readBlob, updatePhoto, deletePhoto, canEdit, loading } = useDarkroomVault()
  const { setLightboxOpen, celebrate } = usePet()
  const { theme } = useTheme()
  const photo = photos[index]
  const live = useCompanion()
  const sharing = !!live?.photo
  const setShared = live?.setPhoto
  const setFollowing = live?.setFollowing
  function onStep(next: number) {
    setFollowing?.(false)
    changePhoto(next)
  }
  useEffect(() => {
    if (sharing && photo?.source) setShared?.(photo.source)
  }, [sharing, photo?.source, setShared])
  useEffect(() => () => {
    setShared?.(undefined)
    setFollowing?.(false)
  }, [setShared, setFollowing])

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
  const [flipped, setFlipped] = useState(false)
  const [editingBack, setEditingBack] = useState(false)
  const [draftCaption, setDraftCaption] = useState('')
  const [draftDate, setDraftDate] = useState('')
  const [draftLocation, setDraftLocation] = useState('')
  const [draftBackNote, setDraftBackNote] = useState('')
  const [savingMeta, setSavingMeta] = useState(false)
  const [printingPostcard, setPrintingPostcard] = useState(false)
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

  // Reset flip / edit / delete states when switching photo
  useEffect(() => {
    setFlipped(false)
    setEditingBack(false)
    setArmedDelete(false)
    setErr(null)
    if (photo) {
      setDraftCaption(photo.caption)
      setDraftDate(photo.date)
      setDraftLocation(photo.location ?? '')
      setDraftBackNote(photo.backNote ?? '')
    }
    if (armTimerRef.current !== null) {
      window.clearTimeout(armTimerRef.current)
      armTimerRef.current = null
    }
  }, [photo?.source, photo?.caption, photo?.date, photo?.location, photo?.backNote])

  // Decrypt full-res photo via StrictMode-safe shared blob cache
  useEffect(() => {
    if (!photo || loading) return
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
  }, [photo, readBlob, retryTick, loading])

  const fullEntry = photo ? fullEntries[photo.full] ?? peekBlobUrl(photo.full) : undefined
  const thumbUrl = photo ? peekBlobUrl(photo.thumb)?.url ?? '' : ''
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
        return
      }
      const tag = (e.target as HTMLElement | null)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA') return
      if (e.key === 'ArrowLeft' && photos.length > 1) {
        onStep((index - 1 + photos.length) % photos.length)
      } else if (e.key === 'ArrowRight' && photos.length > 1) {
        onStep((index + 1) % photos.length)
      } else if (e.key.toLowerCase() === 'f') {
        setFlipped((v) => !v)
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

  const handlePrintPostcard = async () => {
    if (!activeUrl || printingPostcard) return
    setPrintingPostcard(true)
    setErr(null)
    try {
      await downloadPhotoPostcard({
        imageUrl: activeUrl,
        date: photo.date,
        caption: photo.caption,
        location: photo.location,
        backNote: photo.backNote,
        theme,
      })
      celebrate('明信片印好啦 ✦')
    } catch (error) {
      setErr(error instanceof Error ? error.message : '明信片导出失败，请稍后重试')
    } finally {
      if (mountedRef.current) setPrintingPostcard(false)
    }
  }

  const handleSaveMeta = async (e: React.FormEvent) => {
    e.preventDefault()
    if (savingMeta) return
    setSavingMeta(true)
    setErr(null)
    const res = await updatePhoto({
      source: photo.source,
      caption: draftCaption,
      date: draftDate,
      location: draftLocation,
      backNote: draftBackNote,
    })
    setSavingMeta(false)
    if (!res.ok) {
      setErr(
        res.reason === 'date'
          ? copy.darkroom.badDate
          : res.reason === 'locked'
            ? '还在同步或尚未校验，请稍等再试'
            : copy.darkroom.saveFailed,
      )
      return
    }
    setEditingBack(false)
    celebrate('背面笔记已存好 ✦')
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
    } else {
      onStep(index + 1 < photos.length ? index + 1 : index - 1)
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
        if (!editingBack && e.touches.length === 1) {
          touchStartRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }
        }
      }}
      onTouchEnd={(e) => {
        const start = touchStartRef.current
        touchStartRef.current = null
        if (editingBack || !start || photos.length <= 1 || !e.changedTouches[0]) return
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
        className="mb-4 flex w-full max-w-4xl flex-wrap items-center justify-between gap-2 text-xs text-[#F4ECE4]/80"
      >
        <div className="flex items-center gap-2">
          <span className="rounded-full border border-white/15 bg-white/8 px-3 py-1 font-[var(--font-mono)] tracking-widest">
            {String(index + 1).padStart(2, '0')} / {String(photos.length).padStart(2, '0')}
          </span>
          {isLoadingFull && activeUrl && (
            <span className="text-[11px] tracking-wider text-[#F4ECE4]/55">原图显影中…</span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            data-testid="lightbox-flip-btn"
            aria-pressed={flipped}
            onClick={() => setFlipped((v) => !v)}
            className={`cursor-pointer rounded-full border px-3 py-1.5 text-xs tracking-wider transition-colors ${
              flipped
                ? 'border-[#E2B278]/60 bg-[#E2B278]/20 text-[#F4ECE4]'
                : 'border-white/15 bg-white/8 text-[#F4ECE4] hover:bg-white/16'
            }`}
          >
            {flipped ? '翻回正面' : '翻看背面'}
          </button>

          {activeUrl && (
            <button
              type="button"
              data-testid="lightbox-postcard-btn"
              disabled={printingPostcard}
              onClick={() => void handlePrintPostcard()}
              className="cursor-pointer rounded-full border border-white/15 bg-white/8 px-3 py-1.5 text-xs tracking-wider text-[#F4ECE4] transition-colors hover:bg-white/16 disabled:opacity-50"
            >
              {printingPostcard ? '印制中…' : '印成明信片'}
            </button>
          )}

          {activeUrl && (
            <button
              type="button"
              onClick={handleDownload}
              className="hidden cursor-pointer rounded-full border border-white/15 bg-white/8 px-3 py-1.5 text-xs tracking-wider text-[#F4ECE4] transition-colors hover:bg-white/16 sm:inline-flex"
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

      {/* Main 3D flip stage + side arrows */}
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

        <div className="sg-flip-scene flex w-full items-center justify-center px-10 sm:px-14">
          <div
            data-flipped={flipped ? 'true' : 'false'}
            className="sg-flip-card grid w-full max-w-2xl items-center justify-items-center"
          >
            {/* Front Face: Photo Print */}
            <div
              aria-hidden={flipped}
              className={`sg-flip-face col-start-1 row-start-1 flex max-h-[66vh] w-full items-center justify-center ${
                flipped ? 'pointer-events-none' : ''
              }`}
            >
              {activeUrl ? (
                <img
                  src={activeUrl}
                  alt={photo.caption || '拾光照片'}
                  style={{ viewTransitionName: flipped ? undefined : 'sg-active-photo' }}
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

            {/* Back Face: Tactile Postcard Back & Metadata Editor */}
            <div
              data-testid="lightbox-back-face"
              aria-hidden={!flipped}
              className={`sg-flip-face sg-flip-back sg-card col-start-1 row-start-1 max-h-[66vh] w-full max-w-lg overflow-y-auto rounded-[24px] p-5 text-left text-[var(--sg-ink)] sm:p-7 ${
                flipped ? '' : 'pointer-events-none'
              }`}
            >
              <div className="rounded-[18px] border border-[var(--sg-line)] p-4 sm:p-5">
                <div className="flex items-start justify-between gap-3 border-b border-[var(--sg-line)] pb-4">
                  <div>
                    <p className="font-[var(--font-latin)] text-[10px] tracking-[0.26em] text-[var(--sg-ink-faint)] uppercase">
                      Postcard Back · Shiguang
                    </p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-2">
                      <span className="font-[var(--font-mono)] text-xs tracking-wider text-[var(--sg-gold)]">
                        {formatDisplayDate(photo.date)}
                      </span>
                      {photo.location && (
                        <span className="rounded-full bg-[var(--sg-sage-soft)] px-2.5 py-0.5 text-[11px] text-[var(--sg-sage)]">
                          {photo.location}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Vintage circular postmark */}
                  <div
                    aria-hidden="true"
                    className="flex h-14 w-14 shrink-0 -rotate-12 flex-col items-center justify-center rounded-full border border-dashed border-[var(--sg-rose)]/60 text-center text-[var(--sg-rose)]"
                  >
                    <span className="text-[9px] tracking-widest">拾光邮戳</span>
                    <span className="font-[var(--font-mono)] text-[8px]">FOR TWO</span>
                  </div>
                </div>

                {editingBack ? (
                  <form onSubmit={(e) => void handleSaveMeta(e)} className="mt-4 space-y-3">
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label htmlFor="sg-edit-photo-date" className="mb-1 block text-[11px] text-[var(--sg-ink-soft)]">
                          拍摄日期
                        </label>
                        <div className="sg-input flex w-full items-center overflow-hidden rounded-xl px-2.5 py-1.5">
                          <input
                            id="sg-edit-photo-date"
                            type="date"
                            value={draftDate}
                            onChange={(e) => setDraftDate(e.target.value)}
                            className="sg-date-native min-h-[1.35rem] text-xs leading-5"
                          />
                        </div>
                      </div>
                      <div>
                        <label htmlFor="sg-edit-photo-location" className="mb-1 block text-[11px] text-[var(--sg-ink-soft)]">
                          拍摄地点
                        </label>
                        <input
                          id="sg-edit-photo-location"
                          type="text"
                          maxLength={60}
                          value={draftLocation}
                          onChange={(e) => setDraftLocation(e.target.value)}
                          placeholder="如：深圳、大理…"
                          className="sg-input block w-full rounded-xl px-2.5 py-1.5 text-xs leading-5"
                        />
                      </div>
                    </div>

                    <div>
                      <label htmlFor="sg-edit-photo-caption" className="mb-1 block text-[11px] text-[var(--sg-ink-soft)]">
                        正面配文
                      </label>
                      <input
                        id="sg-edit-photo-caption"
                        type="text"
                        maxLength={300}
                        value={draftCaption}
                        onChange={(e) => setDraftCaption(e.target.value)}
                        placeholder="写一句配文…"
                        className="sg-input block w-full rounded-xl px-2.5 py-1.5 text-xs leading-5"
                      />
                    </div>

                    <div>
                      <label htmlFor="sg-edit-photo-backnote" className="mb-1 block text-[11px] text-[var(--sg-ink-soft)]">
                        背面批注 / 悄悄话
                      </label>
                      <textarea
                        id="sg-edit-photo-backnote"
                        rows={4}
                        maxLength={600}
                        value={draftBackNote}
                        onChange={(e) => setDraftBackNote(e.target.value)}
                        placeholder="写一段留在相片背面的故事、当时的心情或对方补的一句批注…"
                        className="sg-input block w-full resize-none rounded-xl px-3 py-2 text-xs leading-relaxed"
                      />
                    </div>

                    <div className="flex items-center justify-end gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingBack(false)
                          setErr(null)
                        }}
                        disabled={savingMeta}
                        className="sg-btn-ghost cursor-pointer rounded-full px-4 py-1.5 text-xs"
                      >
                        取消
                      </button>
                      <button
                        type="submit"
                        disabled={savingMeta}
                        className="sg-btn-primary cursor-pointer rounded-full px-4 py-1.5 text-xs"
                      >
                        {savingMeta ? '保存中…' : '保存修改'}
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className="mt-4 space-y-4">
                    <div>
                      <p className="text-[11px] tracking-wider text-[var(--sg-ink-faint)]">照片标题</p>
                      <p className="mt-1 text-sm leading-relaxed text-[var(--sg-ink)]">
                        {photo.caption || '安静定格的一刻'}
                      </p>
                    </div>

                    <div className="border-t border-dashed border-[var(--sg-line)] pt-3.5">
                      <p className="text-[11px] tracking-wider text-[var(--sg-ink-faint)]">背面批注</p>
                      {photo.backNote ? (
                        <p className="mt-1.5 whitespace-pre-wrap text-sm leading-[1.85] text-[var(--sg-ink)]">
                          {photo.backNote}
                        </p>
                      ) : (
                        <p className="mt-1.5 text-xs text-[var(--sg-ink-faint)]">
                          相片背面还留白着，可以记下当时的天气、心情或互相写的一句悄悄话。
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--sg-line)] pt-3.5">
                      {activeUrl && (
                        <button
                          type="button"
                          onClick={handleDownload}
                          className="sg-btn-ghost cursor-pointer rounded-full px-3 py-1 text-[11px] sm:hidden"
                        >
                          下载原图
                        </button>
                      )}
                      {canEdit && (
                        <button
                          type="button"
                          onClick={() => { setFollowing?.(false); setEditingBack(true) }}
                          className="sg-btn-ghost ml-auto cursor-pointer rounded-full px-4 py-1.5 text-xs tracking-wider"
                        >
                          编辑详情 / 写背面笔记
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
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
        className="mt-4 flex max-h-[30dvh] w-full max-w-2xl shrink-0 flex-col items-center gap-2 overflow-y-auto text-center text-[#F4ECE4] [overflow-wrap:anywhere]"
      >
        <p className="text-base leading-relaxed tracking-wide text-[#F4ECE4]/95">
          {photo.caption || '安静定格的一刻'}
        </p>

        <div className="flex flex-wrap items-center justify-center gap-1.5 text-xs text-[#F4ECE4]/80">
          <Favorite label="照片" id={'photo/' + photo.source} />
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
          <PhotoReplies key={photo.source} source={photo.source} disabled={editingBack || deleting}
            onOpen={() => { setFollowing?.(false); setArmedDelete(false) }} />
          {live?.enabled && <button type="button"
            className="rounded-full border border-white/25 px-3 py-1.5 text-xs"
            onClick={() => live.following ? setFollowing?.(false) : setShared?.(sharing ? undefined : photo.source)}>
            {live.following ? '退出同看' : sharing ? '结束邀请' : '邀请一起看'}
          </button>}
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

        {err && <p role="alert" className="text-xs text-[#E38474]">{err}</p>}
      </div>
    </div>,
    document.body,
  )
}
