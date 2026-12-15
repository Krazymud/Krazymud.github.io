import { Suspense, lazy, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { useDarkroomVault } from '../../darkroom/VaultBridge'
import type { PhotoEntry } from '../../vault/types'
import { MemoryRecallCard } from '../components/MemoryRecallCard'
import { getOrCreateBlobUrl, peekBlobUrl } from '../lib/blobUrlCache'
import { formatDisplayDate, monthKeyAndLabel } from '../lib/imagePrep'
import { runViewTransition } from '../lib/viewTransition'
import { usePet } from '../pet/PetContext'
import { PhotoLightbox } from './PhotoLightbox'
import { PhotoUploadModal } from './PhotoUploadModal'

const FootprintView = lazy(() =>
  import('../components/FootprintView').then((m) => ({ default: m.FootprintView })),
)

interface MonthGroup {
  key: string
  label: string
  items: { photo: PhotoEntry; globalIndex: number }[]
}

type GalleryViewMode = 'gallery' | 'polaroid' | 'footprint'

const VIEW_MODE_KEY = 'shiguang.galleryView'

function readSavedViewMode(): GalleryViewMode {
  try {
    const v = localStorage.getItem(VIEW_MODE_KEY)
    if (v === 'polaroid' || v === 'footprint') return v
    return 'gallery'
  } catch {
    return 'gallery'
  }
}

function hashSource(source: string, salt = 0): number {
  let h = 2166136261 ^ salt
  for (let i = 0; i < source.length; i += 1) {
    h ^= source.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

function deterministicTiltDeg(source: string, salt = 0): string {
  const tilts = [-4.1, 3.4, -2.7, 4.0, -3.5, 2.5, -1.9, 3.1]
  return `${tilts[hashSource(source, salt) % tilts.length]}deg`
}

function deterministicPinStyle(source: string, salt = 0): 'tape-gold' | 'tape-rose' | 'tape-sage' | 'pushpin' {
  const styles = ['tape-gold', 'pushpin', 'tape-rose', 'tape-sage'] as const
  return styles[hashSource(source, salt + 7) % styles.length]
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
  const [flippedSources, setFlippedSources] = useState<Record<string, boolean>>({})
  const [allFlipped, setAllFlipped] = useState(false)
  const [scatterSeed, setScatterSeed] = useState(0)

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
  const isFootprint = viewMode === 'footprint'

  const toggleAllPolaroidFlip = () => {
    const next = !allFlipped
    setAllFlipped(next)
    const mapped: Record<string, boolean> = {}
    if (next) {
      photos.forEach((p) => {
        mapped[p.source] = true
      })
    }
    setFlippedSources(mapped)
  }

  const toggleSinglePolaroidFlip = (source: string) => {
    setFlippedSources((prev) => ({ ...prev, [source]: !prev[source] }))
  }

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
              aria-pressed={viewMode === 'gallery'}
              onClick={() => changeViewMode('gallery')}
              className={`cursor-pointer rounded-full px-3 py-1 text-xs tracking-wider transition-colors ${
                viewMode === 'gallery'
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
            <button
              type="button"
              aria-pressed={isFootprint}
              onClick={() => changeViewMode('footprint')}
              className={`cursor-pointer rounded-full px-3 py-1 text-xs tracking-wider transition-colors ${
                isFootprint
                  ? 'bg-[var(--sg-surface-solid)] text-[var(--sg-ink)] shadow-xs'
                  : 'text-[var(--sg-ink-soft)] hover:text-[var(--sg-ink)]'
              }`}
            >
              足迹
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

      {/* Footprint Map / Empty State / Frameless Gallery / Polaroid Scrapbook Wall */}
      {isFootprint ? (
        <Suspense
          fallback={
            <div className="py-12 text-center text-xs tracking-widest text-[var(--sg-ink-faint)]">
              正在绘制城市足迹…
            </div>
          }
        >
          <FootprintView photos={photos} thumbUrls={thumbUrls} onOpenPhoto={openLightbox} />
        </Suspense>
      ) : photos.length === 0 ? (
        <div className="sg-card mx-auto my-12 max-w-md rounded-3xl px-8 py-12 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[var(--sg-rose-soft)] text-xl text-[var(--sg-rose)]">
            ✦
          </div>
          <p className="mt-4 text-base tracking-wide text-[var(--sg-ink)]">相册还空着呢</p>
          <p className="mt-2 text-xs leading-relaxed text-[var(--sg-ink-soft)]">
            点击右上角「收入新照片」，把第一张合影放进来吧
          </p>
        </div>
      ) : isPolaroid ? (
        /* === 拍立得手账软木板 (Tactile Instant Film Scrapbook Wall) === */
        <div
          data-testid="polaroid-board"
          className="sg-polaroid-board rounded-[28px] p-4 sm:p-7"
        >
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--sg-line)] pb-4">
            <div>
              <p className="font-[var(--font-latin)] text-[10px] tracking-[0.26em] text-[var(--sg-ink-faint)] uppercase">
                Instant Film Scrapbook Wall
              </p>
              <p className="mt-1 text-xs text-[var(--sg-ink-soft)]">
                每一格都是正方形拍立得相纸，点击相片放大查看，点右上角标可在墙上直接翻看背面笔迹
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                data-testid="polaroid-flip-all"
                onClick={toggleAllPolaroidFlip}
                className="sg-btn-ghost cursor-pointer rounded-full px-3.5 py-1.5 text-xs tracking-wider"
              >
                {allFlipped ? '↺ 全部翻回正面' : '✎ 翻看全部背面'}
              </button>
              <button
                type="button"
                onClick={() => setScatterSeed((s) => s + 1)}
                className="sg-btn-ghost cursor-pointer rounded-full px-3.5 py-1.5 text-xs tracking-wider"
              >
                ✦ 重新散落
              </button>
            </div>
          </div>

          <div className="space-y-12">
            {groups.map((group) => (
              <div key={group.key}>
                <div className="mb-5 flex items-center gap-3">
                  <span className="rounded-full bg-[var(--sg-surface-solid)]/85 px-3 py-1 font-[var(--font-mono)] text-xs tracking-[0.18em] text-[var(--sg-ink-soft)] shadow-xs">
                    {group.label}
                  </span>
                  <span className="h-px flex-1 border-b border-dashed border-[var(--sg-line-strong)]" />
                  <span className="font-[var(--font-mono)] text-[11px] text-[var(--sg-ink-faint)]">
                    {group.items.length} 张相纸
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-7 pt-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
                  {group.items.map(({ photo, globalIndex }, localIdx) => {
                    const thumbUrl = thumbUrls[photo.thumb]
                    const useVT = lightboxIdx === null && transitionSource === photo.source
                    const isFlipped = Boolean(flippedSources[photo.source])
                    const pinStyle = deterministicPinStyle(photo.source, scatterSeed)
                    const cardStyle = {
                      '--sg-tilt': deterministicTiltDeg(photo.source, scatterSeed),
                    } as CSSProperties

                    return (
                      <div
                        key={photo.source}
                        style={cardStyle}
                        className={`sg-flip-scene sg-polaroid-card group relative ${
                          localIdx % 2 === 1 ? 'sm:mt-3' : ''
                        }`}
                      >
                        {/* Washi tape or pushpin fastening */}
                        {pinStyle === 'pushpin' ? (
                          <span
                            aria-hidden="true"
                            className="sg-pushpin pointer-events-none absolute -top-2 left-1/2 z-20 h-3.5 w-3.5 -translate-x-1/2 rounded-full"
                          />
                        ) : (
                          <span
                            aria-hidden="true"
                            className={`pointer-events-none absolute -top-2.5 left-1/2 z-20 h-4 w-16 -translate-x-1/2 -rotate-2 rounded-[2px] opacity-85 ${
                              pinStyle === 'tape-rose'
                                ? 'sg-washi-tape-rose'
                                : pinStyle === 'tape-sage'
                                  ? 'sg-washi-tape-sage'
                                  : 'sg-washi-tape'
                            }`}
                          />
                        )}

                        {/* Sibling corner flip button (kept separate from photo button so HTML stays valid) */}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            toggleSinglePolaroidFlip(photo.source)
                          }}
                          aria-label={isFlipped ? `翻回 ${photo.caption || '照片'} 正面` : `翻看 ${photo.caption || '照片'} 背面`}
                          title={isFlipped ? '翻回正面' : '在墙上翻看背面'}
                          className="absolute right-2 top-2 z-20 flex h-6 w-6 cursor-pointer items-center justify-center rounded-full border border-black/10 bg-[#fffaf2]/90 text-[11px] text-[#5c4e44] shadow-xs transition-transform hover:scale-110 hover:text-[#c8685a]"
                        >
                          {isFlipped ? '↺' : '✎'}
                        </button>

                        <div data-flipped={isFlipped ? 'true' : 'false'} className="sg-flip-card w-full">
                          {/* Front of physical instant film print */}
                          <button
                            type="button"
                            onClick={() => openLightbox(globalIndex)}
                            className={`sg-flip-face sg-polaroid-paper block w-full cursor-pointer rounded-[3px] p-2.5 pb-4 text-left sm:p-3 sm:pb-5 ${
                              isFlipped ? 'pointer-events-none' : ''
                            }`}
                          >
                            <div className="relative aspect-[4/4.2] w-full overflow-hidden rounded-[2px] bg-[#e9dfd2] shadow-[inset_0_1px_4px_rgba(0,0,0,0.16)]">
                              {thumbUrl ? (
                                <img
                                  src={thumbUrl}
                                  alt={photo.caption || '相册照片'}
                                  loading="lazy"
                                  style={{ viewTransitionName: useVT ? 'sg-active-photo' : undefined }}
                                  className="h-full w-full object-cover contrast-[1.03] saturate-[0.94] sepia-[0.06] transition-transform duration-700 ease-out group-hover:scale-[1.03]"
                                />
                              ) : (
                                <div className="sg-shimmer h-full w-full" />
                              )}
                            </div>

                            {/* Generous Polaroid handwritten chin */}
                            <div className="mt-3.5 px-1 text-[#2f251f]">
                              <p className="truncate text-[13px] leading-snug tracking-wide">
                                {photo.caption || '温柔一瞬'}
                              </p>
                              <div className="mt-1.5 flex items-center justify-between gap-2 text-[10px] text-[#7a6b60]">
                                <span className="truncate">
                                  {photo.location ? `📍 ${photo.location}` : photo.backNote ? '✎ 背面有悄悄话' : 'Instant Film'}
                                </span>
                                <span className="shrink-0 font-[var(--font-mono)] tracking-wider">
                                  {formatDisplayDate(photo.date)}
                                </span>
                              </div>
                            </div>
                          </button>

                          {/* Back of physical instant film print */}
                          <div
                            className={`sg-flip-face sg-flip-back sg-polaroid-paper absolute inset-0 flex flex-col justify-between rounded-[3px] p-4 text-[#2f251f] ${
                              isFlipped ? '' : 'pointer-events-none'
                            }`}
                          >
                            <div>
                              <div className="flex items-center justify-between border-b border-dashed border-[#c7b9aa] pb-2 pr-6">
                                <span className="font-[var(--font-mono)] text-[10px] tracking-[0.2em] text-[#87776b] uppercase">
                                  POSTMARK · {formatDisplayDate(photo.date)}
                                </span>
                              </div>
                              {photo.location && (
                                <p className="mt-2 text-[11px] font-medium text-[#b8674b]">📍 {photo.location}</p>
                              )}
                              <p className="mt-2.5 line-clamp-5 text-xs leading-relaxed text-[#3a2f28]">
                                {photo.backNote?.trim() || '背面还是空白相纸，打开大图可以给这帧记忆写下当时的心情。'}
                              </p>
                            </div>

                            <div className="flex items-center justify-between border-t border-dashed border-[#c7b9aa] pt-2.5">
                              <span className="max-w-[55%] truncate text-[10px] text-[#87776b]">
                                「{photo.caption || '温柔一瞬'}」
                              </span>
                              <button
                                type="button"
                                onClick={() => openLightbox(globalIndex)}
                                className="cursor-pointer rounded-full border border-[#c8685a]/45 px-2.5 py-1 text-[10px] text-[#c8685a] hover:bg-[#c8685a]/10"
                              >
                                {photo.backNote?.trim() ? '打开大图' : '去写批注'}
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : (
        /* === 无边框策展画廊 (Frameless Edge-to-Edge Curated Masonry Gallery) === */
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

              <div className="columns-2 gap-3 sm:gap-4 md:columns-3 lg:columns-4">
                {group.items.map(({ photo, globalIndex }) => {
                  const thumbUrl = thumbUrls[photo.thumb]
                  const ar = photo.width > 0 && photo.height > 0 ? `${photo.width} / ${photo.height}` : '4 / 3'
                  const useVT = lightboxIdx === null && transitionSource === photo.source
                  const plateNum = String(globalIndex + 1).padStart(2, '0')

                  return (
                    <button
                      key={photo.source}
                      type="button"
                      onClick={() => openLightbox(globalIndex)}
                      className="group relative mb-3 block w-full cursor-pointer break-inside-avoid overflow-hidden rounded-2xl border border-[var(--sg-line)] bg-[var(--sg-bg-soft)] p-0 text-left shadow-sm transition-all duration-300 hover:-translate-y-0.5 hover:border-[var(--sg-line-strong)] hover:shadow-md sm:mb-4"
                      style={{ aspectRatio: ar }}
                    >
                      {thumbUrl ? (
                        <img
                          src={thumbUrl}
                          alt={photo.caption || '相册照片'}
                          loading="lazy"
                          style={{ viewTransitionName: useVT ? 'sg-active-photo' : undefined }}
                          className="h-full w-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.04]"
                        />
                      ) : (
                        <div className="sg-shimmer h-full w-full" />
                      )}

                      {/* Subtle top-left exhibition plate index */}
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute left-2.5 top-2.5 rounded-full bg-black/35 px-2 py-0.5 font-[var(--font-mono)] text-[9px] tracking-[0.14em] text-[#fffaf5]/90 backdrop-blur-xs"
                      >
                        No.{plateNum}
                      </span>

                      {/* Overlaid bottom gallery gradient caption bar */}
                      <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-end justify-between gap-2 bg-gradient-to-t from-black/72 via-black/26 to-transparent px-3 pb-2.5 pt-8 text-[#fffaf5]">
                        <span className="min-w-0 truncate text-xs tracking-wide drop-shadow-xs">
                          {photo.backNote && (
                            <span aria-hidden="true" className="mr-1 text-[10px] text-[#f6d59b]">
                              ✎
                            </span>
                          )}
                          {photo.caption || '温柔一瞬'}
                        </span>
                        <span className="flex shrink-0 items-center gap-1 font-[var(--font-mono)] text-[10px] text-white/85">
                          {photo.location && (
                            <span className="max-w-[64px] truncate font-[var(--font-paper)] text-[#f6d59b]">
                              {photo.location}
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
