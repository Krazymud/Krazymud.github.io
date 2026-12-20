import { createContext, useContext, useEffect, useMemo, useRef, type ReactNode } from 'react'
import type { FetchBytes, VaultSession } from '../vault/repo'
import type { CoupleMoods, DailyPair, ListEntry, NoteEntry, PhotoEntry, PhotoReply, QnaEntry, SharedHome, VaultFile } from '../vault/types'
import { EMPTY_HOME } from '../vault/sharedHome'
import type { FrameEvent } from '../vault/frameLog'
import type { WhaleEvent } from '../vault/whaleLog'
import { useVaultMutate, type MutateResult } from '../vault/useVaultMutate'
import { GATE_DENIED } from '../vault/vaultErrors'
import { localCalendarToday, type WebClock } from '../vault/web'
import { defaultWebStore, type WebStore } from '../vault/webStore'
import { classifyPhotosIntoRolls, type FilmRoll } from './rolls'

type Mutate = ReturnType<typeof useVaultMutate>
const NO_QNA: QnaEntry[] = []
const NO_PAIRS: DailyPair[] = []
const NO_FRAME_LOG: FrameEvent[] = []
const NO_WHALE_LOG: WhaleEvent[] = []

export type DarkroomVault = {
  pushPublicKey?: string
  connection?: import('../vault/connection').ConnectionData
  changeConnection: Mutate['changeConnection']
  rolls: FilmRoll[]
  photos: PhotoEntry[]
  notes: NoteEntry[]
  lists: ListEntry[]
  moods?: CoupleMoods
  qna: QnaEntry[]
  dailyPairs: DailyPair[]
  photoReplies: PhotoReply[]
  sharedHome: SharedHome
  frameLog: FrameEvent[]
  postFrame: Mutate['postFrame']
  pollFrames: Mutate['pollFrames']
  whaleLog: WhaleEvent[]
  playWhale: Mutate['playWhale']
  updateHome: Mutate['updateHome']
  savePairHalf: Mutate['savePairHalf']
  sendPhotoReply: Mutate['sendPhotoReply']
  deletePhotoReply: Mutate['deletePhotoReply']
  loading: boolean
  readBlob: Mutate['readBlob']
  saveNote: Mutate['saveNote']
  saveQnaAnswer: Mutate['saveQnaAnswer']
  saveList: Mutate['saveList']
  deleteNote: Mutate['deleteNote']
  deleteList: Mutate['deleteList']
  toggleListItem: Mutate['toggleListItem']
  setPartnerMood: Mutate['setPartnerMood']
  addPhoto: Mutate['addPhoto']
  addPhotos: Mutate['addPhotos']
  updatePhoto: Mutate['updatePhoto']
  deletePhoto: Mutate['deletePhoto']
  tokenSaved: boolean
  saveToken: (gate: string) => Promise<void>
  forgetToken: () => Promise<void>
  unsynced: boolean
  canEdit: boolean
  tokenError: string | null
  syncing: boolean
  lastSyncedAt: number | null
  syncUnavailable: boolean
  retrySync: () => Promise<void>
  lock: () => void
}

export type { MutateResult }

const VaultBridgeContext = createContext<DarkroomVault | null>(null)

interface VaultBridgeProps {
  session: VaultSession
  file: VaultFile
  fetchBytes: FetchBytes
  onLock: () => void
  onGateDenied?: () => void
  webStore?: WebStore | null
  webFetch?: typeof fetch
  clock?: WebClock
  initialGate?: string | null
  children: ReactNode
}

export function VaultBridge({ session, file, fetchBytes, onLock, onGateDenied, webStore, webFetch, clock, initialGate, children }: VaultBridgeProps) {
  const onGateDeniedRef = useRef(onGateDenied)
  onGateDeniedRef.current = onGateDenied
  const store = useMemo(() => (webStore === undefined ? defaultWebStore() : webStore), [webStore])
  const resolvedClock = useMemo<WebClock>(
    () =>
      clock ?? {
        now: () => Date.now(),
        uuid: () => crypto.randomUUID(),
        today: () => localCalendarToday(new Date()),
      },
    [clock],
  )
  const vault = useVaultMutate({
    dek: session.dek,
    file,
    manifest: session.manifest,
    fetchBytes,
    store,
    apiFetch: webFetch ?? globalThis.fetch,
    clock: resolvedClock,
    initialGate,
  })
  const { manifest } = vault

  useEffect(() => {
    if (vault.tokenError === GATE_DENIED && onGateDeniedRef.current) {
      onGateDeniedRef.current()
    }
  }, [vault.tokenError])

  const rolls = useMemo(() => classifyPhotosIntoRolls(manifest.photos), [manifest.photos])
  const photoReplies = useMemo(() => (manifest.photoReplies ?? []).filter(reply => !reply.deleted), [manifest.photoReplies])

  const value: DarkroomVault = {
    connection: manifest.connection,
    pushPublicKey: vault.pushPublicKey,
    changeConnection: vault.changeConnection,
    rolls,
    photos: manifest.photos,
    notes: manifest.notes,
    lists: manifest.lists,
    moods: manifest.moods,
    qna: manifest.qna ?? NO_QNA,
    dailyPairs: manifest.dailyPairs ?? NO_PAIRS,
    photoReplies,
    sharedHome: manifest.sharedHome ?? EMPTY_HOME,
    frameLog: manifest.frameLog ?? NO_FRAME_LOG,
    postFrame: vault.postFrame,
    pollFrames: vault.pollFrames,
    whaleLog: manifest.whaleLog ?? NO_WHALE_LOG,
    playWhale: vault.playWhale,
    updateHome: vault.updateHome,
    savePairHalf: vault.savePairHalf,
    sendPhotoReply: vault.sendPhotoReply,
    deletePhotoReply: vault.deletePhotoReply,
    loading: vault.loading,
    readBlob: vault.readBlob,
    saveNote: vault.saveNote,
    saveQnaAnswer: vault.saveQnaAnswer,
    saveList: vault.saveList,
    deleteNote: vault.deleteNote,
    deleteList: vault.deleteList,
    toggleListItem: vault.toggleListItem,
    setPartnerMood: vault.setPartnerMood,
    addPhoto: vault.addPhoto,
    addPhotos: vault.addPhotos,
    updatePhoto: vault.updatePhoto,
    deletePhoto: vault.deletePhoto,
    tokenSaved: vault.tokenSaved,
    saveToken: vault.saveToken,
    forgetToken: vault.forgetToken,
    unsynced: vault.unsynced,
    canEdit: vault.canEdit,
    tokenError: vault.tokenError,
    syncing: vault.syncing,
    lastSyncedAt: vault.lastSyncedAt,
    syncUnavailable: vault.syncUnavailable,
    retrySync: vault.retrySync,
    lock: onLock,
  }
  return <VaultBridgeContext.Provider value={value}>{children}</VaultBridgeContext.Provider>
}

export function useDarkroomVault(): DarkroomVault {
  const value = useContext(VaultBridgeContext)
  if (!value) throw new Error('useDarkroomVault must be used inside VaultBridge')
  return value
}

export function DeskCounts() {
  const { rolls, notes } = useDarkroomVault()
  return (
    <p data-testid="desk-counts" className="dr-muted pointer-events-none absolute left-4 top-4 z-10 text-xs">
      <span data-testid="roll-count">{rolls.length}</span> 卷胶片 · <span data-testid="note-count">{notes.length}</span> 则笔记
    </p>
  )
}
