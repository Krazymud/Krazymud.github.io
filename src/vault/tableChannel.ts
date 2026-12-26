import { sealedCollection, type TableStorage } from './tableStorage'
import { signedCosRequest, type CosCreds } from './cosAuth'
import { COS_VAULT_CONFIG } from './cosConfig'
import { encryptJson, decryptJson, type VaultKey } from './crypto'

// Games never write the main manifest, albums or backup blobs. This singleton
// for the pair uses the same encrypted, non-backed-up live/ area as presence.
export interface EncryptedObject {
  read(previousTag?: string | null, signal?: AbortSignal): Promise<{ data: unknown; tag: string | null }>
  write(data: unknown, tag: string | null): Promise<string>
}

export interface TableChannel extends EncryptedObject, TableStorage {
  collection?: TableStorage
  sharedCollection?: EncryptedObject
  reactions?: readonly [EncryptedObject, EncryptedObject]
}

const localKey = 'shiguang.mahjong.local.v1'

export function tableChannel(
  key: VaultKey,
  credentials: () => Promise<CosCreds>,
  api: typeof fetch,
  scope = 'default',
): TableChannel {
  const remote = (path: string): EncryptedObject => {
    async function request(body?: string, tag?: string | null, signal?: AbortSignal) {
      const { bucket, region, vaultPrefix } = COS_VAULT_CONFIG
      if (!bucket || !region) throw Error('缺少联机配置')
      const method = body ? 'PUT' : 'GET'
      const headers: Record<string, string> = {}
      if (body) {
        headers['content-type'] = 'application/octet-stream'
        if (tag) headers['if-match'] = tag.startsWith('"') ? tag : '"' + tag + '"'
        else headers['if-none-match'] = '*'
      } else if (tag) headers['if-none-match'] = tag.startsWith('"') ? tag : '"' + tag + '"'
      const signed = await signedCosRequest({
        bucket,
        region,
        key: vaultPrefix + path,
        method,
        body,
        headers,
        creds: await credentials(),
      })
      const timeout = AbortSignal.timeout(9000)
      signal?.throwIfAborted()
      return api(signed.url, {
        method,
        headers: signed.headers,
        body,
        cache: 'no-store',
        redirect: 'error',
        credentials: 'omit',
        signal: signal && AbortSignal.any ? AbortSignal.any([signal, timeout]) : timeout,
      })
    }
    function etag(r: Response) {
      const tag = r.headers.get('etag')?.trim()
      if (!r.ok || !tag) throw Error('未能确认牌桌版本')
      return tag
    }
    return {
      async read(previousTag, signal) {
        const result = await request(undefined, previousTag, signal)
        if (result.status === 304 && previousTag) return { data: null, tag: previousTag }
        if (result.status === 404) return { data: null, tag: null }
        const tag = etag(result)
        if (tag === previousTag) return { data: null, tag }
        return { data: await decryptJson(key, await result.text()), tag }
      },
      async write(data, tag) {
        const r = await request(await encryptJson(key, data), tag)
        if (r.status === 412) throw Error('牌桌已更新')
        return etag(r)
      },
    }
  }
  let saves = Promise.resolve()
  return {
    ...remote('/live/mahjong-v1.json'),
    collection: sealedCollection(key, scope),
    sharedCollection: remote('/live/mahjong-collection-v2.json'),
    reactions: [remote('/live/mahjong-reactions-0.json'), remote('/live/mahjong-reactions-1.json')],
    async loadLocal() {
      await saves.catch(() => {})
      const sealed = localStorage.getItem(localKey)
      return sealed ? decryptJson(key, sealed) : null
    },
    saveLocal(data) {
      saves = saves
        .catch(() => {})
        .then(async () => {
          localStorage.setItem(localKey, await encryptJson(key, data))
        })
      return saves
    },
  }
}
