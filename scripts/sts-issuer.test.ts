// @vitest-environment node
import { readFileSync } from 'node:fs'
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
  runInNewContext(code, { exports, require: () => ({ getCredential }), process: { env }, console: { error } })
  const post = (gate: unknown, ip = '192.0.2.1') => exports.main_handler({
    httpMethod: 'POST', body: JSON.stringify({ gate }), requestContext: { sourceIp: ip },
  })
  return { env, getCredential, error, post, handle: exports.main_handler }
}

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

it('keeps SDK error details out of responses and logs', async () => {
  const { getCredential, post, error } = issuer()
  getCredential.mockImplementationOnce((_, done) => done(new Error('sensitive diagnostic')))
  const res = await post('fixture')
  expect(res.statusCode).toBe(500)
  expect(res.body).not.toContain('sensitive diagnostic')
  expect(JSON.stringify(error.mock.calls)).not.toContain('sensitive diagnostic')
})
