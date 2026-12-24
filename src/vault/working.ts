import { mergeConnection } from './connection.ts'
import {
  decryptBytes,
  decryptJson,
  encryptBytes,
  encryptJson,
  fromBase64,
  toBase64,
  type VaultKey,
} from './crypto.ts'
import { isRealDate, type WebDoc } from './web.ts'
import { mergePhotoActivity } from './photoActivity.ts'
import { validFrameEvent, mergeFrameLog, type FrameMove } from './frameLog.ts'
import { mergeArchivedLogs } from './archivedLogs.ts'
import { EMPTY_HOME, homePatch, markHomeEdits, mergeHome } from './sharedHome.ts'
import type {
  CoupleMoods,
  DailyPair,
  HomeChange,
  ListContent,
  ListEntry,
  ListItem,
  NoteEntry,
  PartnerMood,
  PartnerRole,
  PhotoEntry,
  PhotoReply,
  QnaAnswer,
  QnaEntry,
  VaultFile,
  VaultManifest,
  WishPlan,
} from './types.ts'

export type Tombstone = { source: string; updatedAt: number }

export interface WorkingVault {
  manifest: VaultManifest
  updatedAt: Record<string, number>
  tombstones: { notes: Tombstone[]; lists: Tombstone[]; photos: Tombstone[] }
  dirtyBlobs: Record<string, Uint8Array>
  // Initial letter/list revisions are private to the encrypted local queue.
  editBases?: Record<string, string>
  // Only in the encrypted pending document. Reapply independent plan edits to a
  // newer version of the same list instead of replacing the partner's changes.
  planEdits?: PlanEdit[]
}

interface PlanEdit {
  source: string
  index: number
  text: string
  plan?: WishPlan
  baseHash: string
}

export class WorkingValidationError extends Error {
  reason: 'title' | 'date'

  constructor(reason: 'title' | 'date') {
    super(reason === 'title' ? '标题不能为空' : '日期无效')
    this.name = 'WorkingValidationError'
    this.reason = reason
  }
}

export class WorkingBlobError extends Error {
  constructor() {
    super('清单内容不可用')
    this.name = 'WorkingBlobError'
  }
}

const encoder = new TextEncoder()

export function webNoteSource(uuid: string): string {
  return `web/notes/${uuid}`
}

export function webListSource(uuid: string): string {
  return `web/lists/${uuid}`
}

export function webPhotoSource(uuid: string): string {
  return `web/photos/${uuid}`
}

export function emptyWorking(manifest: VaultManifest): WorkingVault {
  return {
    manifest: structuredClone(manifest),
    updatedAt: {},
    tombstones: { notes: [], lists: [], photos: [] },
    dirtyBlobs: {},
  }
}

function randomBlobName(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('')
}

async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new Uint8Array(bytes))
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

// Same order as scripts/lib/vaultBuild.ts; PhotoGrid groups consecutive photos by month.
function byDateDesc(a: { date: string; source: string }, b: { date: string; source: string }): number {
  if (a.date === b.date) return a.source.localeCompare(b.source)
  return a.date < b.date ? 1 : -1
}

function sortPhotos(photos: PhotoEntry[]): PhotoEntry[] {
  return [...photos].sort(byDateDesc)
}

function removeTombstone(tombs: Tombstone[], source: string): Tombstone[] {
  return tombs.filter((item) => item.source !== source)
}

function addTombstone(tombs: Tombstone[], source: string, updatedAt: number): Tombstone[] {
  return [...removeTombstone(tombs, source), { source, updatedAt }]
}

function rememberEdit(working: WorkingVault, source: string, entry?: { blob: string }) {
  if (entry && working.updatedAt[source] === undefined) {
    return { editBases: { ...working.editBases, [source]: entry.blob } }
  }
  return working.editBases ? { editBases: working.editBases } : {}
}

type Side = 'base' | 'incoming'

function mergeBySource<T extends { source: string }>(
  baseRecords: T[],
  incomingRecords: T[],
  baseTombs: Tombstone[],
  incomingTombs: Tombstone[],
  baseTimes: Record<string, number>,
  incomingTimes: Record<string, number>,
): { records: T[]; tombstones: Tombstone[]; times: Record<string, number>; winners: Map<string, Side> } {
  const records = new Map(baseRecords.map((item) => [item.source, structuredClone(item)]))
  const tombs = new Map(baseTombs.map((item) => [item.source, { ...item }]))
  const times: Record<string, number> = { ...baseTimes }
  const winners = new Map<string, Side>()

  for (const source of new Set(records.keys())) winners.set(source, 'base')

  for (const tomb of incomingTombs) {
    const previousTomb = tombs.get(tomb.source)
    if (previousTomb && tomb.updatedAt <= previousTomb.updatedAt) continue
    const record = records.get(tomb.source)
    const recordAt = times[tomb.source] ?? 0
    if (record && tomb.updatedAt <= recordAt) continue
    records.delete(tomb.source)
    tombs.set(tomb.source, { ...tomb })
    times[tomb.source] = Math.max(times[tomb.source] ?? 0, tomb.updatedAt)
    winners.delete(tomb.source)
  }

  for (const record of incomingRecords) {
    const incomingAt = incomingTimes[record.source] ?? 0
    const previous = records.get(record.source)
    const previousAt = times[record.source] ?? 0
    if (previous && incomingAt <= previousAt) continue
    const tomb = tombs.get(record.source)
    if (tomb && incomingAt <= tomb.updatedAt) continue
    tombs.delete(record.source)
    records.set(record.source, structuredClone(record))
    times[record.source] = Math.max(previousAt, incomingAt)
    winners.set(record.source, 'incoming')
  }

  for (const [source, at] of Object.entries(incomingTimes)) {
    if (times[source] === undefined) times[source] = at
    else times[source] = Math.max(times[source], at)
  }

  return { records: [...records.values()], tombstones: [...tombs.values()], times, winners }
}

function collectDirtyBlobs(
  entries: { source: string; blobs: string[] }[],
  winners: Map<string, Side>,
  base: WorkingVault,
  incoming: WorkingVault,
): Record<string, Uint8Array> {
  const out: Record<string, Uint8Array> = {}
  for (const { source, blobs } of entries) {
    const side = winners.get(source)
    if (!side) continue
    const store = side === 'base' ? base.dirtyBlobs : incoming.dirtyBlobs
    for (const name of blobs) {
      const bytes = store[name]
      if (bytes) out[name] = bytes
    }
  }
  return out
}

function mergeMoodSide(baseMood?: PartnerMood, incomingMood?: PartnerMood): PartnerMood | undefined {
  if (!baseMood) return incomingMood ? { ...incomingMood } : undefined
  if (!incomingMood) return { ...baseMood }
  return incomingMood.updatedAt > baseMood.updatedAt ? { ...incomingMood } : { ...baseMood }
}

function mergeMoods(base?: CoupleMoods, incoming?: CoupleMoods): CoupleMoods | undefined {
  const girl = mergeMoodSide(base?.girl, incoming?.girl)
  const boy = mergeMoodSide(base?.boy, incoming?.boy)
  if (!girl && !boy) return undefined
  return { ...(girl ? { girl } : {}), ...(boy ? { boy } : {}) }
}

function mergeQnaAnswer(a?: QnaAnswer, b?: QnaAnswer): QnaAnswer | undefined {
  if (!a) return b ? { ...b } : undefined
  if (!b) return { ...a }
  return b.updatedAt > a.updatedAt ? { ...b } : { ...a }
}

function mergeQna(base?: QnaEntry[], incoming?: QnaEntry[]): QnaEntry[] | undefined {
  if ((!base || base.length === 0) && (!incoming || incoming.length === 0)) return undefined
  const map = new Map<string, QnaEntry>()
  for (const e of base ?? []) {
    map.set(e.id, { ...e, ...(e.girl ? { girl: { ...e.girl } } : {}), ...(e.boy ? { boy: { ...e.boy } } : {}) })
  }
  for (const e of incoming ?? []) {
    const prev = map.get(e.id)
    if (!prev) {
      map.set(e.id, { ...e, ...(e.girl ? { girl: { ...e.girl } } : {}), ...(e.boy ? { boy: { ...e.boy } } : {}) })
      continue
    }
    const girl = mergeQnaAnswer(prev.girl, e.girl)
    const boy = mergeQnaAnswer(prev.boy, e.boy)
    map.set(e.id, {
      id: e.id,
      question: e.question || prev.question,
      date: e.date >= prev.date ? e.date : prev.date,
      ...(girl ? { girl } : {}),
      ...(boy ? { boy } : {}),
    })
  }
  return [...map.values()].sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id))
}

export function mergeWorking(base: WorkingVault, incoming: WorkingVault): WorkingVault {
  const notes = mergeBySource(
    base.manifest.notes,
    incoming.manifest.notes,
    base.tombstones.notes,
    incoming.tombstones.notes,
    base.updatedAt,
    incoming.updatedAt,
  )
  const lists = mergeBySource(
    base.manifest.lists,
    incoming.manifest.lists,
    base.tombstones.lists,
    incoming.tombstones.lists,
    base.updatedAt,
    incoming.updatedAt,
  )
  const photos = mergeBySource(
    base.manifest.photos,
    incoming.manifest.photos,
    base.tombstones.photos,
    incoming.tombstones.photos,
    base.updatedAt,
    incoming.updatedAt,
  )

  const updatedAt = { ...base.updatedAt, ...incoming.updatedAt }
  for (const [source, at] of Object.entries(notes.times)) updatedAt[source] = at
  for (const [source, at] of Object.entries(lists.times)) updatedAt[source] = at
  for (const [source, at] of Object.entries(photos.times)) updatedAt[source] = at

  const noteBlobRefs = notes.records.map((n) => ({
    source: n.source,
    blobs: n.audioBlob ? [n.blob, n.audioBlob] : [n.blob],
  }))
  const listBlobRefs = lists.records.map((l) => ({ source: l.source, blobs: [l.blob] }))
  const photoBlobRefs = photos.records.map((p) => ({ source: p.source, blobs: [p.thumb, p.full] }))

  const dirtyBlobs = {
    ...collectDirtyBlobs(noteBlobRefs, notes.winners, base, incoming),
    ...collectDirtyBlobs(listBlobRefs, lists.winners, base, incoming),
    ...collectDirtyBlobs(photoBlobRefs, photos.winners, base, incoming),
  }

  const mergedMoods = mergeMoods(base.manifest.moods, incoming.manifest.moods)
  const mergedQna = mergeQna(base.manifest.qna, incoming.manifest.qna)
  const sharedHome = mergeHome(base.manifest.sharedHome, incoming.manifest.sharedHome)
  const frameLog = mergeFrameLog(base.manifest.frameLog, incoming.manifest.frameLog)

  return {
    manifest: {
      photos: sortPhotos(photos.records),
      notes: notes.records,
      lists: lists.records,
      ...(mergedMoods ? { moods: mergedMoods } : {}),
      ...(mergedQna ? { qna: mergedQna } : {}),
      ...(sharedHome ? { sharedHome } : {}),
      ...(frameLog.length ? { frameLog } : {}),
      ...mergeArchivedLogs(base.manifest, incoming.manifest),
      ...mergeConnection(base.manifest.connection, incoming.manifest.connection),
      ...mergePhotoActivity(photos.records, base.manifest, incoming.manifest),
    },
    updatedAt,
    tombstones: {
      notes: notes.tombstones,
      lists: lists.tombstones,
      photos: photos.tombstones,
    },
    dirtyBlobs,
    ...(incoming.editBases ? { editBases: incoming.editBases } : {}),
    ...(incoming.planEdits?.length ? { planEdits: incoming.planEdits } : {}),
  }
}

export function postFrame(working: WorkingVault, role: PartnerRole, move: FrameMove,
  clock: { now(): number; uuid(): string }): WorkingVault {
  const { game, type, round, data } = move
  const event = { game, type, round, data, role, at: clock.now(), id: clock.uuid() }
  if (!validFrameEvent(event)) throw new WorkingValidationError('title')
  return {
    ...working,
    manifest: { ...working.manifest, frameLog: mergeFrameLog(working.manifest.frameLog, [event]) },
    updatedAt: { ...working.updatedAt, [`frame/${event.id}`]: event.at },
  }
}

export function updateHome(working: WorkingVault, change: HomeChange, now: number): WorkingVault {
  const home = working.manifest.sharedHome ?? EMPTY_HOME
  const patch = homePatch(home, change, now)
  if (!patch) throw new WorkingValidationError(change.type === 'care' ? 'date' : 'title')
  if (change.type === 'care' && home.care.some(item => item.date === change.date &&
    item.role === change.role && item.action === change.action)) return working
  return {
    ...working,
    manifest: { ...working.manifest, sharedHome: mergeHome(home, patch) },
    updatedAt: markHomeEdits(working.updatedAt, patch),
  }
}

export interface NoteAudioInput {
  bytes: Uint8Array
  mime: string
  duration: number
}

export async function saveNote(
  working: WorkingVault,
  input: {
    source?: string
    original?: NoteEntry
    title: string
    date: string
    author?: PartnerRole
    body: string
    unlockAt?: string
    audio?: NoteAudioInput | null
    keepAudio?: boolean
  },
  clock: { now(): number; uuid(): string },
  dek: VaultKey,
): Promise<WorkingVault> {
  const title = input.title.trim()
  if (title === '') throw new WorkingValidationError('title')
  if (!isRealDate(input.date)) throw new WorkingValidationError('date')
  const unlockAt = input.unlockAt?.trim() || ''
  if (unlockAt && !isRealDate(unlockAt)) throw new WorkingValidationError('date')

  const current = working.manifest.notes.find(item => item.source === input.source)
  const original = input.original?.source === input.source ? input.original : undefined
  // A background refresh can change the letter while the editor is open.
  const fork = !!original && original.blob !== current?.blob
  const source = !fork && input.source ? input.source : webNoteSource(clock.uuid())
  const existing = original ?? current
  const plain = encoder.encode(input.body)
  const hash = await sha256Hex(plain)
  const blob = randomBlobName()
  const sealed = await encryptBytes(dek, plain)

  const extraDirty: Record<string, Uint8Array> = { [blob]: sealed }
  let audioMeta: Pick<NoteEntry, 'audioBlob' | 'audioMime' | 'audioDuration'> = {}
  if (input.audio) {
    const audioBlob = randomBlobName()
    extraDirty[audioBlob] = await encryptBytes(dek, input.audio.bytes)
    audioMeta = {
      audioBlob,
      audioMime: input.audio.mime || 'audio/webm',
      audioDuration: Math.max(1, Math.round(input.audio.duration || 1)),
    }
  } else if (input.audio !== null && input.keepAudio !== false && existing?.audioBlob) {
    audioMeta = {
      audioBlob: existing.audioBlob,
      ...(existing.audioMime ? { audioMime: existing.audioMime } : {}),
      ...(typeof existing.audioDuration === 'number' ? { audioDuration: existing.audioDuration } : {}),
    }
  }

  const entry: NoteEntry = {
    ...(existing?.author ? { author: existing.author, createdAt: existing.createdAt } : {}),
    ...(!existing && input.author ? { author: input.author, createdAt: clock.now() } : {}),
    title: fork ? title + '（另一版）' : title,
    date: input.date,
    ...(unlockAt ? { unlockAt } : {}),
    ...audioMeta,
    blob,
    source,
    hash,
  }

  return {
    ...working,
    ...rememberEdit(working, source, fork ? undefined : existing),
    manifest: {
      ...working.manifest,
      notes: [...working.manifest.notes.filter((item) => item.source !== source), entry],
    },
    updatedAt: { ...working.updatedAt, [source]: clock.now() },
    tombstones: { ...working.tombstones, notes: removeTombstone(working.tombstones.notes, source) },
    dirtyBlobs: { ...working.dirtyBlobs, ...extraDirty },
  }
}

export function deleteNote(working: WorkingVault, source: string, now: number): WorkingVault {
  return {
    ...working,
    ...rememberEdit(working, source, working.manifest.notes.find(note => note.source === source)),
    manifest: {
      ...working.manifest,
      notes: working.manifest.notes.filter((item) => item.source !== source),
    },
    updatedAt: { ...working.updatedAt, [source]: now },
    tombstones: {
      ...working.tombstones,
      notes: addTombstone(working.tombstones.notes, source, now),
    },
    dirtyBlobs: { ...working.dirtyBlobs },
  }
}

function normalizeListItems(items: ListItem[]): ListItem[] {
  const out: ListItem[] = []
  for (const item of items) {
    const text = item.text.trim()
    if (text === '') continue
    const photoSource = item.photoSource?.trim() || ''
    const memoryNote = item.memoryNote?.trim() || ''
    const doneDate = item.doneDate?.trim() || ''
    const plan = item.plan
    if (plan && (!isRealDate(plan.date) || (plan.time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(plan.time)))) {
      throw new WorkingValidationError('date')
    }
    out.push({
      text,
      done: item.done,
      ...(photoSource ? { photoSource } : {}),
      ...(memoryNote ? { memoryNote } : {}),
      ...(doneDate ? { doneDate } : {}),
      ...(plan ? { plan: {
        date: plan.date,
        ...(plan.time ? { time: plan.time } : {}),
        ...(plan.place?.trim() ? { place: plan.place.trim().slice(0, 80) } : {}),
        ...(plan.note?.trim() ? { note: plan.note.trim().slice(0, 240) } : {}),
      } } : {}),
    })
  }
  return out
}

export async function saveList(
  working: WorkingVault,
  input: { source?: string; title: string; items: ListItem[]; planIndex?: number },
  clock: { now(): number; uuid(): string },
  dek: VaultKey,
): Promise<WorkingVault> {
  const title = input.title.trim()
  if (title === '') throw new WorkingValidationError('title')

  const source = input.source ?? webListSource(clock.uuid())
  const content: ListContent = { items: normalizeListItems(input.items) }
  const plain = encoder.encode(JSON.stringify(content))
  const hash = await sha256Hex(plain)
  const blob = randomBlobName()
  const sealed = await encryptBytes(dek, plain)
  const entry: ListEntry = { title, blob, source, hash }
  if (content.items.some(item => item.plan && !item.done)) entry.hasPlans = true
  const index = input.planIndex
  const planEdits = (working.planEdits ?? []).filter(edit => edit.source !== source || (index !== undefined && edit.index !== index))
  if (index !== undefined) {
    const original = working.manifest.lists.find(list => list.source === source)
    const previous = working.planEdits?.find(edit => edit.source === source)
    const item = content.items[index]
    if (!original || !item || item.done) throw new WorkingValidationError('title')
    if (previous || working.updatedAt[source] === undefined) {
      planEdits.push({ source, index, text: item.text, plan: item.plan, baseHash: previous?.baseHash ?? original.hash })
    }
  }

  return {
    ...rememberEdit(working, source, working.manifest.lists.find(list => list.source === source)),
    ...(planEdits.length ? { planEdits } : {}),
    manifest: {
      ...working.manifest,
      lists: [...working.manifest.lists.filter((item) => item.source !== source), entry],
    },
    updatedAt: { ...working.updatedAt, [source]: clock.now() },
    tombstones: { ...working.tombstones, lists: removeTombstone(working.tombstones.lists, source) },
    dirtyBlobs: { ...working.dirtyBlobs, [blob]: sealed },
  }
}

// The retry path runs only when a different list revision won a cloud write.
// Replay plan-only edits onto the latest list; never transfer a date to another wish.
export async function rebasePlans(
  edits: WorkingVault, remote: VaultManifest, dek: VaultKey,
  read: (blob: string) => Promise<Uint8Array | null>,
): Promise<WorkingVault> {
  if (!edits.planEdits?.length) return edits
  let next = edits
  for (const source of new Set(edits.planEdits.map(item => item.source))) {
    const patches = edits.planEdits.filter(item => item.source === source)
    const list = remote.lists.find(l => l.source === source)
    if (list?.hash === patches[0].baseHash) continue
    if (!list) {
      next = { ...next, manifest: { ...next.manifest, lists: next.manifest.lists.filter(l => l.source !== source) },
        planEdits: next.planEdits?.filter(edit => edit.source !== source) }
      continue
    }
    const sealed = await read(list.blob)
    if (!sealed) throw new WorkingBlobError()
    const { items } = JSON.parse(new TextDecoder().decode(await decryptBytes(dek, sealed))) as ListContent
    for (const patch of patches) {
      const exact = items[patch.index]
      const matches = items.filter(item => item.text === patch.text)
      const target = exact?.text === patch.text ? exact : matches.length === 1 ? matches[0] : null
      if (target && !target.done) target.plan = patch.plan
    }
    const saved = await saveList(next, { source, title: list.title, items },
      { now: () => edits.updatedAt[source], uuid: () => source }, dek)
    next = { ...saved, planEdits: next.planEdits?.map(edit => edit.source === source ? { ...edit, baseHash: list.hash } : edit) }
  }
  return next
}

export function deleteList(working: WorkingVault, source: string, now: number): WorkingVault {
  return {
    ...rememberEdit(working, source, working.manifest.lists.find(list => list.source === source)),
    ...(working.planEdits ? { planEdits: working.planEdits.filter(edit => edit.source !== source) } : {}),
    manifest: {
      ...working.manifest,
      lists: working.manifest.lists.filter((item) => item.source !== source),
    },
    updatedAt: { ...working.updatedAt, [source]: now },
    tombstones: {
      ...working.tombstones,
      lists: addTombstone(working.tombstones.lists, source, now),
    },
    dirtyBlobs: { ...working.dirtyBlobs },
  }
}

export function setPartnerMood(
  working: WorkingVault,
  role: PartnerRole,
  input: { text: string; emoji?: string; notify?: boolean },
  now: number,
): WorkingVault {
  const text = input.text.trim().slice(0, 40)
  const emoji = input.emoji?.trim() || ''
  const nextMood: PartnerMood = {
    ...(input.notify ? { notify: true } : {}),
    text,
    ...(text && emoji ? { emoji } : {}),
    updatedAt: now,
  }
  return {
    ...working,
    manifest: {
      ...working.manifest,
      moods: {
        ...(working.manifest.moods ?? {}),
        [role]: nextMood,
      },
    },
    updatedAt: {
      ...working.updatedAt,
      [`mood/${role}`]: now,
    },
    tombstones: working.tombstones,
    dirtyBlobs: { ...working.dirtyBlobs },
  }
}

export function saveQnaAnswer(
  working: WorkingVault,
  input: { id: string; question: string; date: string; role: PartnerRole; text: string; notify?: boolean },
  now: number,
): WorkingVault {
  const id = input.id.trim()
  const question = input.question.trim()
  if (!id || !question) throw new WorkingValidationError('title')
  if (!isRealDate(input.date)) throw new WorkingValidationError('date')

  const text = input.text.trim().slice(0, 600)
  const existing = (working.manifest.qna ?? []).find((item) => item.id === id)
  const answer: QnaAnswer = { text, updatedAt: now, ...(input.notify ? { notify: true } : {}) }
  const nextEntry: QnaEntry = {
    id,
    question,
    date: existing && existing.date > input.date ? existing.date : input.date,
    ...(existing?.girl ? { girl: existing.girl } : {}),
    ...(existing?.boy ? { boy: existing.boy } : {}),
    [input.role]: answer,
  }
  const nextQna = [
    ...(working.manifest.qna ?? []).filter((item) => item.id !== id),
    nextEntry,
  ].sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id))

  return {
    ...working,
    manifest: {
      ...working.manifest,
      qna: nextQna,
    },
    updatedAt: {
      ...working.updatedAt,
      [`qna/${id}/${input.role}`]: now,
    },
    tombstones: working.tombstones,
    dirtyBlobs: { ...working.dirtyBlobs },
  }
}

export interface AddPhotoInput {
  author?: PartnerRole
  caption: string
  date: string
  location?: string
  full: Uint8Array
  thumb: Uint8Array
  width: number
  height: number
}

export async function addPhotos(
  working: WorkingVault,
  inputs: AddPhotoInput[],
  clock: { now(): number; uuid(): string },
  dek: VaultKey,
): Promise<WorkingVault> {
  if (inputs.length === 0) return working
  for (const input of inputs) {
    if (!isRealDate(input.date)) throw new WorkingValidationError('date')
  }

  const entries: PhotoEntry[] = []
  const nextUpdatedAt = { ...working.updatedAt }
  let nextTombstones = working.tombstones.photos
  const nextDirtyBlobs = { ...working.dirtyBlobs }

  for (const input of inputs) {
    const source = webPhotoSource(clock.uuid())
    const hash = await sha256Hex(input.full)
    const fullBlob = randomBlobName()
    const thumbBlob = randomBlobName()
    const [sealedFull, sealedThumb] = await Promise.all([
      encryptBytes(dek, input.full),
      encryptBytes(dek, input.thumb),
    ])
    const location = input.location?.trim() || ''
    entries.push({
      ...(input.author ? { author: input.author, createdAt: clock.now() } : {}),
      caption: input.caption.trim(),
      date: input.date,
      ...(location ? { location } : {}),
      width: input.width,
      height: input.height,
      thumb: thumbBlob,
      full: fullBlob,
      source,
      hash,
    })
    nextUpdatedAt[source] = clock.now()
    nextTombstones = removeTombstone(nextTombstones, source)
    nextDirtyBlobs[fullBlob] = sealedFull
    nextDirtyBlobs[thumbBlob] = sealedThumb
  }

  return {
    ...working,
    manifest: {
      ...working.manifest,
      photos: sortPhotos([...working.manifest.photos, ...entries]),
    },
    updatedAt: nextUpdatedAt,
    tombstones: { ...working.tombstones, photos: nextTombstones },
    dirtyBlobs: nextDirtyBlobs,
  }
}

export async function addPhoto(
  working: WorkingVault,
  input: AddPhotoInput,
  clock: { now(): number; uuid(): string },
  dek: VaultKey,
): Promise<WorkingVault> {
  return addPhotos(working, [input], clock, dek)
}

export interface SavePairInput {
  date: string
  theme: string
  role: PartnerRole
  photoSource?: string
  photo?: AddPhotoInput
  caption?: string
  location?: string
}

export async function savePairHalf(
  working: WorkingVault,
  input: SavePairInput,
  clock: { now(): number; uuid(): string },
  dek: VaultKey,
): Promise<WorkingVault> {
  const { date, role, photo } = input
  if (!isRealDate(date)) throw new WorkingValidationError('date')
  if (!input.theme.trim() || Boolean(input.photoSource) === Boolean(photo)) throw new WorkingValidationError('title')
  let next = working
  let photoSource = input.photoSource
  if (photo) {
    const uuid = clock.uuid()
    photoSource = webPhotoSource(uuid)
    next = await addPhoto(working, photo, { now: () => clock.now(), uuid: () => uuid }, dek)
  }
  if (!photoSource || !next.manifest.photos.some(p => p.source === photoSource)) throw new WorkingBlobError()
  const pairs = next.manifest.dailyPairs ?? []
  const existing = pairs.find(p => p.date === date)
  const updatedAt = Math.max(clock.now(), (existing?.[role]?.updatedAt ?? 0) + 1)
  const pair: DailyPair = {
    ...existing, date, theme: existing?.theme ?? input.theme.trim().slice(0, 120),
    [role]: {
      photoSource, updatedAt, notify: true,
      ...(input.caption?.trim() ? { caption: input.caption.trim().slice(0, 160) } : {}),
      ...(input.location?.trim() ? { location: input.location.trim().slice(0, 80) } : {}),
    },
  }
  const dailyPairs = [...pairs.filter(p => p.date !== date), pair].sort((a, b) => b.date.localeCompare(a.date))
  return {
    ...next,
    manifest: { ...next.manifest, dailyPairs },
    updatedAt: { ...next.updatedAt, [`pair/${date}/${role}`]: updatedAt },
  }
}

export function sendPhotoReply(
  working: WorkingVault, photoSource: string, role: PartnerRole, text: string,
  clock: { now(): number; uuid(): string },
): WorkingVault {
  if (!text.trim()) throw new WorkingValidationError('title')
  if (!working.manifest.photos.some(p => p.source === photoSource)) throw new WorkingBlobError()
  const now = clock.now()
  const reply: PhotoReply = {
    notify: true, id: clock.uuid(), photoSource, role, text: text.trim().slice(0, 600), createdAt: now, updatedAt: now,
  }
  return {
    ...working,
    manifest: { ...working.manifest, photoReplies: [...(working.manifest.photoReplies ?? []), reply] },
    updatedAt: { ...working.updatedAt, [`reply/${reply.id}`]: now },
  }
}

export function deletePhotoReply(working: WorkingVault, id: string, role: PartnerRole, now: number): WorkingVault {
  const replies = working.manifest.photoReplies ?? []
  const reply = replies.find(item => item.id === id)
  if (!reply || reply.deleted || reply.role !== role) throw new WorkingValidationError('title')
  const withdrawn = { ...reply, text: '', deleted: true, updatedAt: now }
  return {
    ...working,
    manifest: { ...working.manifest, photoReplies: replies.map(r => r.id === id ? withdrawn : r) },
    updatedAt: { ...working.updatedAt, [`reply/${id}`]: now },
  }
}

export interface UpdatePhotoInput {
  source: string
  caption: string
  date: string
  location?: string
  backNote?: string
}

export function updatePhoto(working: WorkingVault, input: UpdatePhotoInput, now: number): WorkingVault {
  if (!isRealDate(input.date)) throw new WorkingValidationError('date')
  const existing = working.manifest.photos.find((item) => item.source === input.source)
  if (!existing) return working

  const location = input.location?.trim() || ''
  const backNote = input.backNote?.trim() || ''
  const nextEntry: PhotoEntry = {
    ...(existing.author ? { author: existing.author, createdAt: existing.createdAt } : {}),
    ...(location ? { location } : {}),
    ...(backNote ? { backNote } : {}),
    caption: input.caption.trim(),
    date: input.date,
    width: existing.width,
    height: existing.height,
    thumb: existing.thumb,
    full: existing.full,
    source: existing.source,
    hash: existing.hash,
  }

  return {
    ...working,
    manifest: {
      ...working.manifest,
      photos: sortPhotos([
        ...working.manifest.photos.filter((item) => item.source !== input.source),
        nextEntry,
      ]),
    },
    updatedAt: { ...working.updatedAt, [input.source]: now },
    tombstones: { ...working.tombstones, photos: removeTombstone(working.tombstones.photos, input.source) },
    dirtyBlobs: { ...working.dirtyBlobs },
  }
}

export function deletePhoto(working: WorkingVault, source: string, now: number): WorkingVault {
  const photos = working.manifest.photos.filter(item => item.source !== source)
  const { dailyPairs, photoReplies, ...rest } = working.manifest
  return {
    ...working,
    manifest: {
      ...rest, photos, ...mergePhotoActivity(photos, { dailyPairs, photoReplies }),
    },
    updatedAt: { ...working.updatedAt, [source]: now },
    tombstones: {
      ...working.tombstones,
      photos: addTombstone(working.tombstones.photos, source, now),
    },
    dirtyBlobs: { ...working.dirtyBlobs },
  }
}

export async function sealVaultFile(
  dek: VaultKey,
  working: WorkingVault,
  previous: VaultFile,
): Promise<VaultFile> {
  return {
    version: previous.version,
    kdf: previous.kdf,
    wrappedKey: previous.wrappedKey,
    manifest: await encryptJson(dek, { ...working.manifest, photos: sortPhotos(working.manifest.photos) }),
  }
}

export async function toggleListItem(
  working: WorkingVault,
  source: string,
  index: number,
  done: boolean,
  now: number,
  dek: VaultKey,
  completedOn?: string,
): Promise<WorkingVault> {
  const entry = working.manifest.lists.find((item) => item.source === source)
  if (!entry) return working

  const sealed = working.dirtyBlobs[entry.blob]
  if (!sealed) throw new WorkingBlobError()

  const plain = await decryptBytes(dek, sealed)
  const content = JSON.parse(new TextDecoder().decode(plain)) as ListContent
  if (!Number.isInteger(index) || index < 0 || index >= content.items.length) return working

  if (completedOn && !isRealDate(completedOn)) throw new WorkingValidationError('date')
  const items = content.items.map((item, i) => {
    if (i !== index) return item
    const updated = { ...item, done }
    if (!done) delete updated.doneDate
    else if (completedOn) updated.doneDate = completedOn
    return updated
  })
  const nextContent: ListContent = { items }
  const nextPlain = encoder.encode(JSON.stringify(nextContent))
  const hash = await sha256Hex(nextPlain)
  const blob = randomBlobName()
  const nextSealed = await encryptBytes(dek, nextPlain)
  const nextEntry: ListEntry = { ...entry, blob, hash }
  if (items.some(item => item.plan && !item.done)) nextEntry.hasPlans = true
  else delete nextEntry.hasPlans

  return {
    ...rememberEdit(working, source, entry),
    ...(working.planEdits ? { planEdits: working.planEdits.filter(edit => edit.source !== source) } : {}),
    manifest: {
      ...working.manifest,
      lists: working.manifest.lists.map((item) => (item.source === source ? nextEntry : item)),
    },
    updatedAt: { ...working.updatedAt, [source]: now },
    tombstones: { ...working.tombstones, lists: removeTombstone(working.tombstones.lists, source) },
    dirtyBlobs: { ...working.dirtyBlobs, [blob]: nextSealed },
  }
}

interface SealedWorkingPayload {
  manifest: VaultManifest
  updatedAt: Record<string, number>
  tombstones: WorkingVault['tombstones']
  dirtyBlobs: Record<string, string>
  editBases?: Record<string, string>
  planEdits?: PlanEdit[]
}

export async function sealWorking(dek: VaultKey, working: WorkingVault): Promise<string> {
  const dirtyBlobs: Record<string, string> = {}
  for (const [name, bytes] of Object.entries(working.dirtyBlobs)) dirtyBlobs[name] = toBase64(bytes)
  const payload: SealedWorkingPayload = {
    manifest: working.manifest,
    updatedAt: working.updatedAt,
    tombstones: working.tombstones,
    dirtyBlobs,
    ...(working.editBases ? { editBases: working.editBases } : {}),
    ...(working.planEdits?.length ? { planEdits: working.planEdits } : {}),
  }
  return JSON.stringify({ version: 1, sealed: await encryptJson(dek, payload) })
}

export async function openWorking(dek: VaultKey, text: string): Promise<WorkingVault> {
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    throw new WorkingBlobError()
  }
  if (!parsed || typeof parsed !== 'object' || (parsed as { version?: unknown }).version !== 1) {
    throw new WorkingBlobError()
  }
  const sealed = (parsed as { sealed?: unknown }).sealed
  if (typeof sealed !== 'string') throw new WorkingBlobError()

  const payload = await decryptJson<SealedWorkingPayload>(dek, sealed)
  const dirtyBlobs: Record<string, Uint8Array> = {}
  for (const [name, encoded] of Object.entries(payload.dirtyBlobs ?? {})) {
    dirtyBlobs[name] = fromBase64(encoded)
  }
  return {
    manifest: payload.manifest,
    updatedAt: payload.updatedAt ?? {},
    tombstones: payload.tombstones ?? { notes: [], lists: [], photos: [] },
    dirtyBlobs,
    ...(payload.editBases ? { editBases: payload.editBases } : {}),
    ...(payload.planEdits?.length ? { planEdits: payload.planEdits } : {}),
  }
}

export async function absorbWebDoc(
  working: WorkingVault,
  webDoc: WebDoc,
  dek: VaultKey,
  clock: { now(): number; uuid(): string },
  loadBlob?: (name: string) => Promise<Uint8Array | null>,
): Promise<WorkingVault> {
  let next = working
  const known = (source: string) => Math.max(next.updatedAt[source] ?? 0, ...next.tombstones.notes.concat(next.tombstones.lists).filter((t) => t.source === source).map((t) => t.updatedAt))
  const at = (updatedAt: number) => ({ now: () => updatedAt, uuid: clock.uuid })

  for (const tomb of webDoc.tombstones.notes) {
    const source = webNoteSource(tomb.id)
    if (tomb.updatedAt > known(source)) next = deleteNote(next, source, tomb.updatedAt)
  }
  for (const tomb of webDoc.tombstones.lists) {
    const source = webListSource(tomb.id)
    if (tomb.updatedAt > known(source)) next = deleteList(next, source, tomb.updatedAt)
  }

  for (const note of webDoc.notes) {
    const source = webNoteSource(note.id)
    if (note.updatedAt <= known(source)) continue
    try {
      next = await saveNote(next, { source, title: note.title, date: note.date, body: note.body }, at(note.updatedAt), dek)
    } catch (error) {
      if (!(error instanceof WorkingValidationError)) throw error
    }
  }
  for (const list of webDoc.lists) {
    const source = webListSource(list.id)
    if (list.updatedAt <= known(source)) continue
    try {
      next = await saveList(
        next,
        { source, title: list.title, items: list.items.map((item) => ({ text: item.text, done: item.done })) },
        at(list.updatedAt),
        dek,
      )
    } catch (error) {
      if (!(error instanceof WorkingValidationError)) throw error
    }
  }

  for (const [source, items] of Object.entries(webDoc.checks)) {
    const entry = next.manifest.lists.find((item) => item.source === source)
    if (!entry) continue
    const sealed = next.dirtyBlobs[entry.blob] ?? (await loadBlob?.(entry.blob)) ?? null
    if (!sealed) throw new WorkingBlobError()
    const content = JSON.parse(new TextDecoder().decode(await decryptBytes(dek, sealed))) as ListContent
    let latest = 0
    let changed = false
    const listItems = content.items.map((item) => ({ ...item }))
    for (const [key, check] of Object.entries(items)) {
      const index = Number(key)
      if (!Number.isInteger(index) || index < 0 || index >= listItems.length) continue
      if (check.updatedAt <= (next.updatedAt[source] ?? 0)) continue
      listItems[index].done = check.done
      latest = Math.max(latest, check.updatedAt)
      changed = true
    }
    if (!changed) continue
    const plain = encoder.encode(JSON.stringify({ items: listItems } satisfies ListContent))
    const blob = randomBlobName()
    const nextEntry: ListEntry = { ...entry, blob, hash: await sha256Hex(plain) }
    next = {
      ...next,
      manifest: { ...next.manifest, lists: next.manifest.lists.map((item) => (item.source === source ? nextEntry : item)) },
      updatedAt: { ...next.updatedAt, [source]: latest },
      dirtyBlobs: { ...next.dirtyBlobs, [blob]: await encryptBytes(dek, plain) },
    }
  }
  return next
}
