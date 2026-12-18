import type { ListContent, ListEntry, VaultManifest, WishPlan } from '../../vault/types'
import type { WishTarget } from '../pet/PetContext'
import { formatLocalIsoDate } from './imagePrep'

export interface PlannedWish extends WishTarget {
  plan: WishPlan
}

export function plannedDates(lists: ListEntry[], contents: Record<string, ListContent>) {
  const plans: PlannedWish[] = []
  for (const list of lists) {
    contents[list.hash]?.items.forEach((item, index) => {
      if (item.plan && !item.done) {
        plans.push({ source: list.source, index, text: item.text, plan: item.plan })
      }
    })
  }
  const sortKey = ({ plan }: PlannedWish) => plan.date + (plan.time || '23:59')
  return plans.sort((a, b) => sortKey(a).localeCompare(sortKey(b)))
}

export const filters = ['全部', '照片', '合拍', '信件', '问答', '心愿', '回应'] as const
export type TimelineFilter = typeof filters[number]

interface Moment {
  key: string
  date: string
  title: string
  detail?: string
  thumb?: string
  kind: Exclude<TimelineFilter, '全部'>
  target:
    | { type: 'photo'; index: number; replySource?: string }
    | { type: 'pair'; date: string }
    | { type: 'note' | 'question'; id: string }
    | { type: 'wish'; wish: WishTarget }
}

// This is a view over the current encrypted library, never a second copy of its contents.
export function buildTimeline(data: VaultManifest, contents: Record<string, ListContent>, today: string): Moment[] {
  const events: Moment[] = []
  const bySource = new Map(data.photos.map((p, index) => [p.source, { p, index }]))
  data.photos.forEach((p, index) => {
    events.push({ key: 'photo/' + p.source, date: p.date, title: p.caption || '一张照片', detail: p.location,
      thumb: p.thumb, kind: '照片', target: { type: 'photo', index } })
  })
  for (const note of data.notes) {
    if (note.unlockAt && note.unlockAt > today) continue
    events.push({ key: 'note/' + note.source, date: note.date, title: note.title || '无题信笺',
      detail: note.audioBlob ? '附有语音' : undefined, kind: '信件', target: { type: 'note', id: note.source } })
  }
  for (const q of data.qna ?? []) {
    if (!q.boy?.text.trim() || !q.girl?.text.trim()) continue
    events.push({ key: 'qna/' + q.id, date: q.date, title: q.question, kind: '问答',
      target: { type: 'question', id: q.id } })
  }
  for (const pair of data.dailyPairs ?? []) {
    events.push({ key: 'pair/' + pair.date, date: pair.date, title: pair.theme,
      kind: '合拍', detail: pair.girl && pair.boy ? '双人明信片' : '一人已留下照片',
      target: { type: 'pair', date: pair.date } })
  }
  for (const reply of data.photoReplies ?? []) {
    const photo = bySource.get(reply.photoSource)
    if (!photo || reply.deleted) continue
    events.push({ key: 'reply/' + reply.id, date: formatLocalIsoDate(new Date(reply.createdAt)),
      title: reply.text, detail: (reply.role === 'girl' ? '女生' : '男生') + '回应了' + (photo.p.caption ? '「' + photo.p.caption + '」' : '一张照片'),
      thumb: photo.p.thumb, kind: '回应', target: { type: 'photo', index: photo.index, replySource: reply.photoSource } })
  }
  for (const list of data.lists) {
    contents[list.hash]?.items.forEach((item, index) => {
      if (!item.done && !item.plan) return
      const wish = { source: list.source, index, text: item.text }
      const detail = [item.done ? '已完成' : '约会计划', item.plan?.time, item.plan?.place,
        item.done ? item.memoryNote : item.plan?.note].filter(Boolean).join(' · ')
      events.push({ key: 'wish/' + list.source + '/' + index,
        date: (item.done ? item.doneDate : item.plan?.date) || '', kind: '心愿',
        title: item.text, detail, thumb: item.photoSource ? bySource.get(item.photoSource)?.p.thumb : undefined,
        target: { type: 'wish', wish } })
    })
  }
  return events.sort((a, b) => b.date.localeCompare(a.date))
}
