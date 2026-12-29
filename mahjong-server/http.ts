import type { IncomingMessage, ServerResponse } from 'node:http'
import { createHash } from 'node:crypto'
import { RoomError, RoomService } from './rooms.ts'
import type { RoomView, VoiceBatch, VoiceCommand } from '../mahjong/protocol.ts'

export const endpoint = '/mahjong/api'

function viewTag(room:RoomView) {
  return createHash('sha256').update(JSON.stringify({
    ...room, draw:room.draw && {...room.draw,elapsed:undefined},
    opening:room.opening?.duration,seconds:null,completed:undefined,
  })).digest('base64url')
}

export function audioBody(batch:VoiceBatch) {
  const header=Buffer.alloc(4)
  header.writeUInt32BE(batch.cursor)
  const parts=[header]
  for (const {id,from,packet} of batch.frames) {
    const packetHeader=Buffer.alloc(7)
    const bytes=Buffer.from(packet,'base64')
    packetHeader.writeUInt32BE(id)
    packetHeader.writeUInt8(from,4)
    packetHeader.writeUInt16BE(bytes.length,5)
    parts.push(packetHeader,bytes)
  }
  return Buffer.concat(parts)
}

// The proxy replaces X-Real-IP. A direct connection must not choose its own
// quota. All four players may share one address on a home network.
function clientAddress(req: IncomingMessage) {
  const address = req.socket.remoteAddress
  const forwarded = req.headers['x-real-ip']
  return address === '127.0.0.1' && typeof forwarded === 'string' ? forwarded : address
}

export function createHandler(service = new RoomService()) {
  const pending = new Map<string, Set<() => void>>()
  function wake(code: string) {
    for (const notify of pending.get(code) ?? []) notify()
  }
  function wait(code: string, ms: number, res: ServerResponse) {
    return new Promise<void>(resolve => {
      const group = pending.get(code) ?? new Set()
      if (group.size >= 24) throw new RoomError('本桌连接较多，请稍后重试。',429)
      function finish() {
        clearTimeout(timer)
        res.off('close',finish)
        group.delete(finish)
        if (!group.size) pending.delete(code)
        resolve()
      }
      const timer = setTimeout(finish,ms)
      group.add(finish)
      pending.set(code,group)
      res.once('close',finish)
    })
  }
  const allowed = (process.env.MAHJONG_ORIGINS || 'https://erinamae.site').split(',').map(s => s.trim())
  const limits = new Map<string | undefined, { total: number; create: number; join: number; voice:number }>()
  let resetAt = 0
  return async (req: IncomingMessage, res: ServerResponse) => {
    res.setHeader('Content-Type', 'application/json; charset=utf-8')
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('Vary', 'Origin')
    try {
      const origin = req.headers.origin
      if (origin) {
        const host = req.headers.host
        if (!allowed.includes(origin) && origin !== 'https://' + host && origin !== 'http://' + host) {
          throw new RoomError('此来源未开放联机。', 403)
        }
        res.setHeader('Access-Control-Allow-Origin', origin)
        res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS')
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type')
        res.setHeader('Access-Control-Max-Age', '600')
      }
      if (req.method === 'OPTIONS') {
        res.writeHead(204).end()
        return
      }
      if (req.method !== 'POST') throw new RoomError('只接受 POST 请求。', 405)
      if (req.headers['content-type']?.split(';')[0] !== 'application/json') throw new RoomError('格式错误。', 415)
      const now = Date.now()
      if (now >= resetAt) {
        limits.clear()
        resetAt = now + 60_000
      }
      const ip = clientAddress(req)
      const quota = limits.get(ip) ?? { total: 0, create: 0, join: 0, voice:0 }
      limits.set(ip, quota)
      if (++quota.total > 3600) throw new RoomError('请求过于频繁，请稍后再试。', 429)
      let body = ''
      req.setEncoding('utf8')
      for await (const chunk of req) {
        body += chunk
        if (body.length > 2048) throw new RoomError('请求过长。', 413)
      }
      let message: unknown
      try { message = JSON.parse(body) } catch { throw new RoomError('格式错误。') }
      if (message && typeof message === 'object' && 'op' in message) {
        if (message.op==='voice') {
          if (++quota.voice>2400) throw new RoomError('语音服务繁忙。',429)
          const cmd=message as VoiceCommand & {code:string}
          const {batch,changed}=service.voice(cmd)
          if (changed) wake(cmd.code)
          res.setHeader('Content-Type','application/octet-stream')
          res.end(audioBody(batch))
          return
        }
        if (body.length>1024) throw new RoomError('请求过长。',413)
        if (quota.total-quota.voice>1200) throw new RoomError('请求过于频繁，请稍后再试。',429)
        if (message.op === 'create' && ++quota.create > 12) throw new RoomError('开桌过于频繁，请稍后再试。', 429)
        if (message.op === 'join' && ++quota.join > 30) throw new RoomError('加入次数过多，请稍后再试。', 429)
      }
      const cmd = message as { op:string; code:string; since?: string }
      const result = service.request(message)
      if (cmd.op !== 'poll' || !result.room) {
        wake(cmd.code)
        res.end(JSON.stringify(result.room ? {...result,tag:viewTag(result.room)} : result))
        return
      }
      // Keep the existing POST endpoint and the session out of URLs. Compare
      // only this visitor's filtered view. Quiet heartbeats carry no tiles.
      if ('reconnected' in result && result.reconnected) wake(cmd.code)
      let room = result.room
      const end = Date.now()+4800
      for (;;) {
        const tag = viewTag(room)
        if (cmd.since !== tag || room.completed?.length) {
          res.end(JSON.stringify({room,tag}))
          return
        }
        const left = end-Date.now()
        if (left <= 0) {
          res.end(JSON.stringify({unchanged:true, tag, seconds:room.seconds}))
          return
        }
        await wait(cmd.code,Math.min(left,service.untilChange(cmd.code)),res)
        if (res.destroyed) return
        const next = service.request(message).room!
        if (room.version !== next.version) wake(cmd.code)
        room = next
      }
    } catch (err) {
      const error = err instanceof RoomError ? err : new RoomError('联机服务暂时不可用。', 500)
      res.statusCode = error.status
      res.end(JSON.stringify({ error: error.message }))
    }
  }
}
