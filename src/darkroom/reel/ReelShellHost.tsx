import { useEffect, useMemo, useRef, useState } from 'react'
import { useDarkroomVault } from '../VaultBridge'
import { vaultToReelContent, type ReelPhotoUrls } from './vaultToReelContent'
import type { ListContent, ListEntry, NoteEntry, PhotoEntry } from '../../vault/types'
import { DR_COLORS, DR_FONTS } from '../theme'

const STORAGE_KEY = 'reel-vault-content'
const SHELL_SRC = '/reel-shell/index.html?vault=1&embed=1&v=design3'
const BLOB_MS = 5_000
const BUILD_MS = 12_000

function toBytes(raw: unknown): Uint8Array | null {
  if (raw instanceof Uint8Array) return raw
  if (raw instanceof ArrayBuffer) return new Uint8Array(raw)
  if (ArrayBuffer.isView(raw)) return new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength)
  return null
}

function decodeText(bytes: Uint8Array): string {
  return new TextDecoder().decode(bytes)
}

function parseList(bytes: Uint8Array): ListContent {
  try {
    const raw = JSON.parse(decodeText(bytes)) as ListContent
    return { items: Array.isArray(raw.items) ? raw.items : [] }
  } catch {
    return { items: [] }
  }
}

function photoManifestKey(photos: { hash: string }[]) {
  return photos.map((p) => p.hash).join(',') || 'empty'
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('timeout')), ms)
    promise.then(
      (v) => {
        clearTimeout(t)
        resolve(v)
      },
      (e) => {
        clearTimeout(t)
        reject(e)
      },
    )
  })
}

export function ReelShellHost() {
  const {
    photos,
    notes,
    lists,
    readBlob,
    loading,
    lock,
    saveNote,
    saveList,
    deleteNote,
    deleteList,
    addPhoto,
    deletePhoto,
    tokenSaved,
    syncing,
    unsynced,
    tokenError,
    saveToken,
    forgetToken,
    retrySync,
  } = useDarkroomVault()
  const [payload, setPayload] = useState<{ json: string; key: string } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const thumbCacheRef = useRef<Map<string, string>>(new Map())
  const fullCacheRef = useRef<Map<string, string>>(new Map())
  const photosRef = useRef(photos)
  const readBlobRef = useRef(readBlob)
  photosRef.current = photos
  readBlobRef.current = readBlob
  const iframeRef = useRef<HTMLIFrameElement>(null)
  const key = useMemo(() => photoManifestKey(photos), [photos])

  useEffect(() => {
    const thumbs = thumbCacheRef.current
    const fulls = fullCacheRef.current
    return () => {
      for (const u of thumbs.values()) URL.revokeObjectURL(u)
      for (const u of fulls.values()) URL.revokeObjectURL(u)
      thumbs.clear()
      fulls.clear()
      try {
        sessionStorage.removeItem(STORAGE_KEY)
      } catch {
        /* ignore */
      }
    }
  }, [])

  useEffect(() => {
    let alive = true
    ;(async () => {
      if (loading) return

      const urls: ReelPhotoUrls = {}
      const read = async (name: string) => {
        try {
          return await withTimeout(readBlob(name), BLOB_MS)
        } catch {
          return null
        }
      }

      const build = async () => {
        await Promise.all(
          photos.map(async (p: PhotoEntry) => {
            let thumb = thumbCacheRef.current.get(p.thumb) ?? null
            if (!thumb) {
              const thumbBytes = await read(p.thumb).then((b) => b ?? read(p.full))
              if (!thumbBytes) return
              thumb = URL.createObjectURL(new Blob([thumbBytes as BlobPart], { type: 'image/jpeg' }))
              thumbCacheRef.current.set(p.thumb, thumb)
            }
            const full = fullCacheRef.current.get(p.full) ?? thumb
            urls[p.hash] = { photo: thumb, thumb, full }
            urls[p.source] = urls[p.hash]
          }),
        )
        const notePayload = await Promise.all(
          notes.map(async (entry: NoteEntry) => ({
            entry,
            text: decodeText((await read(entry.blob)) ?? new Uint8Array()),
          })),
        )
        const listPayload = await Promise.all(
          lists.map(async (entry: ListEntry) => ({
            entry,
            content: parseList((await read(entry.blob)) ?? new Uint8Array()),
          })),
        )
        return vaultToReelContent({ photos, notes: notePayload, lists: listPayload, urls })
      }

      try {
        let content
        try {
          content = await withTimeout(build(), BUILD_MS)
        } catch {
          content = vaultToReelContent({
            photos,
            notes: notes.map((entry) => ({ entry, text: '' })),
            lists: lists.map((entry) => ({ entry, content: { items: [] } })),
            urls,
          })
        }
        const json = JSON.stringify(content)
        sessionStorage.setItem(STORAGE_KEY, json)
        if (alive) {
          setError(null)
          setPayload({ json, key })
        }
      } catch (e) {
        if (!alive) return
        try {
          const content = vaultToReelContent({ photos: [], notes: [], lists: [], urls: {} })
          const json = JSON.stringify(content)
          sessionStorage.setItem(STORAGE_KEY, json)
          setError(null)
          setPayload({ json, key: `${photoManifestKey(photos)}-empty` })
        } catch {
          setError(e instanceof Error ? e.message : 'reel failed')
        }
      }
    })()
    return () => {
      alive = false
    }
  }, [photos, notes, lists, readBlob, loading, key])

  useEffect(() => {
    if (!loading || payload) return
    const t = window.setTimeout(() => {
      const content = vaultToReelContent({ photos: [], notes: [], lists: [], urls: {} })
      const json = JSON.stringify(content)
      try {
        sessionStorage.setItem(STORAGE_KEY, json)
      } catch {
        /* ignore */
      }
      setPayload({ json, key: 'hydrate-timeout' })
    }, BUILD_MS)
    return () => clearTimeout(t)
  }, [loading, payload])

  const pushContent = () => {
    const win = iframeRef.current?.contentWindow
    if (!win || !payload) return
    try {
      const content = JSON.parse(payload.json) as unknown
      win.postMessage({ roll: 'vault-content', content }, '*')
    } catch {
      /* ignore */
    }
  }

  const pushSyncState = () => {
    const win = iframeRef.current?.contentWindow
    if (!win) return
    try {
      win.postMessage(
        { roll: 'vault-sync-state', tokenSaved, syncing, unsynced, tokenError },
        '*',
      )
    } catch {
      /* ignore */
    }
  }

  useEffect(() => {
    if (!payload?.json) return
    pushContent()
  }, [payload?.json])

  useEffect(() => {
    if (!payload) return
    pushSyncState()
  }, [payload, tokenSaved, syncing, unsynced, tokenError])

  useEffect(() => {
    const onMessage = async (event: MessageEvent) => {
      const win = iframeRef.current?.contentWindow
      if (!win) return
      if (event.source !== win) return
      const data = event.data as {
        roll?: string
        kind?: string
        id?: string
        source?: string
        hash?: string
        gate?: string
        page?: {
          source?: string
          title?: string
          date?: string
          body?: string
          items?: { text: string; done: boolean }[]
        }
        photo?: {
          caption?: string
          date?: string
          width?: number
          height?: number
          full?: unknown
          thumb?: unknown
        }
      }
      if (!data?.roll) return

      if (data.roll === 'paper-save' && data.kind === 'note' && data.id && data.page) {
        const page = data.page
        const result = await saveNote({
          ...(page.source ? { source: page.source } : {}),
          title: page.title ?? '',
          date: page.date ?? '',
          body: page.body ?? '',
        })
        win.postMessage(
          {
            roll: 'paper-result',
            id: data.id,
            ok: result.ok,
            reason: result.ok ? undefined : result.reason,
          },
          '*',
        )
        return
      }

      if (data.roll === 'paper-save' && data.kind === 'list' && data.id && data.page) {
        const page = data.page
        const result = await saveList({
          ...(page.source ? { source: page.source } : {}),
          title: page.title ?? '',
          items: page.items ?? [],
        })
        win.postMessage(
          {
            roll: 'paper-result',
            id: data.id,
            ok: result.ok,
            reason: result.ok ? undefined : result.reason,
          },
          '*',
        )
        return
      }

      if (data.roll === 'paper-delete' && data.id && (data.kind === 'note' || data.kind === 'list')) {
        if (!data.source) {
          win.postMessage({ roll: 'paper-result', id: data.id, ok: true }, '*')
          return
        }
        const result =
          data.kind === 'note' ? await deleteNote(data.source) : await deleteList(data.source)
        win.postMessage(
          {
            roll: 'paper-result',
            id: data.id,
            ok: result.ok,
            reason: result.ok ? undefined : result.reason,
          },
          '*',
        )
        return
      }

      if (data.roll === 'photo-add' && data.id && data.photo) {
        const full = toBytes(data.photo.full)
        const thumb = toBytes(data.photo.thumb)
        if (!full || !thumb) {
          win.postMessage({ roll: 'photo-result', id: data.id, ok: false, reason: 'blob' }, '*')
          return
        }
        const result = await addPhoto({
          caption: data.photo.caption ?? '',
          date: data.photo.date ?? '',
          width: Number(data.photo.width) || 1,
          height: Number(data.photo.height) || 1,
          full,
          thumb,
        })
        win.postMessage(
          {
            roll: 'photo-result',
            id: data.id,
            ok: result.ok,
            reason: result.ok ? undefined : result.reason,
          },
          '*',
        )
        return
      }

      if (data.roll === 'photo-delete' && data.id && typeof data.source === 'string') {
        const result = await deletePhoto(data.source)
        win.postMessage(
          {
            roll: 'photo-result',
            id: data.id,
            ok: result.ok,
            reason: result.ok ? undefined : result.reason,
          },
          '*',
        )
        return
      }

      if (data.roll === 'photo-full' && data.id && data.hash) {
        const entry = photosRef.current.find((p) => p.hash === data.hash)
        let url = entry ? (fullCacheRef.current.get(entry.full) ?? '') : ''
        if (!url && entry) {
          try {
            const bytes = await withTimeout(readBlobRef.current(entry.full), BLOB_MS).catch(() => null)
            if (bytes) {
              url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'image/jpeg' }))
              fullCacheRef.current.set(entry.full, url)
            }
          } catch {
            url = ''
          }
          if (!url) url = thumbCacheRef.current.get(entry.thumb) ?? ''
        }
        win.postMessage({ roll: 'photo-full-result', id: data.id, hash: data.hash, url }, '*')
        return
      }

      if (data.roll === 'vault-save-token' && typeof data.gate === 'string') {
        await saveToken(data.gate)
        return
      }
      if (data.roll === 'vault-forget-token') {
        await forgetToken()
        return
      }
      if (data.roll === 'vault-retry-sync') {
        await retrySync()
        return
      }
      if (data.roll === 'vault-lock') {
        lock()
      }
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [saveNote, saveList, deleteNote, deleteList, addPhoto, deletePhoto, saveToken, forgetToken, retrySync, lock])

  if (error) {
    return (
      <div
        className="flex min-h-dvh items-center justify-center px-5"
        style={{ background: DR_COLORS.void, color: DR_COLORS.cream }}
      >
        <div className="dr-seal-card flex w-full max-w-sm flex-col items-center gap-4 px-7 py-7 text-center">
          <p className="text-sm" style={{ fontFamily: DR_FONTS.body, color: DR_COLORS.creamSoft }}>
            {error}
          </p>
          <button
            type="button"
            className="dr-btn-vermilion px-6 py-2 text-sm tracking-[0.16em]"
            style={{ fontFamily: DR_FONTS.body }}
            onClick={lock}
          >
            锁上
          </button>
        </div>
      </div>
    )
  }

  if (!payload) {
    return (
      <div
        className="flex min-h-dvh flex-col items-center justify-center gap-3.5 px-4"
        style={{ background: DR_COLORS.void }}
      >
        <span className="dr-amber-dot" aria-hidden />
        <p
          className="text-xs tracking-[0.2em]"
          style={{ fontFamily: DR_FONTS.body, color: DR_COLORS.creamSoft }}
        >
          正在显影…
        </p>
      </div>
    )
  }

  return (
    <div className="relative min-h-dvh" data-testid="reel-shell-host">
      <iframe
        key="reel-shell"
        ref={iframeRef}
        data-testid="reel-shell"
        title="暗房"
        src={SHELL_SRC}
        className="fixed inset-0 h-dvh w-full border-0"
        allow="autoplay"
        onLoad={() => {
          pushContent()
          pushSyncState()
        }}
      />
    </div>
  )
}
