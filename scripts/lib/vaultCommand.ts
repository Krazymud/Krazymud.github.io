import { existsSync } from 'node:fs'
import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import {
  checkPassphrase,
  decryptBytes,
  DecryptError,
  decryptJson,
  deriveKek,
  encryptBytes,
  encryptJson,
  generateDek,
  newKdfParams,
  unwrapDek,
  wrapDek,
  type VaultKey,
} from '../../src/vault/crypto.ts'
import type { VaultFile, VaultManifest } from '../../src/vault/types.ts'
import { photoDate, processPhoto } from './photo.ts'
import { buildVault, newBlobName, referencedBlobs, type SourceItem } from './vaultBuild.ts'
import {
  checkConfigRefs,
  isPhotoFile,
  parseConfig,
  parseList,
  parseNote,
  sha256Hex,
  sortLists,
  VaultError,
} from './vaultSource.ts'
import { openWebFile, WebFileError, type WebDoc } from '../../src/vault/web.ts'

export const VAULT_FILE = 'vault.json'
export const BLOB_DIR = 'blobs'
export const SIZE_WARNING_BYTES = 300 * 1024 * 1024
/** Shown after a successful publish; stale vault-src can overwrite web-side blob edits. */
export const VAULT_PUBLISH_WEB_WARNING =
  '提示：网页上改过的已发布内容以 public/vault/ 为准；用过时 vault-src 重跑 npm run vault 可能覆盖这些改动。'

const IGNORED_FILES = new Set(['.ds_store', 'thumbs.db', 'desktop.ini'])

export class WrongPassphraseError extends VaultError {
  constructor() {
    super('口令不对')
    this.name = 'WrongPassphraseError'
  }
}

async function listFiles(dir: string): Promise<string[]> {
  if (!existsSync(dir)) return []
  const entries = await readdir(dir, { withFileTypes: true })
  return entries
    .filter((entry) => entry.isFile() && !entry.name.startsWith('.') && !IGNORED_FILES.has(entry.name.toLowerCase()))
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b))
}

const isMarkdown = (name: string) => name.toLowerCase().endsWith('.md')

export async function scanSource(sourceDir: string): Promise<SourceItem[]> {
  if (!existsSync(sourceDir)) throw new VaultError(`找不到内容文件夹 ${sourceDir}`)
  const configPath = join(sourceDir, 'manifest.yaml')
  const config = parseConfig(existsSync(configPath) ? await readFile(configPath, 'utf8') : null)

  const photoFiles = await listFiles(join(sourceDir, 'photos'))
  const unsupported = photoFiles.find((name) => !isPhotoFile(name))
  if (unsupported) throw new VaultError(`不支持的图片格式：photos/${unsupported}（支持 jpg、png、webp、heic）`)
  const noteFiles = (await listFiles(join(sourceDir, 'notes'))).filter(isMarkdown)
  const listFilesSorted = sortLists((await listFiles(join(sourceDir, 'lists'))).filter(isMarkdown), config.listOrder)
  checkConfigRefs(config, photoFiles, listFilesSorted)

  const items: SourceItem[] = []
  for (const name of photoFiles) {
    const path = join(sourceDir, 'photos', name)
    const bytes = await readFile(path)
    const override = config.photos[name] ?? {}
    items.push({
      kind: 'photo',
      source: `photos/${name}`,
      hash: sha256Hex(bytes),
      caption: override.caption ?? '',
      date: override.date ?? (await photoDate(bytes, (await stat(path)).mtime)),
      load: async () => {
        try {
          return await processPhoto(name, await readFile(path))
        } catch (error) {
          throw new VaultError(`photos/${name} 处理失败：${error instanceof Error ? error.message : String(error)}`)
        }
      },
    })
  }
  for (const name of noteFiles) {
    const text = await readFile(join(sourceDir, 'notes', name), 'utf8')
    items.push({ kind: 'note', source: `notes/${name}`, hash: sha256Hex(text), ...parseNote(`notes/${name}`, text) })
  }
  for (const name of listFilesSorted) {
    const text = await readFile(join(sourceDir, 'lists', name), 'utf8')
    items.push({ kind: 'list', source: `lists/${name}`, hash: sha256Hex(text), ...parseList(`lists/${name}`, text) })
  }
  return items
}

export function vaultExists(outDir: string): boolean {
  return existsSync(join(outDir, VAULT_FILE))
}

const DAMAGED = 'vault.json 已损坏，请从 git 里恢复上一个版本'

async function readVaultFile(outDir: string): Promise<VaultFile | null> {
  if (!vaultExists(outDir)) return null
  const text = await readFile(join(outDir, VAULT_FILE), 'utf8')
  try {
    return JSON.parse(text) as VaultFile
  } catch {
    throw new VaultError(DAMAGED)
  }
}

export async function writeVaultFile(outDir: string, file: VaultFile): Promise<void> {
  const target = join(outDir, VAULT_FILE)
  const tmp = `${target}.tmp`
  await writeFile(tmp, `${JSON.stringify(file, null, 2)}\n`)
  try {
    await rename(tmp, target)
  } catch (error) {
    await rm(tmp, { force: true }).catch(() => undefined)
    throw error
  }
}

async function openVault(file: VaultFile, passphrase: string): Promise<{ dek: VaultKey; manifest: VaultManifest }> {
  const kek = await deriveKek(passphrase, file.kdf)
  let dek: VaultKey
  try {
    dek = await unwrapDek(file.wrappedKey, kek, true)
  } catch (error) {
    if (error instanceof DecryptError) throw new WrongPassphraseError()
    throw error
  }
  try {
    return { dek, manifest: await decryptJson<VaultManifest>(dek, file.manifest) }
  } catch (error) {
    if (error instanceof DecryptError) throw new VaultError(DAMAGED, { cause: error })
    throw error
  }
}

export interface RunVaultOptions {
  sourceDir: string
  outDir: string
  passphrase: string
  iterations?: number
  log?: (line: string) => void
}

export interface RunVaultResult {
  photos: number
  notes: number
  lists: number
  written: number
  removed: number
  totalBytes: number
}

export async function runVault(options: RunVaultOptions): Promise<RunVaultResult> {
  const { sourceDir, outDir, passphrase } = options
  const log = options.log ?? (() => undefined)

  const existing = await readVaultFile(outDir)
  let dek: VaultKey
  let previous: VaultManifest | null
  let kdf = existing?.kdf
  let wrappedKey = existing?.wrappedKey
  if (existing) {
    ;({ dek, manifest: previous } = await openVault(existing, passphrase))
  } else {
    const weak = checkPassphrase(passphrase)
    if (weak) throw new VaultError(weak)
    kdf = newKdfParams(options.iterations)
    dek = await generateDek()
    wrappedKey = await wrapDek(dek, await deriveKek(passphrase, kdf))
    previous = null
  }

  const items = await scanSource(sourceDir)
  const { manifest, writes } = await buildVault(items, previous, dek, (source, reused) =>
    log(`${reused ? '沿用' : '加密'} ${source}`),
  )

  const blobDir = join(outDir, BLOB_DIR)
  await mkdir(blobDir, { recursive: true })
  for (const [name, bytes] of writes) await writeFile(join(blobDir, `${name}.bin`), bytes)
  await writeVaultFile(outDir, { version: 1, kdf: kdf!, wrappedKey: wrappedKey!, manifest: await encryptJson(dek, manifest) })

  const keep = referencedBlobs(manifest)
  let removed = 0
  for (const file of await readdir(blobDir)) {
    if (file.endsWith('.bin') && !keep.has(file.slice(0, -'.bin'.length))) {
      await rm(join(blobDir, file))
      removed++
    }
  }

  let totalBytes = (await stat(join(outDir, VAULT_FILE))).size
  for (const file of await readdir(blobDir)) totalBytes += (await stat(join(blobDir, file))).size
  log(VAULT_PUBLISH_WEB_WARNING)
  return {
    photos: manifest.photos.length,
    notes: manifest.notes.length,
    lists: manifest.lists.length,
    written: writes.size,
    removed,
    totalBytes,
  }
}

export interface RunRekeyOptions {
  outDir: string
  oldPassphrase: string
  newPassphrase: string
  iterations?: number
}

export interface RunRekeyResult {
  undeleted: string[]
}

function renameBlobs(manifest: VaultManifest, names: Map<string, string>): VaultManifest {
  const rename = (name: string) => names.get(name)!
  return {
    ...manifest,
    photos: manifest.photos.map((p) => ({ ...p, thumb: rename(p.thumb), full: rename(p.full) })),
    notes: manifest.notes.map(n => ({ ...n, blob: rename(n.blob), ...(n.audioBlob ? { audioBlob: rename(n.audioBlob) } : {}) })),
    lists: manifest.lists.map((l) => ({ ...l, blob: rename(l.blob) })),
  }
}

const WEB_FILE = 'web.json'
const WEB_BAK = 'web.json.bak'
const WEB_BROKEN = 'web.json 已损坏，无法更换口令'

async function readOptional(path: string): Promise<string | null> {
  if (!existsSync(path)) return null
  return readFile(path, 'utf8')
}

async function moveOver(from: string, to: string): Promise<void> {
  await rm(to, { force: true })
  await rename(from, to)
}

async function prepareWebDoc(outDir: string, dek: VaultKey): Promise<{ doc: WebDoc; text: string } | null> {
  const webPath = join(outDir, WEB_FILE)
  const bakPath = join(outDir, WEB_BAK)
  const webText = await readOptional(webPath)
  const bakText = await readOptional(bakPath)
  if (webText === null && bakText === null) return null

  const opened = async (text: string | null): Promise<WebDoc | null> => {
    if (text === null) return null
    try {
      return await openWebFile(dek, text)
    } catch (error) {
      if (error instanceof WebFileError) return null
      throw error
    }
  }

  const webDoc = await opened(webText)
  if (webDoc && webText !== null) {
    if (bakText !== null) await rm(bakPath, { force: true })
    return { doc: webDoc, text: webText }
  }
  const bakDoc = await opened(bakText)
  if (bakDoc && bakText !== null) {
    if (webText === null) await rename(bakPath, webPath)
    else await moveOver(bakPath, webPath)
    return { doc: bakDoc, text: bakText }
  }
  throw new VaultError(WEB_BROKEN)
}

// Order matters for crash safety: new blobs, then vault.json, then the old blobs.
export async function runRekey(options: RunRekeyOptions): Promise<RunRekeyResult> {
  const { outDir } = options
  if (existsSync(join(outDir, WEB_FILE))) {
    process.stderr.write('web.json 可能落后于 master，请先 git pull\n')
  }
  const existing = await readVaultFile(outDir)
  if (!existing) throw new VaultError('还没有保险库，先运行 npm run vault')
  const weak = checkPassphrase(options.newPassphrase)
  if (weak) throw new VaultError(weak)
  const { dek: oldDek, manifest } = await openVault(existing, options.oldPassphrase)
  const prepared = await prepareWebDoc(outDir, oldDek)

  const dek = await generateDek()
  const blobDir = join(outDir, BLOB_DIR)
  const names = new Map<string, string>()
  let moved = false
  try {
    for (const oldName of referencedBlobs(manifest)) {
      const oldPath = join(blobDir, `${oldName}.bin`)
      if (!existsSync(oldPath)) throw new VaultError(`缺少 blobs/${oldName}.bin，无法更换口令`)
      let plain: Uint8Array
      try {
        plain = await decryptBytes(oldDek, await readFile(oldPath))
      } catch (error) {
        if (error instanceof DecryptError) throw new VaultError(`blobs/${oldName}.bin 已损坏，无法更换口令`)
        throw error
      }
      const newName = newBlobName()
      names.set(oldName, newName)
      await writeFile(join(blobDir, `${newName}.bin`), await encryptBytes(dek, plain))
    }

    if (prepared) {
      await moveOver(join(outDir, WEB_FILE), join(outDir, WEB_BAK))
      moved = true
      await writeFile(
        join(outDir, WEB_FILE),
        JSON.stringify({ version: 1, sealed: await encryptJson(dek, prepared.doc) }),
      )
    }

    const kdf = newKdfParams(options.iterations)
    await writeVaultFile(outDir, {
      version: 1,
      kdf,
      wrappedKey: await wrapDek(dek, await deriveKek(options.newPassphrase, kdf)),
      manifest: await encryptJson(dek, renameBlobs(manifest, names)),
    })
  } catch (error) {
    if (moved) await moveOver(join(outDir, WEB_BAK), join(outDir, WEB_FILE))
    for (const newName of names.values()) {
      await rm(join(blobDir, `${newName}.bin`), { force: true }).catch(() => undefined)
    }
    throw error
  }

  if (moved) await rm(join(outDir, WEB_BAK), { force: true }).catch(() => undefined)
  const undeleted: string[] = []
  for (const oldName of names.keys()) {
    await rm(join(blobDir, `${oldName}.bin`), { force: true }).catch(() => undeleted.push(`${BLOB_DIR}/${oldName}.bin`))
  }
  return { undeleted }
}
