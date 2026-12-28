import { useEffect, useRef, useState } from 'react'
import type { RoomView } from './protocol'
import { nextCue, type Cue } from './events'
import type { TableSound } from './tableSound'

export type Flash = Cue & { id: string }

export function useCues(room: RoomView, sound: TableSound) {
  const [flash, setFlash] = useState<Flash | null>(null)
  const last = useRef<RoomView | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  useEffect(() => {
    function reset() {
      last.current = null
      clearTimeout(timer.current)
      setFlash(null)
      sound.silence()
    }
    document.addEventListener('visibilitychange', reset)
    return () => {
      document.removeEventListener('visibilitychange', reset)
      clearTimeout(timer.current)
      sound.silence()
    }
  }, [sound])

  useEffect(() => {
    const before = last.current
    last.current = room
    if (document.hidden || !before?.table || !room.table || before.code !== room.code) return
    const cue = nextCue(before.table, room.table)
    if (before.table.dealer !== room.table.dealer) {
      clearTimeout(timer.current)
      setFlash(null)
      sound.silence()
      return
    }
    if (!cue) return
    sound.play(cue)
    const id = [room.table.dealer, room.table.history.length, room.table.remaining].join('-')
    clearTimeout(timer.current)
    setFlash({ ...cue, id })
    timer.current = setTimeout(() => setFlash(null), cue.action?.kind === '打' ? 820 : 1150)
  }, [room, sound])

  return flash
}
