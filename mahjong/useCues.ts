import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { actionScore, type ActionScore } from './actionScore'
import type { RoomView } from './protocol'
import { nextCue, type Cue } from './events'
import type { TableSound } from './tableSound'

export type Flash = Cue & { id: string; score: ActionScore; time: number }

export function useCues(room: RoomView, sound: TableSound, motion:boolean,mechanical=false,physical=false) {
  const [flash, setFlash] = useState<Flash | null>(null)
  const hand=room.table!.handId
  const initial=!room.table!.history.length && !room.table!.result
  const mine=room.table!.turn===room.you && room.table!.choices.length>0 && !room.paused
  const deadline=useRef('')
  useEffect(()=>{
    if(!initial || document.hidden || mechanical)return
    const id=requestAnimationFrame(()=>{
      const key='zhujian.mahjong.dealt.v1'
      try {
        if(sessionStorage.getItem(key)===hand) return
        sessionStorage.setItem(key,hand)
      } catch { /* A missing marker must not block play. */ }
      sound.opening()
    })
    return ()=>cancelAnimationFrame(id)
  },[hand,initial,sound,mechanical])

  useEffect(()=>{
    const n=room.seconds
    if(!mine || !n || ![5,3,1].includes(n) || document.hidden)return
    const stamp=hand+':'+room.table!.history.length+':'+n
    if(stamp!==deadline.current) sound.feedback('clock')
    deadline.current=stamp
  },[room,mine,hand,sound])
  const last = useRef<RoomView | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  useEffect(() => {
    function reset() {
      last.current = null
      clearTimeout(timer.current)
      setFlash(null)
      sound.stopCues()
    }
    document.addEventListener('visibilitychange', reset)
    return () => {
      document.removeEventListener('visibilitychange', reset)
      clearTimeout(timer.current)
      sound.stopCues()
    }
  }, [sound])

  // React commits the canvas and the board in separate layout effects.
  // Whichever presents this update first establishes one clock for both.
  const present = useMemo(() => {
    let frame: Flash | null | undefined
    return () => {
      if (frame !== undefined) return frame
      const before = last.current
      const t = room.table
      if (!t || !before?.table || document.hidden || room.paused || before.code !== room.code ||
          before.you !== room.you) return frame = null
      const cue = nextCue(before.table,t)
      if (!cue) return frame = null
      const animated = motion && !matchMedia('(prefers-reduced-motion: reduce)').matches &&
        t.history.length - before.table.history.length <= 2
      return frame = {
        ...cue, id: [t.handId,t.history.length,t.remaining].join('-'),
        score: actionScore(cue,physical,animated), time: performance.now(),
      }
    }
  }, [room,physical,motion])

  useLayoutEffect(() => {
    const before = last.current
    const cue = present()
    last.current = room
    const t = room.table!
    if (before?.table && (before.code !== room.code || before.you !== room.you ||
        before.table.handId !== t.handId || before.table.dealer !== t.dealer ||
        before.table.history.length > t.history.length || room.paused && !before.paused)) {
      clearTimeout(timer.current)
      setFlash(null)
      sound.stopCues()
      return
    }
    if (!cue || before === room) return
    sound.play(cue,room.you,t.result?.win?.points??0,t.choices.some(m=>m.kind==='胡'),physical)
    clearTimeout(timer.current)
    setFlash(cue)
    timer.current = setTimeout(() => setFlash(null), cue.score.banner)
  }, [room,sound,physical,present])

  return {flash,present}
}
