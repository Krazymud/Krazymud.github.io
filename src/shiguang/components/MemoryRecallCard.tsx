import { useEffect, useMemo, useState } from 'react'
import type { NoteEntry, PhotoEntry } from '../../vault/types'
import { formatDisplayDate, todayLocalIso } from '../lib/imagePrep'
import { computeMemoryRecall } from '../lib/memoryRecall'

interface MemoryRecallCardProps {
  photos: PhotoEntry[]
  notes: NoteEntry[]
  thumbUrls: Record<string, string>
  onOpenPhoto: (index: number) => void
  onOpenNote: (source: string) => void
  todayIso?: string
}

export function MemoryRecallCard({
  photos,
  notes,
  thumbUrls,
  onOpenPhoto,
  onOpenNote,
  todayIso,
}: MemoryRecallCardProps) {
  const resolvedToday = todayIso ?? todayLocalIso()
  const recall = useMemo(
    () => computeMemoryRecall(photos, notes, resolvedToday),
    [photos, notes, resolvedToday],
  )
  const [activeIdx, setActiveIdx] = useState(0)
  const [dismissed, setDismissed] = useState(false)

  useEffect(() => {
    setActiveIdx(0)
  }, [recall?.mode, recall?.items.length])

  if (!recall || dismissed || recall.items.length === 0) return null

  const safeIdx = activeIdx % recall.items.length
  const item = recall.items[safeIdx]
  const total = recall.items.length
  const titleText =
    item.kind === 'photo'
      ? `「${item.photo.caption || '这一帧温柔的光影'}」`
      : `《${item.note.title}》`

  const openCurrent = () => {
    if (item.kind === 'photo') {
      onOpenPhoto(item.photoIndex)
    } else {
      onOpenNote(item.note.source)
    }
  }

  return (
    <div
      data-testid="memory-recall-card"
      data-recall-mode={recall.mode}
      className="sg-card relative mb-8 overflow-hidden rounded-[24px] p-4 sm:p-5"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-10 -top-12 h-36 w-36 rounded-full bg-[var(--sg-gold-soft)] opacity-70 blur-2xl"
      />

      <div className="relative flex flex-col gap-3.5 sm:flex-row sm:items-center sm:justify-between">
        <button
          type="button"
          onClick={openCurrent}
          className="group flex min-w-0 flex-1 cursor-pointer items-center gap-3.5 text-left"
        >
          {item.kind === 'photo' ? (
            <div className="h-[68px] w-[68px] shrink-0 overflow-hidden rounded-2xl bg-[var(--sg-bg-soft)] ring-1 ring-[var(--sg-line)] sm:h-[76px] sm:w-[76px]">
              {thumbUrls[item.photo.thumb] ? (
                <img
                  src={thumbUrls[item.photo.thumb]}
                  alt={item.photo.caption || '回忆缩略图'}
                  className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                />
              ) : (
                <div className="sg-shimmer h-full w-full" />
              )}
            </div>
          ) : (
            <div className="flex h-[68px] w-[68px] shrink-0 flex-col items-center justify-center rounded-2xl border border-[var(--sg-gold)]/25 bg-[var(--sg-gold-soft)] text-[var(--sg-gold)] sm:h-[76px] sm:w-[76px]">
              <span className="text-lg leading-none" aria-hidden="true">
                ✎
              </span>
              <span className="mt-1 text-[10px] tracking-[0.2em]">信笺</span>
            </div>
          )}

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-full bg-[var(--sg-rose-soft)] px-2.5 py-0.5 text-[11px] font-medium tracking-[0.14em] text-[var(--sg-rose)]">
                <span aria-hidden="true">✦</span>
                <span>{recall.badge}</span>
              </span>
              <span className="font-[var(--font-mono)] text-[11px] tracking-wider text-[var(--sg-gold)]">
                {item.kind === 'photo' && item.photo.location ? `${item.photo.location} · ` : ''}
                {formatDisplayDate(item.date)}
              </span>
              {item.yearsAgo > 0 && (
                <span className="text-[11px] text-[var(--sg-ink-faint)]">
                  · {item.yearsAgo === 1 ? '去年今日' : `${item.yearsAgo} 年前`}
                </span>
              )}
            </div>

            <p className="mt-1.5 truncate text-sm tracking-wide text-[var(--sg-ink)] transition-colors group-hover:text-[var(--sg-rose)] sm:text-[15px]">
              {titleText}
            </p>

            <p className="mt-0.5 text-xs text-[var(--sg-ink-soft)]">
              {recall.headline}
              {total > 1 ? ` · 第 ${safeIdx + 1}/${total}` : ''}
            </p>
          </div>
        </button>

        <div className="flex shrink-0 items-center justify-end gap-2">
          <button
            type="button"
            onClick={openCurrent}
            className="sg-btn-primary cursor-pointer rounded-full px-4 py-1.5 text-xs tracking-[0.16em]"
          >
            重温
          </button>

          {total > 1 && (
            <button
              type="button"
              onClick={() => setActiveIdx((idx) => (idx + 1) % total)}
              className="sg-btn-ghost cursor-pointer rounded-full px-3.5 py-1.5 text-xs tracking-wider"
            >
              换一条
            </button>
          )}

          <button
            type="button"
            onClick={() => setDismissed(true)}
            aria-label="收起今日回忆"
            title="暂时收起"
            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-xs text-[var(--sg-ink-faint)] transition-colors hover:bg-[var(--sg-bg-soft)] hover:text-[var(--sg-ink)]"
          >
            ✕
          </button>
        </div>
      </div>
    </div>
  )
}
