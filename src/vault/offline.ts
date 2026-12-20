import type { VaultFile } from './types'

// These keys are local only. No signed requests, passphrases or plaintext enter Cache Storage.
const CACHE = 'shiguang-encrypted-v1'
const MANIFEST = '/__offline__/vault'
const MAX_BLOBS = 80
let writes = Promise.resolve()

function queue(job: (cache: Cache) => Promise<void>) {
  if (typeof caches === 'undefined') return
  writes = writes.then(async () => job(await caches.open(CACHE))).catch(() => {})
}

export function cacheVault(file: VaultFile) {
  const { version, kdf, wrappedKey, manifest } = file
  queue(cache => cache.put(MANIFEST, new Response(JSON.stringify({ version, kdf, wrappedKey, manifest }))))
}

export function cacheBlob(name: string, bytes: Uint8Array) {
  if (bytes.byteLength > 1_000_000 || !/^[\w-]+$/.test(name)) return
  queue(async cache => {
    const path = '/__offline__/blob/' + name
    await cache.put(path, new Response(new Uint8Array(bytes)))
    const keys = (await cache.keys()).filter(key => new URL(key.url).pathname.startsWith('/__offline__/blob/'))
    for (const key of keys.slice(0, Math.max(0, keys.length - MAX_BLOBS))) await cache.delete(key)
  })
}

export async function offlineBytes(blob?: string): Promise<Uint8Array<ArrayBuffer> | null> {
  if (typeof caches === 'undefined' || (blob !== undefined && !/^[\w-]+$/.test(blob))) return null
  try {
    const cache = await caches.open(CACHE)
    const result = await cache.match(blob ? '/__offline__/blob/' + blob : MANIFEST)
    if (result) return new Uint8Array(await result.arrayBuffer())
  } catch { /* optional cache */ }
  return null
}
