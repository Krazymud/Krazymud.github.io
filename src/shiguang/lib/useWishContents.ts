import { useEffect, useRef, useState } from 'react'
import { useDarkroomVault } from '../../darkroom/VaultBridge'
import type { ListContent } from '../../vault/types'

// List bodies stay in memory only. The Today view skips lists with no active plans.
export function useWishContents(plansOnly = false) {
  const { lists, readBlob, loading } = useDarkroomVault()
  const [contents, setContents] = useState<Record<string, ListContent>>({})
  const [failedHashes, setFailedHashes] = useState<Record<string, boolean>>({})
  const [retryTick, retry] = useState(0)
  const cache = useRef(new Map<string, ListContent>())

  useEffect(() => {
    if (loading || !lists?.length) return
    let stopped = false
    const queue = lists.filter(l => (!plansOnly || l.hasPlans) && !cache.current.has(l.hash))
    async function worker() {
      while (!stopped) {
        const entry = queue.shift()
        if (!entry) return
        try {
          const bytes = await readBlob(entry.blob)
          if (stopped) return
          const body = JSON.parse(new TextDecoder().decode(bytes)) as ListContent
          if (!Array.isArray(body?.items)) throw new Error('Invalid wish list')
          cache.current.set(entry.hash, body)
          setContents(prev => ({ ...prev, [entry.hash]: body }))
          setFailedHashes(prev => prev[entry.hash] ? { ...prev, [entry.hash]: false } : prev)
        } catch {
          if (!stopped) setFailedHashes(prev => ({ ...prev, [entry.hash]: true }))
        }
      }
    }
    for (let i = 0; i < 3; i++) void worker()
    return () => { stopped = true }
  }, [lists, readBlob, loading, plansOnly, retryTick])

  const relevant = (lists ?? []).filter(list => !plansOnly || list.hasPlans)
  return {
    contents, failedHashes,
    retryLists: () => { setFailedHashes({}); retry(t => t + 1) },
    loadingLists: loading || relevant.some(list => !contents[list.hash] && !failedHashes[list.hash]),
    partial: relevant.some(list => failedHashes[list.hash]),
  }
}
