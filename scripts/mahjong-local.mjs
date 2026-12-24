// Local two-window preview. Only serve the embedded test page and same-origin
// audio assets to loopback Host headers. No other origins or persistent data.
import { createHmac, randomBytes } from 'node:crypto'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { createService } from '../server/mahjong/service.mjs'
import { isId } from '../server/mahjong/table.mjs'

export function parseByteRange(rangeHeader, total) {
  if (typeof rangeHeader !== 'string' || !Number.isInteger(total) || total <= 0) return null
  const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim())
  if (!match || (!match[1] && !match[2])) return null
  let start, end
  if (!match[1]) {
    const suffix = Number(match[2])
    if (!Number.isInteger(suffix) || suffix <= 0) return null
    start = Math.max(0, total - suffix)
    end = total - 1
  } else {
    start = Number(match[1])
    end = match[2] ? Math.min(Number(match[2]), total - 1) : total - 1
  }
  if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || start >= total || start > end) {
    return null
  }
  return { start, end }
}

export function serveAudio(req, res, data) {
  const total = data.length
  const baseHeaders = {
    'Content-Type': 'audio/mpeg',
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  }
  const range = req.headers.range
  if (!range) {
    res.writeHead(200, { ...baseHeaders, 'Content-Length': total })
    res.end(req.method === 'HEAD' ? undefined : data)
    return 200
  }
  const parsed = parseByteRange(range, total)
  if (!parsed) {
    res.writeHead(416, { ...baseHeaders, 'Content-Range': `bytes */${total}` })
    res.end()
    return 416
  }
  const chunk = data.subarray(parsed.start, parsed.end + 1)
  res.writeHead(206, {
    ...baseHeaders,
    'Content-Range': `bytes ${parsed.start}-${parsed.end}/${total}`,
    'Content-Length': chunk.length,
  })
  res.end(req.method === 'HEAD' ? undefined : chunk)
  return 206
}

export async function serveDemo(html, assets = new Map(), options = {}) {
  const { standalone = true } = options
  const key = randomBytes(32)
  const origins = []
  const service = createService({ origins, ticketKey: key.toString('hex'), store: { read: () => null, save() {} } })
  service.server.listen(0, '127.0.0.1')
  await once(service.server, 'listening')
  const endpoint = 'ws://127.0.0.1:' + service.server.address().port + '/mahjong'
  const windows = []
  for (const seat of [0, 1]) {
    const page = html.replace('<script>', '<script>window.demoUrl=' + JSON.stringify(endpoint) + ';window.demoSeat=' + seat + ';</script><script>')
    const http = createServer((req, res) => {
      res.setHeader('Cache-Control', 'no-store')
      res.setHeader('X-Frame-Options', 'DENY')
      if ('http://' + req.headers.host !== origins[seat]) { res.writeHead(403); res.end(); return }
      const pathname = new URL(req.url || '/', origins[seat]).pathname
      if (pathname === '/' && (req.method === 'GET' || req.method === 'HEAD')) {
        const body = Buffer.from(page, 'utf8')
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'content-length': body.length })
        res.end(req.method === 'HEAD' ? undefined : body)
      } else if ((req.method === 'GET' || req.method === 'HEAD') && assets.has(pathname)) {
        serveAudio(req, res, assets.get(pathname))
      } else if (pathname === '/ticket' && req.method === 'POST' && req.headers.origin === origins[seat]) {
        let device = ''
        req.on('data', chunk => { device += chunk; if (device.length > 32) req.destroy() })
        req.on('end', () => {
          if (!isId(device)) { res.writeHead(400); res.end(); return }
          const expiry = Math.floor(Date.now() / 1000) + 60
          const nonce = randomBytes(16).toString('hex')
          const mac = createHmac('sha256', key).update(['mj1', device, expiry, nonce].join('.')).digest('hex')
          res.end([expiry, nonce, mac].join('.'))
        })
      } else { res.writeHead(404); res.end() }
    })
    http.listen(0, '127.0.0.1')
    await once(http, 'listening')
    windows.push(http)
    origins.push('http://127.0.0.1:' + http.address().port)
  }
  if (standalone) {
    console.log('请在这台电脑打开两个链接，一方开桌，另一方入座。关闭终端后本局结束。')
    console.log('女生席', origins[0])
    console.log('男生席', origins[1])
    if (assets.size > 0) console.log('同源音频已启用（支持 Range）', assets.size, '份')
  }
  async function shutdown() {
    for (const http of windows) { http.close(); http.closeAllConnections?.() }
    await service.close()
    if (standalone && process.connected) process.disconnect()
  }
  if (standalone) {
    process.once('SIGINT', () => { void shutdown() })
    process.once('SIGTERM', () => { void shutdown() })
    process.on('message', msg => { if (msg === 'close') void shutdown() })
    process.send?.(origins)
  }
  return { origins, shutdown }
}
