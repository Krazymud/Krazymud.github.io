import { useCallback, useEffect, useRef, useState } from 'react'

export interface PianoTrack {
  src: string
  title: string
  shortTitle: string
  composer: string
}

export const PLAYLIST: PianoTrack[] = [
  {
    src: '/darkroom/music/satie-gymnopedie-1.mp3',
    title: '《吉诺佩蒂》第一首 · 萨蒂',
    shortTitle: '吉诺佩蒂',
    composer: '萨蒂',
  },
  {
    src: '/darkroom/music/chopin-nocturne-op37-1.mp3',
    title: '《夜曲》作品 37 之 1 · 肖邦',
    shortTitle: '夜曲 Op.37',
    composer: '肖邦',
  },
  {
    src: '/darkroom/music/debussy-clair-de-lune.mp3',
    title: '《月光》· 德彪西',
    shortTitle: '月光',
    composer: '德彪西',
  },
]

export interface PianoPlayer {
  playing: boolean
  trackIndex: number
  track: PianoTrack
  volume: number
  setVolume: (next: number) => void
  toggle: () => void
  next: () => void
  select: (index: number) => void
}

const PIANO_VOL_KEY = 'shiguang.pianoVol'

function readSavedPianoVol(): number {
  try {
    const raw = localStorage.getItem(PIANO_VOL_KEY)
    const num = raw ? Number(raw) : NaN
    if (Number.isFinite(num) && num >= 0 && num <= 1) return num
  } catch {
    /* ignore */
  }
  return 0.55
}

export function usePianoPlayer(atTable = false): PianoPlayer {
  const [playing, setPlaying] = useState(false)
  const [trackIndex, setTrackIndex] = useState(0)
  const [volume, setVolumeState] = useState<number>(readSavedPianoVol)
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const playingRef = useRef(false)
  const volumeRef = useRef(volume)
  playingRef.current = playing
  volumeRef.current = volume

  // Keep the page track and its position while the game owns the speakers.
  const pausedByTable = useRef(false)
  useEffect(() => {
    const el = audioRef.current
    if (!el || !playing) return
    if (atTable) {
      pausedByTable.current = true
      el.pause()
    } else if (pausedByTable.current) {
      pausedByTable.current = false
      void el.play().catch(() => setPlaying(false))
    }
  }, [atTable, playing])

  const ensureAudio = useCallback((idx: number) => {
    if (typeof Audio === 'undefined') return null
    if (!audioRef.current) {
      const el = new Audio()
      el.preload = 'none'
      el.volume = volumeRef.current
      audioRef.current = el
    }
    const targetSrc = PLAYLIST[idx]?.src ?? PLAYLIST[0].src
    if (!audioRef.current.src || !audioRef.current.src.endsWith(targetSrc)) {
      audioRef.current.src = targetSrc
    }
    return audioRef.current
  }, [])

  const setVolume = useCallback((next: number) => {
    const clamped = Math.max(0, Math.min(1, Number(next.toFixed(2))))
    volumeRef.current = clamped
    setVolumeState(clamped)
    if (audioRef.current) audioRef.current.volume = clamped
    try {
      localStorage.setItem(PIANO_VOL_KEY, String(clamped))
    } catch {
      /* ignore */
    }
  }, [])

  const playIndex = useCallback(
    async (idx: number) => {
      const el = ensureAudio(idx)
      if (!el) return
      try {
        await el.play()
        setPlaying(true)
      } catch {
        setPlaying(false)
      }
    },
    [ensureAudio],
  )

  useEffect(() => {
    const el = audioRef.current
    if (!el || !playing) return
    const onEnded = () => {
      const nextIdx = (trackIndex + 1) % PLAYLIST.length
      setTrackIndex(nextIdx)
      void playIndex(nextIdx)
    }
    el.addEventListener('ended', onEnded)
    return () => el.removeEventListener('ended', onEnded)
  }, [trackIndex, playIndex, playing])

  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause()
        audioRef.current.src = ''
        audioRef.current = null
      }
    }
  }, [])

  const toggle = useCallback(() => {
    if (playingRef.current) {
      audioRef.current?.pause()
      setPlaying(false)
      return
    }
    void playIndex(trackIndex)
  }, [playIndex, trackIndex])

  const select = useCallback(
    (index: number) => {
      const normalized = ((index % PLAYLIST.length) + PLAYLIST.length) % PLAYLIST.length
      setTrackIndex(normalized)
      if (playingRef.current) {
        void playIndex(normalized)
      } else {
        ensureAudio(normalized)
      }
    },
    [ensureAudio, playIndex],
  )

  const next = useCallback(() => {
    const nextIdx = (trackIndex + 1) % PLAYLIST.length
    setTrackIndex(nextIdx)
    if (playingRef.current) {
      void playIndex(nextIdx)
    } else {
      ensureAudio(nextIdx)
    }
  }, [ensureAudio, playIndex, trackIndex])

  return {
    playing: playing && !atTable,
    trackIndex,
    track: PLAYLIST[trackIndex] ?? PLAYLIST[0],
    volume,
    setVolume,
    toggle,
    next,
    select,
  }
}
