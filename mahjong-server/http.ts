import type { IncomingMessage, ServerResponse } from 'node:http'
import { RoomError, RoomService } from './rooms.ts'

export const endpoint = '/mahjong/api'

// The proxy replaces X-Real-IP. A direct connection must not choose its own
// quota. All four players may share one address on a home network.
function clientAddress(req: IncomingMessage) {
  const address = req.socket.remoteAddress
  const forwarded = req.headers['x-real-ip']
  return address === '127.0.0.1' && typeof forwarded === 'string' ? forwarded : address
}

export function createHandler() {
  const service = new RoomService()
  const allowed = (process.env.MAHJONG_ORIGINS || 'https://erinamae.site').split(',').map(s => s.trim())
  const limits = new Map<string | undefined, { total: number; create: number; join: number }>()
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
      const quota = limits.get(ip) ?? { total: 0, create: 0, join: 0 }
      limits.set(ip, quota)
      if (++quota.total > 1200) throw new RoomError('请求过于频繁，请稍后再试。', 429)
      let body = ''
      req.setEncoding('utf8')
      for await (const chunk of req) {
        body += chunk
        if (body.length > 1024) throw new RoomError('请求过长。', 413)
      }
      let message: unknown
      try { message = JSON.parse(body) } catch { throw new RoomError('格式错误。') }
      if (message && typeof message === 'object' && 'op' in message) {
        if (message.op === 'create' && ++quota.create > 12) throw new RoomError('开桌过于频繁，请稍后再试。', 429)
        if (message.op === 'join' && ++quota.join > 30) throw new RoomError('加入次数过多，请稍后再试。', 429)
      }
      res.end(JSON.stringify(service.request(message)))
    } catch (err) {
      const error = err instanceof RoomError ? err : new RoomError('联机服务暂时不可用。', 500)
      res.statusCode = error.status
      res.end(JSON.stringify({ error: error.message }))
    }
  }
}
