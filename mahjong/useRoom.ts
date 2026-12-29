import { useCallback, useEffect, useRef, useState } from 'react'
import type { VoiceBatch, VoiceCommand } from './protocol'
import { readBatch } from './voiceCodec'
import { actor, deal, lastHand, play, type Move, type Table } from './game'
import { advanceDraw, beginDraw, drawView, nextDrawEvent, practicePair, throwFor, type DealerDraw } from './dealer'
import { practice, practiceRoom, type Command, type RoomView, type Session, type Reaction } from './protocol'
import { recordHand, type Replay } from './replay'
import type { Mode } from './rules'
import { suggest } from './strategy'
import { progress, returnNotice, type Progress } from './returnNotice'

const botSeats = [1,2,3]
// Both seats and voice use the table origin. An old build variable must
// never send a room session back to a different host.
const endpoint = '/mahjong/api'
const key = 'zhujian.mahjong.seat.v1'
const progressKey = 'zhujian.mahjong.progress.v1'

function restoreProgress(): Progress | null {
  try {
    const data = JSON.parse(sessionStorage.getItem(progressKey) ?? 'null')
    return Number.isSafeInteger(data?.count) && Number.isSafeInteger(data?.discards) ? data : null
  } catch { return null }
}

function restore(): Session | null {
  if(import.meta.env.VITE_MAHJONG_PRACTICE==='1')return null
  try {
    const value = JSON.parse(sessionStorage.getItem(key) ?? 'null')
    return /^\d{6}$/.test(value?.code) && /^[\da-f]{48}$/.test(value?.token) ? value : null
  } catch { return null }
}

function save(value: Session | null) {
  try {
    if (value) sessionStorage.setItem(key, JSON.stringify(value))
    else {
      sessionStorage.removeItem(key)
      sessionStorage.removeItem(progressKey)
    }
  } catch { /* Private browsing may disable session storage. */ }
}

class RequestError extends Error {
  status = 0
}

async function request(command: Command, session?: Session | null, lifetime?: AbortSignal, cursor?: string) {
  const timeout = AbortSignal.timeout(8000)
  const response = await fetch(endpoint, {
    method: 'POST', credentials: 'omit', cache: 'no-store', redirect: 'error',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...session, ...command, cursor }),
    signal: lifetime && AbortSignal.any ? AbortSignal.any([lifetime, timeout]) : timeout,
  })
  if (!response.headers.get('content-type')?.includes('application/json')) throw new Error()
  const result = await response.json() as { error?: string; session?: Session; room: RoomView | null; tag?: string; unchanged?: boolean; seconds?: number | null }
  if (!response.ok) {
    const error = new RequestError(result.error || '房间暂时不可用。')
    error.status = response.status
    throw error
  }
  return result
}

export function useRoom(avatar?: number, saveRecords?: (records: Replay[]) => void) {
  const [presented,present]=useState('')
  const [local, setLocal] = useState<Table | null>(null)
  const [lot, setLot] = useState<{ mode: Mode; draw: DealerDraw } | null>(null)
  const [remote, setRemote] = useState<RoomView | null>(null)
  const [session, setSession] = useState(restore)
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [retrying, setRetrying] = useState(false)
  const [recap, setRecap] = useState('')
  const [initial] = useState(restoreProgress)
  const previous = useRef(initial)
  const returning = useRef(!!session)
  const working = useRef(false)
  const cursor = useRef<string | undefined>(undefined)
  const sendingReaction = useRef(false)
  const seq = useRef(0)
  const refresh = useRef<((tag?:string) => void) | null>(null)

  function reset() {
    cursor.current = undefined
    seq.current++
    save(null)
    setSession(null)
    setRemote(null)
    setLocal(null)
    setLot(null)
    setRetrying(false)
    setRecap('')
    previous.current = null
    returning.current = false
  }

  function accept(room: RoomView | null) {
    const records = room?.completed
    if (records?.length) {
      saveRecords?.(records)
      cursor.current = records.at(-1)!.id
    }
    if (room && !document.hidden) {
      const update = returnNotice(room, previous.current, returning.current)
      if (update) setRecap(update)
      returning.current = false
      const now = progress(room)
      if (!room.members?.[room.you]?.auto && (now.code !== previous.current?.code || now.count !== previous.current?.count)) {
        previous.current = now
        try { sessionStorage.setItem(progressKey, JSON.stringify(now)) } catch { /* Optional. */ }
      }
    }
    setRemote(room)
    setRetrying(false)
  }

  useEffect(() => {
    if (!recap) return
    const id = setTimeout(() => setRecap(''), 4800)
    return () => clearTimeout(id)
  }, [recap])

  useEffect(() => {
    if (!session) return
    let loop: AbortController | null = null
    let timer: ReturnType<typeof setTimeout>
    let tag: string | undefined
    let failures = 0
    async function poll(signal: AbortSignal) {
      if (signal.aborted) return
      let delay = 650
      const stamp = seq.current
      if (!working.current) {
        try {
          const result = await request({ op: 'poll', since:tag }, session, signal, cursor.current)
          if (!signal.aborted && stamp === seq.current) {
            tag = result.tag
            failures = 0
            if (tag) delay = 25
            if (!result.unchanged) accept(result.room)
            else {
              setRetrying(false)
              if (typeof result.seconds === 'number') setRemote(r=>r && {...r,seconds:result.seconds!})
            }
          }
        } catch (err) {
          if (signal.aborted) return
          if (stamp === seq.current && err instanceof RequestError && [403, 404].includes(err.status)) {
            reset()
            setNotice(err.message)
            return
          }
          if (stamp === seq.current) {
            tag = undefined
            delay = Math.min(5000,650 * 2**Math.min(3,failures++))
            returning.current = true
            setRetrying(true)
          }
        }
      }
      if (!signal.aborted) timer = setTimeout(() => poll(signal), delay)
    }

    // WebKit can refuse a new cross-origin fetch between beforeunload and
    // pagehide. Pause only the poller, keeping the seat for a reload or BFCache.
    function pause() {
      clearTimeout(timer)
      tag = undefined
      loop?.abort()
      loop = null
    }
    function resume() {
      if (loop || document.hidden) return
      loop = new AbortController()
      void poll(loop.signal)
    }
    function away() {
      returning.current = true
      pause()
    }
    function visibility() {
      if (document.hidden) away()
      else resume()
    }
    function reconnect() { pause(); resume() }
    refresh.current = received => { pause();tag=received;resume() }
    function offline() { setRetrying(true); away() }
    document.addEventListener('visibilitychange', visibility)
    window.addEventListener('online', reconnect)
    window.addEventListener('offline', offline)
    window.addEventListener('beforeunload', pause)
    window.addEventListener('pagehide', away)
    window.addEventListener('pageshow', resume)
    resume()
    return () => {
      refresh.current = null
      pause()
      window.removeEventListener('beforeunload', pause)
      window.removeEventListener('pagehide', away)
      window.removeEventListener('pageshow', resume)
      window.removeEventListener('online', reconnect)
      window.removeEventListener('offline', offline)
      document.removeEventListener('visibilitychange', visibility)
    }
  }, [session])

  useEffect(() => {
    if (local?.result) saveRecords?.([recordHand(local,0,true)])
  }, [local,saveRecords])

  useEffect(() => {
    if (!local || local.result || actor(local) === 0) return
    const preparing=!local.history.length && presented!==local.handId
    const timer = setTimeout(() => setLocal(play(local, suggest(local))), preparing?14000:local.offer?260:880)
    return () => clearTimeout(timer)
  }, [local,presented])

  function newPractice(mode:Mode) {
    setNotice('')
    setLocal(null)
    setLot({mode, draw:beginDraw(Date.now())})
  }

  useEffect(()=>{
    if (!lot) return
    // Solo waits for the player without a deadline. Only the other three
    // seats and the reveal have timers.
    const due=nextDrawEvent(lot.draw,botSeats,false)
    if (!Number.isFinite(due)) return
    const timer=setTimeout(()=>{
      const next=advanceDraw(lot.draw,Math.max(due,Date.now()),botSeats,false,practicePair)
      if ('winner' in next) {
        setLot(null)
        setLocal(deal(lot.mode,undefined,undefined,4,next))
      } else setLot(current=>current===lot?{mode:lot.mode,draw:next}:current)
    },Math.max(0,due-Date.now()))
    return ()=>clearTimeout(timer)
  },[lot])

  async function send(command: Command) {
    if (working.current) return
    setNotice('')
    if (lot || local) {
      if (command.op === 'leave') reset()
      if (command.op === 'roll' && lot && lot.draw.id===command.id && lot.draw.round===command.round) {
        setLot({mode:lot.mode,draw:throwFor(lot.draw,0,Date.now(),false,practicePair)})
      }
      if (command.op === 'play' && local) setLocal(play(local, command.move))
      if (command.op === 'next' && local?.result) {
        if (lastHand(local)) newPractice(local.mode)
        else setLocal(deal(local.mode,local))
      }
      return
    }
    working.current = true
    setBusy(true)
    seq.current++
    let tag:string|undefined
    try {
      const result = await request(command, session, undefined, cursor.current)
      tag = result.tag
      if (result.session) {
        save(result.session)
        setSession(result.session)
        if (location.search) history.replaceState(null, '', location.pathname)
      }
      if (command.op === 'auto' && !command.enabled) returning.current = true
      accept(result.room)
      return true
    } catch (err) {
      if (command.op !== 'leave') {
        setNotice(err instanceof RequestError ? err.message : session
          ? '连接暂时中断，正在同步牌局。' : '联机服务未连接。你仍可选择单人练习。')
      }
    } finally {
      if (command.op === 'leave') reset()
      working.current = false
      setBusy(false)
      if (command.op !== 'leave') refresh.current?.(tag)
    }
  }

  // Social delivery is independent of the turn lock. Only the regular poll
  // updates the board, so a late reaction response cannot roll back a move.
  async function react(kind: Reaction, to: number | null) {
    if (!session || !remote?.table || sendingReaction.current) return
    sendingReaction.current = true
    try {
      await request({op:'react',kind,to,handId:remote.table.handId},session,undefined,cursor.current)
    } catch (err) {
      setNotice(err instanceof RequestError ? err.message : '互动未送达，请稍后再试。')
    } finally {
      sendingReaction.current = false
    }
  }

  const ticking = !!remote?.table && !remote.opening && !remote.paused && remote.seconds !== null
  const voice = useCallback(async(command:VoiceCommand,signal?:AbortSignal):Promise<VoiceBatch>=>{
    if (!session) throw Error('请先入座。')
    const response=await fetch(endpoint,{
      method:'POST',credentials:'omit',cache:'no-store',redirect:'error',
      headers:{'Content-Type':'application/json'}, body:JSON.stringify({...session,...command}),
      keepalive:command.action==='leave',signal,
    })
    if (!response.ok) throw Error('语音中断，请重新加入。')
    return readBatch(await response.arrayBuffer())
  },[session])
  useEffect(()=>{
    if (!ticking) return
    const timer = setInterval(()=>setRemote(r=>r && r.seconds ? {...r,seconds:r.seconds-1} : r),1000)
    return ()=>clearInterval(timer)
  },[ticking,remote?.version])
  const room = local ? practice(local)
    : lot ? {...practiceRoom(lot.mode),draw:drawView(lot.draw,Date.now(),false)} : remote
  if ((local || lot) && room && avatar !== undefined) {
    if (avatar<room.members.length) room.members[avatar].avatar = 0
    room.members[0].avatar = avatar
  }
  return {
    present, room, busy, notice, setNotice, retrying, reset, recap, connecting: !!session && !remote,
    solo: newPractice,
    send, react, voice,
    act: (move: Move) => room && send({ op: 'play', version: room.version, move }),
  }
}
