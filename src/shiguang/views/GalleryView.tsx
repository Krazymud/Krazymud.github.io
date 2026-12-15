import { useEffect, useMemo, useRef, useState } from 'react'
import { useDarkroomVault } from '../../darkroom/VaultBridge'
import type { PhotoEntry } from '../../vault/types'
import { MemoryRecallCard } from '../components/MemoryRecallCard'
import { getOrCreateBlobUrl, peekBlobUrl } from '../lib/blobUrlCache'
import { formatDisplayDate, monthKeyAndLabel } from '../lib/imagePrep'
import { usePet } from '../pet/PetContext'
import { PhotoLightbox } from './PhotoLightbox'
import { PhotoUploadModal } from './PhotoUploadModal'

interface MonthGroup {
  key: string
  label: string
  items: { photo: PhotoEntry; globalIndex: number }[]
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
  const [uploadOpen, setUploadOpen] = useState(false)

  useEffect(() => {
    if (pendingPhotoIndex === null) return
    if (photos.length > 0) {
      const clamped = Math.max(0, Math.min(photos.length - 1, pendingPhotoIndex))
      setLightboxIdx(clamped)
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

  return (
    <section data-testid="gallery-view" className="sg-animate-in mx-auto max-w-6xl px-4 pb-28 pt-6 sm:px-6 md:pb-16">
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

      <MemoryRecallCard
        photos={photos}
        notes={notes}
        thumbUrls={thumbUrls}
        onOpenPhoto={setLightboxIdx}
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

              <div className="columns-2 gap-4 sm:gap-5 md:columns-3 lg:columns-4">
                {group.items.map(({ photo, globalIndex }) => {
                  const thumbUrl = thumbUrls[photo.thumb]
                  const ar = photo.width > 0 && photo.height > 0 ? `${photo.width} / ${photo.height}` : '4 / 3'
                  return (
                    <button
                      key={photo.source}
                      type="button"
                      onClick={() => setLightboxIdx(globalIndex)}
                      className="sg-card group mb-4 block w-full cursor-pointer break-inside-avoid overflow-hidden rounded-2xl p-2 text-left hover:-translate-y-1 sm:mb-5 sm:p-2.5"
                    >
                      <div
                        className="relative w-full overflow-hidden rounded-xl bg-[var(--sg-bg-soft)]"
                        style={{ aspectRatio: ar }}
                      >
                        {thumbUrl ? (
                          <img
                            src={thumbUrl}
                            alt={photo.caption || '相册照片'}
                            loading="lazy"
                            className="h-full w-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.03]"
                          />
                        ) : (
                          <div className="sg-shimmer h-full w-full" />
                        )}
                      </div>

                      <div className="mt-2.5 flex items-baseline justify-between gap-2 px-1 pb-0.5">
                        <span className="min-w-0 truncate text-xs text-[var(--sg-ink-soft)]">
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
          onStep={setLightboxIdx}
          onClose={() => setLightboxIdx(null)}
        />
      )}

      <PhotoUploadModal open={uploadOpen} onClose={() => setUploadOpen(false)} />
    </section>
  )
}
