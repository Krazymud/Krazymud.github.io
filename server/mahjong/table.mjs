import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import { readFileSync, renameSync, writeFileSync } from 'node:fs'
import { newId, revealed } from '../../src/shiguang/mahjong/engine.ts'
import { apply, complete, decode, encode, seatAt } from '../../src/shiguang/mahjong/room.ts'

// A single private pair per process. One synchronous atomic commit per accepted
// action keeps the read, rule check and publication in the same event-loop turn.
export function diskStore(file, key) {
  const secret = keyBytes(key)
  return {
    read() {
      let bytes
      try { bytes = readFileSync(file) }
      catch (e) { if (e.code === 'ENOENT') return null; throw e }
      const decrypt = createDecipheriv('aes-256-gcm', secret, bytes.subarray(0, 12))
      decrypt.setAuthTag(bytes.subarray(12, 28))
      const raw = Buffer.concat([decrypt.update(bytes.subarray(28)), decrypt.final()])
      return decode(JSON.parse(raw.toString('utf8')))
    },
    save(room) {
      const nonce = randomBytes(12)
      const cipher = createCipheriv('aes-256-gcm', secret, nonce)
      const encrypted = Buffer.concat([cipher.update(JSON.stringify(encode(room))), cipher.final()])
      const next = file + '.next'
      writeFileSync(next, Buffer.concat([nonce, cipher.getAuthTag(), encrypted]), {mode: 0o600, flush: true})
      renameSync(next, file)
    },
  }
}

export function keyBytes(key) {
  if (typeof key !== 'string' || !/^[a-f0-9]{64}$/i.test(key)) throw Error('Expected 32-byte hex key')
  return Buffer.from(key, 'hex')
}

export const isId = value => typeof value === 'string' && /^[0-9a-f]{32}$/.test(value)
const isTile = n => Number.isInteger(n) && n >= 0 && n < 136

// Never accept a client-supplied hand, wall, score, seat or replacement deck.
// Reconstruct the move to avoid persisting arbitrary properties in replays.
export function command(req) {
  if (req?.type === 'open' && (req.host === 0 || req.host === 1)) return {type:'open', host:req.host}
  if (req?.type === 'join' || req?.type === 'close') return {type:req.type}
  if (req?.type !== 'play') return null
  const m = req.move
  if (m?.type === 'discard' && isTile(m.tile)) return {type:'play',move:{type:'discard',tile:m.tile}}
  if (m?.type === 'kong' && Number.isInteger(m.face) && m.face >= 0 && m.face < 34)
    return {type:'play',move:{type:'kong',face:m.face}}
  if (m?.type === 'swap' && Array.isArray(m.tiles) && [0,3].includes(m.tiles.length) && m.tiles.every(isTile))
    return {type:'play',move:{type:'swap',tiles:m.tiles}}
  if (['pong','pass','hu','chase','settle','next'].includes(m?.type)) return {type:'play',move:{type:m.type}}
  return null
}

// Do not transmit a packed live deal, even to an authenticated seat. Use
// negative IDs for hidden tile backs so the renderer can animate positions
// without knowing the underlying copies. A finished round can be replayed.
function viewMatch(game, seat) {
  const r = game.round
  if (r.phase === 'result' || r.phase === 'done') return game
  const enemy = 1 - seat
  const hidden = !revealed(r, enemy)
  const round = structuredClone(r)
  const deck = game.deck.map((_,i) => -1000-i)
  round.wall = r.wall.map((_,i) => deck[game.deck.indexOf(r.wall[0])+i])
  if (hidden) {
    const p = round.players[enemy]
    p.hand = p.hand.map((_,i) => -1-i)
    p.melds.forEach((m,j) => { if (m.kind === 'concealed') m.tiles = m.tiles.map((_,i) => -100-j*4-i) })
    if (r.actor === enemy && r.drawn !== null) round.drawn = -1
  }
  if (r.drawn !== null) deck[game.deck.indexOf(r.drawn)] = round.drawn
  if (r.phase === 'swap' && r.swaps[enemy] !== null) round.swaps[enemy] = []
  const last = game.steps.at(-1)
  const steps = last ? [{seat:last.seat, move:{type:last.move.type}}] : []
  return {id:game.id, revision:game.revision, deck, round, steps, used:game.used, past:game.past}
}

export function viewRoom(room, device) {
  if (!room) return null
  const seat = seatAt(room, device)
  const seats = room.seats.map(id => id && id !== device ? 'occupied' : id)
  const match = seat !== null && room.match ? viewMatch(room.match, seat) : null
  const state = seat === null && complete(room) ? 'closed' : room.state
  return {id:room.id, host:room.host, seats, state, match, recent:[], history:room.history}
}

export function createTable(store) {
  let room = store.read()
  let tag = newId()
  let previous = null
  return {
    snapshot(device) { return {tag, room:viewRoom(room, device)} },
    commit(device, {op, base, request}) {
      if (!isId(device) || !isId(op) || !isId(base)) return 'invalid'
      if (room?.recent.includes(op)) return 'duplicate'
      const req = command(request)
      if (!req) return 'invalid'
      // Only independent votes at the same barrier commute. Never retry a
      // discard or a call against a newer position.
      if (base !== tag && !(previous?.tag === base && previous.vote && req.type === 'play'
        && previous.vote === req.move.type && previous.device !== device
        && room?.match?.round.phase === (previous.vote === 'swap' ? 'swap' : 'result'))) return 'stale'
      let next
      try { next = apply(room, device, req, op) }
      catch { return 'illegal' }
      try { store.save(next) }
      catch { return 'storage' }
      const vote = req.type === 'play' && ['swap','next'].includes(req.move.type) ? req.move.type : null
      previous = {tag, vote, device}
      room = next
      tag = newId()
      return 'ok'
    },
  }
}
