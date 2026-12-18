import type { ListContent, PhotoEntry, VaultManifest } from '../../vault/types'
import { buildTimeline } from './timeline'

export interface Memory {
  key: string
  date: string
  kind: '照片' | '合拍' | '心愿' | '问答' | '回应' | '信件' | '小窝'
  title: string
  text: string
  pictures: PhotoEntry[]
  noteBlob?: string
}

// Build from the current unlocked snapshot. No copy of the journal is persisted.
export function collectMemories(data: VaultManifest, contents: Record<string, ListContent>, today: string): Memory[] {
  const moments = buildTimeline(data, contents, today)
  const bySource = new Map(data.photos.map(photo => [photo.source, photo]))
  const questions = new Map(data.qna?.map(q => [q.id, q]))
  const notes = new Map(data.notes.map(n => [n.source, n]))
  const pairs = new Map(data.dailyPairs?.map(p => [p.date, p]))
  const listBySource = new Map(data.lists.map(list => [list.source, list]))
  const result: Memory[] = []
  for (const item of moments) {
    if (!item.date || item.date > today) continue
    const { key, date, kind, title, target } = item
    const record: Memory = { key, date, kind, title, text: item.detail ?? '', pictures: [] }
    if (target.type === 'photo') {
      const photo = data.photos[target.index]
      record.pictures.push(photo)
      if (kind === '照片') record.text = [photo.location, photo.backNote].filter(Boolean).join(' · ')
    } else if (target.type === 'pair') {
      const pair = pairs.get(target.date)
      if (!pair?.girl || !pair.boy) continue
      const a = bySource.get(pair.girl.photoSource)
      const b = bySource.get(pair.boy.photoSource)
      if (!a || !b) continue
      record.pictures = [a, b]
      record.text = [pair.girl, pair.boy].map((side, i) =>
        [i ? '他' : '她', side.location, side.caption].filter(Boolean).join(' · ')).join('\n')
    } else if (target.type === 'question') {
      const q = questions.get(target.id)
      if (!q?.girl?.text.trim() || !q.boy?.text.trim()) continue
      record.text = '她 · ' + q.girl.text + '\n他 · ' + q.boy.text
    } else if (target.type === 'note') {
      const note = notes.get(target.id)
      if (!note || (note.unlockAt && note.unlockAt > today)) continue
      record.noteBlob = note.blob
    } else if (target.type === 'wish') {
      const list = listBySource.get(target.wish.source)
      const wish = list && contents[list.hash]?.items[target.wish.index]
      if (!wish?.done || !wish.doneDate) continue
      const photo = wish.photoSource && bySource.get(wish.photoSource)
      if (photo) record.pictures.push(photo)
    }
    result.push(record)
  }
  const careByDate = new Map<string, Set<string>>()
  for (const care of data.sharedHome?.care ?? []) {
    if (care.date > today) continue
    const roles = careByDate.get(care.date) ?? new Set()
    roles.add(care.role)
    careByDate.set(care.date, roles)
  }
  for (const [date, roles] of careByDate) {
    if (roles.size === 2) result.push({ date, key: 'pet/' + date, kind: '小窝', pictures: [],
      title: '今天，我们都回了家', text: '一起照顾了' + (data.sharedHome?.petName?.value || '小猫') + '。' })
  }
  return result.sort((a, b) => a.date.localeCompare(b.date) || a.key.localeCompare(b.key))
}

export function periods(items: Memory[], byYear: boolean, today: string) {
  const size = byYear ? 4 : 7
  return Array.from(new Set([today.slice(0, size), ...items.map(m => m.date.slice(0, size))])).sort().reverse()
}

export function periodTitle(period: string) {
  const [year, month] = period.split('-')
  return year + ' 年' + (month ? ' ' + Number(month) + ' 月' : '')
}

export const MEMORY_LIMIT = 24

// Give every month in a year and each type of memory a chance before filling
// the remaining spaces with dates spread across the selected period.
export function highlightKeys(items: Memory[], byYear: boolean): string[] {
  const limit = byYear ? MEMORY_LIMIT : 12
  if (items.length <= limit) return items.map(item => item.key)
  const selected = new Set<string>()
  const choose = (field: (m: Memory) => string) => {
    const picks = new Map<string, Memory>()
    for (const item of items) {
      const group = field(item)
      const current = picks.get(group)
      if (!current || (!current.pictures.length && item.pictures.length)) picks.set(group, item)
    }
    for (const pick of picks.values()) if (selected.size < limit) selected.add(pick.key)
  }
  if (byYear) choose(item => item.date.slice(0, 7))
  choose(item => item.kind)
  const pool = items.filter(item => !selected.has(item.key))
  const need = limit - selected.size
  for (let i = 0; i < need; i++) selected.add(pool[Math.floor((i + .5) * pool.length / need)].key)
  return items.filter(item => selected.has(item.key)).map(item => item.key)
}

export interface StoryPage extends Omit<Memory, 'kind'> {
  kind: Memory['kind'] | '封面' | '封底'
}

export function storyPages(items: Memory[], period: string, coverKey: string, closing: string): StoryPage[] {
  if (!items.length) return []
  const cover = items.find(item => item.key === coverKey && item.pictures.length) ?? items.find(item => item.pictures.length)
  const year = period.length === 4
  return [
    { kind: '封面', key: 'cover', date: period, title: year ? '这一年，我们' : '这个月的我们',
      text: periodTitle(period) + '   ·   ' + items.length + ' 份回忆', pictures: cover?.pictures.slice(0, 1) ?? [] },
    ...items,
    { kind: '封底', key: 'end', date: period, title: year ? '写给明年的我们' : '写给下个月的我们',
      text: closing.trim() || '下次见面，记得把今天的故事也带上。', pictures: [] },
  ]
}
