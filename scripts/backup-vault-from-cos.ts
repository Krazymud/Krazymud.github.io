import { cp, lstat, mkdir, mkdtemp, readdir, rename, rm, unlink, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { signedCosRequest, type CosCreds } from '../src/vault/cosAuth.ts'

const VAULT_PREFIX = (process.env.COS_VAULT_PREFIX ?? 'vault').replace(/\/$/, '')
const LOCAL_VAULT = path.resolve('public/vault')

function mustEnv(name: string): string {
  const value = process.env[name]
  if (!value) {
    console.error(`Missing ${name}`)
    process.exit(1)
  }
  return value
}

function parseArgs(argv: string[]) {
  let prune = false
  let requireVault = false
  for (const arg of argv) {
    if (arg === '--prune') prune = true
    else if (arg === '--require-vault') requireVault = true
    else {
      console.error(`Unknown argument: ${arg}`)
      process.exit(1)
    }
  }
  return { prune, requireVault }
}

export type ListPage = { keys: string[]; truncated: boolean; nextMarker?: string }
type ObjectInfo = { key: string; size: number; etag: string }

function normalizeTag(value: string) {
  return value.replace(/&(?:quot|#34|#x22);/gi, '"').replace(/^"|"$/g, '')
}

export function parseListObjectsXml(xml: string, objects?: ObjectInfo[]): ListPage {
  if (!/^\s*(?:<\?xml[^>]*>\s*)?<ListBucketResult(?:\s[^>]*)?>[\s\S]*<\/ListBucketResult>\s*$/.test(xml)) {
    throw new Error('Invalid COS listing')
  }
  const flags = [...xml.matchAll(/<IsTruncated>\s*(true|false)\s*<\/IsTruncated>/gi)]
  if (flags.length !== 1) throw new Error('Invalid COS pagination')
  const keys: string[] = []
  for (const block of xml.matchAll(/<Contents>([\s\S]*?)<\/Contents>/g)) {
    const key = block[1].match(/<Key>([^<]+)<\/Key>/)?.[1]
    if (!key) throw new Error('Missing COS key')
    keys.push(key)
    objects?.push({
      key,
      size: Number(block[1].match(/<Size>(\d+)<\/Size>/)?.[1]),
      etag: normalizeTag(block[1].match(/<ETag>([^<]+)<\/ETag>/)?.[1] ?? ''),
    })
  }
  if (keys.length !== (xml.match(/<Contents\b/g)?.length ?? 0)
    || keys.length !== (xml.match(/<Key>/g)?.length ?? 0)) throw new Error('Incomplete COS listing')
  const nextMarker = xml.match(/<NextMarker>([^<]*)<\/NextMarker>/)?.[1]
  return { keys, truncated: flags[0][1].toLowerCase() === 'true', nextMarker: nextMarker || undefined }
}

type Source = { bucket: string; region: string; creds: CosCreds; fetch: typeof fetch }

async function get(source: Source, key: string, query?: Record<string, string>) {
  const { bucket, region, creds } = source
  const { url, headers } = await signedCosRequest({ method: 'GET', bucket, region, key, creds, query })
  const response = await source.fetch(url, { method: 'GET', headers, redirect: 'error' })
  if (response.status !== 200 && !(key && response.status === 404)) {
    throw new Error(`COS GET failed: ${response.status}`)
  }
  return response
}

async function listObjects(source: Source) {
  const prefix = VAULT_PREFIX + '/'
  const objects: ObjectInfo[] = []
  const seen = new Set<string>()
  let marker = ''
  for (;;) {
    const query: Record<string, string> = { prefix, 'max-keys': '1000' }
    if (marker) query.marker = marker
    const response = await get(source, '', query)
    const entries: ObjectInfo[] = []
    const page = parseListObjectsXml(await response.text(), entries)
    for (const entry of entries) {
      const { key, size, etag } = entry
      if (!key.startsWith(prefix)) throw new Error('Unexpected COS prefix')
      const rel = key.slice(prefix.length)
      if (rel !== 'vault.json') {
        if (!rel.startsWith('blobs/') || !rel.endsWith('.bin')) continue
        if (!/^blobs\/[a-zA-Z0-9_-]+\.bin$/.test(rel)
          || /^blobs\/(con|prn|aux|nul|com\d|lpt\d)\./i.test(rel)) throw new Error('Unsafe blob name')
      }
      if (seen.has(rel.toLowerCase())) throw new Error('Duplicate COS key')
      seen.add(rel.toLowerCase())
      if (!Number.isSafeInteger(size) || size < 28 || !etag) throw new Error('Invalid COS metadata')
      objects.push(entry)
    }
    if (!page.truncated) return objects
    const next = page.nextMarker ?? page.keys.at(-1)
    if (!next || next !== page.keys.at(-1) || Buffer.compare(Buffer.from(next), Buffer.from(marker)) <= 0) {
      throw new Error('COS pagination stalled')
    }
    marker = next
  }
}

async function download(source: Source, info: ObjectInfo) {
  const response = await get(source, info.key)
  const bytes = Buffer.from(await response.arrayBuffer())
  if (!response.ok || bytes.length !== info.size || normalizeTag(response.headers.get('etag') ?? '') !== info.etag) {
    throw new Error('COS object changed or incomplete')
  }
  return bytes
}

function validateVault(bytes: Buffer) {
  const length = (value: unknown) => {
    if (typeof value !== 'string') return -1
    const decoded = Buffer.from(value, 'base64')
    return decoded.toString('base64') === value ? decoded.length : -1
  }
  let file
  try {
    file = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
  } catch {
    throw new Error('Invalid vault JSON')
  }
  const kdf = file?.kdf
  if (file?.version !== 1 || kdf?.name !== 'PBKDF2' || kdf.hash !== 'SHA-256'
    || !Number.isSafeInteger(kdf.iterations) || kdf.iterations <= 0 || length(kdf.salt) !== 16
    || length(file.wrappedKey) !== 60 || length(file.manifest) < 30) throw new Error('Invalid vault envelope')
}

export async function backupVaultFromCos(options: { prune: boolean; requireVault?: boolean }, target?: { source: Source; root: string }) {
  const source = target?.source ?? {
    bucket: mustEnv('COS_BUCKET'), region: mustEnv('COS_REGION'), fetch,
    creds: { secretId: mustEnv('COS_SECRET_ID'), secretKey: mustEnv('COS_SECRET_KEY') },
  }
  const root = target?.root ?? LOCAL_VAULT
  const vaultKey = VAULT_PREFIX + '/vault.json'
  // Writers publish blobs first. Bracket pagination and downloads with the same manifest.
  const first = await get(source, vaultKey)
  if (first.status === 404) {
    if (options.requireVault) throw new Error('Required COS vault is missing')
    console.log('skip: remote vault not initialized')
    return
  }
  const manifest = Buffer.from(await first.arrayBuffer())
  validateVault(manifest)
  const objects = await listObjects(source)
  const vault = objects.find(entry => entry.key === vaultKey)
  if (!vault || vault.etag !== normalizeTag(first.headers.get('etag') ?? '')) throw new Error('Vault listing changed')

  const parent = path.dirname(root)
  await mkdir(parent, { recursive: true })
  if ((await lstat(parent)).isSymbolicLink()) throw new Error('Unsafe backup parent')
  const existing = await lstat(root).catch(error => {
    if (error.code !== 'ENOENT') throw error
    return null
  })
  if (existing && !existing.isDirectory()) throw new Error('Unsafe backup root')
  // Keep recovery data on the same volume but out of Vite's public directory.
  const temp = await mkdtemp(path.join(target ? parent : path.dirname(parent), '.vault-stage-'))
  const stage = path.join(temp, 'next')
  const old = path.join(temp, 'previous')
  let preserve = false
  try {
    if (existing) {
      await cp(root, stage, { recursive: true, filter: async file => {
        if ((await lstat(file)).isSymbolicLink()) throw new Error('Unsafe backup link')
        return true
      } })
    }
    const blobs = path.join(stage, 'blobs')
    await mkdir(blobs, { recursive: true })
    const names = new Set<string>()
    for (const entry of objects) {
      if (entry === vault) continue
      const name = path.basename(entry.key)
      names.add(name)
      // Remove a case-insensitive match before writing the exact remote spelling.
      if (process.platform === 'win32') await rm(path.join(blobs, name), { force: true })
      await writeFile(path.join(blobs, name), await download(source, entry))
    }
    if (options.prune) {
      for (const name of await readdir(blobs)) {
        if (name.endsWith('.bin') && !names.has(name)) await unlink(path.join(blobs, name))
      }
    }
    if (!manifest.equals(await download(source, vault))) throw new Error('Vault changed during backup')
    await writeFile(path.join(stage, 'vault.json'), manifest)
    if (existing) await rename(root, old)
    try {
      await rename(stage, root)
    } catch (error) {
      if (existing) {
        preserve = true
        await rename(old, root)
        preserve = false
      }
      throw error
    }
    console.log(`synced ${objects.length} objects`)
  } finally {
    if (!preserve) await rm(temp, { recursive: true, force: true })
  }
}

async function main(): Promise<void> {
  const options = parseArgs(process.argv.slice(2))
  await backupVaultFromCos(options)
}

const entry = process.argv[1]
if (entry && import.meta.url === pathToFileURL(path.resolve(entry)).href) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error)
    process.exit(1)
  })
}
