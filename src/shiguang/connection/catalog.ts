import type { ListContent, PartnerRole, VaultManifest } from '../../vault/types'
import type { WishTarget } from '../pet/PetContext'
import { formatLocalIsoDate } from '../lib/imagePrep'

export const categories = ['照片','信件','问答','清单','回应','合拍','心情','互动'] as const
export type Row = {
  id: string
  kind: typeof categories[number]
  title: string
  date: string
  detail?: string
  blob?: string
  source?: string
  wish?: WishTarget
  at?: number
  notify?: boolean
}
const day = (at: number) => formatLocalIsoDate(new Date(at))
const labels = { poke: '戳了戳你', hug: '给你一个隔空抱抱', heart: '送你一颗心' }

export function catalog(v: VaultManifest, role: PartnerRole, today: string) {
  const other = role === 'girl' ? 'boy' : 'girl'
  const rows: Row[] = []
  const photos = new Map(v.photos.map(p => [p.source, p]))
  for (const p of v.photos) rows.push({
    id: 'photo/' + p.source, kind: '照片', title: p.caption || '一张照片', date: p.date,
    source: p.source, detail: [p.location, p.backNote].filter(Boolean).join(' · '),
    at: p.author === other ? p.createdAt : undefined, notify: true,
  })
  for (const n of v.notes) {
    if (n.unlockAt && n.unlockAt > today) continue
    rows.push({ id: 'note/' + n.source, kind: '信件', title: n.title, date: n.date,
      source: n.source, blob: n.blob, at: n.author === other ? n.createdAt : undefined, notify: true })
  }
  for (const q of v.qna ?? []) {
    const answer = q[other]
    const revealed = q.girl?.text.trim() && q.boy?.text.trim()
    rows.push({ id: 'qna/' + q.id, kind: '问答', title: q.question, date: q.date, source: q.id,
      detail: revealed ? [q.girl?.text,q.boy?.text].join(' · ') : '两人写完后揭晓',
      at: answer?.text.trim() ? answer.updatedAt : undefined, notify: answer?.notify })
  }
  for (const p of v.dailyPairs ?? []) {
    const half = p[other]
    if (![half,p[role]].some(side => side && photos.has(side.photoSource))) continue
    rows.push({ id: 'pair/' + p.date, kind: '合拍', title: p.theme, date: p.date,
      detail: [half?.caption,half?.location,p[role]?.caption,p[role]?.location].filter(Boolean).join(' · '),
      at: half?.updatedAt, notify: half?.notify })
  }
  for (const r of v.photoReplies ?? []) {
    const photo = photos.get(r.photoSource)
    if (!photo || r.deleted) continue
    rows.push({ id: 'reply/' + r.id, kind: '回应', title: r.text, date: day(r.createdAt),
      source: r.photoSource, detail: [photo.caption,photo.location,photo.date].filter(Boolean).join(' · '),
      at: r.role === other ? r.createdAt : undefined, notify: r.notify })
  }
  for (const side of ['boy','girl'] as const) {
    const mood = v.moods?.[side]
    if (mood?.text.trim()) rows.push({ id: 'mood/' + side + '/' + mood.updatedAt, kind: '心情',
      title: mood.text, date: day(mood.updatedAt), at: side === other ? mood.updatedAt : undefined, notify: mood.notify })
  }
  for (const s of v.connection?.signals ?? []) {
    if (s.role !== role) rows.push({ id: 'signal/' + s.id, kind: '互动', title: labels[s.kind],
      date: day(s.at), at: s.at, notify: true })
  }
  for (const l of v.lists) rows.push({ id: 'list/' + l.source, kind: '清单', title: l.title,
    date: '', source: l.source, blob: l.blob })
  return rows
}

export function receipt(row: Row) {
  return row.id + '/' + row.at
}

export function inbox(rows: Row[], role: PartnerRole, read: Record<string, number> = {}) {
  return rows.filter(r => r.at !== undefined).sort((a,b) => b.at! - a.at!).map(row => ({
    ...row, unread: !!row.notify && read[role + '/' + receipt(row)] === undefined,
  }))
}

// A wish has no durable ID. Match by content and duplicate occurrence across list edits.
export async function decodeRows(row: Row, bytes: Uint8Array): Promise<Row[]> {
  const text = new TextDecoder().decode(bytes)
  if (row.kind === '信件') return [{ ...row, detail: text }]
  const body = JSON.parse(text) as ListContent
  const counts = new Map<string, number>()
  const items: Row[] = []
  for (const [index, item] of body.items.entries()) {
    const n = counts.get(item.text) ?? 0
    counts.set(item.text, n+1)
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(item.text))
    const key = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2,'0')).join('')
    items.push({ kind: '清单', id: 'wish/' + row.source + '/' + key + '/' + n,
      title: item.text, date: item.doneDate || item.plan?.date || '',
      detail: [row.title,item.memoryNote,item.plan?.date,item.plan?.time,item.plan?.place,item.plan?.note].filter(Boolean).join(' · '),
      wish: { source: row.source!, index, text: item.text } })
  }
  return items.length ? items : [row]
}
