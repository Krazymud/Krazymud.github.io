import { randomBytes, randomInt } from 'node:crypto'
import { actor, deal, play, type Table } from '../mahjong/game.ts'
import { expressions, gestures, view, type Autoplay, type Command, type RoomView, type Session, type Signal } from '../mahjong/protocol.ts'
import { modes, names, seats, type Mode } from '../mahjong/rules.ts'
import { suggest } from '../mahjong/strategy.ts'
import { recordHand, type Replay } from '../mahjong/replay.ts'

interface Visitor {
  name: string
  token: string
  seen: number
  avatar: number
  ready: boolean
  auto: boolean
  automatic: Autoplay
  lastSent?: number
}
interface Room {
  code: string
  mode: Mode
  members: (Visitor | null)[]
  owner: number
  version: number
  game: Table | null
  changed: number
  touched: number
  finished: Replay[][]
  signals: (Signal & { at: number })[]
  signalId: number
}

const away = 20_000
const lifetime = 60 * 60_000
export class RoomError extends Error {
  status: number
  constructor(message: string, status = 400) {
    super(message)
    this.status = status
  }
}

function online(room: Room, seat: number, now: number) {
  const visitor = room.members[seat]
  return !!visitor && now - visitor.seen < away
}

function manual(room: Room, seat: number, now: number) {
  return online(room, seat, now) && !room.members[seat]?.auto
}

function deadline(room: Room, now: number) {
  const game = room.game!
  const human = manual(room, actor(game), now)
  const delay = human ? (game.offer ? 15_000 : 45_000) : (game.offer ? 250 : 800)
  return room.changed + delay
}

function setGame(room: Room, game: Table, now: number) {
  if (room.game?.handId !== game.handId) room.signals = []
  if (game.result && room.game?.handId === game.handId && !room.game.result) {
    // A host may start the next hand before everyone has polled. Keep one
    // table of masked records for each occupied seat, bounded even on rematch.
    for (const seat of seats) {
      if (!room.members[seat]) continue
      const records = room.finished[seat]
      records.push(recordHand(game, seat, false))
      if (records.length > 4) records.shift()
    }
  }
  room.game = game
  room.changed = now
  room.version++
}

// Polls advance a due turn once. A room with no connected clients sleeps.
function advance(room: Room, now: number) {
  if (!online(room, room.owner, now)) {
    const replacement = seats.find(i => online(room, i, now))
    if (replacement !== undefined && replacement !== room.owner) {
      room.owner = replacement
      room.version++
    }
  }
  if (!room.game || room.game.result || now < deadline(room, now)) return
  const game = room.game
  const seat = actor(game)
  const move = suggest(game)
  const visitor = room.members[seat]
  const next = play(game, move)
  if (visitor && next !== game) {
    const stats = visitor.automatic
    const tile = move.kind === '打' ? game.players[seat].hand[move.index] : undefined
    if (move.kind === '打') stats.discards++
    stats.recent.push({ id: ++stats.count, kind: move.kind, tile })
    if (stats.recent.length > 6) stats.recent.shift()
  }
  setGame(room, next, now)
}

function snapshot(room: Room, you: number, now: number, cursor?: string): RoomView {
  const { code, mode, owner, version, game } = room
  const table = game && view(game, you)
  const own = room.members[you]!
  if (table && own.auto) table.choices = []
  const unused = seats.filter(id => !room.members.some(v => v?.avatar === id))
  const records = room.finished[you]
  const start = records.findIndex(record => record.id === cursor) + 1
  room.signals = room.signals.filter(s => now - s.at < 5000)
  const signals = room.signals.filter(s => s.to === null || s.from === you || s.to === you)
    .map(({id,from,to,kind}) => ({id,from,to,kind}))
  return {
    code, mode, owner, version, you,
    members: room.members.map((visitor, i) => ({
      name: visitor?.name ?? names[i],
      avatar: visitor?.avatar ?? unused.shift() ?? i,
      ready: !!visitor && online(room, i, now) && (owner === i || visitor.ready),
      auto: !!visitor?.auto,
      status: visitor ? (online(room, i, now) ? 'online' : 'away') : game ? 'bot' : 'open',
    })),
    table,
    ...(start < records.length && { completed: records.slice(start) }),
    ...(signals.length > 0 && { signals }),
    automatic: structuredClone(own.automatic),
    seconds: game && !game.result && manual(room, actor(game), now)
      ? Math.max(0, Math.ceil((deadline(room, now) - now) / 1000)) : null,
  }
}

function playerName(name: unknown, seat: number) {
  const clean = typeof name === 'string' ? Array.from(name.trim().replace(/[\p{C}]/gu, '')).slice(0, 8).join('') : ''
  return clean || names[seat]
}

function enter(room: Room, name: unknown, now: number, avatar?: number) {
  if (room.game) throw new RoomError('这桌已经开局，请等下一桌。')
  const you = room.members.indexOf(null)
  if (you === -1) throw new RoomError('四个座位都有人了。')
  const token = randomBytes(24).toString('hex')
  const unused = seats.filter(id => !room.members.some(v => v?.avatar === id))
  room.members[you] = {
    name: playerName(name, you), token, seen: now, ready: false, auto: false,
    avatar: typeof avatar === 'number' && seats.includes(avatar) ? avatar : unused.includes(you) ? you : unused[0],
    automatic: { count: 0, discards: 0, recent: [] },
  }
  room.version++
  room.touched = now
  advance(room, now)
  return { session: { code: room.code, token }, room: snapshot(room, you, now) }
}

export class RoomService {
  private rooms = new Map<string, Room>()
  private nextSweep = 0

  request(input: unknown, now = Date.now()) {
    if (!input || typeof input !== 'object') throw new RoomError('请求无效。')
    const cmd = input as Command & Partial<Session> & { cursor?: string }
    if (now >= this.nextSweep) {
      for (const [key, room] of this.rooms) {
        if (now - room.touched >= lifetime) this.rooms.delete(key)
      }
      this.nextSweep = now + 60_000
    }
    if (cmd.op === 'create') {
      if (!modes.includes(cmd.mode)) throw new RoomError('请选择一种玩法。')
      if (this.rooms.size >= 1000) throw new RoomError('当前牌桌已满，请稍后再试。', 503)
      let code: string
      do { code = String(randomInt(100000, 1000000)) } while (this.rooms.has(code))
      const room: Room = {
        code, mode: cmd.mode, owner: 0, version: 0, members: seats.map(() => null),
        game: null, changed: now, touched: now, finished: seats.map(() => []), signals: [], signalId: 0,
      }
      this.rooms.set(code, room)
      return enter(room, cmd.name, now, cmd.avatar)
    }

    const room = cmd.code && this.rooms.get(cmd.code)
    if (!room || now - room.touched >= lifetime) throw new RoomError('房间不存在或已结束。', 404)
    if (!room.game) {
      room.members.forEach((v, i) => {
        if (v && now - v.seen >= 90_000) {
          room.members[i] = null
          room.version++
        } else if (v?.ready && !online(room, i, now)) {
          v.ready = false
          room.version++
        }
      })
    }
    if (cmd.op === 'join') return enter(room, cmd.name, now, cmd.avatar)
    const you = room.members.findIndex(v => v && v.token === cmd.token)
    if (you === -1) throw new RoomError('座位已失效，请重新加入。', 403)
    room.touched = now
    const visitor = room.members[you]!
    visitor.seen = now
    if (cmd.op === 'leave') {
      room.members[you] = null
      room.finished[you] = []
      room.signals = room.signals.filter(s => s.from !== you && s.to !== you)
      room.version++
      if (!room.members.some(Boolean)) this.rooms.delete(room.code)
      else advance(room, now)
      return { room: null }
    }

    // Social messages do not consume a turn, change its deadline or increment
    // the table version. The sender identity always comes from the session.
    if (cmd.op === 'react') {
      if (!room.game || room.game.handId !== cmd.handId) throw new RoomError('本局已经结束。')
      if (typeof cmd.kind !== 'string' ||
        !(Object.hasOwn(expressions,cmd.kind) || Object.hasOwn(gestures,cmd.kind))) throw new RoomError('互动无效。')
      if (cmd.to !== null && (!seats.includes(cmd.to) || cmd.to === you || !online(room,cmd.to,now))) {
        throw new RoomError('请选择在线好友。')
      }
      if (visitor.lastSent !== undefined && now - visitor.lastSent < 2200) throw new RoomError('稍等一下再发送吧。',429)
      visitor.lastSent = now
      room.signals.push({id:++room.signalId,from:you,to:cmd.to,kind:cmd.kind,at:now})
      return { room: snapshot(room, you, now, cmd.cursor) }
    }
    if (cmd.op === 'profile') {
      if (room.game || !seats.includes(cmd.avatar) || typeof cmd.name !== 'string') throw new RoomError('只能在等待时修改名片。')
      visitor.name = playerName(cmd.name,you)
      visitor.avatar = cmd.avatar
      room.version++
      return { room: snapshot(room, you, now, cmd.cursor) }
    }

    // Resolve a take-back before checking the deadline. Toggling auto play
    // never resets the clock or invalidates another player's pending move.
    if (cmd.op === 'auto') {
      if (!room.game || room.game.result || typeof cmd.enabled !== 'boolean') throw new RoomError('当前不能切换托管。')
      visitor.auto = cmd.enabled
    }
    advance(room, now)
    if (cmd.op === 'ready') {
      if (room.game || room.owner === you || typeof cmd.ready !== 'boolean') throw new RoomError('当前不能切换准备状态。')
      if (visitor.ready !== cmd.ready) {
        visitor.ready = cmd.ready
        room.version++
      }
      return { room: snapshot(room, you, now, cmd.cursor) }
    }
    if (cmd.op === 'auto' || cmd.op === 'poll') return { room: snapshot(room, you, now, cmd.cursor) }
    if (cmd.version !== room.version) throw new RoomError('牌局已有变化，正在更新。', 409)
    const game = room.game
    if (cmd.op === 'start' || cmd.op === 'next') {
      if (room.owner !== you) throw new RoomError('请等房主开局。')
      if (cmd.op === 'start' ? !!game : !game?.result) throw new RoomError('现在无法开局。')
      if (!game && room.members.some((v,i) => v && i !== you && (!v.ready || !online(room,i,now)))) {
        throw new RoomError('请等待其他玩家准备。')
      }
      for (const player of room.members) if (player) player.auto = false
      setGame(room, deal(room.mode, game ?? undefined), now)
    } else if (cmd.op === 'play' && game && !game.result && !visitor.auto && actor(game) === you && cmd.move) {
      const next = play(game, cmd.move)
      if (next === game) throw new RoomError('这一步不能这样打。')
      setGame(room, next, now)
    } else {
      throw new RoomError('请等到你的回合。')
    }
    return { room: snapshot(room, you, now, cmd.cursor) }
  }
}
