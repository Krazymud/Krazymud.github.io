import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react'

export type ShiguangTab = 'gallery' | 'notes' | 'lists' | 'qna'

interface PetContextValue {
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
  requestOpenPhoto: (index: number) => void
  clearPendingPhoto: () => void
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
  const [activeTab, setActiveTab] = useState<ShiguangTab>('gallery')
  const [musicPlaying, setMusicPlaying] = useState(false)
  const [lightboxOpen, setLightboxOpen] = useState(false)
  const [whisper, setWhisper] = useState<string | null>(null)
  const [celebrating, setCelebrating] = useState(false)
  const [pendingPhotoIndex, setPendingPhotoIndex] = useState<number | null>(null)
  const [pendingNoteSource, setPendingNoteSource] = useState<string | null>(null)
  const timerRef = useRef<number | null>(null)
  const idxRef = useRef(0)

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

  const requestOpenPhoto = useCallback((index: number) => {
    setActiveTab('gallery')
    setPendingPhotoIndex(index)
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
