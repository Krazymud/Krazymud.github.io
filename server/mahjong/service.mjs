import { createHmac, timingSafeEqual } from 'node:crypto'
import { createServer } from 'node:http'
import { WebSocketServer, WebSocket } from 'ws'
import { createTable, isId, keyBytes } from './table.mjs'

const route = '/mahjong'
const now = () => Math.floor(Date.now()/1000)

function authenticate(msg, secret, used) {
  if (msg?.type !== 'hello' || !isId(msg.device) || typeof msg.ticket !== 'string' || msg.ticket.length > 140) return false
  const [expiry, nonce, mac, extra] = msg.ticket.split('.')
  if (extra !== undefined || !/^\d{10}$/.test(expiry) || +expiry <= now() || +expiry > now()+90 ||
      !isId(nonce) || used.has(nonce) || !/^[a-f0-9]{64}$/.test(mac)) return false
  const expected = createHmac('sha256', secret).update(['mj1',msg.device,expiry,nonce].join('.')).digest()
  if (!timingSafeEqual(expected,Buffer.from(mac,'hex'))) return false
  used.set(nonce, +expiry)
  return true
}

export function createService({origins, ticketKey, store}) {
  const secret = keyBytes(ticketKey)
  const table = createTable(store)
  const used = new Map()
  const clients = new Map()
  const server = createServer((req,res) => {
    if (req.method === 'GET' && req.url === '/healthz') {
      res.writeHead(200, {'content-type':'application/json','cache-control':'no-store'})
      res.end('{"ok":true,"protocol":1}')
    } else { res.writeHead(404); res.end() }
  })
  const wss = new WebSocketServer({noServer:true, maxPayload:2048, perMessageDeflate:false})
  server.on('upgrade',(req,socket,head) => {
    if (req.url !== route || !origins.includes(req.headers.origin) || wss.clients.size >= 16) {
      socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n')
      return
    }
    wss.handleUpgrade(req,socket,head,ws => wss.emit('connection',ws))
  })

  function push(ws, op, result) {
    const id = clients.get(ws)
    if (!id || ws.readyState !== WebSocket.OPEN) return
    if (ws.bufferedAmount > 256*1024) return ws.terminate()
    ws.send(JSON.stringify({type:'table', ...table.snapshot(id), op, result}))
  }
  wss.on('connection',ws => {
    let timeout = setTimeout(()=>ws.terminate(),7000)
    let started = Date.now(), actions = 0
    ws.alive = true
    ws.on('pong',()=>{ ws.alive = true })
    ws.on('error',()=>ws.terminate())
    ws.on('close',()=>{ clearTimeout(timeout); clients.delete(ws) })
    ws.on('message',(data,isBinary)=>{
      if (ws.readyState !== WebSocket.OPEN) return
      if (Date.now()-started > 5000) { actions=0; started=Date.now() }
      if (isBinary || ++actions > 30) return ws.close(1008)
      let msg
      try { msg=JSON.parse(data.toString()) } catch { return ws.close(1007) }
      const device = clients.get(ws)
      if (!device) {
        if (!authenticate(msg,secret,used)) return ws.close(1008)
        clearTimeout(timeout)
        timeout = setTimeout(()=>ws.close(4001), 3600_000)
        clients.set(ws,msg.device)
        push(ws)
      } else if (msg?.type === 'refresh') push(ws)
      else if (msg?.type === 'ping') ws.send('{"type":"pong"}')
      else if (msg?.type === 'act' && isId(msg.op)) {
        const result = table.commit(device,msg)
        push(ws,msg.op,result)
        if (result === 'ok') for (const peer of clients.keys()) if (peer !== ws) push(peer)
      } else ws.close(1008)
    })
  })
  const heartbeat = setInterval(()=>{
    for (const [nonce,expires] of used) if (expires <= now()) used.delete(nonce)
    for (const ws of clients.keys()) {
      if (!ws.alive) { ws.terminate(); continue }
      ws.alive = false
      ws.ping()
    }
  },20_000)
  heartbeat.unref()
  return {
    server,
    close() {
      clearInterval(heartbeat)
      for (const ws of wss.clients) ws.terminate()
      wss.close()
      server.closeAllConnections?.()
      return new Promise(resolve=>server.close(resolve))
    },
  }
}
