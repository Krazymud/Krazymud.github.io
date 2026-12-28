import { useEffect, useRef, useState } from 'react'
import { actor, deal, play, type Move, type Table } from './game'
import { practice, type Command, type RoomView, type Session } from './protocol'
import type { Mode } from './rules'
import { suggest } from './strategy'

const endpoint = import.meta.env.VITE_MAHJONG_API_URL || '/mahjong/api'
const key = 'zhujian.mahjong.seat.v1'

function restore(): Session | null {
  try {
    const value = JSON.parse(sessionStorage.getItem(key) ?? 'null')
    return /^\d{6}$/.test(value?.code) && /^[\da-f]{48}$/.test(value?.token) ? value : null
  } catch { return null }
}

function save(value: Session | null) {
  try {
    if (value) sessionStorage.setItem(key, JSON.stringify(value))
    else sessionStorage.removeItem(key)
  } catch { /* Private browsing may disable session storage. */ }
}

class RequestError extends Error {
  status = 0
}

async function request(command: Command, session?: Session | null, lifetime?: AbortSignal) {
  const timeout = AbortSignal.timeout(8000)
  const response = await fetch(endpoint, {
    method: 'POST', credentials: 'omit', cache: 'no-store', redirect: 'error',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...session, ...command }),
    signal: lifetime && AbortSignal.any ? AbortSignal.any([lifetime, timeout]) : timeout,
  })
  if (!response.headers.get('content-type')?.includes('application/json')) throw new Error()
  const result = await response.json() as { error?: string; session?: Session; room: RoomView | null }
  if (!response.ok) {
    const error = new RequestError(result.error || '房间暂时不可用。')
    error.status = response.status
    throw error
  }
  return result
}

export function useRoom() {
  const [local, setLocal] = useState<Table | null>(null)
  const [remote, setRemote] = useState<RoomView | null>(null)
  const [session, setSession] = useState(restore)
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [retrying, setRetrying] = useState(false)
  const working = useRef(false)
  const seq = useRef(0)

  function reset() {
    seq.current++
    save(null)
    setSession(null)
    setRemote(null)
    setLocal(null)
    setRetrying(false)
  }

  useEffect(() => {
    if (!session) return
    let loop: AbortController | null = null
    let timer: ReturnType<typeof setTimeout>
    async function poll(signal: AbortSignal) {
      if (signal.aborted) return
      const stamp = seq.current
      if (!working.current) {
        try {
          const { room } = await request({ op: 'poll' }, session, signal)
          if (!signal.aborted && stamp === seq.current) {
            setRemote(room)
            setRetrying(false)
          }
        } catch (err) {
          if (signal.aborted) return
          if (stamp === seq.current && err instanceof RequestError && [403, 404].includes(err.status)) {
            reset()
            setNotice(err.message)
            return
          }
          if (stamp === seq.current) setRetrying(true)
        }
      }
      if (!signal.aborted) timer = setTimeout(() => poll(signal), document.hidden ? 4500 : 650)
    }

    // WebKit can refuse a new cross-origin fetch between beforeunload and
    // pagehide. Pause only the poller, keeping the seat for a reload or BFCache.
    function pause() {
      clearTimeout(timer)
      loop?.abort()
      loop = null
    }
    function resume() {
      if (loop) return
      loop = new AbortController()
      void poll(loop.signal)
    }
    window.addEventListener('beforeunload', pause)
    window.addEventListener('pagehide', pause)
    window.addEventListener('pageshow', resume)
    resume()
    return () => {
      pause()
      window.removeEventListener('beforeunload', pause)
      window.removeEventListener('pagehide', pause)
      window.removeEventListener('pageshow', resume)
    }
  }, [session])

  useEffect(() => {
    if (!local || local.result || actor(local) === 0) return
    const timer = setTimeout(() => setLocal(play(local, suggest(local))), local.offer ? 260 : 880)
    return () => clearTimeout(timer)
  }, [local])

  async function send(command: Command) {
    if (working.current) return
    setNotice('')
    if (local) {
      if (command.op === 'play') setLocal(play(local, command.move))
      if (command.op === 'next') setLocal(deal(local.mode, local))
      if (command.op === 'leave') reset()
      return
    }
    working.current = true
    setBusy(true)
    seq.current++
    try {
      const result = await request(command, session)
      if (result.session) {
        save(result.session)
        setSession(result.session)
        if (location.search) history.replaceState(null, '', location.pathname)
      }
      setRemote(result.room)
      setRetrying(false)
    } catch (err) {
      if (command.op !== 'leave') {
        setNotice(err instanceof RequestError ? err.message : session
          ? '连接暂时中断，正在同步牌局。' : '联机服务未连接。你仍可选择单人练习。')
      }
    } finally {
      if (command.op === 'leave') reset()
      working.current = false
      setBusy(false)
    }
  }

  const room = local ? practice(local) : remote
  return {
    room, busy, notice, setNotice, retrying, reset, connecting: !!session && !remote,
    solo: (mode: Mode) => { setNotice(''); setLocal(deal(mode)) },
    send,
    act: (move: Move) => room && send({ op: 'play', version: room.version, move }),
  }
}
