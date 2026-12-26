import { changeConnection, type ConnectionChange } from './connection'
import { cacheBlob, cacheVault, offlineBytes } from './offline'
import { notificationsEnabled } from '../shiguang/lib/desktop'
import { wakeRecipients } from './push'
import { localCalendarToday } from './web'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { tableChannel } from './tableChannel'
import { legacyCollectionKey } from './tableStorage'
import type { CosCreds } from './cosAuth'
import { COS_VAULT_CONFIG, STS_ISSUER_URL } from './cosConfig'
import {
  CosConflictError,
  CosNotFoundError,
  putVaultUpdate,
  readBlobFile,
  readVaultFile,
} from './cosVault'
import { decryptBytes, decryptJson, type VaultKey } from './crypto'
import type { FetchBytes } from './repo'
import { editedActivity } from './photoActivity'
import { editedHome } from './sharedHome'
import type { FrameMove } from './frameLog'
import { archivedLogs } from './archivedLogs'
import { fetchStsTicket, ticketValid, type StsCreds } from './stsTicket'
import type { CoupleMoods, HomeChange, ListItem, NoteEntry, PartnerRole, QnaEntry, VaultFile, VaultManifest } from './types'
import { COPY_NOTICE, reconcileEdits } from './reconcileEdits'
import { GATE_DENIED, SYNC_PENDING, VaultSyncError } from './vaultErrors'
import { loadPendingDoc, type WebStore } from './webStore'
import { mergeWebDocs, openWebFile, type WebDoc } from './web'
import {
  absorbWebDoc,
  addPhoto as addWorkingPhoto,
  addPhotos as addWorkingPhotos,
  deleteList as deleteWorkingList,
  deleteNote as deleteWorkingNote,
  deletePhoto as deleteWorkingPhoto,
  deletePhotoReply as withdrawReply,
  emptyWorking,
  mergeWorking,
  openWorking,
  postFrame,
  saveList as saveWorkingList,
  saveNote as saveWorkingNote,
  saveQnaAnswer as saveWorkingQnaAnswer,
  savePairHalf as saveWorkingHalf,
  sendPhotoReply as sendReply,
  sealVaultFile,
  sealWorking,
  setPartnerMood as setWorkingPartnerMood,
  toggleListItem as toggleWorkingListItem,
  updatePhoto as updateWorkingPhoto,
  updateHome as updateWorkingHome,
  WorkingBlobError,
  WorkingValidationError,
  type AddPhotoInput,
  type NoteAudioInput,
  type SavePairInput,
  type UpdatePhotoInput,
  type WorkingVault,
} from './working'

export interface VaultClock {
  now(): number
  uuid(): string
}

export type MutateResult = { ok: true } | { ok: false; reason: 'title' | 'date' | 'blob' | 'locked' }

type Phase = 'loading' | 'ready'

type Apply = (working: WorkingVault) => Promise<WorkingVault>

function isDenied(error: unknown): boolean {
  return error instanceof VaultSyncError && error.message === GATE_DENIED
}

// Records the working vault never touched come from an older snapshot; sending them would revive
// anything another device deleted since.
function onlyEdits(working: WorkingVault): WorkingVault {
  const edited = (item: { source: string }) => working.updatedAt[item.source] !== undefined
  const girlEdited = working.updatedAt['mood/girl'] !== undefined
  const boyEdited = working.updatedAt['mood/boy'] !== undefined
  const moods: CoupleMoods | undefined =
    girlEdited || boyEdited
      ? {
          ...(girlEdited && working.manifest.moods?.girl ? { girl: working.manifest.moods.girl } : {}),
          ...(boyEdited && working.manifest.moods?.boy ? { boy: working.manifest.moods.boy } : {}),
        }
      : undefined
  const qnaEdited = (working.manifest.qna ?? []).reduce<QnaEntry[]>((acc, entry) => {
    const girlEdited = working.updatedAt[`qna/${entry.id}/girl`] !== undefined
    const boyEdited = working.updatedAt[`qna/${entry.id}/boy`] !== undefined
    if (!girlEdited && !boyEdited) return acc
    acc.push({
      id: entry.id,
      question: entry.question,
      date: entry.date,
      ...(girlEdited && entry.girl ? { girl: entry.girl } : {}),
      ...(boyEdited && entry.boy ? { boy: entry.boy } : {}),
    })
    return acc
  }, [])
  return {
    ...working,
    manifest: {
      photos: working.manifest.photos.filter(edited),
      notes: working.manifest.notes.filter(edited),
      lists: working.manifest.lists.filter(edited),
      ...(moods ? { moods } : {}),
      ...(qnaEdited.length > 0 ? { qna: qnaEdited } : {}),
      ...editedActivity(working.manifest, working.updatedAt),
      connection: working.updatedAt.connection !== undefined ? working.manifest.connection : undefined,
      sharedHome: editedHome(working.manifest.sharedHome, working.updatedAt),
      frameLog: working.manifest.frameLog?.filter(e => working.updatedAt[`frame/${e.id}`] !== undefined),
      ...archivedLogs(working.manifest, working.updatedAt),
    },
  }
}

function referencedBlobs(working: WorkingVault, blobs = working.dirtyBlobs): Record<string, Uint8Array> {
  const { photos, notes, lists } = working.manifest
  const names = new Set<string>([
    ...photos.flatMap((p) => [p.thumb, p.full]),
    ...notes.flatMap((n) => (n.audioBlob ? [n.blob, n.audioBlob] : [n.blob])),
    ...lists.map((l) => l.blob),
  ])
  const out: Record<string, Uint8Array> = {}
  for (const [name, bytes] of Object.entries(blobs)) {
    if (names.has(name)) out[name] = bytes
  }
  return out
}

export function useVaultMutate(options: {
  dek: VaultKey
  file: VaultFile
  manifest: VaultManifest
  fetchBytes: FetchBytes
  store: WebStore | null
  apiFetch: typeof fetch
  clock: VaultClock
  initialGate?: string | null
}) {
  const { dek, file, manifest, fetchBytes, store, apiFetch, clock, initialGate } = options
  const [working, setWorking] = useState<WorkingVault>(() => emptyWorking(manifest))
  const [phase, setPhase] = useState<Phase>('loading')
  const [syncing, setSyncing] = useState(false)
  const [unsynced, setUnsynced] = useState(false)
  const [syncNotice, setSyncNotice] = useState('')
  const [token, setToken] = useState<string | null>(null)
  const [tokenError, setTokenError] = useState<string | null>(null)
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null)
  const [syncUnavailable, setSyncUnavailable] = useState(false)
  const [pushPublicKey, setPushPublicKey] = useState<string>()

  const workingRef = useRef(working)
  // Let the writer reopen its photos immediately, without re-sealing and re-uploading
  // their bytes with every later mood change or answer.
  const uploaded = useRef<Record<string, Uint8Array>>({})
  const fileRef = useRef(file)
  const baseEtagRef = useRef<string | null>(null)
  const phaseRef = useRef<Phase>('loading')
  const gateRef = useRef<string | null>(null)
  const ticketRef = useRef<{ gate: string; creds: StsCreds } | null>(null)
  const syncingRef = useRef(false)
  const webMigratedRef = useRef(false)
  const unsyncedRef = useRef(false)
  const depth = useRef(0)
  const tail = useRef(Promise.resolve())
  const alive = useRef(true)
  const generation = useRef(0)
  const mutationEpochRef = useRef(0)
  const pullingRef = useRef(false)
  const pullId = useRef(0)
  const lastPullAtRef = useRef(0)
  const dekRef = useRef(dek)
  const storeRef = useRef(store)
  const fetchRef = useRef(apiFetch)
  const bytesRef = useRef(fetchBytes)
  const clockRef = useRef(clock)
  dekRef.current = dek
  storeRef.current = store
  fetchRef.current = apiFetch
  bytesRef.current = fetchBytes
  clockRef.current = clock

  function markUnsynced(value: boolean) {
    unsyncedRef.current = value
    if (alive.current) setUnsynced(value)
  }

  // Only a confirmed remote read or write counts. A local pending save doesn't.
  function markSynced() {
    if (!alive.current) return
    lastPullAtRef.current = Date.now()
    setLastSyncedAt(lastPullAtRef.current)
    setSyncUnavailable(false)
    setTokenError(null)
  }

  function reportSyncFailure(error: unknown) {
    if (!alive.current) return
    const denied = isDenied(error)
    setSyncUnavailable(!denied)
    setTokenError(denied ? GATE_DENIED : null)
  }

  function adopt(next: WorkingVault) {
    workingRef.current = next
    if (alive.current) setWorking(next)
  }

  async function persist(next: WorkingVault) {
    const current = storeRef.current
    if (!current) return
    try {
      await current.saveVaultPending(await sealWorking(dekRef.current, next))
    } catch {
      markUnsynced(true)
    }
  }

  function exclusive<T>(job: () => Promise<T>): Promise<T> {
    depth.current += 1
    syncingRef.current = true
    setSyncing(true)
    const run = tail.current.then(job)
    tail.current = run.then(
      () => undefined,
      () => undefined,
    )
    return run.finally(() => {
      depth.current -= 1
      if (depth.current === 0) {
        syncingRef.current = false
        if (alive.current) setSyncing(false)
      }
    })
  }

  async function ensureTicket(gate: string): Promise<StsCreds> {
    const nowSec = Math.floor(Date.now() / 1000)
    const cached = ticketRef.current
    if (cached?.gate === gate && ticketValid(cached.creds, nowSec)) return cached.creds
    const creds = await fetchStsTicket({ fetch: fetchRef.current, issuerUrl: STS_ISSUER_URL, gate })
    if (alive.current) setPushPublicKey(creds.pushPublicKey)
    ticketRef.current = { gate, creds }
    return creds
  }

  const table = useMemo(() => tableChannel(dek, async () => {
    if (!gateRef.current || !alive.current) throw Error('请重新解锁')
    return ensureTicket(gateRef.current)
  }, apiFetch, file.kdf.salt), [dek, apiFetch, file.kdf.salt])

  useEffect(() => {
    // Protect pre-upgrade albums on unlock, even if the player never opens a table.
    try {
      if (localStorage.getItem(legacyCollectionKey)) void table.collection?.loadLocal().catch(() => {
        if (alive.current) setSyncNotice('旧麻将收藏暂未加密，请打开麻将检查存储空间。')
      })
    } catch { /* Private browsing may forbid storage. */ }
  }, [table])

  async function rebaseFromCos(local: WorkingVault, creds: CosCreds): Promise<WorkingVault> {
    try {
      const remote = await readVaultFile({ fetch: fetchRef.current, creds, config: COS_VAULT_CONFIG })
      const remoteManifest = await decryptJson<VaultManifest>(dekRef.current, remote.file.manifest)
      const { edits, notice } = await reconcileEdits(onlyEdits(local), remoteManifest, dekRef.current, async blob => {
        try {
          return await readBlobFile({ fetch: fetchRef.current, creds, config: COS_VAULT_CONFIG, blobName: blob })
        } catch (error) {
          if (isDenied(error)) throw error
          return bytesRef.current(`blobs/${blob}.bin`)
        }
      })
      const merged = mergeWorking(emptyWorking(remoteManifest), edits)
      if (notice && alive.current) setSyncNotice(notice)
      fileRef.current = remote.file
      baseEtagRef.current = remote.etag
      return merged
    } catch (error) {
      if (error instanceof CosNotFoundError) {
        const remoteManifest = await decryptJson<VaultManifest>(dekRef.current, fileRef.current.manifest)
        baseEtagRef.current = null
        return mergeWorking(emptyWorking(remoteManifest), onlyEdits(local))
      }
      throw error
    }
  }

  async function rebase(local: WorkingVault, gate: string): Promise<WorkingVault> {
    const creds = await ensureTicket(gate)
    return rebaseFromCos(local, creds)
  }

  async function push(start: WorkingVault, gate: string): Promise<WorkingVault> {
    const creds = await ensureTicket(gate)
    let local = start
    if (baseEtagRef.current === null) {
      local = await rebaseFromCos(local, creds)
      adopt(local)
    }
    let retried = false
    for (;;) {
      const vaultFile = await sealVaultFile(dekRef.current, local, fileRef.current)
      try {
        const { etag } = await putVaultUpdate({
          fetch: fetchRef.current,
          creds,
          config: COS_VAULT_CONFIG,
          vaultFile,
          etag: baseEtagRef.current,
          blobs: referencedBlobs(local),
        })
        if (creds.pushPublicKey && local.manifest.connection?.push) {
          void wakeRecipients(fetchRef.current, STS_ISSUER_URL, gate, dekRef.current,
            fileRef.current.manifest, local.manifest, localCalendarToday(new Date())).catch(() => {})
        }
        fileRef.current = vaultFile
        cacheVault(vaultFile)
        for (const [name, bytes] of Object.entries(local.dirtyBlobs)) cacheBlob(name, bytes)
        baseEtagRef.current = etag
        markSynced()
        if (webMigratedRef.current) {
          webMigratedRef.current = false
          try {
            await storeRef.current?.clearPending()
            await storeRef.current?.clearSynced()
          } catch {
            // Absorbing the same web.json again later is harmless.
          }
        }
        uploaded.current = referencedBlobs(local, { ...uploaded.current, ...local.dirtyBlobs })
        return emptyWorking(local.manifest)
      } catch (error) {
        if (!(error instanceof CosConflictError)) throw error
        if (retried) throw new VaultSyncError(SYNC_PENDING)
        retried = true
        local = await rebaseFromCos(local, creds)
        adopt(local)
        await persist(local)
      }
    }
  }

  async function pullFromCos(options: { silent: boolean; force?: boolean }): Promise<void> {
    if (phaseRef.current !== 'ready') return
    const gate = gateRef.current
    if (!gate) return
    if (options.silent) {
      if (syncingRef.current || pullingRef.current || unsyncedRef.current) return
      if (!options.force && Date.now() - lastPullAtRef.current < 2000) return
    }
    const epoch = mutationEpochRef.current
    const gen = generation.current
    const request = ++pullId.current
    const current = () => alive.current && generation.current === gen && request === pullId.current &&
      gate === gateRef.current && epoch === mutationEpochRef.current &&
      !(options.silent && (syncingRef.current || unsyncedRef.current))
    pullingRef.current = true
    try {
      const creds = await ensureTicket(gate)
      const remote = await readVaultFile({
        fetch: fetchRef.current,
        creds,
        config: COS_VAULT_CONFIG,
      })
      if (!current()) return
      if (remote.etag && remote.etag === baseEtagRef.current && !unsyncedRef.current) {
        markSynced()
        return
      }
      const remoteManifest = await decryptJson<VaultManifest>(dekRef.current, remote.file.manifest)
      if (!current()) return
      const merged = mergeWorking(emptyWorking(remoteManifest), onlyEdits(workingRef.current))
      fileRef.current = remote.file
      baseEtagRef.current = remote.etag
      uploaded.current = referencedBlobs(merged, uploaded.current)
      cacheVault(remote.file)
      adopt(merged)
      markSynced()
    } catch (error) {
      if (current()) reportSyncFailure(error)
    } finally {
      if (request === pullId.current) pullingRef.current = false
    }
  }

  async function syncPending(): Promise<void> {
    const saved = gateRef.current
    if (!saved) {
      markUnsynced(true)
      return
    }
    try {
      adopt(await push(workingRef.current, saved))
      markUnsynced(false)
      if (alive.current) setTokenError(null)
      try {
        await storeRef.current?.clearVaultPending()
      } catch {
        // A stale pending seal only replays edits the vault already has.
      }
    } catch (error) {
      markUnsynced(true)
      reportSyncFailure(error)
    }
  }

  async function readCosBlob(name: string): Promise<Uint8Array | null> {
    const gate = gateRef.current
    if (!gate) return null
    try {
      const creds = await ensureTicket(gate)
      return await readBlobFile({
        fetch: fetchRef.current,
        creds,
        config: COS_VAULT_CONFIG,
        blobName: name,
      })
    } catch (error) {
      if (error instanceof VaultSyncError) throw error
      if (error instanceof CosNotFoundError) return null
      return null
    }
  }

  async function hydrateList(current: WorkingVault, source: string): Promise<WorkingVault> {
    const entry = current.manifest.lists.find((item) => item.source === source)
    if (!entry || current.dirtyBlobs[entry.blob]) return current
    const cached = uploaded.current[entry.blob]
    if (cached) return { ...current, dirtyBlobs: { ...current.dirtyBlobs, [entry.blob]: cached } }
    let bytes: Uint8Array | null = null
    try {
      bytes = await bytesRef.current(`blobs/${entry.blob}.bin`)
    } catch {
      bytes = null
    }
    if (bytes === null) {
      try {
        bytes = await readCosBlob(entry.blob)
      } catch (error) {
        if (error instanceof VaultSyncError) throw error
        throw new WorkingBlobError()
      }
    }
    if (bytes === null) throw new WorkingBlobError()
    return { ...current, dirtyBlobs: { ...current.dirtyBlobs, [entry.blob]: bytes } }
  }

  function mutate(apply: Apply): Promise<MutateResult> {
    if (phaseRef.current !== 'ready' || gateRef.current === null || syncingRef.current) {
      return Promise.resolve({ ok: false, reason: 'locked' })
    }
    return exclusive(async (): Promise<MutateResult> => {
      let next: WorkingVault
      try {
        next = await apply(workingRef.current)
      } catch (error) {
        if (error instanceof WorkingValidationError) return { ok: false, reason: error.reason }
        if (error instanceof WorkingBlobError || error instanceof VaultSyncError) {
          if (alive.current && isDenied(error)) setTokenError(GATE_DENIED)
          return { ok: false, reason: 'blob' }
        }
        throw error
      }
      if (next === workingRef.current) return { ok: true }
      mutationEpochRef.current += 1
      await persist(next)
      adopt(next)
      await syncPending()
      return { ok: true }
    })
  }

  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])

  useEffect(() => {
    const id = ++generation.current
    uploaded.current = {}
    void (async () => {
      const current = store
      const explicitGate = initialGate?.trim() || null
      let savedGate: string | null = explicitGate
      if (!savedGate && current) {
        try {
          savedGate = await current.loadToken(dek)
        } catch {
          savedGate = null
        }
      }
      if (generation.current !== id) return

      let latestFile = file
      let latestManifest = manifest
      let baseEtag: string | null = null
      let loadedAt: number | null = null
      let loadError: unknown
      if (savedGate) {
        try {
          const creds = await ensureTicket(savedGate)
          const remote = await readVaultFile({
            fetch: fetchRef.current,
            creds,
            config: COS_VAULT_CONFIG,
          })
          latestManifest = await decryptJson<VaultManifest>(dek, remote.file.manifest)
          latestFile = remote.file
          baseEtag = remote.etag
          loadedAt = Date.now()
        } catch (error) {
          loadError = error
        }
      }
      if (generation.current !== id) return

      if (loadedAt !== null) cacheVault(latestFile)
      else {
        // The shell's encrypted snapshot can predate the last successful sync.
        const bytes = await offlineBytes()
        if (bytes) {
          try {
            const previous = JSON.parse(new TextDecoder().decode(bytes)) as VaultFile
            if (previous.wrappedKey === file.wrappedKey) {
              latestManifest = await decryptJson<VaultManifest>(dek, previous.manifest)
              latestFile = previous
            }
          } catch { /* fall back to the already unlocked static manifest */ }
        } else cacheVault(file)
        if (generation.current !== id) return
      }
      let pending: WorkingVault | null = null
      let sealed: string | null = null
      if (current) {
        try {
          sealed = await current.loadVaultPending()
        } catch {
          sealed = null
        }
      }
      if (generation.current !== id) return
      if (sealed !== null) {
        try {
          pending = await openWorking(dek, sealed)
        } catch {
          await current?.clearVaultPending()
        }
      }
      if (generation.current !== id) return

      let next = emptyWorking(latestManifest)
      if (pending) {
        const edits = onlyEdits(pending)
        // A static backup may predate a photo that a pending reply or pair refers to.
        // Restore it as read-only context, never as an upload. A later authoritative
        // read can still remove the photo and its links if the partner deleted it.
        if (loadedAt === null) {
          // Keep the replay history offline. Only marked events will be sent on rebase.
          edits.manifest.frameLog = pending.manifest.frameLog
          const links = new Set(edits.manifest.photoReplies?.map(r => r.photoSource))
          for (const pair of edits.manifest.dailyPairs ?? []) {
            if (pair.girl) links.add(pair.girl.photoSource)
            if (pair.boy) links.add(pair.boy.photoSource)
          }
          for (const photo of next.manifest.photos) links.delete(photo.source)
          for (const photo of pending.manifest.photos) {
            if (links.has(photo.source) && pending.updatedAt[photo.source] === undefined) {
              next.manifest.photos.push(photo)
            }
          }
        }
        next = mergeWorking(next, edits)
      }
      let migrated = false
      if (savedGate) {
        try {
          let remoteText: string | null = null
          try {
            const bytes = await bytesRef.current('web.json')
            if (bytes) remoteText = new TextDecoder().decode(bytes)
          } catch {
            remoteText = null
          }
          let webDoc: WebDoc | null = null
          if (remoteText !== null) webDoc = await openWebFile(dek, remoteText)
          if (current) {
            const old = await loadPendingDoc(current, (text) => openWebFile(dek, text))
            if (old) webDoc = webDoc ? mergeWebDocs(webDoc, old) : old
          }
          if (webDoc !== null) {
            next = await absorbWebDoc(next, webDoc, dek, clockRef.current, async (name) => {
              try {
                return await readCosBlob(name)
              } catch {
                return null
              }
            })
            migrated = true
            webMigratedRef.current = true
          }
        } catch {
          migrated = false
        }
      }
      if (generation.current !== id) return

      fileRef.current = latestFile
      // Rebase encrypted drafts against the latest cloud version on reopen.
      baseEtagRef.current = pending?.planEdits?.length || pending?.editBases ? null : baseEtag
      gateRef.current = savedGate
      workingRef.current = next
      phaseRef.current = 'ready'
      setWorking(next)
      setToken(savedGate)
      lastPullAtRef.current = loadedAt ?? 0
      setLastSyncedAt(loadedAt)
      setSyncUnavailable(Boolean(savedGate && !loadedAt && !isDenied(loadError)))
      setTokenError(isDenied(loadError) ? GATE_DENIED : null)
      setPhase('ready')
      if (pending !== null || migrated) markUnsynced(true)
      if (migrated) await persist(next)
      if ((pending !== null || migrated) && savedGate !== null) await exclusive(syncPending)
    })()
    return () => {
      generation.current += 1
    }
  }, [dek, file, manifest, store, initialGate])

  useEffect(() => {
    if (phase !== 'ready' || token === null) return

    const syncOnResume = (force = false) => {
      if (phaseRef.current !== 'ready' || gateRef.current === null) return
      if (unsyncedRef.current) {
        if (!syncingRef.current) void exclusive(syncPending)
        return
      }
      void pullFromCos({ silent: true, force })
    }

    // Poll faster while the couple is interacting. A hidden tab needs no timer.
    let activeAt = Date.now()
    let timer: number | undefined
    const schedule = () => {
      window.clearTimeout(timer)
      const hidden = document.visibilityState === 'hidden'
      if ((hidden && !notificationsEnabled()) || !navigator.onLine) return
      const delay = hidden ? 60_000 : Date.now() - activeAt < 90_000 ? 8_000 : 30_000
      timer = window.setTimeout(() => {
        if (navigator.onLine) {
          if (document.visibilityState !== 'hidden') syncOnResume()
          else if (notificationsEnabled()) void pullFromCos({ silent: true })
        }
        schedule()
      }, delay)
    }
    const onInteraction = () => {
      const idle = Date.now() - activeAt >= 90_000
      activeAt = Date.now()
      if (idle) {
        syncOnResume()
        schedule()
      }
    }
    const resume = () => {
      activeAt = Date.now()
      if (document.visibilityState !== 'hidden' && navigator.onLine) syncOnResume()
      schedule()
    }
    const onOnline = () => {
      activeAt = Date.now()
      if (document.visibilityState !== 'hidden') syncOnResume(true)
      schedule()
    }
    const onOffline = () => {
      window.clearTimeout(timer)
      setSyncUnavailable(true)
    }

    document.addEventListener('visibilitychange', resume)
    document.addEventListener('pointerdown', onInteraction)
    document.addEventListener('keydown', onInteraction)
    window.addEventListener('focus', resume)
    window.addEventListener('pageshow', resume)
    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOffline)
    schedule()

    return () => {
      document.removeEventListener('visibilitychange', resume)
      document.removeEventListener('pointerdown', onInteraction)
      document.removeEventListener('keydown', onInteraction)
      window.removeEventListener('focus', resume)
      window.removeEventListener('pageshow', resume)
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOffline)
      window.clearTimeout(timer)
    }
  }, [phase, token])

  const canEdit = phase === 'ready' && token !== null && !syncing

  const readBlob = useCallback(async (name: string): Promise<Uint8Array<ArrayBuffer>> => {
    const local = workingRef.current.dirtyBlobs[name] ?? uploaded.current[name]
    if (local) return decryptBytes(dekRef.current, local)
    let bytes: Uint8Array | null = null
    let failure: unknown = null
    try {
      bytes = await bytesRef.current(`blobs/${name}.bin`)
    } catch (error) {
      failure = error
    }
    if (bytes === null) {
      try {
        bytes = await readCosBlob(name)
      } catch (error) {
        failure = error
      }
    }
    if (bytes === null) bytes = await offlineBytes(name)
    if (bytes === null) throw failure ?? new Error(`missing blob ${name}`)
    const result = await decryptBytes(dekRef.current, bytes)
    cacheBlob(name, bytes)
    return result
  }, [])

  return {
    working,
    table,
    manifest: working.manifest,
    loading: phase === 'loading',
    syncing,
    unsynced,
    syncNotice,
    dismissSyncNotice: () => setSyncNotice(''),
    lastSyncedAt,
    syncUnavailable,
    tokenError,
    tokenSaved: token !== null,
    pushPublicKey,
    canEdit,
    readBlob,
    saveToken: async (value: string) => {
      const current = storeRef.current
      const next = value.trim()
      if (next === '' || phaseRef.current === 'loading') return
      if (current) await current.saveToken(next, dek)
      gateRef.current = next
      ticketRef.current = null
      setToken(next)
      setTokenError(null)
      await exclusive(async () => {
        if (unsyncedRef.current) {
          await syncPending()
          return
        }
        try {
          adopt(await rebase(workingRef.current, next))
          if (baseEtagRef.current !== null) markSynced()
        } catch (error) {
          reportSyncFailure(error)
        }
      })
    },
    forgetToken: async () => {
      const current = storeRef.current
      gateRef.current = null
      ticketRef.current = null
      setToken(null)
      setTokenError(null)
      setLastSyncedAt(null)
      setSyncUnavailable(false)
      if (current) await current.forgetToken()
    },
    retrySync: () => {
      if (phaseRef.current !== 'ready' || gateRef.current === null || syncingRef.current) return Promise.resolve()
      if (unsyncedRef.current) return exclusive(syncPending)
      return exclusive(() => pullFromCos({ silent: false, force: true }))
    },
    pollFrames: () => pullFromCos({ silent: true, force: true }),
    postFrame: (role: PartnerRole, move: FrameMove) =>
      mutate(async w => postFrame(w, role, move, clockRef.current)),
    changeConnection: (role: PartnerRole, change: ConnectionChange) =>
      mutate(async w => changeConnection(w, role, change, clockRef.current)),
    saveNote: (input: {
      author?: PartnerRole
      source?: string
      original?: NoteEntry
      title: string
      date: string
      body: string
      unlockAt?: string
      audio?: NoteAudioInput | null
      keepAudio?: boolean
    }) => mutate(async w => {
      const next = await saveWorkingNote(w, input, clockRef.current, dekRef.current)
      if (input.original && input.source && next.manifest.notes.at(-1)?.source !== input.source) setSyncNotice(COPY_NOTICE)
      return next
    }),
    saveQnaAnswer: (input: { id: string; question: string; date: string; role: PartnerRole; text: string }) =>
      mutate(async (w) => saveWorkingQnaAnswer(w, { ...input, notify: true }, clockRef.current.now())),
    deleteNote: (source: string) => mutate(async (w) => deleteWorkingNote(w, source, clockRef.current.now())),
    saveList: (input: { source?: string; title: string; items: ListItem[]; planIndex?: number }) =>
      mutate((w) => saveWorkingList(w, input, clockRef.current, dekRef.current)),
    setPartnerMood: (role: PartnerRole, input: { text: string; emoji?: string }) =>
      mutate(async (w) => setWorkingPartnerMood(w, role, { ...input, notify: true }, clockRef.current.now())),
    deleteList: (source: string) => mutate(async (w) => deleteWorkingList(w, source, clockRef.current.now())),
    toggleListItem: (source: string, index: number, done: boolean, completedOn?: string) =>
      mutate(async (w) =>
        toggleWorkingListItem(await hydrateList(w, source), source, index, done, clockRef.current.now(), dekRef.current, completedOn),
      ),
    savePairHalf: (input: SavePairInput) =>
      mutate(w => saveWorkingHalf(w, input, clockRef.current, dekRef.current)),
    updateHome: (change: HomeChange) =>
      mutate(async w => updateWorkingHome(w, change, clockRef.current.now())),
    sendPhotoReply: (source: string, role: PartnerRole, text: string) =>
      mutate(async w => sendReply(w, source, role, text, clockRef.current)),
    deletePhotoReply: (id: string, role: PartnerRole) =>
      mutate(async w => withdrawReply(w, id, role, clockRef.current.now())),
    addPhoto: (input: AddPhotoInput) => mutate((w) => addWorkingPhoto(w, input, clockRef.current, dekRef.current)),
    addPhotos: (inputs: AddPhotoInput[]) => mutate((w) => addWorkingPhotos(w, inputs, clockRef.current, dekRef.current)),
    updatePhoto: (input: UpdatePhotoInput) =>
      mutate(async (w) => updateWorkingPhoto(w, input, clockRef.current.now())),
    deletePhoto: (source: string) => mutate(async (w) => deleteWorkingPhoto(w, source, clockRef.current.now())),
  }
}
