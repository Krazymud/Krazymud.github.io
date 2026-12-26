import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import type { Match } from './engine'
import type { Tile } from './rules'

export type MotionPace = 'standard' | 'slow' | 'fast' | 'instant'
export type TableFeel = { pace: MotionPace; haptics: boolean }
export type HapticKind = 'tick' | 'loupe' | 'edge' | 'recall' | 'drop' | 'call' | 'win'

export const feelKey = 'shiguang.mahjong.feel.v1'
export const initialFeel: TableFeel = { pace: 'standard', haptics: true }

const HAPTIC_PATTERNS: Record<HapticKind, number | number[]> = {
  tick: 8,
  loupe: 12,
  edge: 10,
  recall: 6,
  drop: 16,
  call: [14, 26, 20],
  win: [18, 34, 24, 42, 34],
}

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(prefersReducedMotion)
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    const sync = () => setReduced(mq.matches)
    sync()
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', sync)
      return () => mq.removeEventListener('change', sync)
    }
    return undefined
  }, [])
  return reduced
}

export function paceScale(pace: MotionPace, reduced: boolean): number {
  if (reduced || pace === 'instant') return 0
  return pace === 'fast' ? 0.52 : pace === 'slow' ? 1.5 : 1
}

function readFeel(): TableFeel {
  try {
    const saved = JSON.parse(localStorage.getItem(feelKey) ?? 'null')
    return {
      pace: saved?.pace === 'fast' || saved?.pace === 'slow' || saved?.pace === 'instant' || saved?.pace === 'standard' ? saved.pace : 'standard',
      haptics: saved?.haptics !== false,
    }
  } catch {
    return initialFeel
  }
}

export function useTableFeel() {
  const [feel, setFeel] = useState<TableFeel>(readFeel)
  const reduced = useReducedMotion()
  const scale = paceScale(feel.pace, reduced)
  const update = useCallback((patch: Partial<TableFeel>) => {
    setFeel(prev => {
      const next = { ...prev, ...patch }
      try {
        localStorage.setItem(feelKey, JSON.stringify(next))
      } catch {
        /* Still works for this session. */
      }
      return next
    })
  }, [])
  return { feel, reduced, scale, update }
}
export type TableFeelControl = ReturnType<typeof useTableFeel>

export function haptic(kind: HapticKind, enabled: boolean): boolean {
  if (!enabled || typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return false
  try {
    return Boolean(navigator.vibrate(HAPTIC_PATTERNS[kind]))
  } catch {
    return false
  }
}

type Spot = { x: number; y: number; w: number; zone: string; order: number }
function location(el: HTMLElement, order = 0): Spot {
  const box = el.getBoundingClientRect()
  return { x: box.left + box.width / 2, y: box.top + box.height / 2, w: box.width, zone: el.dataset.zone ?? '', order }
}

function deterministicJitter(id: string): number {
  const n = Number.parseInt(id.replace(/\D/g, ''), 10)
  if (!Number.isFinite(n)) return 0
  return (((n * 37 + 11) % 11) - 5) * 0.52
}

function buildRiverFrames(
  dx: number,
  dy: number,
  ratio: number,
  flip: boolean,
  jitter: number,
): Keyframe[] {
  const frames: Keyframe[] = []
  const dist = Math.hypot(dx, dy)
  const sign = dx > 0 ? 1 : -1
  const height = Math.min(74, dist * 0.2 + 16)
  // Tangent slip vector along the throw direction for felt friction settle.
  const nx = dist > 1 ? -dx / dist : 0
  const ny = dist > 1 ? -dy / dist : 1
  const slip = Math.min(9, Math.max(4, dist * 0.025))
  const startSpin = sign * Math.min(18, 6 + dist * 0.03) + jitter * 2.2
  for (let i = 0; i <= 20; i++) {
    const t = i / 20
    let u: number
    let lift: number
    let slideExtra = 0
    let tilt: number
    let roll: number
    if (t <= 0.64) {
      const f = t / 0.64
      u = 1 - (1 - f) ** 2.35
      lift = height * Math.sin(f * Math.PI)
      tilt = -24 * Math.sin(f * Math.PI)
      roll = startSpin * (1 - f) ** 1.4 + jitter * 0.8 * f
    } else if (t <= 0.78) {
      const b = (t - 0.64) / 0.14
      u = 1
      lift = height * 0.075 * 4 * b * (1 - b)
      slideExtra = slip * (0.35 + 0.35 * b)
      tilt = -5 * Math.sin(b * Math.PI)
      roll = jitter * (1 - b * 0.5)
    } else {
      const s = (t - 0.78) / 0.22
      const ease = 1 - (1 - s) ** 2.6
      u = 1
      lift = 0
      slideExtra = slip * (0.7 + 0.3 * ease) - slip * ease
      tilt = 0
      roll = jitter * 0.5 * (1 - ease)
    }
    const x = dx * (1 - u) + nx * slideExtra + sign * lift * 0.12
    const y = dy * (1 - u) + ny * slideExtra - lift * 0.58
    const yaw = flip ? Math.max(0, 1 - t * 1.65) * 168 : 0
    const scale = ratio * (1 - u) + u + lift * 0.0022
    frames.push({
      offset: t,
      transform: `perspective(1100px) translate3d(${x.toFixed(2)}px,${y.toFixed(2)}px,0) scale(${scale.toFixed(4)}) rotateZ(${roll.toFixed(2)}deg) rotateX(${tilt.toFixed(2)}deg) rotateY(${yaw.toFixed(2)}deg)`,
      opacity: 1,
    })
  }
  return frames
}

function buildInsertFrames(dx: number, dy: number, ratio: number): Keyframe[] {
  const frames: Keyframe[] = []
  const dist = Math.hypot(dx, dy)
  const sign = dx > 0 ? 1 : -1
  const lift = Math.min(44, dist * 0.16 + 18)
  for (let i = 0; i <= 16; i++) {
    const t = i / 16
    // Lift out -> glide across neighbors -> tuck snugly into sorted slot.
    let u: number
    let arc: number
    let tilt: number
    let roll: number
    if (t < 0.84) {
      const p = t / 0.84
      u = p < 0.5 ? 2 * p * p : 1 - ((-2 * p + 2) ** 2) / 2
      arc = lift * Math.sin(p * Math.PI)
      tilt = -11 * Math.sin(p * Math.PI)
      roll = sign * 5.5 * Math.sin(p * Math.PI)
    } else {
      const settle = (t - 0.84) / 0.16
      u = 1
      arc = -2.4 * Math.sin(settle * Math.PI)
      tilt = 2.5 * Math.sin(settle * Math.PI)
      roll = 0
    }
    const x = dx * (1 - u)
    const y = dy * (1 - u) - arc
    const scale = ratio * (1 - u) + u + Math.max(0, arc) * 0.0024
    frames.push({
      offset: t,
      transform: `perspective(1100px) translate3d(${x.toFixed(2)}px,${y.toFixed(2)}px,0) scale(${scale.toFixed(4)}) rotateZ(${roll.toFixed(2)}deg) rotateX(${tilt.toFixed(2)}deg)`,
    })
  }
  return frames
}

function buildBallisticFrames(
  dx: number,
  dy: number,
  ratio: number,
  options: {
    slide: boolean
    flip: boolean
    fresh: boolean
    fourthKong: boolean
    fromTail: boolean
  },
): Keyframe[] {
  const frames: Keyframe[] = []
  const dist = Math.hypot(dx, dy)
  const sign = dx > 0 ? 1 : -1
  const height = options.slide
    ? 0
    : options.fourthKong
      ? Math.min(88, dist * 0.26 + 30)
      : options.fromTail
        ? Math.min(92, dist * 0.27 + 24)
        : Math.min(78, dist * 0.21 + 15)
  for (let i = 0; i <= 16; i++) {
    const t = i / 16
    const flight = Math.min(1, t / 0.8)
    const bounce = Math.max(0, (t - 0.8) / 0.2)
    const lift = height * (4 * flight * (1 - flight) + 0.08 * 4 * bounce * (1 - bounce))
    const u = options.slide
      ? 1 - (1 - t) ** 3
      : t < 0.8
        ? flight * (1.34 - 0.36 * flight)
        : 0.98 + 0.02 * bounce
    const x = dx * (1 - u) + sign * lift * 0.18
    const y = dy * (1 - u) - lift * 0.62
    const yaw = options.flip ? Math.max(0, 1 - t * 1.52) * 168 : 0
    const tilt = options.slide ? 0 : Math.sin(t * Math.PI) * (options.fourthKong ? -24 : -18)
    const roll = sign * (options.slide ? 0.8 : 7.5) * Math.sin(Math.PI * t) * (1 - t)
    const stomp = options.fourthKong && t >= 0.8 ? 1 - 0.055 * Math.sin(bounce * Math.PI) : 1
    const scale = (ratio * (1 - u) + u + lift * 0.0021) * stomp
    frames.push({
      offset: t,
      transform: `perspective(1100px) translate3d(${x.toFixed(2)}px,${y.toFixed(2)}px,0) scale(${scale.toFixed(4)}) rotateZ(${roll.toFixed(2)}deg) rotateX(${tilt.toFixed(2)}deg) rotateY(${yaw.toFixed(2)}deg)`,
      opacity: options.fresh && i < 2 ? i / 2 : 1,
    })
  }
  return frames
}

export interface TableMotionHandle {
  markPosition: (el: HTMLElement) => void
  ritualKey: string | null
  animating: boolean
  skip: () => void
}

// Follow the same physical copy across racks, rivers and melds. Back-facing
// tiles have no identity in the DOM: a remote discard starts from the far rack.
export function useTableMotion(board: RefObject<HTMLElement | null>, g: Match, scale = 1): TableMotionHandle {
  const previous = useRef<{ id: string; n: number; map: Map<string, Spot>; drawn: Tile | null } | null>(null)
  const running = useRef<Animation[]>([])
  const transients = useRef<HTMLElement[]>([])
  const ritualTimer = useRef<number | null>(null)
  const finishTimer = useRef<number | null>(null)
  const [ritualKey, setRitualKey] = useState<string | null>(null)
  const [animating, setAnimating] = useState(false)
  const round = g.past.length

  const clearTimers = useCallback(() => {
    if (ritualTimer.current !== null) {
      window.clearTimeout(ritualTimer.current)
      ritualTimer.current = null
    }
    if (finishTimer.current !== null) {
      window.clearTimeout(finishTimer.current)
      finishTimer.current = null
    }
  }, [])

  const clearTransients = useCallback(() => {
    for (const el of transients.current) {
      el.classList.remove('mj-landed', 'mj-kong-drop', 'mj-tail-pulse', 'mj-head-pulse')
    }
    transients.current = []
  }, [])

  const skip = useCallback(() => {
    clearTimers()
    setRitualKey(null)
    setAnimating(false)
    const list = running.current
    running.current = []
    for (const anim of list) {
      try {
        anim.finish()
      } catch {
        try {
          anim.cancel()
        } catch {
          /* Already settled. */
        }
      }
    }
    clearTransients()
  }, [clearTimers, clearTransients])

  useLayoutEffect(() => {
    const root = board.current
    if (!root) {
      previous.current = null
      return
    }
    const elements = Array.from(root.querySelectorAll<HTMLElement>('[data-place]'))
    const map = new Map(elements.map((el, idx) => [el.dataset.place!, location(el, idx)]))
    const saved = previous.current
    const fresh = !saved || saved.id !== g.id || saved.n !== round
    previous.current = { id: g.id, n: round, map, drawn: g.round.drawn }
    clearTimers()
    clearTransients()
    if (scale <= 0 || typeof root.animate !== 'function') {
      setRitualKey(null)
      setAnimating(false)
      return
    }
    if (fresh && g.round.phase !== 'swap') {
      setRitualKey(null)
      setAnimating(false)
      return
    }

    const area = root.getBoundingClientRect()
    const drawn = g.round.drawn
    const fromTail = Boolean(g.round.afterKong && drawn !== null)
    const stack = drawn === null ? 0 : Math.floor((g.deck.indexOf(drawn) - 27) / 2)
    const tailEl = root.querySelector<HTMLElement>('.mj-wall i[data-tail]')
    const headEl = root.querySelector<HTMLElement>('.mj-wall i[data-head]')
    const stackEl = fromTail
      ? tailEl ?? root.querySelector<HTMLElement>(`[data-stack="${stack}"]`)
      : root.querySelector<HTMLElement>(`[data-stack="${stack}"]`) ?? headEl
    const deck = stackEl?.getBoundingClientRect()
    const far = root.querySelector<HTMLElement>('.mj-rack.far')?.getBoundingClientRect()
    const flying: Animation[] = []
    let maxEnd = 0

    const track = (anim: Animation, endMs: number) => {
      flying.push(anim)
      if (endMs > maxEnd) maxEnd = endMs
    }

    // Opening ceremony: shuffle clatter at center -> stack the four walls -> deal in fours.
    const openingCeremony = fresh && g.round.phase === 'swap' && g.steps.length === 0
    if (openingCeremony) {
      const key = `${g.id}:${round}:${g.revision}`
      setRitualKey(key)
      const ritualMs = Math.round(540 * scale)
      ritualTimer.current = window.setTimeout(() => {
        ritualTimer.current = null
        setRitualKey(null)
      }, ritualMs)
      const wallGroups = Array.from(root.querySelectorAll<HTMLElement>('.mj-wall'))
      const centerX = area.left + area.width / 2
      const centerY = area.top + area.height / 2
      wallGroups.forEach((wallEl, sideIndex) => {
        const piles = Array.from(wallEl.querySelectorAll<HTMLElement>('i:not(.empty)'))
        const wallRect = wallEl.getBoundingClientRect()
        const pushX = (centerX - (wallRect.left + wallRect.width / 2)) * 0.22
        const pushY = (centerY - (wallRect.top + wallRect.height / 2)) * 0.22
        piles.forEach((pile, j) => {
          const delay = Math.round((150 + sideIndex * 46 + j * 8) * scale)
          const duration = Math.round(210 * scale)
          const anim = pile.animate(
            [
              { opacity: 0, transform: `translate3d(${pushX.toFixed(1)}px,${pushY.toFixed(1)}px,0) scale(0.72)` },
              { opacity: 1, transform: 'translate3d(0,-2px,0) scale(1.03)', offset: 0.72 },
              { opacity: 1, transform: 'none' },
            ],
            { duration, delay, fill: 'backwards', easing: 'cubic-bezier(.22,.74,.28,1)' },
          )
          track(anim, delay + duration)
        })
      })
    } else {
      setRitualKey(null)
    }

    // Pulse the live head or kong tail stack when a fresh tile is drawn from the wall.
    if (!fresh && drawn !== null && stackEl) {
      const pulseClass = fromTail ? 'mj-tail-pulse' : 'mj-head-pulse'
      stackEl.classList.add(pulseClass)
      transients.current.push(stackEl)
    }

    let dealNear = 0
    let dealFar = 0
    let clack = 0

    for (const el of elements) {
      const id = el.dataset.place!
      const b = map.get(id)!
      let a = fresh ? null : saved.map.get(id)
      if (fresh && b.zone !== 'hand' && b.zone !== 'back') continue
      if (!a && b.zone === 'river' && far) {
        a = { x: far.left + far.width * 0.62, y: far.top + far.height * 0.45, w: b.w * 1.55, zone: 'back', order: 0 }
      }
      if (!a && b.zone === 'hand' && el.closest('.far')) {
        const index = elements.filter(t => t.closest('.far') && t.dataset.zone === 'hand').indexOf(el)
        if (!fresh) a = saved.map.get('b' + index)
      }
      if (!a && b.zone === 'hand' && el.classList.contains('received') && far) {
        a = { x: far.left + far.width * 0.5, y: far.bottom, w: b.w * 0.72, zone: 'back', order: 0 }
      }
      if (!a && b.zone === 'group' && far && el.closest('.far')) {
        a = { x: far.left + far.width * 0.53, y: far.top + far.height * 0.45, w: b.w, zone: 'back', order: 0 }
      }
      if (!a) {
        const liveWall = (openingCeremony ? headEl ?? tailEl : stackEl)?.getBoundingClientRect() ?? deck
        a = {
          x: liveWall ? liveWall.left + liveWall.width / 2 : area.left + area.width * 0.87,
          y: !fresh && liveWall ? liveWall.top + liveWall.height / 2 : area.top + area.height * 0.45,
          w: !fresh && liveWall ? Math.max(liveWall.width, liveWall.height) : b.w * 0.52,
          zone: 'deck',
          order: 0,
        }
      }
      const dx = a.x - b.x
      const dy = a.y - b.y
      const slide = a.zone === b.zone
      const d = Math.hypot(dx, dy)
      if (slide && d < 2) continue

      const reveal = a.zone === 'back' && b.zone === 'hand'
      const fourthKong = b.zone === 'group' && !slide && el.classList.contains('fourth')
      const isInsert =
        slide &&
        b.zone === 'hand' &&
        ((saved?.drawn !== null && id === String(saved?.drawn) && d > b.w * 0.6) || d > b.w * 1.55)
      const isTailDraw = !fresh && a.zone === 'deck' && fromTail && (id === String(drawn) || b.zone === 'back')
      const flip = (a.zone === 'back' || a.zone === 'deck') && b.zone !== 'back'

      let baseDuration: number
      if (b.zone === 'river' && !slide) baseDuration = 390
      else if (isInsert) baseDuration = 310
      else if (slide) baseDuration = 215
      else if (fresh) baseDuration = 330
      else if (fourthKong) baseDuration = 400
      else if (isTailDraw) baseDuration = 430
      else baseDuration = 380

      let baseDelay = 0
      if (fresh) {
        const idx = b.zone === 'hand' ? dealNear++ : dealFar++
        // Deal in traditional groups of four, staggered after wall stacking.
        baseDelay = (openingCeremony ? 360 : 40) + Math.floor(idx / 4) * 76 + (idx % 4) * 16 + (b.zone === 'back' ? 18 : 0)
      } else if (reveal) {
        baseDelay = dealNear++ * 24
      } else if (isTailDraw) {
        baseDelay = 240
      } else if (a.zone === 'deck') {
        baseDelay = 210
      } else if (fourthKong) {
        baseDelay = 115
      } else if (b.zone === 'group' && !slide) {
        baseDelay = clack++ * 30
      }

      const duration = Math.max(60, Math.round(baseDuration * scale))
      const delay = Math.round(baseDelay * scale)
      const ratio = a.w / b.w

      const frames =
        b.zone === 'river' && !slide
          ? buildRiverFrames(dx, dy, ratio, flip, deterministicJitter(id))
          : isInsert
            ? buildInsertFrames(dx, dy, ratio)
            : buildBallisticFrames(dx, dy, ratio, {
                slide,
                flip,
                fresh,
                fourthKong,
                fromTail: isTailDraw,
              })

      const anim = el.animate(frames, { duration, delay, fill: 'backwards' })
      track(anim, delay + duration)

      if (!slide || isInsert) {
        el.style.zIndex = fourthKong ? '20' : isInsert ? '16' : '15'
        el.style.pointerEvents = 'none'
        const shade = el.querySelector<HTMLElement>('.mj-shadow')
        if (shade) {
          const peakLift = isInsert ? Math.min(28, d * 0.1 + 12) : Math.min(54, d * 0.16 + 14)
          const shadeAnim = shade.animate(
            b.zone === 'river'
              ? [
                  { opacity: 0.24, transform: 'translate(0,4px)' },
                  { opacity: 0.2, transform: `translate(6px,${(peakLift * 0.72).toFixed(1)}px) scale(.82)`, offset: 0.36 },
                  { opacity: 1, transform: 'translate(0,0)', offset: 0.65 },
                  { opacity: 0.86, transform: 'translate(1px,2px)', offset: 0.74 },
                  { opacity: 1, transform: 'none' },
                ]
              : [
                  { opacity: 0.26, transform: 'translate(0,4px)' },
                  { opacity: 0.22, transform: `translate(6px,${(peakLift * 0.68).toFixed(1)}px) scale(.82)`, offset: 0.44 },
                  { opacity: 1, transform: 'translate(0,0)', offset: 0.82 },
                  { opacity: 0.85, transform: 'translate(1px,2px)', offset: 0.9 },
                  { opacity: 1, transform: 'none' },
                ],
            { duration, delay },
          )
          track(shadeAnim, delay + duration)
        }
        const finalize = () => {
          el.style.zIndex = ''
          el.style.pointerEvents = ''
          if (b.zone === 'river' && !slide) {
            el.classList.add('mj-landed')
            transients.current.push(el)
          } else if (fourthKong) {
            el.classList.add('mj-kong-drop')
            transients.current.push(el)
          }
        }
        anim.onfinish = finalize
        anim.oncancel = () => {
          el.style.zIndex = ''
          el.style.pointerEvents = ''
        }
      }
    }

    running.current = flying
    if (maxEnd > 280) {
      setAnimating(true)
      finishTimer.current = window.setTimeout(() => {
        finishTimer.current = null
        setAnimating(false)
      }, maxEnd + 20)
    } else {
      setAnimating(false)
    }

    return () => {
      clearTimers()
      for (const anim of flying) anim.cancel()
      running.current = []
      for (const el of elements) {
        el.style.zIndex = ''
        el.style.pointerEvents = ''
      }
      clearTransients()
    }
  }, [g.id, g.revision, round, board, scale, clearTimers, clearTransients])

  const markPosition = useCallback((el: HTMLElement) => {
    previous.current?.map.set(el.dataset.place!, location(el))
  }, [])

  return { markPosition, ritualKey, animating, skip }
}

export interface HandGestureOptions {
  board: RefObject<HTMLElement | null>
  mode: 'discard' | 'swap' | 'idle'
  turnKey: string
  haptics: boolean
  scale: number
  markPosition: (el: HTMLElement) => void
  onPreview: (tile: Tile | null) => void
  onScrubSelect: (tile: Tile | null) => void
  onDiscard: (tile: Tile) => void
  onInteract?: () => void
}

// Unified hand gesture controller:
// - Hold (~260ms) opens the high-contrast magnification loupe (even while waiting).
// - Horizontal slide across tiles scrubs selection cleanly without discarding.
// - Upward push into the felt enters drag-to-discard; pulling back out cancels with spring-back.
export function useHandGestures({
  board,
  mode,
  turnKey,
  haptics,
  scale,
  markPosition,
  onPreview,
  onScrubSelect,
  onDiscard,
  onInteract,
}: HandGestureOptions) {
  const latest = useRef({ markPosition, onPreview, onScrubSelect, onDiscard, onInteract, haptics, scale, mode })
  latest.current = { markPosition, onPreview, onScrubSelect, onDiscard, onInteract, haptics, scale, mode }
  const held = useRef<HTMLElement | null>(null)
  const swallow = useRef(0)

  useLayoutEffect(() => {
    const root = board.current
    const field = root?.querySelector<HTMLElement>('.mj-field')
    if (!root || !field) return
    const surface = root
    const dropZone = field

    type GestureState = {
      el: HTMLElement
      tile: Tile
      id: number
      x: number
      y: number
      kind: 'pending' | 'inspect' | 'scrub' | 'drag'
      activeTile: Tile | null
      enteredDrop: boolean
      holdTimer: number | null
    }
    let state: GestureState | undefined

    function clearHold(g: GestureState) {
      if (g.holdTimer !== null) {
        window.clearTimeout(g.holdTimer)
        g.holdTimer = null
      }
    }

    function resetElement(el: HTMLElement) {
      el.style.removeProperty('translate')
      el.style.removeProperty('rotate')
      el.classList.remove('mj-pushing')
      delete surface.dataset.push
      delete surface.dataset.gesture
    }

    if (held.current) {
      resetElement(held.current)
      held.current = null
    }

    function overField(e: PointerEvent): boolean {
      const box = dropZone.getBoundingClientRect()
      return e.clientX > box.left && e.clientX < box.right && e.clientY > box.top && e.clientY < box.bottom
    }

    function handTileAt(x: number, y: number): { el: HTMLElement; tile: Tile } | null {
      const hit = document.elementFromPoint(x, y)?.closest<HTMLElement>('.near [data-place][data-zone="hand"]')
      if (!hit) return null
      const tile = Number(hit.dataset.place)
      return Number.isFinite(tile) ? { el: hit, tile } : null
    }

    function enterDrag(g: GestureState, e: PointerEvent) {
      clearHold(g)
      latest.current.onPreview(null)
      latest.current.onInteract?.()
      // If the user scrubbed to a neighbor and then pushed up, drag that active tile.
      if (g.activeTile !== null && g.activeTile !== g.tile) {
        const target = surface.querySelector<HTMLElement>(`.near button[data-place="${g.activeTile}"]`)
        if (target) {
          g.el = target
          g.tile = g.activeTile
          const box = target.getBoundingClientRect()
          g.x = box.left + box.width / 2
          g.y = box.top + box.height / 2
        }
      }
      g.kind = 'drag'
      delete surface.dataset.gesture
      g.el.classList.add('mj-pushing')
      updateDrag(g, e)
    }

    function updateDrag(g: GestureState, e: PointerEvent) {
      const dx = e.clientX - g.x
      const dy = e.clientY - g.y
      g.el.style.translate = `${dx}px ${dy}px`
      g.el.style.rotate = `${Math.max(-9, Math.min(9, dx / 13))}deg`
      const inDrop = overField(e)
      const prevPush = surface.dataset.push
      if (inDrop) {
        g.enteredDrop = true
        surface.dataset.push = 'release'
        if (prevPush !== 'release') haptic('edge', latest.current.haptics)
      } else if (g.enteredDrop) {
        surface.dataset.push = 'recall'
        if (prevPush !== 'recall') haptic('recall', latest.current.haptics)
      } else {
        surface.dataset.push = 'lift'
      }
    }

    function down(e: PointerEvent) {
      const el = (e.target as Element).closest<HTMLElement>('.near [data-place][data-zone="hand"]')
      if (!el || e.isPrimary === false || (typeof e.button === 'number' && e.button !== 0) || state || held.current) return
      const tile = Number(el.dataset.place)
      if (!Number.isFinite(tile)) return
      swallow.current = 0
      const pid = e.pointerId ?? 0
      const current: GestureState = {
        el,
        tile,
        id: pid,
        x: e.clientX,
        y: e.clientY,
        kind: 'pending',
        activeTile: tile,
        enteredDrop: false,
        holdTimer: null,
      }
      state = current
      try {
        el.setPointerCapture(pid)
      } catch {
        /* Synthetic tests may omit pointer capture. */
      }
      current.holdTimer = window.setTimeout(() => {
        if (state !== current || current.kind !== 'pending') return
        current.holdTimer = null
        current.kind = 'inspect'
        surface.dataset.gesture = 'inspect'
        latest.current.onInteract?.()
        latest.current.onPreview(current.tile)
        haptic('loupe', latest.current.haptics)
      }, 260)
    }

    function move(e: PointerEvent) {
      if (!state || state.id !== (e.pointerId ?? 0)) return
      const dx = e.clientX - state.x
      const dy = e.clientY - state.y
      const dist = Math.hypot(dx, dy)
      if (state.kind === 'drag') {
        updateDrag(state, e)
        return
      }
      const canDiscard = latest.current.mode === 'discard' && state.el.tagName === 'BUTTON'
      const pushingUp =
        canDiscard &&
        ((dy < -18 && Math.abs(dy) > Math.abs(dx) * 0.72) || (dist >= 12 && overField(e)))
      if (pushingUp) {
        enterDrag(state, e)
        return
      }
      if (state.kind === 'pending' && dist < 9) return
      clearHold(state)
      if (state.kind !== 'scrub') {
        state.kind = 'scrub'
        surface.dataset.gesture = 'scrub'
        latest.current.onInteract?.()
      }
      const hit = handTileAt(e.clientX, e.clientY)
      const nextTile = hit ? hit.tile : null
      if (nextTile !== state.activeTile) {
        state.activeTile = nextTile
        latest.current.onPreview(nextTile)
        if (canDiscard) {
          latest.current.onScrubSelect(nextTile)
        }
        if (nextTile !== null) haptic('tick', latest.current.haptics)
      } else if (nextTile !== null) {
        latest.current.onPreview(nextTile)
      }
    }

    function finish(e: PointerEvent) {
      if (!state || state.id !== (e.pointerId ?? 0)) return
      const g = state
      state = undefined
      clearHold(g)
      if (g.kind === 'pending') return

      swallow.current = performance.now() + 450
      delete surface.dataset.gesture
      latest.current.onPreview(null)

      if (g.kind === 'drag') {
        const { translate, rotate } = g.el.style
        delete surface.dataset.push
        if (e.type === 'pointerup' && overField(e)) {
          held.current = g.el
          latest.current.markPosition(g.el)
          haptic('drop', latest.current.haptics)
          latest.current.onDiscard(g.tile)
        } else {
          resetElement(g.el)
          if (!g.enteredDrop) haptic('recall', latest.current.haptics)
          const dur = Math.round(220 * latest.current.scale)
          if (dur > 0 && typeof g.el.animate === 'function') {
            g.el.animate(
              [
                { translate, rotate },
                { translate: '0px 0px', rotate: '0deg' },
              ],
              { duration: dur, easing: 'cubic-bezier(.2,.82,.3,1.14)' },
            )
          }
        }
        return
      }

      // Leaving a scrub or inspect gesture: never commit a discard.
      // If the user scrubbed away from the starting tile or cancelled, keep
      // the ending neighbor selected (or cleared if released off-rack).
      if (latest.current.mode === 'discard') {
        if (e.type !== 'pointerup') {
          latest.current.onScrubSelect(null)
        } else if (g.kind === 'scrub') {
          latest.current.onScrubSelect(g.activeTile === g.tile ? null : g.activeTile)
        }
      }
    }

    surface.addEventListener('pointerdown', down)
    surface.addEventListener('pointermove', move)
    surface.addEventListener('pointerup', finish)
    surface.addEventListener('pointercancel', finish)
    surface.addEventListener('lostpointercapture', finish)
    return () => {
      if (state) {
        clearHold(state)
        resetElement(state.el)
        latest.current.onPreview(null)
      }
      surface.removeEventListener('pointerdown', down)
      surface.removeEventListener('pointermove', move)
      surface.removeEventListener('pointerup', finish)
      surface.removeEventListener('pointercancel', finish)
      surface.removeEventListener('lostpointercapture', finish)
    }
  }, [mode, turnKey, board])

  return (event: { stopPropagation(): void; preventDefault(): void; detail: number }) => {
    if (event.detail && performance.now() < swallow.current) {
      event.preventDefault()
      event.stopPropagation()
      swallow.current = 0
    }
  }
}
