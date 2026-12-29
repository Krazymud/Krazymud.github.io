import { randomBytes, randomInt } from 'node:crypto'
import { advanceDraw, beginDraw, canRoll, drawView, nextDrawEvent, throwFor, type DealerDraw, type RollPair } from '../mahjong/dealer.ts'
import { actor, deal, lastHand, lengths, play, type Length, type Table } from '../mahjong/game.ts'
import { expressions, gestures, phrases, isPortrait, view, type Autoplay, type Command, type RoomView, type Session, type Signal, type VoiceBatch, type VoiceCommand } from '../mahjong/protocol.ts'
import { modes, names, seats, type Mode } from '../mahjong/rules.ts'
import { suggest } from '../mahjong/strategy.ts'
import { recordHand, type Replay } from '../mahjong/replay.ts'

interface Visitor {
  voice?: { channel:string; seen:number; mic:boolean; seq:number; start:number }
  voiceRate?: { start:number; count:number }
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
  audio: (VoiceBatch['frames'][number] & {at:number})[]
  voiceId:number
  limit: Length
  observers: Visitor[]
  pausedAt?: number
  code: string
  mode: Mode
  members: (Visitor | null)[]
  owner: number
  version: number
  game: Table | null
  draw?: DealerDraw
  leadIn?: number
  changed: number
  touched: number
  finished: Replay[][]
  signals: (Signal & { at: number })[]
  signalId: number
}

const away = 20_000
const lifetime = 60 * 60_000
const audioTTL = 640
const voiceTTL = 4000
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
      room.members[seat]!.ready = false
      const records = room.finished[seat]
      records.push(recordHand(game, seat, false))
      if (records.length > 4) records.shift()
    }
  }
  room.game = game
  room.changed = now
  room.leadIn = 0
  room.version++
}

const rollDice: RollPair = () => [randomInt(1,7),randomInt(1,7)]
const vacant = (room: Room) => seats.filter(i=>!room.members[i])

function beginHand(room: Room, game: Table, now: number) {
  const grace = room.leadIn ?? 0
  room.draw = undefined
  setGame(room,game,now)
  // Deal animation starts after the roll result, separate from the roll
  // deadline. The first legal move may still end this grace period early.
  room.leadIn = grace
  room.changed += grace
}

// Polls advance a due turn once. A room with no connected clients sleeps.
function advance(room: Room, now: number, pair: RollPair = rollDice) {
  if (!online(room, room.owner, now)) {
    const replacement = seats.find(i => online(room, i, now))
    if (replacement !== undefined && replacement !== room.owner) {
      room.owner = replacement
      room.version++
    }
  }
  if (room.draw) {
    const next = advanceDraw(room.draw,now,vacant(room),true,pair)
    if ('winner' in next) {
      beginHand(room,deal(room.mode,undefined,undefined,room.limit,next),now)
    } else if (next !== room.draw) {
      room.draw = next
      room.version++
    }
    return
  }
  if (room.pausedAt !== undefined) {
    if (now - room.pausedAt < 120_000) return
    room.changed += 120_000
    room.pausedAt = undefined
    room.version++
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

function queue(room: Room, now: number) {
  return room.observers.filter(v => v.ready && now - v.seen < away)
}

function promote(room: Room, now: number) {
  for (const visitor of queue(room, now)) {
    const seat = room.members.indexOf(null)
    if (seat === -1) break
    room.observers.splice(room.observers.indexOf(visitor),1)
    room.members[seat] = visitor
    room.finished[seat] = []
    room.version++
  }
}

function snapshot(room: Room, you: number, now: number, cursor?: string, observer?: Visitor): RoomView {
  const { code, mode, owner, version, game } = room
  const table = !observer && game ? view(game, you) : null
  const own = observer ?? room.members[you]!
  if (table && (own.auto || room.pausedAt !== undefined)) table.choices = []
  const unused = seats.filter(id => !room.members.some(v => v?.avatar === id))
  const records = observer ? [] : room.finished[you]
  const start = records.findIndex(record => record.id === cursor) + 1
  room.signals = room.signals.filter(s => now - s.at < 5000)
  const signals = room.signals.filter(s => !observer && (s.to === null || s.from === you || s.to === you))
    .map(({id,from,to,kind}) => ({id,from,to,kind}))
  return {
    code, mode, owner, version, you, limit: room.limit, paused: room.pausedAt !== undefined,
    watchers: room.observers.filter(v => now-v.seen < away).length, queue: queue(room, now).map(v=>v.name),
    ...(observer && { watching: { publicTable: game && view(game, -1), position: queue(room, now).indexOf(observer)+1 } }),
    members: room.members.map((visitor, i) => ({
      ...(!observer && visitor?.voice && now-visitor.voice.seen < voiceTTL && {
        voice: visitor.voice.mic ? 'speaker' as const : 'listener' as const,
      }),
      name: visitor?.name ?? names[i],
      avatar: visitor?.avatar ?? unused.shift() ?? i,
      ready: !!visitor && online(room, i, now) && (owner === i || visitor.ready),
      auto: !!visitor?.auto,
      status: visitor ? (online(room, i, now) ? 'online' : 'away') : game || room.draw ? 'bot' : 'open',
    })),
    table,
    ...(room.draw && {draw:drawView(room.draw,now,true)}),
    ...(game && room.leadIn && room.changed>(room.pausedAt??now) ? {
      opening:{duration:room.leadIn,left:room.changed-(room.pausedAt??now)},
    }:{}),
    ...(start < records.length && { completed: records.slice(start) }),
    ...(signals.length > 0 && { signals }),
    automatic: structuredClone(own.automatic),
    seconds: game && !game.result && manual(room, actor(game), now)
      ? Math.max(0, Math.ceil((deadline(room, now) - Math.max(room.changed,room.pausedAt ?? now)) / 1000)) : null,
  }
}

function playerName(name: unknown, seat: number) {
  const clean = typeof name === 'string' ? Array.from(name.trim().replace(/[\p{C}]/gu, '')).slice(0, 8).join('') : ''
  return clean || names[seat]
}

function enter(room: Room, name: unknown, now: number, avatar?: number, allowWatch = false) {
  const locked = !!(room.game || room.draw)
  const you = locked ? -1 : room.members.indexOf(null)
  if (you < 0 && !allowWatch) throw new RoomError(locked ? '这桌已经开局，请等下一桌。' : '四个座位都有人了。')
  if (you < 0 && room.observers.length >= 8) throw new RoomError('旁观席已满。')
  const token = randomBytes(24).toString('hex')
  const unused = seats.filter(id => !room.members.some(v => v?.avatar === id))
  const visitor = {
    name: playerName(name, you) || '观战好友', token, seen: now, ready: false, auto: false,
    avatar: isPortrait(avatar) ? avatar : unused.includes(you) ? you : unused[0] ?? 0,
    automatic: { count: 0, discards: 0, recent: [] },
  }
  if (you < 0) room.observers.push(visitor)
  else {
    room.members[you] = visitor
    room.version++
    room.touched = now
    advance(room, now)
  }
  return { session: { code: room.code, token }, room: snapshot(room, you, now, undefined, you < 0 ? visitor : undefined) }
}

export class RoomService {
  private rooms = new Map<string, Room>()
  private nextSweep = 0
  private readonly pair: RollPair

  constructor(pair: RollPair = rollDice) {
    this.pair = pair
  }

  // A separate, opt-in duplex channel. Audio never enters the game's event
  // history, regular snapshots, reconnect records, or persistent storage.
  voice(cmd: VoiceCommand & Partial<Session>, now=Date.now()) {
    const room=cmd.code && this.rooms.get(cmd.code)
    if (!room || now-room.touched>=lifetime) throw new RoomError('房间已结束。',404)
    const seat=room.members.findIndex(v=>v && v.token===cmd.token)
    const v=room.members[seat]
    if (!v || !online(room,seat,now)) throw new RoomError('仅在线玩家可以使用语音。',403)
    if (typeof cmd.channel!=='string' || !/^[a-f0-9]{24}$/.test(cmd.channel) || !Number.isSafeInteger(cmd.seq) || cmd.seq<0)
      throw new RoomError('语音请求无效。')
    if (!v.voiceRate || now-v.voiceRate.start>=1000) v.voiceRate={start:now,count:0}
    if (++v.voiceRate.count>12) throw new RoomError('语音发送过于频繁。',429)
    const empty:VoiceBatch={cursor:room.voiceId,frames:[]}
    if (cmd.action==='join') {
      v.voice={channel:cmd.channel,seen:now,mic:false,seq:cmd.seq,start:room.voiceId}
      return {batch:empty,changed:true}
    }
    const state=v.voice
    if (!state || state.channel!==cmd.channel || now-state.seen>=voiceTTL) throw new RoomError('语音已断开，请重新加入。',409)
    if (cmd.action==='leave') {
      v.voice=undefined
      room.audio=room.audio.filter(f=>f.from!==seat)
      return {batch:empty,changed:true}
    }
    if (cmd.action!=='sync' || typeof cmd.mic!=='boolean' || !Number.isSafeInteger(cmd.after) ||
        (cmd.packet!==undefined && (!cmd.mic || typeof cmd.packet!=='string' || !/^(?:[A-Za-z0-9+/]{1284}|[A-Za-z0-9+/]{858}==)$/.test(cmd.packet)))) {
      throw new RoomError('语音帧无效。')
    }
    if (cmd.seq<=state.seq) return {batch:{cursor:cmd.after!,frames:[]},changed:false}
    const changed=state.mic!==cmd.mic
    state.mic=cmd.mic
    state.seq=cmd.seq
    state.seen=now
    room.audio=room.audio.filter(f=>now-f.at<audioTTL && (state.mic || f.from!==seat))
    if (cmd.packet) {
      const frame={id:++room.voiceId,from:seat,packet:cmd.packet,at:now}
      room.audio.push(frame)
      // Erase the last packet even if everyone closes the tab at once.
      setTimeout(()=>{
        const index=room.audio.indexOf(frame)
        if (index!==-1) room.audio.splice(index,1)
      },audioTTL).unref()
    }
    const after=Math.max(cmd.after!,state.start)
    const frames=room.audio.filter(f=>f.from!==seat && f.id>after).map(({id,from,packet})=>({id,from,packet}))
    return {batch:{cursor:room.voiceId,frames},changed}
  }

  // Wake a waiting request for the next due move, pause expiry or presence change.
  untilChange(code: string, now = Date.now()) {
    const room = this.rooms.get(code)
    if (!room) return 0
    const events = [...room.members,...room.observers].flatMap(v=>v && now-v.seen < away ? [v.seen+away] : [])
    for (const v of room.members) if (v?.voice && now-v.voice.seen<voiceTTL) events.push(v.voice.seen+voiceTTL)
    if (room.draw && seats.some(i=>online(room,i,now))) {
      events.push(nextDrawEvent(room.draw,vacant(room),true))
    }
    if (room.game && !room.game.result && seats.some(i=>online(room,i,now))) {
      if (room.changed>now && room.pausedAt===undefined)events.push(room.changed)
      events.push(room.pausedAt !== undefined ? room.pausedAt+120_000 : deadline(room, now))
    }
    return Math.max(10,Math.min(5000,...events.map(time=>time-now)))
  }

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
        observers: [], limit: 4, audio:[],voiceId:0,
        code, mode: cmd.mode, owner: 0, version: 0, members: seats.map(() => null),
        game: null, changed: now, touched: now, finished: seats.map(() => []), signals: [], signalId: 0,
      }
      this.rooms.set(code, room)
      return enter(room, cmd.name, now, cmd.avatar)
    }

    const room = cmd.code && this.rooms.get(cmd.code)
    if (!room || now - room.touched >= lifetime) throw new RoomError('房间不存在或已结束。', 404)
    room.observers = room.observers.filter(v => now-v.seen < 90_000)
    if (!room.game && !room.draw) {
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
    if (cmd.op === 'join') return enter(room, cmd.name, now, cmd.avatar, cmd.allowWatch === true)
    const you = room.members.findIndex(v => v && v.token === cmd.token)
    if (you === -1) {
      const watcher = room.observers.find(v=>v.token===cmd.token)
      if (!watcher) throw new RoomError('座位已失效，请重新加入。', 403)
      if (cmd.op === 'leave') {
        room.observers.splice(room.observers.indexOf(watcher),1)
        return {room:null}
      }
      if (cmd.op === 'queue' && typeof cmd.ready === 'boolean') {
        if (cmd.ready && !watcher.ready) {
          room.observers.splice(room.observers.indexOf(watcher),1)
          room.observers.push(watcher)
        }
        watcher.ready = cmd.ready
      } else if (cmd.op !== 'poll') throw new RoomError('观战中不能操作牌局。')
      watcher.seen = now
      return {room:snapshot(room,-1,now,undefined,watcher)}
    }
    room.touched = now
    const visitor = room.members[you]!
    const reconnected = !online(room,you,now)
    visitor.seen = now
    if (cmd.op === 'leave') {
      room.members[you] = null
      room.audio=room.audio.filter(f=>f.from!==you)
      room.finished[you] = []
      room.signals = room.signals.filter(s => s.from !== you && s.to !== you)
      room.version++
      if (!room.members.some(Boolean)) this.rooms.delete(room.code)
      else advance(room, now, this.pair)
      return { room: null }
    }

    // Social messages do not consume a turn, change its deadline or increment
    // the table version. The sender identity always comes from the session.
    if (cmd.op === 'react') {
      if (!room.game || room.game.handId !== cmd.handId) throw new RoomError('本局已经结束。')
      if (typeof cmd.kind !== 'string' ||
        !(Object.hasOwn(expressions,cmd.kind) || Object.hasOwn(gestures,cmd.kind) || Object.hasOwn(phrases,cmd.kind))) throw new RoomError('互动无效。')
      if (cmd.to !== null && (!seats.includes(cmd.to) || cmd.to === you || !online(room,cmd.to,now))) {
        throw new RoomError('请选择在线好友。')
      }
      if (visitor.lastSent !== undefined && now - visitor.lastSent < 2200) throw new RoomError('稍等一下再发送吧。',429)
      visitor.lastSent = now
      room.signals.push({id:++room.signalId,from:you,to:cmd.to,kind:cmd.kind,at:now})
      return { room: snapshot(room, you, now, cmd.cursor) }
    }
    if (cmd.op === 'profile') {
      if (room.game || room.draw || !isPortrait(cmd.avatar) || typeof cmd.name !== 'string') throw new RoomError('只能在等待时修改名片。')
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
    advance(room, now, this.pair)
    if (cmd.op === 'roll') {
      const draw = room.draw
      // Concurrent rolls share the same id and round. A different seat's
      // response must not invalidate this one, unlike turn-based play.
      if (!draw || cmd.id!==draw.id || cmd.round!==draw.round) {
        throw new RoomError('本轮摇骰已结束，正在同步。',409)
      }
      if (!draw.eligible.includes(you)) throw new RoomError('只有最高点并列的玩家需要重摇。')
      if (canRoll(draw,you)) {
        room.draw = throwFor(draw,you,now,false,this.pair)
        room.version++
      }
      return {room:snapshot(room,you,now,cmd.cursor)}
    }
    if (cmd.op === 'length') {
      if (room.owner !== you || room.game || room.draw || !lengths.includes(cmd.limit)) throw new RoomError('仅房主可在开局前选择局数。')
      room.limit = cmd.limit
      for (const v of room.members) if (v) v.ready = false
      room.version++
      return {room:snapshot(room,you,now,cmd.cursor)}
    }
    if (cmd.op === 'ready') {
      if (room.draw || (room.game && !room.game.result) || room.owner === you || typeof cmd.ready !== 'boolean') throw new RoomError('当前不能切换准备状态。')
      if (visitor.ready !== cmd.ready) {
        visitor.ready = cmd.ready
        room.version++
      }
      return { room: snapshot(room, you, now, cmd.cursor) }
    }
    if (cmd.op === 'poll') return { room: snapshot(room, you, now, cmd.cursor), reconnected }
    if (cmd.op === 'auto') return { room: snapshot(room, you, now, cmd.cursor) }
    if (!('version' in cmd) || cmd.version !== room.version) throw new RoomError('牌局已有变化，正在更新。', 409)
    const game = room.game
    if (cmd.op === 'pause') {
      if (room.owner !== you || !game || game.result || typeof cmd.paused !== 'boolean' || cmd.paused === (room.pausedAt !== undefined))
        throw new RoomError('只有房主可以暂停或恢复本局。')
      if (cmd.paused) room.pausedAt = now
      else {
        room.changed += now - room.pausedAt!
        room.pausedAt = undefined
      }
      room.version++
    } else if (cmd.op === 'start' || cmd.op === 'next') {
      if (room.owner !== you) throw new RoomError('请等房主开局。')
      if (room.draw || (cmd.op === 'start' ? !!game : !game?.result)) throw new RoomError('现在无法开局。')
      if (room.members.some((v,i) => v && i !== you && (!game ? !v.ready || !online(room,i,now) : online(room,i,now) && !v.ready))) {
        throw new RoomError('请等待其他玩家准备。')
      }
      const delay=cmd.leadIn??0
      if(![0,1050,3650,8900].includes(delay))throw new RoomError('开局时长无效。')
      promote(room,now)
      for (const player of room.members) if (player) player.auto = false
      room.leadIn = delay
      if (game && !lastHand(game)) {
        beginHand(room,deal(room.mode,game,undefined,room.limit),now)
      } else {
        room.game = null
        room.signals = []
        room.draw = beginDraw(now)
        room.version++
      }
    } else if (cmd.op === 'play' && game && room.pausedAt === undefined && !game.result && !visitor.auto && actor(game) === you && cmd.move) {
      const next = play(game, cmd.move)
      if (next === game) throw new RoomError('这一步不能这样打。')
      setGame(room, next, now)
    } else {
      throw new RoomError('请等到你的回合。')
    }
    return { room: snapshot(room, you, now, cmd.cursor) }
  }
}
