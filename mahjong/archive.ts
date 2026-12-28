import { useCallback, useEffect, useRef, useState } from 'react'
import type { Replay } from './replay'

export const historyLimit = 40
const database = 'zhujian.mahjong.history.v1'

export function mergeHistory(records: Replay[], incoming: Replay[]) {
  const rows = new Map(records.map(record => [record.id, record]))
  for (const r of incoming) rows.set(r.id,r)
  return [...rows.values()].sort((a,b) => b.started - a.started || a.id.localeCompare(b.id)).slice(0,historyLimit)
}

// Read, merge and trim in one transaction so concurrent tabs cannot discard
// each other's records or duplicate a hand on reconnect.
export function archive(incoming: Replay[] | 'clear' = []): Promise<Replay[]> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(database, 1)
    open.onupgradeneeded = () => open.result.createObjectStore('hands', { keyPath:'id' })
    open.onerror = () => reject(open.error)
    open.onblocked = () => reject(Error('牌谱存储暂不可用'))
    open.onsuccess = () => {
      const db = open.result
      const tx = db.transaction('hands', 'readwrite')
      const store = tx.objectStore('hands')
      let rows: Replay[] = []
      tx.oncomplete = () => { db.close(); resolve(rows) }
      tx.onabort = () => { db.close(); reject(tx.error) }
      if (incoming === 'clear') {
        store.clear()
        return
      }
      const query = store.getAll()
      query.onsuccess = () => {
        const saved = query.result as Replay[]
        rows = mergeHistory(saved, incoming)
        const keep = new Set(rows.map(r => r.id))
        for (const r of saved) if (!keep.has(r.id)) store.delete(r.id)
        for (const r of incoming) if (keep.has(r.id)) store.put(r)
      }
    }
  })
}

export function useArchive() {
  const [records, setRecords] = useState<Replay[]>([])
  const [temporary, setTemporary] = useState(false)
  const revision = useRef(0)
  const update = useCallback((incoming: Replay[] | 'clear') => {
    const stamp = ++revision.current
    if (incoming !== 'clear' && incoming.length) setRecords(old => mergeHistory(old,incoming))
    void archive(incoming).then(rows => {
      if (revision.current !== stamp) return
      setRecords(old => incoming === 'clear' ? [] : mergeHistory(old,rows))
      setTemporary(false)
    }).catch(() => {
      if (revision.current !== stamp) return
      if (incoming === 'clear') setRecords([])
      setTemporary(true)
    })
  },[])
  useEffect(() => { update([]) },[update])
  return { records, temporary, update }
}
