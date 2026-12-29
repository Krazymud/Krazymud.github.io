import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { RoomView } from './protocol'
import { nextCue, type Cue } from './events'
import type { TableSound } from './tableSound'

export type Flash = Cue & { id: string }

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

  useLayoutEffect(() => {
    const before = last.current
    last.current = room
    if (document.hidden || !before?.table || !room.table || before.code !== room.code) return
    const cue = nextCue(before.table, room.table)
    if (before.table.handId !== room.table.handId || before.table.dealer !== room.table.dealer) {
      clearTimeout(timer.current)
      setFlash(null)
      sound.stopCues()
      return
    }
    if (!cue) return
    sound.play(cue,room.you,motion && !matchMedia('(prefers-reduced-motion: reduce)').matches,
      room.table.result?.win?.points??0,room.table.choices.some(m=>m.kind==='胡'),physical)
    const id = [room.table.handId, room.table.history.length, room.table.remaining].join('-')
    clearTimeout(timer.current)
    setFlash({ ...cue, id })
    timer.current = setTimeout(() => setFlash(null), cue.action?.kind === '胡' ? 2550 : cue.action?.kind === '打' ? 820 : 1150)
  }, [room, sound, motion,physical])

  return flash
}
