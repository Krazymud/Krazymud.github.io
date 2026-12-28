// @vitest-environment node
import { once } from 'node:events'
import type { AddressInfo } from 'node:net'
import { expect, it } from 'vitest'
import type { Session } from '../mahjong/protocol.ts'
import { createTableServer } from './main.ts'

it('separates room quotas, leaves polling available and rejects foreign origins', async () => {
  const server = createTableServer()
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  try {
    const url = 'http://127.0.0.1:' + (server.address() as AddressInfo).port + '/mahjong/api'
    const origin = 'https://erinamae.site'
    const post = (op: string, ip: string, fields = {}) => fetch(url, {
      method: 'POST',
      headers: { origin, 'x-real-ip': ip, 'content-type': 'application/json' },
      body: JSON.stringify({ op, mode: 'classic', ...fields }),
    })
    const preflight = await fetch(url, { method: 'OPTIONS', headers: { origin } })
    expect(preflight.status).toBe(204)
    expect(preflight.headers.get('access-control-allow-origin')).toBe(origin)
    expect(preflight.headers.get('cache-control')).toBe('no-store')
    expect((await fetch(url, { method: 'OPTIONS', headers: { origin: 'https://example.org' } })).status).toBe(403)
    const ip = '192.0.2.1'
    const { session } = await (await post('create', ip)).json() as { session: Session }
    for (let i = 1; i < 12; i++) expect((await post('create', ip)).status).toBe(200)
    expect((await post('create', ip)).status).toBe(429)
    expect((await post('create', '192.0.2.2')).status).toBe(200)
    for (let i = 0; i < 30; i++) expect((await post('join', ip, { code: '000000' })).status).toBe(404)
    expect((await post('join', ip, { code: '000000' })).status).toBe(429)
    expect((await post('poll', ip, session)).status).toBe(200)
  } finally {
    server.closeAllConnections()
    server.close()
  }
})
