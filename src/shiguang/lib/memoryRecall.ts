import type { NoteEntry, PhotoEntry } from '../../vault/types'

export type RecallMode = 'on-this-day' | 'around-this-day' | 'daily-pick'

export type RecalledMemory =
  | {
      kind: 'photo'
      key: string
      date: string
      yearsAgo: number
      photoIndex: number
      photo: PhotoEntry
    }
  | {
      kind: 'note'
      key: string
      date: string
      yearsAgo: number
      note: NoteEntry
    }

export interface RecallResult {
  mode: RecallMode
  badge: string
  headline: string
  items: RecalledMemory[]
}

const DAY_MS = 86_400_000

function parseYmd(iso: string): { y: number; m: number; d: number } | null {
  const match = iso.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!match) return null
  const y = Number(match[1])
  const m = Number(match[2])
  const d = Number(match[3])
  const check = new Date(Date.UTC(y, m - 1, d))
  if (
    check.getUTCFullYear() !== y ||
    check.getUTCMonth() !== m - 1 ||
    check.getUTCDate() !== d
  ) {
    return null
  }
  return { y, m, d }
}

function circularMonthDayDistance(
  todayY: number,
  todayM: number,
  todayD: number,
  itemM: number,
  itemD: number,
): number {
  const todayUtc = Date.UTC(todayY, todayM - 1, todayD)
  let minDays = Infinity
  for (const candYear of [todayY - 1, todayY, todayY + 1]) {
    const check = new Date(Date.UTC(candYear, itemM - 1, itemD))
    if (check.getUTCMonth() !== itemM - 1 || check.getUTCDate() !== itemD) continue
    const diff = Math.round(Math.abs(check.getTime() - todayUtc) / DAY_MS)
    if (diff < minDays) minDays = diff
  }
  return minDays
}

function hashSeed(input: string): number {
  let h = 2166136261
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

function formatYearAgoHeadline(yearsAgo: number, exact: boolean): string {
  if (yearsAgo === 1) return exact ? '去年今日' : '去年这个时候'
  return exact ? `${yearsAgo} 年前的今天` : `${yearsAgo} 年前的这个时候`
}

export function computeMemoryRecall(
  photos: PhotoEntry[],
  notes: NoteEntry[],
  todayIso: string,
): RecallResult | null {
  const visibleNotes = notes.filter(
    (note) => !note.unlockAt || !todayIso || note.unlockAt <= todayIso,
  )
  const pool: RecalledMemory[] = [
    ...photos.map((photo, photoIndex) => ({
      kind: 'photo' as const,
      key: `photo:${photo.source}`,
      date: photo.date,
      yearsAgo: 0,
      photoIndex,
      photo,
    })),
    ...visibleNotes.map((note) => ({
      kind: 'note' as const,
      key: `note:${note.source}`,
      date: note.date,
      yearsAgo: 0,
      note,
    })),
  ]

  if (pool.length === 0) return null

  const today = parseYmd(todayIso)
  if (today) {
    const exactMatches: RecalledMemory[] = []
    const nearbyMatches: { item: RecalledMemory; dist: number }[] = []

    for (const item of pool) {
      const ymd = parseYmd(item.date)
      if (!ymd || ymd.y >= today.y) continue
      const yearsAgo = today.y - ymd.y
      const dist = circularMonthDayDistance(today.y, today.m, today.d, ymd.m, ymd.d)
      if (dist === 0) {
        exactMatches.push({ ...item, yearsAgo })
      } else if (dist <= 3) {
        nearbyMatches.push({ item: { ...item, yearsAgo }, dist })
      }
    }

    if (exactMatches.length > 0) {
      exactMatches.sort((a, b) => a.yearsAgo - b.yearsAgo || a.date.localeCompare(b.date))
      const headline =
        exactMatches.length === 1
          ? formatYearAgoHeadline(exactMatches[0].yearsAgo, true)
          : `${formatYearAgoHeadline(exactMatches[0].yearsAgo, true)} · 共 ${exactMatches.length} 份回忆`
      return {
        mode: 'on-this-day',
        badge: '那年今日',
        headline,
        items: exactMatches,
      }
    }

    if (nearbyMatches.length > 0) {
      nearbyMatches.sort(
        (a, b) =>
          a.dist - b.dist ||
          a.item.yearsAgo - b.item.yearsAgo ||
          a.item.date.localeCompare(b.item.date),
      )
      const items = nearbyMatches.map((entry) => entry.item)
      const headline =
        items.length === 1
          ? formatYearAgoHeadline(items[0].yearsAgo, false)
          : `${formatYearAgoHeadline(items[0].yearsAgo, false)} · 共 ${items.length} 份回忆`
      return {
        mode: 'around-this-day',
        badge: '往年此时',
        headline,
        items,
      }
    }
  }

  const start = hashSeed(todayIso || 'shiguang') % pool.length
  const rotated = [...pool.slice(start), ...pool.slice(0, start)].map((item) => {
    const ymd = parseYmd(item.date)
    const yearsAgo = today && ymd && ymd.y < today.y ? today.y - ymd.y : 0
    return { ...item, yearsAgo }
  })

  return {
    mode: 'daily-pick',
    badge: '今日拾光',
    headline: '挑一帧此刻重温',
    items: rotated,
  }
}
