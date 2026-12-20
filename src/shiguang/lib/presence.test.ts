// @vitest-environment node
import { expect, it, vi } from 'vitest'
import { generateDek } from '../../vault/crypto'
import { freshVisit, presenceChannel, VISIT_TTL, type Visit } from './presence'

vi.mock('../../vault/cosConfig', () => ({
  COS_VAULT_CONFIG: { bucket: 'fixture', region: 'test', vaultPrefix: 'vault' },
  STS_ISSUER_URL: 'https://issuer.test/ticket',
}))

it('rejects stale, future, mismatched and malformed visits', () => {
  const now = 1800000000000
  const v: Visit = { role: 'girl', room: true, at: now }
  expect(freshVisit(v, 'girl', now)).toEqual(v)
  expect(freshVisit(v, 'girl', now + VISIT_TTL)).toBeNull()
  expect(freshVisit(v, 'girl', now - 20000)).toBeNull()
  expect(freshVisit(v, 'boy', now)).toBeNull()
  expect(freshVisit({ ...v, at: NaN }, 'girl', now)).toBeNull()
})

it('encrypts shared photo references and orders the final clear after a pulse', async () => {
  const key = await generateDek()
  let stored = ''
  const api: typeof fetch = async (url, init) => {
    if (String(url).includes('issuer.test')) return Response.json({
      secretId:'sample',secretKey:'sample',sessionToken:'token',expiredTime: Date.now()/1000 + 3600,
    })
    expect(new URL(String(url)).pathname).toBe('/vault/live/boy.json')
    expect(init?.cache).toBe('no-store')
    if (init?.method === 'PUT') stored = String(init.body)
    return new Response(stored)
  }
  const channel = presenceChannel(key,'test',api)
  const v: Visit = { role:'boy',room:false,at:Date.now(),photo:'private-reference' }
  await channel.write('boy',v)
  expect(stored).not.toContain('private-reference')
  expect(await channel.read('boy')).toEqual(v)
  await Promise.all([channel.write('boy',v),channel.write('boy',null)])
  expect(await channel.read('boy')).toBeNull()
})
