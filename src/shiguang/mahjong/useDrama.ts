import { useEffect, useRef, useState } from 'react'
import { play, type Match } from './engine'
import { prepareDrama } from './portraitAssets'
import type { Pair, Seat } from './rules'
import type { DramaSound } from './tableAmbience'
import { deriveMoveDrama, deriveOpeningDrama, type DramaEvent } from './tableDrama'
import type { DramaMode, ReadingTime, Scene } from './tableStyle'

export function readingMs(event: DramaEvent, reading: ReadingTime) {
  if (reading === 'manual') return Infinity
  const chars = event.line.length + (event.victim?.line.length ?? 0)
  const min =
    event.victim || event.vs ? 4600 : event.style === 'galgame' ? 4200 : event.kind === 'big-win' ? 4000 : 3000
  return Math.round(Math.max(min, event.durationMs, 1550 + chars * 95) * (reading === 'long' ? 1.65 : 1))
}

// One poll can include a pong and a discard, or a win and an immediate chase.
// Reproduce only the newly accepted steps, with the same public-event filters.
export function moveDramas(prev: Match | null, g: Match, seat: Seat, names: Pair<string>, mode: DramaMode) {
  if (
    !prev ||
    mode === 'off' ||
    prev.id !== g.id ||
    prev.past.length !== g.past.length ||
    prev.revision >= g.revision
  )
    return []
  const steps = g.steps.slice(prev.steps.length)
  const events: DramaEvent[] = []
  let before = prev
  for (const [i, step] of steps.entries()) {
    let next: Match
    try {
      next = i === steps.length - 1 ? g : play(before, step.seat, step.move)
    } catch {
      // A concurrent exchange was reconciled; don't replay stale decisions.
      const event = deriveMoveDrama(prev, g, seat, names, mode)
      return event ? [event] : []
    }
    const event = deriveMoveDrama(before, next, seat, names, mode)
    if (event) events.push(event)
    before = next
  }
  return events
}

export function useDrama(
  g: Match,
  seat: Seat,
  names: Pair<string>,
  scene: Scene,
  mode: DramaMode,
  sound: ((kind: DramaSound) => void) | undefined,
  covered = false,
  paused = false,
  reading: ReadingTime = 'normal',
  external = false,
) {
  const [drama, display] = useState<DramaEvent | null>(null)
  const current = useRef<DramaEvent | null>(null)
  const queue = useRef<DramaEvent[]>([])
  const previous = useRef<Match | null>(null)
  const opened = useRef('')
  const audio = useRef(sound)
  audio.current = sound
  const start = (next: DramaEvent | null) => {
    current.current = next
    display(next)
  }
  const dismiss = () => start(queue.current.shift() ?? null)
  const showDrama = (event: DramaEvent | null) => {
    if (!event) {
      dismiss()
      return
    }
    if (mode === 'off' || (mode === 'highlight' && event.style === 'galgame')) return
    if (current.current?.id === event.id || queue.current.some((e) => e.id === event.id)) return
    if (
      current.current?.style === 'ace' ||
      (current.current?.kind === 'prop' &&
        event.kind === 'prop' &&
        (current.current.id.startsWith('received-') || event.id.startsWith('received-')))
    ) {
      // A prop or the next move must not erase a still-readable win.
      if (queue.current.length >= 5) queue.current.shift()
      queue.current.push(event)
    } else start(event)
  }
  const [visible, setVisible] = useState<DramaEvent | null>(null)
  useEffect(() => {
    if (!drama) {
      setVisible(null)
      return
    }
    let live = true
    let timeout: number | undefined
    const ready = () => {
      if (!live || current.current !== drama) return
      live = false
      window.clearTimeout(timeout)
      setVisible(drama)
      if (drama.sound) audio.current?.(drama.sound)
    }
    const decoding = prepareDrama(drama)
    if (decoding) {
      timeout = window.setTimeout(ready, 4500)
      void decoding.then(ready, ready)
    } else ready()
    return () => {
      live = false
      window.clearTimeout(timeout)
    }
  }, [drama])
  useEffect(() => {
    if (!visible || visible !== drama || paused || reading === 'manual') return
    let timer: number | undefined
    const resume = () => {
      window.clearTimeout(timer)
      if (!document.hidden)
        timer = window.setTimeout(
          () => {
            if (current.current === visible) dismiss()
          },
          readingMs(visible, reading),
        )
    }
    resume()
    document.addEventListener('visibilitychange', resume)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', resume)
    }
  }, [visible, drama, paused, reading])
  useEffect(() => {
    if (external) return
    const before = previous.current
    previous.current = g
    const roundKey = g.id + ':' + g.past.length
    if (before && (before.id !== g.id || before.past.length !== g.past.length)) {
      queue.current = []
      start(null)
    }
    if (mode === 'off') {
      queue.current = []
      start(null)
      return
    }
    if (mode === 'highlight') {
      queue.current = queue.current.filter((e) => e.style === 'ace')
      if (current.current?.style === 'galgame') dismiss()
    }
    if (!covered && g.round.phase === 'swap' && opened.current !== roundKey) {
      opened.current = roundKey
      const first = deriveOpeningDrama(g, seat, names, scene, mode)
      if (first) showDrama(first)
    }
    for (const next of moveDramas(before, g, seat, names, mode)) showDrama(next)
  }, [g, seat, covered, mode, scene, external])
  return { drama: visible === drama ? visible : null, showDrama }
}
