// @vitest-environment node
import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, expect, it } from 'vitest'
import {
  decryptBytes, decryptJson, deriveKek, encryptBytes, encryptJson, generateDek, newKdfParams, unwrapDek, wrapDek,
} from '../src/vault/crypto.ts'
import type { VaultManifest } from '../src/vault/types.ts'
import { backupVaultFromCos } from './backup-vault-from-cos.ts'

const TEST_PASSPHRASE = 'synthetic restore test only'
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64')
const note = '合成演练正文。\n\n第二段。'
const dirs: string[] = []
afterEach(async () => {
  for (const dir of dirs.splice(0)) await rm(dir, { recursive: true, force: true })
})

async function fixture(fault = '') {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'synthetic-restore-'))
  dirs.push(dir)
  const root = path.join(dir, 'empty')
  await mkdir(root)
  const dek = await generateDek()
  const kdf = newKdfParams(1000)
  const manifest: VaultManifest = {
    notes: [{ title: 'test', date: '2026-01-01', blob: 'note', source: 'test.md', hash: 'n' }],
    photos: [{ caption: '', date: '2026-01-01', width: 1, height: 1, thumb: 'thumb', full: 'full-a', source: 'test.png', hash: 'p' }],
    lists: [],
  }
  const file = {
    version: 1, kdf,
    wrappedKey: await wrapDek(dek, await deriveKek(TEST_PASSPHRASE, kdf)),
    manifest: await encryptJson(dek, manifest),
  }
  const files = new Map<string, Buffer>()
  for (const name of ['full-a', 'note', 'thumb']) {
    files.set('vault/blobs/' + name + '.bin', Buffer.from(await encryptBytes(dek, name === 'note' ? Buffer.from(note) : png)))
  }
  files.set('vault/vault.json', Buffer.from(JSON.stringify(file)))
  const keys = [...files.keys()]
  const tag = (key: string) => fault === 'incremental' && key !== 'vault/blobs/thumb.bin'
    ? createHash('md5').update(files.get(key)!).digest('hex') : 'synthetic'
  const calls = new Map<string, number>()
  const delays: number[] = []
  let reads = 0
  const mock: typeof fetch = async (input, init) => {
    const url = new URL(String(input))
    const key = url.pathname.slice(1)
    const n = (calls.get(key) ?? 0) + 1
    calls.set(key, n)
    if (!init?.signal || init.redirect !== 'error') throw new Error('Unbounded request')
    if (key === 'vault/blobs/full-a.bin') {
      if (fault === 'busy' && n === 1) return new Response(null, { status: 503 })
      if (fault === 'busy' && n === 2) return new Response(null, { status: 429 })
      if (fault === 'connection' && n === 1) throw new Error('Network unavailable')
      if (fault === 'stream' && n === 1) {
        return new Response(new ReadableStream({ start(c) { c.error(new Error('Disconnected')) } }))
      }
      if (fault === 'forbidden') return new Response(null, { status: 403 })
      if (fault === 'timeout') throw new Error('Private input and URL')
    }
    if (!key) {
      const marker = url.searchParams.get('marker')
      if (marker && marker !== keys[2]) throw new Error('Unexpected marker')
      const page = marker ? keys.slice(3) : keys.slice(0, 3)
      const more = !marker || fault === 'stalled'
      const entries = page.map(name => `<Contents><Key>${name}</Key><Size>${files.get(name)!.length}</Size><ETag>&quot;${tag(name)}&quot;</ETag></Contents>`).join('')
      const xml = `<ListBucketResult>${entries}<IsTruncated>${more}</IsTruncated><NextMarker>${keys[2]}</NextMarker></ListBucketResult>`
      return new Response(fault === 'escape' ? xml.replace('full-a', '../../outside') : xml)
    }
    let bytes = files.get(key)!
    if (key === 'vault/vault.json') {
      reads++
      if (fault === 'missing') return new Response(null, { status: 404 })
      if (fault === 'invalid') bytes = Buffer.from('{}')
      if (fault === 'changed' && reads === 2) bytes = Buffer.from(bytes.toString().replace('"version":1', '"version":2'))
      if (fault === 'concurrent' && reads === 2) {
        // A writer publishes a new manifest and changes the next listing.
        files.set('vault/vault.json', Buffer.concat([bytes, Buffer.from('\n')]))
        files.set('vault/blobs/note.bin', Buffer.from(await encryptBytes(dek, Buffer.from('newer note'))))
        return new Response(new Uint8Array(files.get(key)!), { headers: { ETag: '"next"' } })
      }
    } else if (fault === 'short') bytes = bytes.subarray(1)
    return new Response(new Uint8Array(bytes), { headers: { ETag: fault === 'etag' && key.endsWith('.bin') ? '"other"' : '"' + tag(key) + '"' } })
  }
  const source = { bucket: 'fake', region: 'fake', creds: { secretId: 'fake', secretKey: 'fake' }, fetch: mock,
    wait: async (ms: number) => { delays.push(ms) } }
  return { dir, root, calls, delays, files, run: (prune = true, requireVault = false) => backupVaultFromCos({ prune, requireVault }, { source, root }) }
}

it.each(['busy', 'connection', 'stream'])('retries a %s error without restarting the listing', async fault => {
  const { calls, delays, run } = await fixture(fault)
  await run(false, true)
  expect(delays).toEqual(fault === 'busy' ? [1000, 2000] : [1000])
  expect(calls.get('')).toBe(2)
  expect(calls.get('vault/vault.json')).toBe(2)
})

it.each(['forbidden', 'timeout', 'etag'])('bounds %s failures and keeps the prior backup intact', async fault => {
  const { root, run, delays, dir } = await fixture(fault)
  await writeFile(path.join(root, 'vault.json'), 'previous')
  await expect(run(false, true)).rejects.toThrow(fault === 'forbidden' ? /403/ : fault === 'timeout' ? /three attempts/ : /incomplete/)
  expect(delays).toEqual(fault === 'forbidden' ? [] : fault === 'timeout' ? [1000, 2000] : [3000, 6000])
  expect(await readFile(path.join(root, 'vault.json'), 'utf8')).toBe('previous')
  expect(await readdir(dir)).toEqual(['empty'])
})

it('discards an interrupted snapshot and republishes only the complete newer version', async () => {
  const { root, calls, delays, files, run } = await fixture('concurrent')
  await run(false, true)
  expect(calls.get('')).toBe(4)
  expect(delays).toEqual([3000])
  for (const [key, bytes] of files) expect(await readFile(path.join(root, key.slice(6)))).toEqual(bytes)
})

it('reuses exact matches only and rechecks same-size changes and opaque tags', async () => {
  const { root, calls, files, run } = await fixture('incremental')
  await run(false, true)
  const old = files.get('vault/blobs/note.bin')!
  await writeFile(path.join(root, 'blobs/note.bin'), Buffer.alloc(old.length))
  await run(false, true)
  expect(calls.get('vault/blobs/full-a.bin')).toBe(1)
  expect(calls.get('vault/blobs/note.bin')).toBe(2)
  expect(calls.get('vault/blobs/thumb.bin')).toBe(2)
  expect(await readFile(path.join(root, 'blobs/note.bin'))).toEqual(old)
})

it('fails a scheduled backup if the authority is missing but supports manual pre-migration checks', async () => {
  const { run } = await fixture('missing')
  await expect(run(false, true)).rejects.toThrow('Required COS vault is missing')
  await expect(run(false)).resolves.toBeUndefined()
})

it('preserves unlisted blobs on scheduled backups and prunes only on request', async () => {
  const { root, run } = await fixture()
  const old = path.join(root, 'blobs', 'old.bin')
  await mkdir(path.dirname(old))
  await writeFile(old, 'keep')
  await run(false, true)
  expect(await readFile(old, 'utf8')).toBe('keep')
  await run(true)
  await expect(readFile(old)).rejects.toMatchObject({ code: 'ENOENT' })
})

it('restores a paginated synthetic backup and decrypts the note and media from disk alone', async () => {
  const { root, run } = await fixture()
  expect(await readdir(root)).toEqual([])
  await run()
  const file = JSON.parse(await readFile(path.join(root, 'vault.json'), 'utf8'))
  const dek = await unwrapDek(file.wrappedKey, await deriveKek(TEST_PASSPHRASE, file.kdf), false)
  const manifest = await decryptJson<VaultManifest>(dek, file.manifest)
  async function read(name: string) {
    return Buffer.from(await decryptBytes(dek, await readFile(path.join(root, 'blobs', name + '.bin'))))
  }
  expect((await read(manifest.notes[0].blob)).toString()).toBe(note)
  expect(await read(manifest.photos[0].thumb)).toEqual(png)
  expect(await read(manifest.photos[0].full)).toEqual(png)
})

it.each(['stalled', 'escape', 'changed', 'invalid', 'short', 'etag', 'missing'])('preserves previous backup on %s', async fault => {
  const { root, run, dir } = await fixture(fault)
  await mkdir(path.join(root, 'blobs'))
  await writeFile(path.join(root, 'vault.json'), 'previous')
  await writeFile(path.join(root, 'blobs/old.bin'), 'keep')
  if (fault === 'missing') await run()
  else await expect(run()).rejects.toThrow()
  expect(await readFile(path.join(root, 'vault.json'), 'utf8')).toBe('previous')
  expect(await readFile(path.join(root, 'blobs/old.bin'), 'utf8')).toBe('keep')
  expect(await readdir(dir)).toEqual(['empty'])
})

it('refuses a linked blobs directory', async () => {
  const { dir, root, run } = await fixture()
  const outside = path.join(dir, 'outside')
  await mkdir(outside)
  await symlink(outside, path.join(root, 'blobs'), 'junction')
  await expect(run()).rejects.toThrow('Unsafe backup link')
  expect(await readdir(outside)).toEqual([])
})
