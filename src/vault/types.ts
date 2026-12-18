import type { KdfParams } from './crypto.ts'

export interface VaultFile {
  version: 1
  kdf: KdfParams
  wrappedKey: string
  manifest: string
}

export interface PhotoEntry {
  caption: string
  date: string
  location?: string
  backNote?: string
  width: number
  height: number
  thumb: string
  full: string
  source: string
  hash: string
}

export interface NoteEntry {
  title: string
  date: string
  unlockAt?: string
  audioBlob?: string
  audioMime?: string
  audioDuration?: number
  blob: string
  source: string
  hash: string
}

export interface ListEntry {
  title: string
  blob: string
  source: string
  hash: string
  hasPlans?: boolean
}

export type PartnerRole = 'girl' | 'boy'

export interface PartnerMood {
  text: string
  emoji?: string
  updatedAt: number
}

export interface CoupleMoods {
  girl?: PartnerMood
  boy?: PartnerMood
}

export interface QnaAnswer {
  text: string
  updatedAt: number
}

export interface QnaEntry {
  id: string
  question: string
  date: string
  girl?: QnaAnswer
  boy?: QnaAnswer
}

export interface PairHalf {
  photoSource: string
  caption?: string
  location?: string
  updatedAt: number
}

export interface DailyPair {
  date: string
  theme: string
  girl?: PairHalf
  boy?: PairHalf
}

export interface PhotoReply {
  id: string
  photoSource: string
  role: PartnerRole
  text: string
  createdAt: number
  updatedAt: number
  deleted?: boolean
}

export interface VaultManifest {
  photos: PhotoEntry[]
  notes: NoteEntry[]
  lists: ListEntry[]
  moods?: CoupleMoods
  qna?: QnaEntry[]
  dailyPairs?: DailyPair[]
  photoReplies?: PhotoReply[]
}

export interface WishPlan {
  date: string
  time?: string
  place?: string
  note?: string
}

export interface ListItem {
  text: string
  done: boolean
  photoSource?: string
  memoryNote?: string
  doneDate?: string
  plan?: WishPlan
}

export interface ListContent {
  items: ListItem[]
}
