// @vitest-environment node
import { readFileSync } from 'node:fs'
import { isIP } from 'node:net'
import { createECDH, createHmac, randomBytes } from 'node:crypto'
import { runInNewContext } from 'node:vm'
import { expect, it, vi } from 'vitest'

// SCF has its own CommonJS dependency tree. Exercise the deployed entry point
// without loading an SDK, reading any real configuration, or making a request.
const code = readFileSync(new URL('../scf/sts-issuer/index.js', import.meta.url), 'utf8')
function issuer() {
  const env = { STS_GATE: 'fixture', COS_SECRET_ID: 'fake', COS_SECRET_KEY: 'fake', STS_RESOURCE: 'test/vault/*' }
  const error = vi.fn()
  const getCredential = vi.fn((_options: unknown, callback: (err: Error | null, value?: object) => void) => {
    callback(null, { credentials: { tmpSecretId: 'test', tmpSecretKey: 'test', sessionToken: 'test' }, expiredTime: 1000 })
  })
  const exports = {} as { main_handler(event: object): Promise<{ statusCode: number; headers: object; body: string }> }
  const modules: Record<string, object> = { 'node:net': { isIP }, 'node:url': { URL }, 'qcloud-cos-sts': { getCredential } }
  const sendNotification = vi.fn(async () => undefined)
  modules['web-push'] = { sendNotification }
  modules['node:crypto'] = { createECDH, createHmac, randomBytes }
  runInNewContext(code, { exports, URL, Buffer, require: (name: string) => modules[name], process: { env }, console: { error } })
  const post = (gate: unknown, ip = '192.0.2.1') => exports.main_handler({
    httpMethod: 'POST', body: JSON.stringify({ gate }), requestContext: { sourceIp: ip },
  })
  return { env, getCredential, sendNotification, error, post, handle: exports.main_handler }
}

it('issues a short-lived device ticket after gate validation without obtaining vault credentials', async()=>{
  const { env, handle, getCredential }=issuer()
  const device=randomBytes(16).toString('hex')
  const key=randomBytes(32)
  const issue=(id:string,gate=env.STS_GATE)=>handle({body:{gate,action:'mahjong',device:id}})
  expect((await issue(device)).statusCode).toBe(503)
  Object.assign(env,{MAHJONG_TICKET_KEY:key.toString('hex')})
  expect((await issue(device,'wrong')).statusCode).toBe(401)
  expect((await issue('bad')).statusCode).toBe(400)
  const result=await issue(device)
  const response=JSON.parse(result.body)
  expect(Object.keys(response)).toEqual(['ticket'])
  const [expiry,nonce,mac]=response.ticket.split('.')
  expect(Number(expiry)-Math.floor(Date.now()/1000)).toBeGreaterThan(55)
  expect(Number(expiry)-Math.floor(Date.now()/1000)).toBeLessThanOrEqual(60)
  expect(mac).toBe(createHmac('sha256',key).update(['mj1',device,expiry,nonce].join('.')).digest('hex'))
  expect((await issue(device)).body).not.toBe(result.body)
  expect(getCredential).not.toHaveBeenCalled()
})

it.each(['STS_GATE', 'COS_SECRET_ID', 'COS_SECRET_KEY', 'STS_RESOURCE'] as const)('refuses a missing %s', async key => {
  const { env, getCredential, post } = issuer()
  Reflect.deleteProperty(env, key)
  expect((await post(env.STS_GATE)).statusCode).toBe(503)
  expect(getCredential).not.toHaveBeenCalled()
})

it('permits preflight, rejects other methods and never caches temporary credentials', async () => {
  const { handle, post, getCredential } = issuer()
  expect((await handle({ httpMethod: 'OPTIONS' })).statusCode).toBe(204)
  expect((await handle({ httpMethod: 'GET' })).statusCode).toBe(405)
  expect((await post(undefined)).statusCode).toBe(401)
  expect((await post('fixture'))).toMatchObject({ statusCode: 200, headers: { 'Cache-Control': 'no-store' } })
  expect(getCredential).toHaveBeenCalledTimes(1)
})

it('counts denied requests against the per-client limit', async () => {
  const { post } = issuer()
  for (let i = 0; i < 30; i++) expect((await post('wrong')).statusCode).toBe(401)
  expect((await post('wrong')).statusCode).toBe(429)
  expect((await post('fixture', '192.0.2.2')).statusCode).toBe(200)
})

it.each([
  ['192.0.2.1', '192.0.2.1'],
  ['2001:0DB8:0:0::1', '2001:db8::1'],
])('limits SCF URL requests by normalized address %s', async (raw, ip) => {
  const { handle } = issuer()
  for (let i = 0; i < 30; i++) {
    expect((await handle({ headers: { 'X-Scf-Remote-Addr': ` ${raw} ` } })).statusCode).toBe(401)
  }
  expect((await handle({ headers: { 'x-scf-remote-addr': ip } })).statusCode).toBe(429)
  expect((await handle({ headers: { 'x-scf-remote-addr': '192.0.2.2' } })).statusCode).toBe(401)
  expect((await handle({})).statusCode).toBe(401)
})

it('shares the fallback limit for invalid, conflicting and untrusted headers', async () => {
  const { handle } = issuer()
  for (let i = 0; i < 30; i++) expect((await handle({})).statusCode).toBe(401)
  for (const value of ['', null, ['192.0.2.1'], '192.0.2.1:80', '192.0.2.1, 192.0.2.2', '999.0.0.1', 'fe80::1%eth0']) {
    expect((await handle({ headers: { 'x-scf-remote-addr': value } })).statusCode).toBe(429)
  }
  const headers = { 'x-scf-remote-addr': '192.0.2.1', 'X-SCF-Remote-Addr': '192.0.2.2' }
  expect((await handle({ headers })).statusCode).toBe(429)
  expect((await handle({ headers: { 'x-forwarded-for': '192.0.2.1', 'x-real-ip': '192.0.2.2' } })).statusCode).toBe(429)
})

it('prefers gateway metadata over the SCF URL header', async () => {
  const { post, handle } = issuer()
  const sourceIp = '192.0.2.1'
  const headers = { 'x-scf-remote-addr': '192.0.2.2' }
  for (let i = 0; i < 30; i++) await post('wrong', sourceIp)
  for (const requestContext of [{ sourceIp }, { identity: { sourceIp } }, { http: { sourceIp } }]) {
    expect((await handle({ requestContext, headers })).statusCode).toBe(429)
  }
  expect((await handle({ clientIp: sourceIp, headers })).statusCode).toBe(429)
  expect((await handle({ headers })).statusCode).toBe(401)
})

it('keeps SDK error details out of responses and logs', async () => {
  const { getCredential, post, error } = issuer()
  getCredential.mockImplementationOnce((_, done) => done(new Error('sensitive diagnostic')))
  const res = await post('fixture')
  expect(res.statusCode).toBe(500)
  expect(res.body).not.toContain('sensitive diagnostic')
  expect(JSON.stringify(error.mock.calls)).not.toContain('sensitive diagnostic')
})

function fixtureVapid() {
  const pair = createECDH('prime256v1')
  pair.generateKeys()
  return {
    VAPID_PRIVATE_KEY: Buffer.from(pair.getPrivateKey().toString('hex').padStart(64, '0'), 'hex').toString('base64url'),
    VAPID_PUBLIC_KEY: pair.getPublicKey().toString('base64url'),
    VAPID_SUBJECT: 'https://site.test',
  }
}

it('keeps Web Push optional and sends only empty wake-ups after authentication', async () => {
  const { handle, env, post, sendNotification } = issuer()
  const endpoint = 'https://web.push.apple.com/test-device'
  const wake = (target: string, gate = 'fixture') => handle({
    httpMethod: 'POST', body: JSON.stringify({ gate, action: 'notify', endpoint: target, title: 'private' }),
  })
  expect((await post('fixture')).body).not.toContain('pushPublicKey')
  expect((await wake(endpoint)).statusCode).toBe(503)
  const settings = fixtureVapid()
  Object.assign(env, settings)
  const ticket = await post('fixture')
  expect(ticket.body).not.toContain(settings.VAPID_PRIVATE_KEY)
  expect(JSON.parse(ticket.body).pushPublicKey).toBe(settings.VAPID_PUBLIC_KEY)
  expect((await wake(endpoint, 'incorrect')).statusCode).toBe(401)
  for (const host of ['http://web.push.apple.com/a','https://example.test/a', 'https://web.push.apple.com:333/a']) {
    expect((await wake(host)).statusCode).toBe(400)
  }
  expect(sendNotification).not.toHaveBeenCalled()
  expect((await wake(endpoint)).statusCode).toBe(200)
  expect(sendNotification).toHaveBeenCalledWith({ endpoint }, null, expect.objectContaining({ TTL: 300 }))
})

it('withholds invalid push credentials without interrupting STS or leaking keys in errors', async () => {
  const { handle, env, post, error, sendNotification } = issuer()
  const settings = fixtureVapid()
  for (const bad of [{ VAPID_PUBLIC_KEY: fixtureVapid().VAPID_PUBLIC_KEY },
    { VAPID_SUBJECT: 'http://localhost' }, { VAPID_SUBJECT: 'mailto:' },
    { VAPID_PRIVATE_KEY: 'invalid' }, { VAPID_PRIVATE_KEY: '' }]) {
    Object.assign(env, settings, bad)
    const r = await post('fixture')
    expect(r.statusCode).toBe(200)
    expect(r.body).not.toContain('pushPublicKey')
    expect((await handle({body:{action:'notify',gate:'fixture',endpoint:'https://web.push.apple.com/test'}})).statusCode).toBe(503)
  }
  expect(sendNotification).not.toHaveBeenCalled()
  expect(error).not.toHaveBeenCalled()
})
