import { createHash } from 'node:crypto'
import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { assertIsolatedSite } from './mahjong-entry.ts'
import { signedCosRequest, type CosCreds } from '../src/vault/cosAuth.ts'

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.txt': 'text/plain; charset=utf-8',
  '.bin': 'application/octet-stream',
}

function mustEnv(name: string): string {
  const value = process.env[name]
  if (!value) {
    console.error(`Missing ${name}`)
    process.exit(1)
  }
  return value
}

export function cacheControl(rel: string): string {
  const ext = path.extname(rel).toLowerCase()
  if (ext === '.html' || ext === '.webmanifest' || rel === 'sw.js' || rel === 'vault/vault.json') return 'no-cache'
  if (
    rel.startsWith('assets/') ||
    rel.includes(`${path.sep}assets${path.sep}`) ||
    rel.includes('/assets/')
  ) {
    return 'public, max-age=31536000, immutable'
  }
  return 'public, max-age=86400'
}

export function contentType(rel: string): string {
  const ext = path.extname(rel).toLowerCase()
  return MIME[ext] ?? 'application/octet-stream'
}

function posixRel(distDir: string, absolutePath: string): string {
  return path.relative(distDir, absolutePath).split(path.sep).join('/')
}

async function walkFiles(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true })
  const files: string[] = []
  for (const entry of entries) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      files.push(...(await walkFiles(full)))
    } else if (entry.isFile()) {
      files.push(full)
    }
  }
  return files
}

// Object origins do not necessarily resolve a directory to its index.
const tableEntries = ['mahjong/index.html', 'mahjong', 'mahjong/']

export function purgeUrlList(domain: string | undefined): string[] {
  const fromEnv = process.env.CDN_PURGE_URLS
    ?.split(',')
    .map((part) => part.trim())
    .filter(Boolean)
  if (fromEnv?.length) return fromEnv

  const host = domain?.replace(/^https?:\/\//, '').replace(/\/$/, '')
  if (!host) return []
  const root = `https://${host}`
  return [
    `${root}/`,
    `${root}/index.html`,
    `${root}/sw.js`,
    `${root}/vault/vault.json`,
    `${root}/404.html`,
    ...tableEntries.map(entry => `${root}/${entry}`),
  ]
}

async function maybePurgeCdn(domain: string | undefined): Promise<void> {
  const urls = purgeUrlList(domain)
  if (urls.length === 0) return
  console.log('CDN cache refresh: purge or refresh these URLs after deploy:', urls.join(', '))
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function isRetryablePut(status: number, body: string): boolean {
  if (status >= 500 || status === 408 || status === 429) return true
  if (status === 400 && body.includes('UserNetworkTooSlow')) return true
  return false
}

/** Required assets must be available before any entry page refers to them. */
export function uploadOrder(relPaths: string[]): string[] {
  const rank = (rel: string): number => {
    if (rel === 'vault/vault.json') return 1
    if (isHtmlEntry(rel) || rel === 'sw.js') return 2
    if (rel.includes('/assets/') || rel.startsWith('assets/')) return 0
    if (rel.includes('/darkroom/music/') || rel.startsWith('darkroom/music/')) return 0
    if (rel.startsWith('vault/') || rel.includes('/vault/')) return 4
    return isOptionalUpload(rel) ? 3 : 0
  }
  return [...relPaths].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b))
}

/** Optional fonts and media can lag a release. The unlock manifest cannot. */
export function isOptionalUpload(rel: string): boolean {
  if (rel === 'vault/vault.json') return false
  if (rel.startsWith('mahjong/assets/')) return false
  const ext = path.posix.extname(rel).toLowerCase()
  if (ext === '.woff' || ext === '.woff2' || ext === '.ttf' || ext === '.otf' || ext === '.bin') return true
  if (ext === '.mp3' || ext === '.mp4' || ext === '.webm' || ext === '.wav') return true
  if (rel.startsWith('fonts/') || rel.includes('/fonts/')) return true
  if (rel.startsWith('font/') || rel.includes('/font/')) return true
  if (rel.startsWith('vault/') || rel.includes('/vault/')) return true
  if (rel.includes('/darkroom/music/') || rel.startsWith('darkroom/music/')) return true
  return false
}

const HEAD_TIMEOUT_MS = 8_000
const PUT_TIMEOUT_MS = 180_000

export async function putWithRetries(
  put: () => Promise<{ ok: boolean; status: number; statusText: string; text: () => Promise<string> }>,
  key: string,
  options?: { retries?: number; delayMs?: number },
): Promise<void> {
  const retries = options?.retries ?? 5
  const delayMs = options?.delayMs ?? 1500
  let lastError = `PUT ${key} failed`
  for (let attempt = 1; attempt <= retries; attempt++) {
    let retryable = false
    try {
      const response = await put()
      if (response.ok) return
      const text = await response.text().catch(() => '')
      const code = text.match(/<Code>([\w.-]{1,80})<\/Code>/)?.[1]
      lastError = `PUT ${key} failed: ${response.status} ${response.statusText}${code ? ' ' + code : ''}`
      retryable = isRetryablePut(response.status, text)
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error)
      lastError = `PUT ${key} failed: ${detail}`
      retryable = true
    }
    if (!retryable || attempt === retries) throw new Error(lastError)
    console.warn(`retry ${attempt}/${retries - 1} after ${lastError.slice(0, 120)}`)
    await sleep(delayMs * attempt)
  }
  throw new Error(lastError)
}

/** HEAD miss / network flake → treat as different so we attempt PUT. */
export async function remoteMatchesLocal(
  creds: CosCreds,
  bucket: string,
  region: string,
  key: string,
  localBytes: number,
  localMd5?: string,
): Promise<boolean> {
  try {
    const { url, headers } = await signedCosRequest({
      method: 'HEAD',
      bucket,
      region,
      key,
      creds,
    })
    const response = await fetch(url, {
      method: 'HEAD',
      headers,
      signal: AbortSignal.timeout(HEAD_TIMEOUT_MS),
    })
    if (!response.ok) return false
    const remoteLen = response.headers.get('content-length')
    if (remoteLen === null || Number(remoteLen) !== localBytes) return false
    if (localMd5) {
      const etag = response.headers.get('etag')?.replaceAll('"', '').trim().toLowerCase() ?? ''
      if (!/^[0-9a-f]{32}$/.test(etag) || etag !== localMd5.toLowerCase()) return false
    }
    return true
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error)
    console.warn(`HEAD ${key} failed (${detail.slice(0, 80)}); will PUT`)
    return false
  }
}

/** Always re-PUT HTML so CDN origin updates even when byte length is unchanged. */
export function isHtmlEntry(rel: string): boolean {
  return path.posix.extname(rel).toLowerCase() === '.html'
}

export function sitePrefix(value?: string): string {
  const prefix = (value?.trim() || 'site').replace(/\/+$/, '')
  if (prefix.split('/').some(part => !part || part === '.' || part === '..' || part.includes('\\')) ||
      /^vault(?:\/|$)/i.test(prefix)) throw new Error('Unsafe COS_SITE_PREFIX')
  return prefix
}

export async function syncCosSite(distDir: string): Promise<void> {
  const bucket = mustEnv('COS_BUCKET')
  const region = mustEnv('COS_REGION')
  const secretId = mustEnv('COS_SECRET_ID')
  const secretKey = mustEnv('COS_SECRET_KEY')
  const prefix = sitePrefix(process.env.COS_SITE_PREFIX)
  const cdnDomain = process.env.CDN_DOMAIN

  const creds: CosCreds = { secretId, secretKey }
  const absDist = path.resolve(distDir)
  const files = await walkFiles(absDist)

  if (files.length === 0) {
    throw new Error(`No files under ${absDist}`)
  }

  const rels = uploadOrder(files.map((filePath) => posixRel(absDist, filePath)))

  if (rels.includes('index.html') && (await readFile(path.join(absDist, 'index.html'), 'utf8')).includes('/mahjong/assets/')) {
    throw Error('不能用四人麻将包覆盖主站')
  }
  const landing = rels.includes('mahjong/index.html')
    ? await readFile(path.join(absDist, 'mahjong/index.html'), 'utf8')
    : null
  assertIsolatedSite(rels, landing)
  const uploads = rels.flatMap(rel => {
    const targets = rel === 'mahjong/index.html' ? tableEntries : [rel]
    return targets.map(target => ({ rel, target }))
  })
  for (const { rel, target } of uploads) {
    const filePath = path.join(absDist, ...rel.split('/'))
    const key = `${prefix}/${target}`
    const body = await readFile(filePath)
    const localMd5 = createHash('md5').update(body).digest('hex')
    // Also refresh the static manifest's cache metadata on a byte-identical release.
    const mustPut = isHtmlEntry(rel) || rel === 'vault/vault.json'
    if (!mustPut && (await remoteMatchesLocal(creds, bucket, region, key, body.byteLength, localMd5))) {
      console.log(`skip ${key} (same size & md5)`)
      continue
    }
    try {
      await putWithRetries(async () => {
        const { url, headers } = await signedCosRequest({
          method: 'PUT',
          bucket,
          region,
          key,
          creds,
          headers: {
            'cache-control': cacheControl(rel),
            'content-type': contentType(rel),
          },
          body,
        })
        return fetch(url, {
          method: 'PUT',
          headers,
          body,
          signal: AbortSignal.timeout(PUT_TIMEOUT_MS),
        })
      }, key)
      console.log(`uploaded ${key}`)
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error)
      if (mustPut || !isOptionalUpload(rel)) throw error
      console.warn(`skip optional ${key}: ${detail.slice(0, 160)}`)
    }
  }

  await maybePurgeCdn(cdnDomain)
}

async function main(): Promise<void> {
  const dist = process.argv[2] ?? 'dist/site'
  await syncCosSite(dist)
}

const entry = process.argv[1]
if (entry && import.meta.url === pathToFileURL(path.resolve(entry)).href) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error)
    process.exit(1)
  })
}
