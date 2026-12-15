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
      if (photo.date && photo.date < existing.firstDate) existing.firstDate = photo.date
      if (photo.date && photo.date > existing.latestDate) existing.latestDate = photo.date
    }
  })

  return [...byCity.values()].sort(
    (a, b) => b.items.length - a.items.length || b.latestDate.localeCompare(a.latestDate),
  )
}

interface FootprintViewProps {
  photos: PhotoEntry[]
  thumbUrls: Record<string, string>
  onOpenPhoto: (index: number) => void
}

export function FootprintView({ photos, thumbUrls, onOpenPhoto }: FootprintViewProps) {
  const footprints = useMemo(() => aggregateCityFootprints(photos), [photos])
  const [selectedCity, setSelectedCity] = useState<string | null>(null)

  const plottable = useMemo(
    () =>
      footprints
        .filter((f): f is CityFootprint & { coords: { lat: number; lon: number } } => f.coords !== null)
        .sort((a, b) => a.firstDate.localeCompare(b.firstDate)),
    [footprints],
  )

  const projected = useMemo(() => {
    if (plottable.length === 0) return []
    const W = 680
    const H = 300
    const padX = 72
    const padY = 48

    const lons = plottable.map((c) => c.coords.lon)
    const lats = plottable.map((c) => c.coords.lat)
    const minLon = Math.min(...lons)
    const maxLon = Math.max(...lons)
    const minLat = Math.min(...lats)
    const maxLat = Math.max(...lats)
    const spanLon = Math.max(4, maxLon - minLon)
    const spanLat = Math.max(3, maxLat - minLat)

    return plottable.map((c) => {
      const x =
        plottable.length === 1
          ? W / 2
          : padX + ((c.coords.lon - minLon) / spanLon) * (W - padX * 2)
      const y =
        plottable.length === 1
          ? H / 2
          : H - padY - ((c.coords.lat - minLat) / spanLat) * (H - padY * 2)
      return { ...c, x, y }
    })
  }, [plottable])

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
      {/* Stylized Coordinate Constellation Map */}
      {projected.length > 0 && (
        <div className="sg-card relative overflow-hidden rounded-[26px] p-5 sm:p-6">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="font-[var(--font-latin)] text-[10px] tracking-[0.24em] text-[var(--sg-ink-faint)] uppercase">
                Travel Trajectory
              </p>
              <h2 className="mt-0.5 text-base tracking-wider text-[var(--sg-ink)]">
                点亮了 {footprints.length} 座城市 · 共 {footprints.reduce((n, f) => n + f.items.length, 0)} 帧足迹
              </h2>
            </div>
            <span className="text-[11px] text-[var(--sg-ink-faint)]">点击城市节点筛选回忆</span>
          </div>

          <div className="overflow-hidden rounded-2xl border border-[var(--sg-line)] bg-[var(--sg-bg-soft)]/55">
            <svg viewBox="0 0 680 300" className="h-52 w-full sm:h-64" role="img" aria-label="双人城市足迹星图">
              {/* Subtle longitude/latitude grid hairlines */}
              <g stroke="currentColor" className="text-[var(--sg-line)]" strokeWidth="1" strokeDasharray="3 5">
                <line x1="0" y1="75" x2="680" y2="75" />
                <line x1="0" y1="150" x2="680" y2="150" />
                <line x1="0" y1="225" x2="680" y2="225" />
                <line x1="170" y1="0" x2="170" y2="300" />
                <line x1="340" y1="0" x2="340" y2="300" />
                <line x1="510" y1="0" x2="510" y2="300" />
              </g>

              {/* Dashed chronological trajectory */}
              {projected.length > 1 && (
                <polyline
                  fill="none"
                  stroke="var(--sg-gold)"
                  strokeOpacity="0.65"
                  strokeWidth="1.8"
                  strokeDasharray="5 5"
                  points={projected.map((p) => `${p.x},${p.y}`).join(' ')}
                />
              )}

              {/* City pins */}
              {projected.map((p) => {
                const isActive = selectedCity === p.city
                return (
                  <g
                    key={p.city}
                    onClick={() => setSelectedCity((cur) => (cur === p.city ? null : p.city))}
                    className="cursor-pointer"
                  >
                    <circle
                      cx={p.x}
                      cy={p.y}
                      r={isActive ? 16 : 12}
                      fill="var(--sg-rose)"
                      fillOpacity={isActive ? 0.25 : 0.14}
                    />
                    <circle
                      cx={p.x}
                      cy={p.y}
                      r={isActive ? 6 : 4.5}
                      fill={isActive ? 'var(--sg-rose)' : 'var(--sg-gold)'}
                      stroke="#fffdf9"
                      strokeWidth="1.5"
                    />
                    <text
                      x={p.x}
                      y={p.y - 12}
                      textAnchor="middle"
                      className="fill-[var(--sg-ink)] text-[11px] font-medium"
                    >
                      {p.city}
                    </text>
                  </g>
                )
              })}
            </svg>
          </div>
        </div>
      )}

      {/* Passport Stamp Cards */}
      <div data-testid="footprint-passport" className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 md:grid-cols-4">
        {footprints.map((fp) => {
          const isActive = selectedCity === fp.city
          const cover = fp.items[0]
          const coverThumb = cover ? thumbUrls[cover.photo.thumb] : ''
          return (
            <button
              key={fp.city}
              type="button"
              onClick={() => setSelectedCity((cur) => (cur === fp.city ? null : fp.city))}
              className={`sg-card flex cursor-pointer items-center gap-3 rounded-2xl p-3.5 text-left transition-all ${
                isActive ? 'border-[var(--sg-rose)] ring-2 ring-[var(--sg-rose-soft)]' : 'hover:-translate-y-0.5'
              }`}
            >
              <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-full border border-dashed border-[var(--sg-rose)]/55 bg-[var(--sg-rose-soft)]/50">
                {coverThumb ? (
                  <img src={coverThumb} alt={fp.city} className="h-full w-full object-cover" />
                ) : (
                  <span className="text-xs font-medium text-[var(--sg-rose)]">{fp.city.slice(0, 2)}</span>
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium tracking-wide text-[var(--sg-ink)]">{fp.city}</p>
                <p className="mt-0.5 font-[var(--font-mono)] text-[10px] text-[var(--sg-gold)]">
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
              onClick={() => setSelectedCity(null)}
              className="cursor-pointer text-xs text-[var(--sg-ink-faint)] hover:text-[var(--sg-rose)]"
            >
              收起
            </button>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {activeGroup.items.map(({ photo, globalIndex }) => {
              const url = thumbUrls[photo.thumb]
              return (
                <button
                  key={photo.source}
                  type="button"
                  onClick={() => onOpenPhoto(globalIndex)}
                  className="group cursor-pointer overflow-hidden rounded-xl border border-[var(--sg-line)] bg-[var(--sg-bg-soft)] text-left"
                >
                  <div className="aspect-square overflow-hidden">
                    {url ? (
                      <img
                        src={url}
                        alt={photo.caption || activeGroup.city}
                        className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                      />
                    ) : (
                      <div className="sg-shimmer h-full w-full" />
                    )}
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
