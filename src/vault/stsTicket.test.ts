import { describe, expect, it, vi } from 'vitest'
import { GitHubWriteError } from './github'
import { fetchStsTicket, ticketValid } from './stsTicket'
import { GATE_DENIED } from './vaultErrors'

describe('fetchStsTicket', () => {
  it('returns temp creds on 200', async () => {
    const fetchImpl = vi.fn(async () =>
      Response.json({
        secretId: 'a',
        secretKey: 'b',
        sessionToken: 'c',
        startTime: 1,
        expiredTime: 1000,
      }),
    )
    const creds = await fetchStsTicket({
      fetch: fetchImpl as unknown as typeof fetch,
      issuerUrl: 'https://example.com/sts',
      gate: 'secret',
    })
    expect(creds.sessionToken).toBe('c')
    expect(fetchImpl).toHaveBeenCalledWith(
      'https://example.com/sts',
      expect.objectContaining({ method: 'POST', redirect: 'error', cache: 'no-store', credentials: 'omit' }),
    )
  })

  it('maps issuer 401/403 to GATE_DENIED', async () => {
    const fetchImpl = vi.fn(async () => Response.json({ error: 'bad gate' }, { status: 403 }))
    await expect(
      fetchStsTicket({
        fetch: fetchImpl as unknown as typeof fetch,
        issuerUrl: 'https://example.com/sts',
        gate: 'wrong',
      }),
    ).rejects.toEqual(new GitHubWriteError(GATE_DENIED))
  })

  it.each(['', 'http://example.com/sts', '/undefined'])('does not send a gate to an unsafe or missing URL %s', async issuerUrl => {
    const api = vi.fn()
    await expect(fetchStsTicket({ fetch: api, issuerUrl, gate: 'test' })).rejects.toThrow()
    expect(api).not.toHaveBeenCalled()
  })

  it('rejects incomplete credentials', async () => {
    await expect(fetchStsTicket({ fetch: async () => Response.json({}), issuerUrl: 'https://example.com', gate: 'test' }))
      .rejects.toThrow('Invalid STS response')
  })

  it('does not surface internal details on 500 sts errors', async () => {
    const fetchImpl = vi.fn(async () =>
      Response.json({ error: 'sts', detail: 'AuthFailure.SecretIdNotFound' }, { status: 500 }),
    )
    await expect(
      fetchStsTicket({
        fetch: fetchImpl as unknown as typeof fetch,
        issuerUrl: 'https://example.com/sts',
        gate: 'secret',
      }),
    ).rejects.toThrow(/^STS issuer 500$/)
  })
})

describe('ticketValid', () => {
  it('rejects tickets inside the skew window', () => {
    expect(ticketValid({ secretId: '', secretKey: '', expiredTime: 500 }, 400, 120)).toBe(false)
    expect(ticketValid({ secretId: '', secretKey: '', expiredTime: 600 }, 400, 120)).toBe(true)
  })
})
