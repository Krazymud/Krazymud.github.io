import type { QnaEntry } from '../../vault/types'

// Keep the existing vault schema. The entry id is also the per-role merge key.
// Legacy q01…q40 entries have no date suffix and keep their original ids on edit.
export function questionKey(id: string) {
  return id.replace(/@\d{4}-\d\d-\d\d$/, '')
}

export function roundId(entries: QnaEntry[], key: string, date: string) {
  const base = questionKey(key)
  const dated = `${base}@${date}`
  if (entries.some(e => e.id === dated)) return dated
  return entries.find(e => e.id === base && e.date === date)?.id ?? dated
}

export function previousRounds(entries: QnaEntry[], id: string, date: string) {
  const base = questionKey(id)
  return entries.filter(e => questionKey(e.id) === base && e.date < date &&
    e.girl?.text.trim() && e.boy?.text.trim()).sort((a, b) => b.date.localeCompare(a.date))
}
