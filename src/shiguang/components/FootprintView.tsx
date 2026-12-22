import { TravelGlobe } from './TravelGlobe'
import { mileage } from '../lib/globeMath'
import { Thumbnail } from './Thumbnail'
import { useMemo, useState } from 'react'
import type { PhotoEntry } from '../../vault/types'
import { getCityCoords } from '../lib/cityLookup'
import { formatDisplayDate } from '../lib/imagePrep'

export interface CityFootprint {
  city: string
  coords: { lat: number; lon: number } | null
  firstDate: string
  latestDate: string
  items: { photo: PhotoEntry; globalIndex: number }[]
}

export function aggregateCityFootprints(photos: PhotoEntry[]): CityFootprint[] {
  const byCity = new Map<string, CityFootprint>()

  photos.forEach((photo, globalIndex) => {
    const raw = photo.location?.trim() || ''
    if (!raw) return
    const existing = byCity.get(raw)
    if (!existing) {
      byCity.set(raw, {
        city: raw,
        coords: getCityCoords(raw),
        firstDate: photo.date,
        latestDate: photo.date,
        items: [{ photo, globalIndex }],
      })
    } else {
      existing.items.push({ photo, globalIndex })
      if (photo.date && (!existing.firstDate || photo.date < existing.firstDate))
        existing.firstDate = photo.date
      if (photo.date && photo.date > existing.latestDate) existing.latestDate = photo.date
    }
  })

  return [...byCity.values()].sort(
    (a, b) => b.items.length - a.items.length || b.latestDate.localeCompare(a.latestDate),
  )
}

interface FootprintViewProps {
  photos: PhotoEntry[]
  onOpenPhoto: (index: number) => void
}

export function FootprintView({ photos, onOpenPhoto }: FootprintViewProps) {
  const footprints = useMemo(() => aggregateCityFootprints(photos), [photos])
  const [selectedCity, setSelectedCity] = useState<string | null>(null)

  const plottable = useMemo(
    () =>
      footprints
        .filter((f): f is CityFootprint & { coords: { lat: number; lon: number } } => f.coords !== null)
        .sort((a, b) => a.firstDate.localeCompare(b.firstDate)),
    [footprints],
  )

  const [timeline, setTimeline] = useState(false)
  const [playing, setPlaying] = useState(false)
  const ordered = timeline
    ? [...footprints].sort((a, b) => a.firstDate.localeCompare(b.firstDate))
    : footprints
  const dates = footprints
    .flatMap((f) => [f.firstDate, f.latestDate])
    .filter(Boolean)
    .sort()
  function toggle(city: string) {
    setPlaying(false)
    setSelectedCity((current) => (current === city ? null : city))
  }

  const activeGroup = footprints.find((f) => f.city === selectedCity) ?? null

  if (footprints.length === 0) {
    return (
      <div
        data-testid="footprint-view"
        className="sg-card mx-auto my-10 max-w-lg rounded-3xl px-8 py-12 text-center"
      >
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[var(--sg-gold-soft)] text-xl text-[var(--sg-gold)]">
          ✦
        </div>
        <h2 className="mt-4 text-base tracking-wide text-[var(--sg-ink)]">还没有点亮第一枚城市邮戳</h2>
        <p className="mt-2 text-xs leading-relaxed text-[var(--sg-ink-soft)]">
          以后传新照片时会自动识别 GPS 城市；点开现有照片「翻看背面 → 编辑详情」，也能随时把去过的城市补进来。
        </p>
      </div>
    )
  }

  return (
    <div data-testid="footprint-view" className="space-y-8">
      <section className="sg-card overflow-hidden rounded-[26px] p-3 sm:p-5">
        <header className="flex flex-wrap items-end justify-between gap-2 px-2 py-3">
          <div>
            <p className="text-[10px] tracking-[.26em] text-[var(--sg-gold)]">TRAVEL JOURNAL</p>
            <h2 className="mt-1 text-base text-[var(--sg-ink)]">
              点亮了 {footprints.length} 座城市 · 共 {footprints.reduce((n, f) => n + f.items.length, 0)}{' '}
              帧足迹
            </h2>
          </div>
          <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[var(--sg-ink-soft)]">
            {dates.length > 0 && (
              <span className="whitespace-nowrap">
                {formatDisplayDate(dates[0])} — {formatDisplayDate(dates[dates.length - 1])} ·
              </span>
            )}
            <span className="whitespace-nowrap">
              跨城约 {Math.round(mileage(plottable)).toLocaleString()} 公里
            </span>
          </p>
        </header>
        {plottable.length ? (
          <TravelGlobe
            stops={plottable}
            selected={selectedCity}
            select={setSelectedCity}
            playing={playing}
            play={setPlaying}
          />
        ) : (
          <p className="rounded-xl bg-[var(--sg-gold-soft)] p-5 text-sm">
            这些地点暂未定位，仍可点开邮戳翻看照片。
          </p>
        )}
      </section>
      <div className="flex items-center gap-3 text-xs">
        <h3 className="mr-auto text-sm">城市邮戳</h3>
        {['照片数', '时间线'].map((title, i) => (
          <button
            type="button"
            key={title}
            aria-pressed={timeline === !!i}
            onClick={() => setTimeline(!!i)}
            className="cursor-pointer rounded-full px-3 py-2 aria-pressed:bg-[var(--sg-gold-soft)]"
          >
            {title}
          </button>
        ))}
      </div>
      {/* Passport Stamp Cards */}
      <div
        data-testid="footprint-passport"
        className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 md:grid-cols-4"
      >
        {ordered.map((fp) => {
          const isActive = selectedCity === fp.city
          const cover = fp.items[0]
          return (
            <button
              key={fp.city}
              type="button"
              aria-pressed={isActive}
              onClick={() => toggle(fp.city)}
              className={`sg-card flex cursor-pointer items-center gap-3 rounded-2xl p-3.5 text-left transition-all ${
                isActive
                  ? 'border-[var(--sg-rose)] ring-2 ring-[var(--sg-rose-soft)]'
                  : 'hover:-translate-y-0.5'
              }`}
            >
              <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-full border border-dashed border-[var(--sg-rose)]/55 bg-[var(--sg-rose-soft)]/50">
                {cover && (
                  <Thumbnail
                    blobKey={cover.photo.thumb}
                    alt={fp.city}
                    className="h-full w-full object-cover"
                  />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium tracking-wide text-[var(--sg-ink)]">{fp.city}</p>
                <p className="mt-0.5 font-[var(--font-mono)] text-[10px] text-[var(--sg-gold)]">
                  {!fp.coords && <span className="mr-1 rounded bg-[var(--sg-gold-soft)] px-1">未定位</span>}
                  {fp.items.length} 帧 · {formatDisplayDate(fp.firstDate)}
                </p>
              </div>
            </button>
          )
        })}
      </div>

      {/* Selected city photo strip */}
      {activeGroup && (
        <div className="sg-card sg-animate-in rounded-[26px] p-5 sm:p-6">
          <div className="mb-4 flex items-center justify-between">
            <h3 className="text-base tracking-wider text-[var(--sg-ink)]">
              在「{activeGroup.city}」的 {activeGroup.items.length} 帧回忆
            </h3>
            <button
              type="button"
              onClick={() => toggle(activeGroup.city)}
              className="cursor-pointer text-xs text-[var(--sg-ink-faint)] hover:text-[var(--sg-rose)]"
            >
              收起
            </button>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {activeGroup.items.map(({ photo, globalIndex }) => {
              return (
                <button
                  key={photo.source}
                  type="button"
                  onClick={() => onOpenPhoto(globalIndex)}
                  className="group cursor-pointer overflow-hidden rounded-xl border border-[var(--sg-line)] bg-[var(--sg-bg-soft)] text-left"
                >
                  <div className="aspect-square overflow-hidden">
                    <Thumbnail
                      blobKey={photo.thumb}
                      alt={photo.caption || activeGroup.city}
                      className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                    />
                  </div>
                  <p className="truncate px-2 py-1.5 text-[11px] text-[var(--sg-ink-soft)]">
                    {photo.caption || formatDisplayDate(photo.date)}
                  </p>
                </button>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
