import type { RoomView } from './protocol'
import type { Event } from './game'

type Table = NonNullable<RoomView['table']>
export type Cue = {
  action?: Event
  from?: number
  draw?: number
  call?: number
  effect?: number
}

// Voice slots 0..33 are the 34 face IDs in rules.ts.
const voices = { 吃: 34, 碰: 35, 明杠: 36, 胡: 37, 自摸: 38, 抢杠胡: 39, 流局: 40, 暗杠: 41, 补杠: 42 }

export function sourceOf(history: Event[], index: number) {
  const current = history[index]
  if (!current || !['吃', '碰', '明杠', '胡'].includes(current.kind)) return undefined
  const prev = history[index - 1]
  if (prev?.kind === '打' && prev.tile === current.tile && prev.seat !== current.seat) return prev.seat
  return undefined
}

// Only committed server events trigger cues. A poll can contain both a discard
// and its claim. Play the newest action, never a queue of stale announcements.
export function nextCue(before: Table, after: Table): Cue | null {
  if (before.dealer !== after.dealer || before.mode !== after.mode || before.result ||
      after.history.length < before.history.length || after.remaining > before.remaining) return null
  if (after.result?.method === '流局') return { call: voices.流局, effect: 0 }
  const draw = after.drawn && !after.offer && !after.result && after.remaining < before.remaining
    ? after.active : undefined
  if (before.history.length === after.history.length) return draw === undefined ? null : { draw }
  const action = after.history.at(-1)!
  if (action.kind === '打') return { action, draw, call: action.tile, effect: 1 }
  if (action.kind === '胡') {
    const method = after.result?.method
    const call = method === '自摸' || method === '抢杠胡' ? voices[method] : voices.胡
    return { action, from: method === '自摸' ? undefined : after.active, call, effect: 4 }
  }
  return {
    action, draw, call: voices[action.kind], effect: action.kind === '吃' || action.kind === '碰' ? 2 : 3,
    from: sourceOf(after.history, after.history.length - 1),
  }
}
