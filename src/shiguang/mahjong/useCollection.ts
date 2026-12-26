import { useCallback, useEffect, useRef, useState } from 'react'
import type { TableChannel } from '../../vault/tableChannel'
import { emptyCollection, mergeCollection, parseCollection, type MahjongCollection } from './collection'

type SaveState = 'loading' | 'ready' | 'saving' | 'failed' | 'unreadable'
type CloudState = 'local' | 'pending' | 'synced' | 'retry'

// A remote merge and an in-progress local click can overlap. Always merge with
// the latest value, serialize disk writes, and acknowledge only the saved value.
export function useCollection(io: TableChannel, online: boolean, watching: boolean) {
  const [collection, setCollection] = useState(emptyCollection)
  const [saveState, setSave] = useState<SaveState>('loading')
  const [cloud, setCloud] = useState<CloudState>('local')
  const [retryCount, retryLoad] = useState(0)
  const current = useRef(collection)
  const saved = useRef<MahjongCollection | null>(null)
  const kick = useRef<() => void>(() => {})
  const ready = saveState !== 'loading' && saveState !== 'unreadable'
  const commit = useCallback(
    (next: MahjongCollection) => {
      current.current = next
      setCollection(next)
      setSave('saving')
      if (online) setCloud('pending')
      const done = io.collection?.saveLocal(next) ?? Promise.resolve()
      void done.then(
        () => {
          if (current.current !== next) return
          saved.current = next
          setSave('ready')
          kick.current()
        },
        () => {
          if (current.current === next) setSave('failed')
        },
      )
    },
    [io, online],
  )

  useEffect(() => {
    let live = true
    setSave('loading')
    void (io.collection?.loadLocal() ?? Promise.resolve(null))
      .then((data) => {
        if (!live) return
        const value = parseCollection(data)
        current.current = saved.current = value
        setCollection(value)
        setSave('ready')
      })
      .catch(() => {
        if (live) setSave('unreadable')
      })
    return () => {
      live = false
    }
  }, [io, retryCount])

  useEffect(() => {
    const remote = io.sharedCollection
    if (!online || !remote || !ready) {
      setCloud('local')
      return
    }
    let live = true,
      running = false,
      again = false,
      tag: string | null = null
    let request: AbortController | undefined
    let snapshot: MahjongCollection = emptyCollection()
    let timer = 0
    const same = (a: MahjongCollection, b: MahjongCollection) => JSON.stringify(a) === JSON.stringify(b)
    const poll = async () => {
      if (!live || document.hidden) return
      if (running) {
        again = true
        return
      }
      running = true
      window.clearTimeout(timer)
      try {
        if (!navigator.onLine) throw Error('offline')
        for (let attempt = 0; attempt < 3 && live; attempt++) {
          request = new AbortController()
          const res = await remote.read(tag, request.signal)
          if (!live) return
          if (res.tag !== tag || !res.tag) {
            snapshot = parseCollection(res.data)
            tag = res.tag
          }
          const local = current.current
          if (local !== saved.current) return
          const merged = mergeCollection(local, snapshot)
          if (!same(local, merged)) {
            if (live) commit(merged)
            return
          }
          if (!same(snapshot, merged)) {
            try {
              tag = await remote.write(merged, tag)
              snapshot = merged
            } catch (error) {
              if (attempt < 2) continue
              throw error
            }
          }
          if (live && current.current === local) setCloud('synced')
          return
        }
      } catch {
        if (live && !request?.signal.aborted) setCloud('retry')
      } finally {
        running = false
        if (live) {
          timer = window.setTimeout(poll, again ? 0 : watching ? 2200 : 15000)
          again = false
        }
      }
    }
    const cancel = () => request?.abort()
    const refresh = () => {
      if (document.hidden) cancel()
      else void poll()
    }
    kick.current = refresh
    refresh()
    window.addEventListener('online', refresh)
    window.addEventListener('pagehide', cancel)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      live = false
      cancel()
      window.removeEventListener('pagehide', cancel)
      window.clearTimeout(timer)
      kick.current = () => {}
      window.removeEventListener('online', refresh)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [io, online, ready, commit, watching])

  const retry = () => {
    if (saveState === 'unreadable') retryLoad((n) => n + 1)
    else if (saveState === 'failed') commit(current.current)
    else kick.current()
  }
  return { collection, current, commit, saveState, cloud, retry, ready }
}
