import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import type { PartnerRole } from '../../vault/types'

const roleKey = 'shiguang.partnerRole'

export type ShiguangTab = 'home' | 'gallery' | 'notes' | 'lists' | 'qna' | 'timeline' | 'story' | 'frame' | 'mahjong'

export interface WishTarget { source: string; index: number; text: string }

interface PetContextValue {
  roomOpen: boolean
  setRoomOpen: (open: boolean) => void
  requestFootprint: () => void
  pendingFootprint: boolean
  clearPendingFootprint: () => void
  role: PartnerRole
  setRole: (role: PartnerRole) => void
  pendingQuestionId: string | null
  requestOpenQuestion: (id: string) => void
  clearPendingQuestion: () => void
  pendingWish: WishTarget | null
  requestOpenWish: (target: WishTarget) => void
  clearPendingWish: () => void
  activeTab: ShiguangTab
  setActiveTab: (tab: ShiguangTab) => void
  musicPlaying: boolean
  setMusicPlaying: (playing: boolean) => void
  lightboxOpen: boolean
  setLightboxOpen: (open: boolean) => void
  whisper: string | null
  celebrating: boolean
  celebrate: (message?: string) => void
  pendingPhotoIndex: number | null
  requestOpenPhoto: (index: number, replySource?: string) => void
  clearPendingPhoto: () => void
  pendingReplySource: string | null
  clearPendingReply: () => void
  pendingNoteSource: string | null
  requestOpenNote: (source: string) => void
  clearPendingNote: () => void
}

const DEFAULT_WHISPERS = [
  '今天也要开开心心的呀 ♥',
  '把喜欢的人和光，都悄悄存好啦',
  '有想一起去做的事，记进清单吧',
  '贴贴一下，充点电 ✦',
  '每一张照片，都是很亮的日子',
]

const PetContext = createContext<PetContextValue | null>(null)

export function PetProvider({ children }: { children: ReactNode }) {
  const [activeTab, setActiveTab] = useState<ShiguangTab>('home')
  const [roomOpen, setRoomOpen] = useState(false)
  const [pendingFootprint, setPendingFootprint] = useState(false)
  const requestFootprint = useCallback(() => {
    setPendingFootprint(true)
    setActiveTab('gallery')
  }, [])
  const clearPendingFootprint = useCallback(() => setPendingFootprint(false), [])
  const [role, changeRole] = useState<PartnerRole>(() => {
    try {
      return localStorage.getItem(roleKey) === 'boy' ? 'boy' : 'girl'
    } catch {
      return 'girl'
    }
  })
  const setRole = useCallback((next: PartnerRole) => {
    changeRole(next)
    try {
      localStorage.setItem(roleKey, next)
    } catch {
      // Storage may be disabled. Keep the choice for this session.
    }
  }, [])
  const [pendingQuestionId, setPendingQuestionId] = useState<string | null>(null)
  const requestOpenQuestion = useCallback((id: string) => {
    setPendingQuestionId(id)
    setActiveTab('qna')
  }, [])
  const clearPendingQuestion = useCallback(() => setPendingQuestionId(null), [])
  const [pendingWish, setPendingWish] = useState<WishTarget | null>(null)
  const requestOpenWish = useCallback((target: WishTarget) => {
    setPendingWish(target)
    setActiveTab('lists')
  }, [])
  const clearPendingWish = useCallback(() => setPendingWish(null), [])
  const [musicPlaying, setMusicPlaying] = useState(false)
  const [lightboxOpen, setLightboxOpen] = useState(false)
  const [whisper, setWhisper] = useState<string | null>(null)
  const [celebrating, setCelebrating] = useState(false)
  const [pendingPhotoIndex, setPendingPhotoIndex] = useState<number | null>(null)
  const [pendingReplySource, setPendingReplySource] = useState<string | null>(null)
  const clearPendingReply = useCallback(() => setPendingReplySource(null), [])
  const [pendingNoteSource, setPendingNoteSource] = useState<string | null>(null)
  const timerRef = useRef<number | null>(null)
  const idxRef = useRef(0)
  useEffect(() => () => {
    if (timerRef.current !== null) window.clearTimeout(timerRef.current)
  }, [])

  const celebrate = useCallback((message?: string) => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current)
    }
    const text = message ?? DEFAULT_WHISPERS[idxRef.current++ % DEFAULT_WHISPERS.length]
    setWhisper(text)
    setCelebrating(true)
    timerRef.current = window.setTimeout(() => {
      setCelebrating(false)
      setWhisper(null)
      timerRef.current = null
    }, 3200)
  }, [])

  const requestOpenPhoto = useCallback((index: number, replySource?: string) => {
    setActiveTab('gallery')
    setPendingPhotoIndex(index)
    setPendingReplySource(replySource ?? null)
  }, [])

  const clearPendingPhoto = useCallback(() => {
    setPendingPhotoIndex(null)
  }, [])

  const requestOpenNote = useCallback((source: string) => {
    setActiveTab('notes')
    setPendingNoteSource(source)
  }, [])

  const clearPendingNote = useCallback(() => {
    setPendingNoteSource(null)
  }, [])

  return (
    <PetContext.Provider
      value={{
        roomOpen,
        setRoomOpen,
        requestFootprint,
        pendingFootprint,
        clearPendingFootprint,
        role,
        setRole,
        pendingQuestionId,
        requestOpenQuestion,
        clearPendingQuestion,
        pendingWish,
        requestOpenWish,
        clearPendingWish,
        activeTab,
        setActiveTab,
        musicPlaying,
        setMusicPlaying,
        lightboxOpen,
        setLightboxOpen,
        whisper,
        celebrating,
        celebrate,
        pendingPhotoIndex,
        requestOpenPhoto,
        clearPendingPhoto,
        pendingReplySource,
        clearPendingReply,
        pendingNoteSource,
        requestOpenNote,
        clearPendingNote,
      }}
    >
      {children}
    </PetContext.Provider>
  )
}

export function usePet(): PetContextValue {
  const ctx = useContext(PetContext)
  if (!ctx) throw new Error('usePet must be used inside PetProvider')
  return ctx
}
