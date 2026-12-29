import type { DealerView } from './dealer.ts'
import { actor, moves, type Move, type Table, type Length } from './game.ts'
import { names, seats, type Mode } from './rules.ts'
import type { Replay } from './replay.ts'

// Portraits 0–3 keep the original seat defaults. A portrait never grants a seat.
export const portraitCount = 71
export function isPortrait(id:unknown):id is number {
  return typeof id==='number' && Number.isInteger(id) && id>=0 && id<portraitCount
}

export const expressions = {
  smile: '开心', wow: '惊讶', think: '思考', sigh: '可惜', bravo: '好牌', luck: '好运',
}
export const gestures = { tea: '敬茶', clap: '击掌', flower: '送花', cheer: '喝彩' }
export const phrases = { hello:'大家好', minute:'等我一下', praise:'打得漂亮', again:'再来一局' }
export type Reaction = keyof typeof expressions | keyof typeof gestures | keyof typeof phrases
export interface VoiceCommand {
  op:'voice'
  action:'join'|'sync'|'leave'
  channel:string
  after?:number
  seq:number
  mic?:boolean
  packet?:string
}
export interface VoiceBatch {
  cursor:number
  frames:{id:number;from:number;packet:string}[]
}
export interface Signal {
  id: number
  from: number
  to: number | null
  kind: Reaction
}

export interface Session { code: string; token: string }
export type Command =
  | { op: 'create'; mode: Mode; name: string; avatar?: number }
  | { op: 'join'; code: string; name: string; avatar?: number; allowWatch?: boolean }
  | { op: 'length'; limit: Length }
  | { op: 'pause'; paused: boolean; version: number }
  | { op: 'queue'; ready: boolean }
  | { op: 'poll'; since?: string }
  | { op: 'leave' }
  | { op: 'ready'; ready: boolean }
  | { op: 'profile'; name: string; avatar: number }
  | { op: 'react'; handId: string; kind: Reaction; to: number | null }
  | { op: 'auto'; enabled: boolean }
  | { op: 'start' | 'next'; version: number; leadIn?:number }
  | { op: 'roll'; id: string; round: number }
  | { op: 'play'; version: number; move: Move }

export interface Member {
  voice?: 'speaker'|'listener'
  name: string
  avatar: number
  ready: boolean
  auto: boolean
  status: 'open' | 'bot' | 'online' | 'away'
}

export interface Autoplay {
  count: number
  discards: number
  recent: { id: number; kind: Move['kind']; tile?: number }[]
}

export interface RoomView {
  draw?: DealerView
  opening?: {duration:number;left:number}
  limit?: Length
  paused?: boolean
  watchers?: number
  queue?: string[]
  watching?: { publicTable: ReturnType<typeof view> | null; position: number }
  code: string
  you: number
  owner: number
  mode: Mode
  version: number
  members: Member[]
  table: ReturnType<typeof view> | null
  seconds: number | null
  automatic?: Autoplay
  completed?: Replay[]
  signals?: Signal[]
}

// Only serialize an allowlist. Never send the wall, another seat's legal
// actions, queued claims, hidden kong faces or other players' private hands.
export function view(t: Table, you: number) {
  const turn = actor(t)
  return {
    ...(!t.history.length && !t.result && seats.includes(you) && t.arrival && {arrival:t.arrival[you].slice()}),
    handId: t.handId, series: t.series, dice: t.dice, mode: t.mode, dealer: t.dealer, remaining: t.wall.length,
    points: t.points, active: t.active, turn, drawn: t.drawn, result: t.result,
    offer: t.offer && { tile: t.offer.tile, rob: t.offer.rob },
    choices: turn === you ? moves(t) : [],
    history: t.history.map(event => event.kind === '暗杠' && event.seat !== you
      ? { ...event, tile: -1 } : event),
    players: t.players.map((player, i) => {
      if (i === you || t.result?.winner === i) return player
      return {
        hand: player.hand.map(() => -1),
        river: player.river,
        melds: player.melds.map(m => m.kind === '暗杠' ? { ...m, tiles: m.tiles.map(() => -1) } : m),
      }
    }),
  }
}

export function practice(t: Table): RoomView {
  return { ...practiceRoom(t.mode), table:view(t,0) }
}

export function practiceRoom(mode:Mode): RoomView {
  return {
    code: '', you: 0, owner: 0, mode, limit:4, version: 0, table: null, seconds: null,
    members: seats.map(i => ({ name: names[i], status: i ? 'bot' : 'online', avatar: i, ready: true, auto: false })),
  }
}
