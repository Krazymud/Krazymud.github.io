import { actor, moves, type Move, type Table } from './game.ts'
import { names, seats, type Mode } from './rules.ts'

export interface Session { code: string; token: string }
export type Command =
  | { op: 'create'; mode: Mode; name: string; avatar?: number }
  | { op: 'join'; code: string; name: string; avatar?: number }
  | { op: 'poll' }
  | { op: 'leave' }
  | { op: 'ready'; ready: boolean }
  | { op: 'auto'; enabled: boolean }
  | { op: 'start' | 'next'; version: number }
  | { op: 'play'; version: number; move: Move }

export interface Member {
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
  code: string
  you: number
  owner: number
  mode: Mode
  version: number
  members: Member[]
  table: ReturnType<typeof view> | null
  seconds: number | null
  automatic?: Autoplay
}

// Only serialize an allowlist. Never send the wall, another seat's legal
// actions, queued claims, hidden kong faces or other players' private hands.
export function view(t: Table, you: number) {
  const turn = actor(t)
  return {
    mode: t.mode, dealer: t.dealer, remaining: t.wall.length,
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
  return {
    code: '', you: 0, owner: 0, mode: t.mode, version: 0, table: view(t, 0), seconds: null,
    members: seats.map(i => ({ name: names[i], status: i ? 'bot' : 'online', avatar: i, ready: true, auto: false })),
  }
}
