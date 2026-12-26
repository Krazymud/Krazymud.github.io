import { useCallback, useEffect, useRef, useState } from 'react'
import type { EncryptedObject, TableChannel } from '../../vault/tableChannel'
import { newId } from './engine'
import { other, type Seat } from './rules'
import { TABLE_PROPS, type TableProp } from './tableInteractions'

export type ReactionKind = TableProp | 'pet'
export type Reaction = { id: string; match: string; hand: number; from: Seat; kind: ReactionKind; at: number }
const ttl = 25000
const backlog = 12

export function recentReactions(
  value: unknown,
  match: string,
  hand: number,
  from: Seat,
  now = Date.now(),
): Reaction[] {
  const events = (value as { events?: Reaction[] } | null)?.events
  if (!Array.isArray(events)) return []
  return events
    .filter(
      (e) =>
        e &&
        typeof e.id === 'string' &&
        /^[a-f0-9]{32}$/.test(e.id) &&
        e.match === match &&
        e.hand === hand &&
        e.from === from &&
        Number.isFinite(e.at) &&
        Math.abs(e.at - now) <= ttl &&
        (e.kind === 'pet' || TABLE_PROPS.some((p) => p.id === e.kind)),
    )
    .slice(-backlog)
}

// One encrypted mailbox per seat. No writes to the turn log, even if a player
// throws a peanut while the other seat is saving a discard or a kong.
export async function postReaction(port: EncryptedObject, event: Reaction, active: () => boolean) {
  for (let attempt = 0; attempt < 3; attempt++) {
    if (!active() || Date.now() - event.at > ttl) return
    try {
      const { tag, data } = await port.read()
      const events = recentReactions(data, event.match, event.hand, event.from)
      if (events.some((row) => row.id === event.id) || !active()) return
      await port.write({ events: [...events, event].slice(-backlog) }, tag)
      return
    } catch (error) {
      if (attempt === 2) throw error
      await new Promise((resolve) => window.setTimeout(resolve, 180 * (attempt + 1)))
    }
  }
}

const seenKey = 'shiguang.mahjong.reactions.seen'
function seenIds(): Set<string> {
  try {
    const ids = JSON.parse(sessionStorage.getItem(seenKey) ?? '[]')
    if (Array.isArray(ids)) return new Set(ids.slice(-32))
  } catch {
    /* In-memory deduplication still works. */
  }
  return new Set()
}

export function useReactions(
  ports: TableChannel['reactions'],
  match: string | null,
  hand: number,
  seat: Seat,
  paused: boolean,
) {
  const [incoming, receive] = useState<Reaction | null>(null)
  const [issue, report] = useState('')
  const [seen] = useState(seenIds)
  const sendRef = useRef<((kind: ReactionKind) => void) | null>(null)
  const pausedRef = useRef(paused)
  pausedRef.current = paused
  const send = useCallback((kind: ReactionKind) => sendRef.current?.(kind), [])
  useEffect(() => {
    receive(null)
    report('')
    if (!ports || !match) return
    let live = true,
      reading = false,
      tag: string | null = null
    let readFails = 0,
      lastPlay = 0
    let request: AbortController | undefined
    let tail = Promise.resolve()
    const queue: Reaction[] = []
    const peer = other(seat)
    const play = () => {
      if (!live || document.hidden || pausedRef.current || Date.now() - lastPlay < 2400) return
      while (queue.length) {
        const event = queue.shift()!
        if (Date.now() - event.at > ttl) continue
        seen.add(event.id)
        if (seen.size > 32) seen.delete(seen.values().next().value!)
        try {
          sessionStorage.setItem(seenKey, JSON.stringify([...seen]))
        } catch {
          /* Optional. */
        }
        receive(event)
        lastPlay = Date.now()
        return
      }
    }
    const poll = async () => {
      if (reading || !live || document.hidden || !navigator.onLine) return
      reading = true
      try {
        request = new AbortController()
        const res = await ports[peer].read(tag, request.signal)
        if (!live) return
        if (readFails >= 3) report((prev) => (prev.startsWith('暂时收不到') ? '' : prev))
        readFails = 0
        if (res.tag !== tag) {
          tag = res.tag
          for (const event of recentReactions(res.data, match, hand, peer)) {
            if (!seen.has(event.id) && !queue.some((row) => row.id === event.id)) queue.push(event)
          }
          play()
        }
      } catch {
        if (live && !request?.signal.aborted && ++readFails === 3) report('暂时收不到对方互动，正在重连')
      } finally {
        reading = false
      }
    }
    sendRef.current = (kind) => {
      const e = { id: newId(), match, hand, from: seat, kind, at: Date.now() }
      tail = tail
        .then(async () => {
          await postReaction(ports[seat], e, () => live)
          if (live) report((prev) => (prev.startsWith('互动未送达') ? '' : prev))
        })
        .catch(() => {
          if (live) report('互动未送达，可稍后再试')
        })
    }
    void poll()
    const cancel = () => request?.abort()
    const refresh = () => {
      if (document.hidden) cancel()
      else void poll()
    }
    const timer = window.setInterval(refresh, 1100)
    const delivery = window.setInterval(play, 250)
    document.addEventListener('visibilitychange', refresh)
    window.addEventListener('online', refresh)
    window.addEventListener('pagehide', cancel)
    window.addEventListener('offline', cancel)
    return () => {
      live = false
      cancel()
      window.removeEventListener('pagehide', cancel)
      window.removeEventListener('offline', cancel)
      sendRef.current = null
      window.clearInterval(timer)
      window.clearInterval(delivery)
      document.removeEventListener('visibilitychange', refresh)
      window.removeEventListener('online', refresh)
    }
  }, [ports, match, hand, seat, seen])
  return { send, issue, incoming: incoming && incoming.match === match && incoming.hand === hand ? incoming : null }
}
