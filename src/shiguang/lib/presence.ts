import { signedCosRequest } from '../../vault/cosAuth'
import { COS_VAULT_CONFIG, STS_ISSUER_URL } from '../../vault/cosConfig'
import { decryptJson, encryptJson, type VaultKey } from '../../vault/crypto'
import { fetchStsTicket, ticketValid, type StsCreds } from '../../vault/stsTicket'
import type { PartnerRole } from '../../vault/types'

export type Visit = { role: PartnerRole; at: number; room: boolean; photo?: string }
export const VISIT_TTL = 42_000

export function freshVisit(value: Visit | null, role: PartnerRole, now: number): Visit | null {
  if (!value || value.role !== role || !Number.isFinite(value.at) || typeof value.room !== 'boolean' ||
    value.at <= now - VISIT_TTL || value.at > now + 10_000 ||
    (value.photo !== undefined && typeof value.photo !== 'string')) return null
  return value
}

// Two overwritable, encrypted presence records. Never put a heartbeat on the
// vault mutation queue, in a backup or in the offline edit log.
export function presenceChannel(dek: VaultKey, gate: string, api: typeof fetch) {
  let session: StsCreds | undefined
  let pending: Promise<StsCreds> | undefined
  function credentials() {
    if (session && ticketValid(session, Date.now() / 1000)) return Promise.resolve(session)
    pending ??= fetchStsTicket({ issuerUrl: STS_ISSUER_URL, gate, fetch: api })
      .then(result => session = result).finally(() => { pending = undefined })
    return pending
  }
  async function request(role: PartnerRole, body?: string) {
    const { bucket, region, vaultPrefix } = COS_VAULT_CONFIG
    const creds = await credentials()
    const method = body ? 'PUT' : 'GET'
    const { url, headers } = await signedCosRequest({ method, bucket, region, creds,
      key: vaultPrefix + '/live/' + role + '.json', body })
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), 9000)
    try {
      const response = await api(url, { method, body, headers, signal: ctrl.signal, cache: 'no-store',
        redirect: 'error', credentials: 'omit', keepalive: Boolean(body) })
      if (response.status === 404 && !body) return null
      if (!response.ok) {
        if (response.status === 401 || response.status === 403) session = undefined
        throw new Error('在线状态暂不可用')
      }
      return body ? null : await response.text()
    } finally {
      clearTimeout(timer)
    }
  }

  let writes = Promise.resolve()
  return {
    async read(role: PartnerRole) {
      const ciphertext = await request(role)
      if (!ciphertext) return null
      const value = await decryptJson<Visit | null>(dek, ciphertext)
      return freshVisit(value, role, Date.now())
    },
    write(role: PartnerRole, visit: Visit | null) {
      // Serialize the final clear after any already in-flight heartbeat.
      writes = writes.catch(() => {}).then(async () => {
        await request(role, await encryptJson(dek, visit))
      })
      return writes
    },
  }
}
