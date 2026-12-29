import { seats } from './rules.ts'

export type Dice = [number, number]
export type RollPair = (seat: number, round: number) => Dice

export interface Roll {
  dice: Dice
  round: number
  automatic: boolean
}
type EarlierRoll = Roll & { seat:number }
export interface DealerResult {
  winner: number
  rolls: Roll[]
  previous?: EarlierRoll[]
}

// Only four slots are retained, including the last score of a player who
// dropped out. The round, never the old score, determines eligibility.
interface Round {
  id: string
  round: number
  eligible: number[]
  tiedAt?: number
  rolls: (Roll & { at: number } | null)[]
}
export interface DealerDraw extends Round { started: number; previous?: EarlierRoll[] }
export interface DealerView extends Round { elapsed: number; timed: boolean }

export const rollTimeout = 15_000
export const tumblingMs = 1050
export const revealMs = tumblingMs + 1550
export const pipTotal = (roll: Roll) => roll.dice[0] + roll.dice[1]

export function beginDraw(now: number): DealerDraw {
  return {
    id: crypto.getRandomValues(new Uint32Array(4)).join('-'),
    round: 1, started: now, eligible: seats.slice(), rolls: seats.map(() => null),
  }
}

export function drawView(draw: DealerDraw, now: number, timed: boolean): DealerView {
  const { id, round, eligible, tiedAt, rolls } = draw
  return { id,round,eligible:eligible.slice(),tiedAt,rolls:structuredClone(rolls),
    elapsed: Math.max(0,now-draw.started), timed }
}

export function canRoll(draw: Round, seat: number) {
  return draw.eligible.includes(seat) && draw.rolls[seat] === null
}

export function throwFor(draw: DealerDraw, seat: number, now: number, automatic: boolean, pair: RollPair) {
  if (!canRoll(draw,seat)) return draw
  const rolls = draw.rolls.slice()
  rolls[seat] = {
    dice: pair(seat,draw.round), round: draw.round, automatic,
    at: Math.max(0,now-draw.started),
  }
  return { ...draw, rolls }
}

export function leaders(draw: Round) {
  if (draw.eligible.some(i=>!draw.rolls[i])) return []
  const top = Math.max(...draw.eligible.map(i=>pipTotal(draw.rolls[i]!)))
  return draw.eligible.filter(i=>pipTotal(draw.rolls[i]!)===top)
}

function due(draw: DealerDraw, seat: number, bots: number[], timed: boolean) {
  return draw.started + (bots.includes(seat) ? 490 + seat*275 : timed ? rollTimeout : Infinity)
}

export function nextDrawEvent(draw: DealerDraw, bots: number[], timed: boolean) {
  const waiting = draw.eligible.filter(i=>canRoll(draw,i))
  if (waiting.length) return Math.min(...waiting.map(i=>due(draw,i,bots,timed)))
  return draw.started + Math.max(...draw.eligible.map(i=>draw.rolls[i]!.at)) + revealMs
}

// The last throw is visible for a full settling period. No hand exists,
// and no discard clock is running, until there is one undisputed winner.
export function advanceDraw(draw: DealerDraw, now: number, bots: number[], timed: boolean, pair: RollPair): DealerDraw | DealerResult {
  if (now < nextDrawEvent(draw,bots,timed)) return draw
  for (const i of draw.eligible) {
    if (canRoll(draw,i) && now >= due(draw,i,bots,timed)) draw = throwFor(draw,i,now,true,pair)
  }
  if (now < nextDrawEvent(draw,bots,timed)) return draw
  const top = leaders(draw)
  const rolls = draw.rolls.map(roll=>{
    const { dice, round, automatic } = roll!
    return { dice, round, automatic }
  })
  if (top.length===1) return { winner:top[0], rolls, previous:draw.previous }
  // Only the rolls being replaced need extra storage. Cap the receipt
  // independently of the number of runoffs the rules allow.
  const previous=[...(draw.previous??[]),...top.map(seat=>({seat,...rolls[seat]}))]
    .filter(r=>r.round>draw.round-8)
  return {
    id: draw.id, round: draw.round+1, eligible: top, started: now, previous,
    tiedAt: pipTotal(rolls[top[0]]), rolls: draw.rolls.map((roll,i)=>top.includes(i)?null:roll),
  }
}

export function practicePair(): Dice {
  // Rejection avoids giving low pips an extra chance on an 8-bit draw.
  const values = new Uint8Array(2)
  do { crypto.getRandomValues(values) } while (values[0]>=252 || values[1]>=252)
  return [1+values[0]%6,1+values[1]%6]
}
