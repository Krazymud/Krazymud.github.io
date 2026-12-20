import type { KdfParams } from './crypto.ts'

export interface VaultFile {
  version: 1
  kdf: KdfParams
  wrappedKey: string
  manifest: string
}

export interface PhotoEntry {
  author?: PartnerRole
  createdAt?: number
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
  author?: PartnerRole
  createdAt?: number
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
  notify?: boolean
  text: string
  emoji?: string
  updatedAt: number
}

export interface CoupleMoods {
  girl?: PartnerMood
  boy?: PartnerMood
}

export interface QnaAnswer {
  notify?: boolean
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
  notify?: boolean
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
  notify?: boolean
  id: string
  photoSource: string
  role: PartnerRole
  text: string
  createdAt: number
  updatedAt: number
  deleted?: boolean
}

export type CareAction = 'feed' | 'pet' | 'play'

export interface PetCareEntry {
  date: string
  role: PartnerRole
  action: CareAction
  at: number
}

export interface RoomPiece {
  x?: number
  y?: number
  hidden: boolean
  updatedAt: number
}

export interface SharedHome {
  furniture: Record<string, RoomPiece>
  petName?: { value: string; updatedAt: number }
  outfit?: { value: string; updatedAt: number }
  care: PetCareEntry[]
}

export type HomeChange =
  | { type: 'layout'; items: Record<string, Omit<RoomPiece, 'updatedAt'>>; outfit?: string }
  | { type: 'name'; name: string }
  | { type: 'care'; date: string; role: PartnerRole; action: CareAction }

export interface VaultManifest {
  connection?: import('./connection.ts').ConnectionData
  photos: PhotoEntry[]
  notes: NoteEntry[]
  lists: ListEntry[]
  moods?: CoupleMoods
  qna?: QnaEntry[]
  dailyPairs?: DailyPair[]
  photoReplies?: PhotoReply[]
  sharedHome?: SharedHome
  frameLog?: import('./frameLog.ts').FrameEvent[]
  whaleLog?: import('./whaleLog.ts').WhaleEvent[]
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
