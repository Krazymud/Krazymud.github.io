import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { useDarkroomVault } from '../../darkroom/VaultBridge'
import type { PhotoEntry } from '../../vault/types'
import { MemoryRecallCard } from '../components/MemoryRecallCard'
import { getOrCreateBlobUrl, peekBlobUrl } from '../lib/blobUrlCache'
import { formatDisplayDate, monthKeyAndLabel } from '../lib/imagePrep'
import { runViewTransition } from '../lib/viewTransition'
import { usePet } from '../pet/PetContext'
import { PhotoLightbox } from './PhotoLightbox'
import { PhotoUploadModal } from './PhotoUploadModal'

interface MonthGroup {
  key: string
  label: string
  items: { photo: PhotoEntry; globalIndex: number }[]
}

type GalleryViewMode = 'gallery' | 'polaroid'

const VIEW_MODE_KEY = 'shiguang.galleryView'

function readSavedViewMode(): GalleryViewMode {
  try {
    return localStorage.getItem(VIEW_MODE_KEY) === 'polaroid' ? 'polaroid' : 'gallery'
  } catch {
    return 'gallery'
  }
}

function deterministicTiltDeg(source: string): string {
  let h = 2166136261
  for (let i = 0; i < source.length; i += 1) {
    h ^= source.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  const tilts = [-2.1, 1.7, -1.3, 2.2, -1.8, 1.2, 0.8, -1.5]
  return `${tilts[(h >>> 0) % tilts.length]}deg`
}

export function GalleryView() {
  const { photos, notes, readBlob, canEdit } = useDarkroomVault()
  const { pendingPhotoIndex, clearPendingPhoto, requestOpenNote } = usePet()
  const [thumbUrls, setThumbUrls] = useState<Record<string, string>>(() => {
    const initial: Record<string, string> = {}
    photos.forEach((p) => {
      const cached = peekBlobUrl(p.thumb)
      if (cached) initial[p.thumb] = cached.url
    })
    return initial
  })
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null)
  const [transitionSource, setTransitionSource] = useState<string | null>(null)
  const [uploadOpen, setUploadOpen] = useState(false)
  const [viewMode, setViewMode] = useState<GalleryViewMode>(readSavedViewMode)

  const changeViewMode = (next: GalleryViewMode) => {
    setViewMode(next)
    try {
      localStorage.setItem(VIEW_MODE_KEY, next)
    } catch {
      /* ignore private browsing failure */
    }
  }

  const openLightbox = (idx: number) => {
    const target = photos[idx]
    if (target) setTransitionSource(target.source)
    runViewTransition(() => setLightboxIdx(idx))
  }

  const closeLightbox = () => {
    if (lightboxIdx !== null && photos[lightboxIdx]) {
      setTransitionSource(photos[lightboxIdx].source)
    }
    runViewTransition(() => setLightboxIdx(null))
  }

  useEffect(() => {
    if (pendingPhotoIndex === null) return
    if (photos.length > 0) {
      const clamped = Math.max(0, Math.min(photos.length - 1, pendingPhotoIndex))
      openLightbox(clamped)
    }
    clearPendingPhoto()
  }, [pendingPhotoIndex, photos.length, clearPendingPhoto])

  const mountedRef = useRef(true)
  const thumbUrlsRef = useRef(thumbUrls)
  thumbUrlsRef.current = thumbUrls

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  // Lazily decrypt thumbnails via StrictMode-safe shared blob cache
  useEffect(() => {
    photos.forEach((p) => {
      const cached = peekBlobUrl(p.thumb)
      if (cached) {
        if (!thumbUrlsRef.current[p.thumb]) {
          setThumbUrls((prev) => ({ ...prev, [p.thumb]: cached.url }))
        }
        return
      }
      getOrCreateBlobUrl(p.thumb, () => readBlob(p.thumb))
        .then((entry) => {
          if (!mountedRef.current || !entry) return
          setThumbUrls((prev) => (prev[p.thumb] === entry.url ? prev : { ...prev, [p.thumb]: entry.url }))
        })
        .catch(() => {
          /* ignore broken thumbnail; shimmer remains */
        })
    })
  }, [photos, readBlob])

  const groups = useMemo<MonthGroup[]>(() => {
    const out: MonthGroup[] = []
    const byKey = new Map<string, MonthGroup>()
    photos.forEach((photo, idx) => {
      const { key, label } = monthKeyAndLabel(photo.date)
      let g = byKey.get(key)
      if (!g) {
        g = { key, label, items: [] }
        byKey.set(key, g)
        out.push(g)
      }
      g.items.push({ photo, globalIndex: idx })
    })
    return out
  }, [photos])

  const isPolaroid = viewMode === 'polaroid'

  return (
    <section
      data-testid="gallery-view"
      data-view-mode={viewMode}
      className="sg-animate-in mx-auto max-w-6xl px-4 pb-28 pt-6 sm:px-6 md:pb-16"
    >
      {/* Editorial Hero Header */}
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4 border-b border-[var(--sg-line)] pb-6">
        <div>
          <p className="font-[var(--font-latin)] text-xs tracking-[0.24em] text-[var(--sg-ink-faint)] uppercase">
            Moments in Light
          </p>
          <h1 className="mt-1.5 text-2xl font-normal tracking-[0.12em] text-[var(--sg-ink)] sm:text-3xl">
            光影相册
          </h1>
          <p className="mt-1.5 text-sm text-[var(--sg-ink-soft)]">
            {photos.length > 0
              ? `已珍藏 ${photos.length} 帧一起走过的光影`
              : '每一张值得记住的瞬间，都会落在这里'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div
            role="group"
            aria-label="相册视图"
            className="inline-flex items-center rounded-full border border-[var(--sg-line)] bg-[var(--sg-surface)] p-1"
          >
            <button
              type="button"
              aria-pressed={!isPolaroid}
              onClick={() => changeViewMode('gallery')}
              className={`cursor-pointer rounded-full px-3 py-1 text-xs tracking-wider transition-colors ${
                !isPolaroid
                  ? 'bg-[var(--sg-surface-solid)] text-[var(--sg-ink)] shadow-xs'
                  : 'text-[var(--sg-ink-soft)] hover:text-[var(--sg-ink)]'
              }`}
            >
              画廊
            </button>
            <button
              type="button"
              aria-pressed={isPolaroid}
              onClick={() => changeViewMode('polaroid')}
              className={`cursor-pointer rounded-full px-3 py-1 text-xs tracking-wider transition-colors ${
                isPolaroid
                  ? 'bg-[var(--sg-surface-solid)] text-[var(--sg-ink)] shadow-xs'
                  : 'text-[var(--sg-ink-soft)] hover:text-[var(--sg-ink)]'
              }`}
            >
              拍立得
            </button>
          </div>

          <button
            type="button"
            onClick={() => setUploadOpen(true)}
            disabled={!canEdit}
            title={canEdit ? '收入新照片' : '等待同步校验后即可添加'}
            className="sg-btn-primary flex cursor-pointer items-center gap-2 rounded-full px-5 py-2.5 text-sm tracking-[0.14em]"
          >
            <span aria-hidden="true">+</span>
            <span>收入新照片</span>
          </button>
        </div>
      </div>

      <MemoryRecallCard
        photos={photos}
        notes={notes}
        thumbUrls={thumbUrls}
        onOpenPhoto={openLightbox}
        onOpenNote={requestOpenNote}
      />

      {/* Empty state */}
      {photos.length === 0 ? (
        <div className="sg-card mx-auto my-12 max-w-md rounded-3xl px-8 py-12 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[var(--sg-rose-soft)] text-xl text-[var(--sg-rose)]">
            ✦
          </div>
          <p className="mt-4 text-base tracking-wide text-[var(--sg-ink)]">相册还空着呢</p>
          <p className="mt-2 text-xs leading-relaxed text-[var(--sg-ink-soft)]">
            点击右上角「收入新照片」，把第一张合影放进来吧
          </p>
        </div>
      ) : (
        <div className="space-y-12">
          {groups.map((group) => (
            <div key={group.key}>
              <div className="mb-4 flex items-center gap-3">
                <span className="font-[var(--font-mono)] text-xs tracking-[0.2em] text-[var(--sg-ink-soft)]">
                  {group.label}
                </span>
                <span className="h-px flex-1 bg-[var(--sg-line)]" />
                <span className="font-[var(--font-mono)] text-[11px] text-[var(--sg-ink-faint)]">
                  {group.items.length} 张
                </span>
              </div>

              <div className={isPolaroid ? 'columns-2 gap-5 pt-2 sm:gap-7 md:columns-3 lg:columns-4' : 'columns-2 gap-4 sm:gap-5 md:columns-3 lg:columns-4'}>
                {group.items.map(({ photo, globalIndex }) => {
                  const thumbUrl = thumbUrls[photo.thumb]
                  const ar = photo.width > 0 && photo.height > 0 ? `${photo.width} / ${photo.height}` : '4 / 3'
                  const useVT = lightboxIdx === null && transitionSource === photo.source
                  const cardStyle = isPolaroid
                    ? ({ '--sg-tilt': deterministicTiltDeg(photo.source) } as CSSProperties)
                    : undefined

                  return (
                    <button
                      key={photo.source}
                      type="button"
                      onClick={() => openLightbox(globalIndex)}
                      style={cardStyle}
                      className={
                        isPolaroid
                          ? 'sg-card sg-polaroid-card group relative mb-6 block w-full cursor-pointer break-inside-avoid rounded-xl p-2.5 pb-4 text-left sm:mb-7 sm:p-3 sm:pb-5'
                          : 'sg-card group mb-4 block w-full cursor-pointer break-inside-avoid overflow-hidden rounded-2xl p-2 text-left hover:-translate-y-1 sm:mb-5 sm:p-2.5'
                      }
                    >
                      {isPolaroid && (
                        <span
                          aria-hidden="true"
                          className="sg-washi-tape pointer-events-none absolute -top-2 left-1/2 z-10 h-4 w-14 -translate-x-1/2 -rotate-2 rounded-xs opacity-80"
                        />
                      )}

                      <div
                        className={`relative w-full overflow-hidden bg-[var(--sg-bg-soft)] ${
                          isPolaroid ? 'rounded-md' : 'rounded-xl'
                        }`}
                        style={{ aspectRatio: ar }}
                      >
                        {thumbUrl ? (
                          <img
                            src={thumbUrl}
                            alt={photo.caption || '相册照片'}
                            loading="lazy"
                            style={{ viewTransitionName: useVT ? 'sg-active-photo' : undefined }}
                            className="h-full w-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.03]"
                          />
                        ) : (
                          <div className="sg-shimmer h-full w-full" />
                        )}
                      </div>

                      <div className={`flex items-baseline justify-between gap-2 px-1 ${isPolaroid ? 'mt-3' : 'mt-2.5 pb-0.5'}`}>
                        <span className="min-w-0 truncate text-xs text-[var(--sg-ink-soft)]">
                          {photo.backNote && (
                            <span aria-hidden="true" className="mr-1 text-[10px] text-[var(--sg-rose)]">
                              ✎
                            </span>
                          )}
                          {photo.caption || '温柔一瞬'}
                        </span>
                        <span className="flex shrink-0 items-center gap-1 font-[var(--font-mono)] text-[10px] tracking-wider text-[var(--sg-ink-faint)]">
                          {photo.location && (
                            <span className="inline-flex max-w-[68px] items-center gap-0.5 truncate font-[var(--font-paper)] text-[10px] text-[var(--sg-gold)]">
                              <svg viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.35" className="h-2.5 w-2.5 shrink-0" aria-hidden="true">
                                <path d="M6 10.5s3.5-2.9 3.5-5.7a3.5 3.5 0 1 0-7 0c0 2.8 3.5 5.7 3.5 5.7Z" />
                                <circle cx="6" cy="4.8" r="1.1" />
                              </svg>
                              <span className="truncate">{photo.location}</span>
                            </span>
                          )}
                          <span>{formatDisplayDate(photo.date)}</span>
                        </span>
                      </div>
                    </button>
                  )
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      {lightboxIdx !== null && (
        <PhotoLightbox
          photos={photos}
          index={lightboxIdx}
          thumbUrls={thumbUrls}
          onStep={(next) => {
            if (photos[next]) setTransitionSource(photos[next].source)
            setLightboxIdx(next)
          }}
          onClose={closeLightbox}
        />
      )}

      <PhotoUploadModal open={uploadOpen} onClose={() => setUploadOpen(false)} />
    </section>
  )
}
