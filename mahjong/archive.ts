import { useCallback, useEffect, useRef, useState } from 'react'
import type { Replay } from './replay'
import { collect, type Honors } from './honors'

export const historyLimit = 40
const database = 'zhujian.mahjong.history.v1'

export function mergeHistory(records: Replay[], incoming: Replay[]) {
  const rows = new Map(records.map(record => [record.id, record]))
  for (const r of incoming) rows.set(r.id,r)
  return [...rows.values()].sort((a,b) => b.started - a.started || a.id.localeCompare(b.id)).slice(0,historyLimit)
}

// Read, merge and trim in one transaction so concurrent tabs cannot discard
// each other's records or duplicate a hand on reconnect.
export function archive(incoming: Replay[] | 'clear' = [], found?:(h:Honors)=>void): Promise<Replay[]> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(database, 2)
    open.onupgradeneeded = event => {
      if (event.oldVersion===0) open.result.createObjectStore('hands', { keyPath:'id' })
      open.result.createObjectStore('honors')
    }
    open.onerror = () => reject(open.error)
    open.onblocked = () => reject(Error('牌谱存储暂不可用'))
    open.onsuccess = () => {
      const db = open.result
      const tx = db.transaction(['hands','honors'], 'readwrite')
      const store = tx.objectStore('hands')
      const awards = tx.objectStore('honors')
      let honors:Honors={}
      let rows: Replay[] = []
      tx.oncomplete = () => { db.close(); found?.(honors); resolve(rows) }
      tx.onabort = () => { db.close(); reject(tx.error) }
      if (incoming === 'clear') {
        store.clear()
        awards.clear()
        return
      }
      const previous=awards.get('earned')
      const query = store.getAll()
      query.onsuccess = () => {
        const saved = query.result as Replay[]
        // Keep the first unlock date, never names, tokens or old tile lists.
        const all=new Map([...saved,...incoming].map(r=>[r.id,r]))
        honors=collect(previous.result??{},[...all.values()])
        awards.put(honors,'earned')
        rows = mergeHistory(saved, incoming)
        const keep = new Set(rows.map(r => r.id))
        for (const r of saved) if (!keep.has(r.id)) store.delete(r.id)
        for (const r of incoming) if (keep.has(r.id)) store.put(r)
      }
    }
  })
}

export function useArchive() {
  const [honors,setHonors] = useState<Honors>({})
  const [records, setRecords] = useState<Replay[]>([])
  const [temporary, setTemporary] = useState(false)
  const revision = useRef(0)
  const update = useCallback((incoming: Replay[] | 'clear') => {
    const stamp = ++revision.current
    if (incoming !== 'clear' && incoming.length) setRecords(old => mergeHistory(old,incoming))
    void archive(incoming,h=>{ if(revision.current===stamp) setHonors(h) }).then(rows => {
      if (revision.current !== stamp) return
      setRecords(old => incoming === 'clear' ? [] : mergeHistory(old,rows))
      setTemporary(false)
    }).catch(() => {
      if (revision.current !== stamp) return
      if (incoming === 'clear') setRecords([])
      setHonors(old=>incoming==='clear'?{}:collect(old,incoming))
      setTemporary(true)
    })
  },[])
  useEffect(() => { update([]) },[update])
  return { records, temporary, update, honors }
}
