import type { Cue } from './events'
import type { Event } from './game'

// Milliseconds from the first presentation of a committed change. Impact is
// first contact of the LAST tile, before the small rebound at the end.
export const contactFraction = .81
export const flatContact = .82
export const revealMs = 1160
export type ActionScore = {
  kind: Event['kind'] | '摸' | '流局'
  flight: number
  stagger: number
  impact: number
  drawAt: number
  voiceAt: number
  duration: number
  banner: number
}

const claims = {
  碰:   { flight: 300, stagger: 23, impact: 318 },
  明杠: { flight: 342, stagger: 26, impact: 396 },
  暗杠: { flight: 366, stagger: 19, impact: 423 },
  补杠: { flight: 310, stagger:  0, impact: 306 },
}

export function actionScore(cue: Cue, physical: boolean, animated: boolean): ActionScore {
  const kind = cue.action?.kind ?? (cue.effect === 4 ? '胡' : cue.call === 40 ? '流局' : '摸')
  const banner = kind === '胡' ? 2550 : kind === '打' ? 820 : 1150
  const base:ActionScore = {kind, flight:0, stagger:0, impact:0, drawAt:0, voiceAt:0, duration:0, banner}
  if (!animated) return base
  if (kind === '胡') return physical ? {...base, impact:550, duration:revealMs} : base
  if (kind === '流局' || kind === '摸') return base
  if (kind === '打') {
    const flight = physical ? 308 : 238
    const impact = flight * (physical ? contactFraction : flatContact)
    return {...base, flight, impact, drawAt:impact+12, voiceAt:impact+35}
  }
  const timing = physical ? claims[kind] : {flight:262, stagger:0, impact:262*flatContact}
  // A player calls as they reach out. The wall releases a replacement
  // only once the exposed set has landed, including a promoted fourth tile.
  return {...base, ...timing, drawAt:timing.impact+42, voiceAt:timing.impact*.22,
    duration:timing.impact+365}
}
