import type { CosCreds } from './cosAuth'
import { GitHubWriteError } from './github'
import { GATE_DENIED } from './vaultErrors'

export type StsCreds = CosCreds & { expiredTime: number; pushPublicKey?: string }

export async function fetchStsTicket(options: {
  fetch: typeof fetch
  issuerUrl: string
  gate: string
}): Promise<StsCreds> {
  const { fetch: fetchImpl, issuerUrl, gate } = options
  if (!issuerUrl || new URL(issuerUrl).protocol !== 'https:') throw new Error('Invalid STS issuer URL')
  const res = await fetchImpl(issuerUrl, {
    method: 'POST',
    redirect: 'error',
    cache: 'no-store',
    credentials: 'omit',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ gate }),
  })
  if (!res.ok) {
    if (res.status === 401 || res.status === 403) throw new GitHubWriteError(GATE_DENIED)
    throw new Error(`STS issuer ${res.status}`)
  }
  const data = (await res.json()) as Record<string, unknown>
  if (!data || ![data.secretId, data.secretKey, data.sessionToken].every(s => typeof s === 'string' && s) ||
      !Number.isFinite(Number(data.expiredTime)) || Number(data.expiredTime) <= 0) throw new Error('Invalid STS response')
  return {
    ...(typeof data.pushPublicKey === 'string' && data.pushPublicKey ? { pushPublicKey: data.pushPublicKey } : {}),
    secretId: String(data.secretId),
    secretKey: String(data.secretKey),
    sessionToken: String(data.sessionToken),
    expiredTime: Number(data.expiredTime),
  }
}

export function ticketValid(creds: StsCreds, nowSec: number, skewSec?: number): boolean {
  const skew = skewSec ?? 120
  return creds.expiredTime > nowSec + skew
}
