export interface CachedBlobEntry {
  url: string
  mime: string
}

const cache = new Map<string, CachedBlobEntry>()
const inflight = new Map<string, Promise<CachedBlobEntry | null>>()

/** Sniff image MIME type from magic bytes (CLI photos use WebP; browser uploads use JPEG/PNG/GIF). */
export function sniffImageMime(bytes: Uint8Array): string {
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 && // R
    bytes[1] === 0x49 && // I
    bytes[2] === 0x46 && // F
    bytes[3] === 0x46 && // F
    bytes[8] === 0x57 && // W
    bytes[9] === 0x45 && // E
    bytes[10] === 0x42 && // B
    bytes[11] === 0x50 // P
  ) {
    return 'image/webp'
  }
  if (bytes.length >= 4 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    return 'image/png'
  }
  if (bytes.length >= 4 && bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38) {
    return 'image/gif'
  }
  return 'image/jpeg'
}

export function extForMime(mime: string): string {
  if (mime === 'image/webp') return 'webp'
  if (mime === 'image/png') return 'png'
  if (mime === 'image/gif') return 'gif'
  return 'jpg'
}

export function peekBlobUrl(key: string): CachedBlobEntry | undefined {
  return cache.get(key)
}

export function getOrCreateBlobUrl(
  key: string,
  loader: () => Promise<Uint8Array<ArrayBuffer>>,
  mimeOverride?: string,
): Promise<CachedBlobEntry | null> {
  const existing = cache.get(key)
  if (existing) return Promise.resolve(existing)

  const pending = inflight.get(key)
  if (pending) return pending

  const job = loader()
    .then((bytes) => {
      // Locking clears inflight. A late read must not repopulate the next session.
      if (inflight.get(key) !== job || typeof URL.createObjectURL !== 'function') return null
      const mime = mimeOverride || sniffImageMime(bytes)
      const url = URL.createObjectURL(new Blob([bytes], { type: mime }))
      const entry: CachedBlobEntry = { url, mime }
      cache.set(key, entry)
      return entry
    })
    .finally(() => {
      if (inflight.get(key) === job) inflight.delete(key)
    })

  inflight.set(key, job)
  return job
}

export function clearBlobUrlCache(): void {
  inflight.clear()
  cache.forEach((entry) => {
    try {
      URL.revokeObjectURL(entry.url)
    } catch {
      /* ignore */
    }
  })
  cache.clear()
}

export function discardBrokenBlobUrl(key: string, url: string) {
  if (cache.get(key)?.url !== url) return
  cache.delete(key)
  URL.revokeObjectURL?.(url)
}
