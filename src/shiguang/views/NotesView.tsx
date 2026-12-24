import { Favorite } from '../connection/Favorite'
import { useEffect, useMemo, useRef, useState } from 'react'
import { copy } from '../../config/copy'
import { useDarkroomVault } from '../../darkroom/VaultBridge'
import type { NoteEntry } from '../../vault/types'
import { getOrCreateBlobUrl, peekBlobUrl } from '../lib/blobUrlCache'
import { formatDisplayDate, todayLocalIso } from '../lib/imagePrep'
import { usePet } from '../pet/PetContext'

type EditorState = {
  source?: string
  original?: NoteEntry
  title: string
  date: string
  unlockAt: string
  body: string
  audioBytes?: Uint8Array | null
  audioMime?: string
  audioDuration?: number
  hasExistingAudio?: boolean
  removeAudio?: boolean
}

const MAX_RECORD_SECONDS = 60
const MAX_AUDIO_BYTES = 5 * 1024 * 1024

function daysUntilDate(targetIso: string, todayIso: string): number {
  const a = targetIso.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  const b = todayIso.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!a || !b) return 0
  const targetMs = Date.UTC(Number(a[1]), Number(a[2]) - 1, Number(a[3]))
  const todayMs = Date.UTC(Number(b[1]), Number(b[2]) - 1, Number(b[3]))
  return Math.max(0, Math.round((targetMs - todayMs) / 86_400_000))
}

function formatDuration(seconds?: number): string {
  const s = Math.max(0, Math.round(seconds ?? 0))
  const m = Math.floor(s / 60)
  const rem = s % 60
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`
}

function pickRecorderMime(): string {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return ''
  }
  const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/aac']
  return candidates.find((c) => MediaRecorder.isTypeSupported(c)) ?? ''
}

export function NotesView() {
  const { notes, readBlob, saveNote, deleteNote, canEdit } = useDarkroomVault()
  const { role, celebrate, pendingNoteSource, clearPendingNote } = usePet()

  const sortedNotes = useMemo(() => {
    return notes
      .map((note, idx) => ({ note, idx }))
      .sort((a, b) => {
        const cmp = (b.note.date || '').localeCompare(a.note.date || '')
        return cmp !== 0 ? cmp : b.idx - a.idx
      })
      .map((item) => item.note)
  }, [notes])

  const [selectedSource, setSelectedSource] = useState<string | null>(() => sortedNotes[0]?.source ?? null)
  const [mobileDetail, setMobileDetail] = useState(false)
  const [bodies, setBodies] = useState<Record<string, string>>({})
  const [failedHashes, setFailedHashes] = useState<Record<string, boolean>>({})
  const [audioUrls, setAudioUrls] = useState<Record<string, string>>({})
  const [failedAudioBlobs, setFailedAudioBlobs] = useState<Record<string, boolean>>({})
  const [audioPlaying, setAudioPlaying] = useState(false)
  const [retryTick, setRetryTick] = useState(0)

  const [editing, setEditing] = useState<EditorState | null>(null)
  const [saving, setSaving] = useState(false)
  const [armedDelete, setArmedDelete] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [openedEarly, setOpenedEarly] = useState<Record<string, boolean>>({})
  const [armedEarlySource, setArmedEarlySource] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const [recording, setRecording] = useState(false)
  const [recSeconds, setRecSeconds] = useState(0)
  const [recError, setRecError] = useState<string | null>(null)
  const [previewAudioUrl, setPreviewAudioUrl] = useState<string>('')

  const today = todayLocalIso()
  const mountedRef = useRef(true)
  const bodiesRef = useRef(bodies)
  bodiesRef.current = bodies
  const audioUrlsRef = useRef(audioUrls)
  audioUrlsRef.current = audioUrls
  const pendingBlobsRef = useRef<Set<string>>(new Set())
  const pendingNewSourcesRef = useRef<Set<string> | null>(null)
  const armTimerRef = useRef<number | null>(null)
  const audioPlayerRef = useRef<HTMLAudioElement | null>(null)
  const audioFileInputRef = useRef<HTMLInputElement | null>(null)
  const mediaRecorderRef = useRef<MediaRecorder | null>(null)
  const mediaStreamRef = useRef<MediaStream | null>(null)
  const recTimerRef = useRef<number | null>(null)
  const recChunksRef = useRef<Blob[]>([])
  const recStartMsRef = useRef<number>(0)
  const previewUrlRef = useRef<string>('')

  const stopActiveRecorder = () => {
    if (recTimerRef.current !== null) {
      window.clearInterval(recTimerRef.current)
      recTimerRef.current = null
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop()
      } catch {
        /* ignore */
      }
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop())
      mediaStreamRef.current = null
    }
    mediaRecorderRef.current = null
    setRecording(false)
  }

  const clearPreviewAudio = () => {
    if (previewUrlRef.current && typeof URL.revokeObjectURL === 'function') {
      URL.revokeObjectURL(previewUrlRef.current)
    }
    previewUrlRef.current = ''
    setPreviewAudioUrl('')
  }

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      if (armTimerRef.current !== null) window.clearTimeout(armTimerRef.current)
      if (recTimerRef.current !== null) window.clearInterval(recTimerRef.current)
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((t) => t.stop())
      }
      if (previewUrlRef.current && typeof URL.revokeObjectURL === 'function') {
        URL.revokeObjectURL(previewUrlRef.current)
      }
      if (audioPlayerRef.current) {
        try {
          audioPlayerRef.current.pause()
        } catch {
          /* ignore */
        }
      }
    }
  }, [])

  // Keep valid selection & focus newly created note when notes list updates
  useEffect(() => {
    if (sortedNotes.length === 0) {
      pendingNewSourcesRef.current = null
      setSelectedSource(null)
      return
    }
    if (pendingNewSourcesRef.current) {
      const added = sortedNotes.find((n) => !pendingNewSourcesRef.current!.has(n.source))
      if (added) {
        pendingNewSourcesRef.current = null
        setSelectedSource(added.source)
        return
      }
    }
    if (!selectedSource || !sortedNotes.some((n) => n.source === selectedSource)) {
      setSelectedSource(sortedNotes[0].source)
    }
  }, [sortedNotes, selectedSource])

  // Handle cross-tab jump from MemoryRecallCard
  useEffect(() => {
    if (!pendingNoteSource) return
    if (sortedNotes.some((n) => n.source === pendingNoteSource)) {
      setEditing(null)
      setArmedDelete(false)
      setError(null)
      setSelectedSource(pendingNoteSource)
      setMobileDetail(true)
      if (typeof window.scrollTo === 'function') {
        window.scrollTo({ top: 0, behavior: 'smooth' })
      }
    }
    clearPendingNote()
  }, [pendingNoteSource, sortedNotes, clearPendingNote])

  // Lazily decrypt notes text (StrictMode-safe)
  useEffect(() => {
    sortedNotes.forEach((n) => {
      if (n.unlockAt && n.unlockAt > today && !openedEarly[n.source]) return
      if (bodiesRef.current[n.hash] !== undefined || pendingBlobsRef.current.has(n.hash)) return
      pendingBlobsRef.current.add(n.hash)
      readBlob(n.blob)
        .then((bytes) => {
          pendingBlobsRef.current.delete(n.hash)
          if (!mountedRef.current) return
          const text = new TextDecoder().decode(bytes)
          setFailedHashes((prev) => {
            if (!prev[n.hash]) return prev
            const next = { ...prev }
            delete next[n.hash]
            return next
          })
          setBodies((prev) => ({ ...prev, [n.hash]: text }))
        })
        .catch(() => {
          pendingBlobsRef.current.delete(n.hash)
          if (!mountedRef.current) return
          setFailedHashes((prev) => ({ ...prev, [n.hash]: true }))
        })
    })
  }, [sortedNotes, readBlob, retryTick, today, openedEarly])

  const selectedNote: NoteEntry | undefined = sortedNotes.find((n) => n.source === selectedSource) ?? sortedNotes[0]

  // Stop active voice playback when switching notes or opening editor
  useEffect(() => {
    setAudioPlaying(false)
    if (audioPlayerRef.current) {
      try {
        audioPlayerRef.current.pause()
      } catch {
        /* ignore */
      }
    }
  }, [selectedNote?.source, editing])

  const isSealedNote = (note: NoteEntry) =>
    Boolean(note.unlockAt && note.unlockAt > today && !openedEarly[note.source])

  // Lazily decrypt voice postcard audio when visible & unsealed
  useEffect(() => {
    if (!selectedNote || !selectedNote.audioBlob || isSealedNote(selectedNote)) return
    const key = selectedNote.audioBlob
    const cached = peekBlobUrl(key)
    if (cached) {
      if (!audioUrlsRef.current[key]) {
        setAudioUrls((prev) => ({ ...prev, [key]: cached.url }))
      }
      return
    }
    getOrCreateBlobUrl(key, () => readBlob(key), selectedNote.audioMime || 'audio/webm')
      .then((entry) => {
        if (!mountedRef.current || !entry) return
        setFailedAudioBlobs((prev) => {
          if (!prev[key]) return prev
          const next = { ...prev }
          delete next[key]
          return next
        })
        setAudioUrls((prev) => ({ ...prev, [key]: entry.url }))
      })
      .catch(() => {
        if (!mountedRef.current) return
        setFailedAudioBlobs((prev) => ({ ...prev, [key]: true }))
      })
  }, [selectedNote, openedEarly, today, readBlob, retryTick])

  const startNew = () => {
    stopActiveRecorder()
    clearPreviewAudio()
    setArmedDelete(false)
    setArmedEarlySource(null)
    setRecError(null)
    setError(null)
    setEditing({ title: '', date: todayLocalIso(), unlockAt: '', body: '' })
    setMobileDetail(true)
  }

  const startEdit = (note: NoteEntry) => {
    stopActiveRecorder()
    clearPreviewAudio()
    setArmedDelete(false)
    setArmedEarlySource(null)
    setRecError(null)
    setError(null)
    setEditing({
      source: note.source,
      original: note,
      title: note.title,
      date: note.date,
      unlockAt: note.unlockAt ?? '',
      body: bodies[note.hash] ?? '',
      hasExistingAudio: Boolean(note.audioBlob),
      audioDuration: note.audioDuration,
    })
  }

  const handleStartRecord = async () => {
    if (recording) {
      stopActiveRecorder()
      return
    }
    setRecError(null)
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === 'undefined'
    ) {
      setRecError('当前浏览器暂不支持直接录音，可点击右侧「选音频文件」上传一段声音')
      return
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      if (!mountedRef.current) {
        stream.getTracks().forEach((t) => t.stop())
        return
      }
      mediaStreamRef.current = stream
      const mime = pickRecorderMime()
      const recorder = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream)
      recChunksRef.current = []
      recStartMsRef.current = Date.now()
      setRecSeconds(0)

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) recChunksRef.current.push(ev.data)
      }

      recorder.onstop = () => {
        const chunks = recChunksRef.current
        const duration = Math.max(1, Math.round((Date.now() - recStartMsRef.current) / 1000))
        if (mediaStreamRef.current) {
          mediaStreamRef.current.getTracks().forEach((t) => t.stop())
          mediaStreamRef.current = null
        }
        mediaRecorderRef.current = null
        if (recTimerRef.current !== null) {
          window.clearInterval(recTimerRef.current)
          recTimerRef.current = null
        }
        if (!mountedRef.current || chunks.length === 0) {
          setRecording(false)
          return
        }
        const blobType = recorder.mimeType || mime || 'audio/webm'
        const blob = new Blob(chunks, { type: blobType })
        void blob.arrayBuffer().then((buf) => {
          if (!mountedRef.current) return
          const bytes = new Uint8Array(buf)
          clearPreviewAudio()
          if (typeof URL.createObjectURL === 'function') {
            const url = URL.createObjectURL(blob)
            previewUrlRef.current = url
            setPreviewAudioUrl(url)
          }
          setRecording(false)
          setEditing((prev) =>
            prev
              ? {
                  ...prev,
                  audioBytes: bytes,
                  audioMime: blobType,
                  audioDuration: duration,
                  removeAudio: false,
                }
              : prev,
          )
        })
      }

      mediaRecorderRef.current = recorder
      recorder.start()
      setRecording(true)
      recTimerRef.current = window.setInterval(() => {
        const elapsed = Math.floor((Date.now() - recStartMsRef.current) / 1000)
        setRecSeconds(elapsed)
        if (elapsed >= MAX_RECORD_SECONDS) {
          stopActiveRecorder()
        }
      }, 250)
    } catch {
      setRecError('未能获取麦克风权限，可改用右侧「选音频文件」上传一段声音')
      stopActiveRecorder()
    }
  }

  const handleAudioFilePicked = async (file: File | undefined) => {
    if (!file) return
    setRecError(null)
    if (file.size > MAX_AUDIO_BYTES) {
      setRecError('音频文件请控制在 5 MB 以内')
      return
    }
    const bytes = new Uint8Array(await file.arrayBuffer())
    clearPreviewAudio()
    if (typeof URL.createObjectURL === 'function') {
      const url = URL.createObjectURL(file)
      previewUrlRef.current = url
      setPreviewAudioUrl(url)
    }
    setEditing((prev) =>
      prev
        ? {
            ...prev,
            audioBytes: bytes,
            audioMime: file.type || 'audio/mpeg',
            audioDuration: Math.max(1, Math.round(file.size / 16_000)),
            removeAudio: false,
          }
        : prev,
    )
  }

  const handleEarlyOpen = (note: NoteEntry) => {
    if (armedEarlySource !== note.source) {
      setArmedEarlySource(note.source)
      if (armTimerRef.current !== null) window.clearTimeout(armTimerRef.current)
      armTimerRef.current = window.setTimeout(() => setArmedEarlySource(null), 3200)
      return
    }
    if (armTimerRef.current !== null) window.clearTimeout(armTimerRef.current)
    setArmedEarlySource(null)
    setOpenedEarly((prev) => ({ ...prev, [note.source]: true }))
    celebrate('提前拆开了这枚时光胶囊 ♥')
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!editing || saving || recording) return
    setSaving(true)
    setError(null)
    const isNew = !editing.source
    if (isNew) {
      pendingNewSourcesRef.current = new Set(notes.map((n) => n.source))
    }
    const res = await saveNote({
      author: role,
      source: editing.source,
      original: editing.original,
      title: editing.title,
      date: editing.date,
      unlockAt: editing.unlockAt,
      body: editing.body,
      ...(editing.audioBytes
        ? {
            audio: {
              bytes: editing.audioBytes,
              mime: editing.audioMime || 'audio/webm',
              duration: editing.audioDuration || 1,
            },
          }
        : editing.removeAudio
          ? { audio: null }
          : { keepAudio: true }),
    })
    setSaving(false)
    if (!res.ok) {
      if (isNew) pendingNewSourcesRef.current = null
      setError(
        res.reason === 'title'
          ? copy.darkroom.badTitle
          : res.reason === 'date'
            ? copy.darkroom.badDate
            : res.reason === 'locked'
              ? '正在同步或尚未校验，请稍等再试'
              : copy.darkroom.saveFailed,
      )
      return
    }
    clearPreviewAudio()
    celebrate(
      editing.unlockAt && editing.unlockAt > today
        ? `已用火漆封好，将于 ${formatDisplayDate(editing.unlockAt)} 启封 ✦`
        : editing.audioBytes
          ? '语音与信笺都一起收好啦 ♥'
          : '这封信已经好好收进匣子里啦 ♥',
    )
    setEditing(null)
  }

  const handleDelete = async (note: NoteEntry) => {
    if (deleting) return
    if (!armedDelete) {
      setArmedDelete(true)
      armTimerRef.current = window.setTimeout(() => setArmedDelete(false), 3200)
      return
    }
    if (armTimerRef.current !== null) window.clearTimeout(armTimerRef.current)
    setDeleting(true)
    setError(null)
    const res = await deleteNote(note.source)
    setDeleting(false)
    if (!res.ok) {
      setArmedDelete(false)
      setError('删除失败，请稍后重试')
      return
    }
    setArmedDelete(false)
    setMobileDetail(false)
  }

  const activeAudioUrl =
    selectedNote?.audioBlob && !isSealedNote(selectedNote) ? audioUrls[selectedNote.audioBlob] : ''

  const toggleVoicePlayback = async () => {
    const el = audioPlayerRef.current
    if (!el || !activeAudioUrl) return
    if (audioPlaying) {
      el.pause()
      setAudioPlaying(false)
      return
    }
    try {
      await el.play()
      setAudioPlaying(true)
    } catch {
      setAudioPlaying(false)
    }
  }

  return (
    <section data-testid="notes-view" className="sg-animate-in mx-auto max-w-6xl px-4 pb-28 pt-6 sm:px-6 md:pb-16">
      {/* Header */}
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4 border-b border-[var(--sg-line)] pb-6">
        <div>
          <p className="font-[var(--font-latin)] text-xs tracking-[0.24em] text-[var(--sg-ink-faint)] uppercase">
            Letters & Whispers
          </p>
          <h1 className="mt-1.5 text-2xl font-normal tracking-[0.12em] text-[var(--sg-ink)] sm:text-3xl">
            书简留言
          </h1>
          <p className="mt-1.5 text-sm text-[var(--sg-ink-soft)]">
            {notes.length > 0 ? `一共写了 ${notes.length} 封给彼此的信` : '写给你的话，一字一句都算数'}
          </p>
        </div>

        <button
          type="button"
          onClick={startNew}
          disabled={!canEdit}
          className="sg-btn-primary flex cursor-pointer items-center gap-2 rounded-full px-5 py-2.5 text-sm tracking-[0.14em]"
        >
          <span aria-hidden="true">+</span>
          <span>写一封信</span>
        </button>
      </div>

      {/* Empty and not editing */}
      {notes.length === 0 && !editing ? (
        <div className="sg-card mx-auto my-12 max-w-md rounded-3xl px-8 py-12 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[var(--sg-gold-soft)] text-xl text-[var(--sg-gold)]">
            ✎
          </div>
          <p className="mt-4 text-base tracking-wide text-[var(--sg-ink)]">还没有写下第一封信</p>
          <p className="mt-2 text-xs leading-relaxed text-[var(--sg-ink-soft)]">
            点击右上角「写一封信」，把此刻想说的话留下来
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[310px_1fr]">
          {/* Index Column */}
          <aside className={`space-y-2.5 ${mobileDetail ? 'hidden lg:block' : 'block'}`}>
            {sortedNotes.map((note) => {
              const active = !editing && selectedNote?.source === note.source
              const sealed = isSealedNote(note)
              const remainingDays = sealed && note.unlockAt ? daysUntilDate(note.unlockAt, today) : 0
              const preview = sealed ? '' : bodies[note.hash]?.trim().slice(0, 56) || ''
              return (
                <button
                  key={note.source}
                  type="button"
                  onClick={() => {
                    stopActiveRecorder()
                    clearPreviewAudio()
                    setEditing(null)
                    setArmedDelete(false)
                    setArmedEarlySource(null)
                    setError(null)
                    setSelectedSource(note.source)
                    setMobileDetail(true)
                    if (typeof window.scrollTo === 'function') {
                      window.scrollTo({ top: 0, behavior: 'smooth' })
                    }
                  }}
                  className={`w-full cursor-pointer rounded-2xl border p-4 text-left transition-all ${
                    active
                      ? 'border-[var(--sg-rose)] bg-[var(--sg-surface-solid)] shadow-sm'
                      : 'border-[var(--sg-line)] bg-[var(--sg-surface)] hover:border-[var(--sg-line-strong)] hover:bg-[var(--sg-surface-solid)]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex min-w-0 items-center gap-1.5 text-sm font-normal tracking-wide text-[var(--sg-ink)]">
                      <span className="truncate">{note.title}</span>
                      {note.audioBlob && !sealed && (
                        <span className="shrink-0 rounded-full bg-[var(--sg-gold-soft)] px-1.5 py-0.5 text-[10px] text-[var(--sg-gold)]">
                          ♪ 语音
                        </span>
                      )}
                    </span>
                    <span className="shrink-0 font-[var(--font-mono)] text-[10px] tracking-wider text-[var(--sg-ink-faint)]">
                      {formatDisplayDate(note.date)}
                    </span>
                  </div>
                  {sealed ? (
                    <p className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-[var(--sg-rose-soft)] px-2 py-0.5 text-[11px] text-[var(--sg-rose)]">
                      封缄 · 还有 {remainingDays} 天启封
                    </p>
                  ) : (
                    preview && (
                      <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-[var(--sg-ink-soft)]">
                        {preview}
                      </p>
                    )
                  )}
                </button>
              )
            })}
          </aside>

          {/* Stationery Reading / Writing Sheet */}
          <div className={`${mobileDetail || editing ? 'block' : 'hidden lg:block'}`}>
            {mobileDetail && !editing && (
              <div className="mb-3.5 flex items-center justify-between lg:hidden">
                <button
                  type="button"
                  data-testid="notes-back-to-list"
                  onClick={() => setMobileDetail(false)}
                  className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-full border border-[var(--sg-rose)]/40 bg-[var(--sg-rose-soft)] px-4 py-2 text-sm font-medium tracking-[0.12em] text-[var(--sg-rose)] shadow-sm transition-all hover:border-[var(--sg-rose)] hover:bg-[var(--sg-rose)] hover:text-[#fffaf5] active:scale-[0.98]"
                >
                  <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.75" className="h-4 w-4" aria-hidden="true">
                    <path d="M10 3.5 5.5 8 10 12.5" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                  <span>返回目录</span>
                </button>
                <span className="font-[var(--font-mono)] text-[11px] tracking-wider text-[var(--sg-ink-faint)]">
                  共 {sortedNotes.length} 封信
                </span>
              </div>
            )}

            <div className="sg-card min-h-[420px] rounded-[28px] px-6 py-7 sm:px-10 sm:py-9">
              {editing ? (
                <form onSubmit={(e) => void handleSave(e)} className="sg-note-editor space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--sg-line)] pb-4">
                    <input
                      type="text"
                      value={editing.title}
                      onChange={(e) => {
                        setEditing({ ...editing, title: e.target.value })
                        setError(null)
                      }}
                      placeholder="写下这封信的标题…"
                      aria-label="信件标题"
                      className="min-w-[200px] flex-1 bg-transparent text-xl tracking-wide text-[var(--sg-ink)] placeholder:text-[var(--sg-ink-faint)] focus:outline-none"
                    />
                    <div className="sg-input flex w-full max-w-[180px] items-center overflow-hidden rounded-xl px-3 py-1.5 sm:w-auto">
                      <input
                        type="date"
                        value={editing.date}
                        onChange={(e) => {
                          setEditing({ ...editing, date: e.target.value })
                          setError(null)
                        }}
                        aria-label="写信日期"
                        className="sg-date-native font-[var(--font-mono)] text-xs leading-5"
                      />
                    </div>
                  </div>

                  {/* Time-capsule unlock date */}
                  <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-[var(--sg-line)] bg-[var(--sg-bg-soft)]/50 px-3.5 py-2.5">
                    <div className="min-w-[160px] flex-1">
                      <label htmlFor="sg-note-unlock-at" className="block text-xs tracking-wider text-[var(--sg-ink-soft)]">
                        定时拆封（时光胶囊·选填）
                      </label>
                      <p className="mt-0.5 text-[11px] text-[var(--sg-ink-faint)]">
                        留空立即寄出；设未来日期将以火漆封缄，到期自动启封
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="sg-input flex w-[160px] items-center overflow-hidden rounded-xl px-2.5 py-1.5">
                        <input
                          id="sg-note-unlock-at"
                          type="date"
                          aria-label="定时拆封日期"
                          value={editing.unlockAt}
                          onChange={(e) => {
                            setEditing({ ...editing, unlockAt: e.target.value })
                            setError(null)
                          }}
                          className="sg-date-native font-[var(--font-mono)] text-xs leading-5"
                        />
                      </div>
                      {editing.unlockAt && (
                        <button
                          type="button"
                          onClick={() => setEditing({ ...editing, unlockAt: '' })}
                          className="cursor-pointer text-xs text-[var(--sg-ink-faint)] hover:text-[var(--sg-rose)]"
                        >
                          清除
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Voice postcard recorder / file attach */}
                  <div
                    data-testid="voice-recorder-bar"
                    className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--sg-line)] bg-[var(--sg-bg-soft)]/50 px-3.5 py-2.5 text-xs"
                  >
                    <input
                      ref={audioFileInputRef}
                      type="file"
                      accept="audio/*"
                      aria-label="选择语音文件"
                      className="hidden"
                      onChange={(e) => void handleAudioFilePicked(e.target.files?.[0])}
                    />

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleStartRecord()}
                        className={`cursor-pointer rounded-full px-3.5 py-1 text-xs tracking-wider transition-colors ${
                          recording
                            ? 'bg-[var(--sg-rose)] text-[#fffaf5] animate-pulse'
                            : 'border border-[var(--sg-line)] bg-[var(--sg-surface-solid)] text-[var(--sg-ink-soft)] hover:border-[var(--sg-rose)] hover:text-[var(--sg-rose)]'
                        }`}
                      >
                        {recording ? `■ 停止录音 (${formatDuration(recSeconds)})` : '♪ 录一段语音'}
                      </button>

                      {!recording && (
                        <button
                          type="button"
                          onClick={() => audioFileInputRef.current?.click()}
                          className="cursor-pointer rounded-full px-2.5 py-1 text-[11px] text-[var(--sg-ink-faint)] hover:text-[var(--sg-ink)]"
                        >
                          选音频文件
                        </button>
                      )}
                    </div>

                    {(editing.audioBytes || (editing.hasExistingAudio && !editing.removeAudio)) && (
                      <div className="flex items-center gap-2">
                        {previewAudioUrl && (
                          <audio controls src={previewAudioUrl} className="h-7 max-w-[170px]" />
                        )}
                        <span className="font-[var(--font-mono)] text-[11px] text-[var(--sg-gold)]">
                          ♪ {formatDuration(editing.audioDuration)}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            clearPreviewAudio()
                            setEditing({
                              ...editing,
                              audioBytes: undefined,
                              audioMime: undefined,
                              audioDuration: undefined,
                              removeAudio: true,
                            })
                          }}
                          className="cursor-pointer text-[11px] text-[var(--sg-ink-faint)] hover:text-[var(--sg-rose)]"
                        >
                          移除语音
                        </button>
                      </div>
                    )}
                  </div>

                  {recError && <p className="text-xs text-[var(--sg-rose)]">{recError}</p>}

                  <textarea
                    rows={9}
                    value={editing.body}
                    onChange={(e) => setEditing({ ...editing, body: e.target.value })}
                    placeholder="从这一行开始慢慢写…"
                    aria-label="信件正文"
                    className="w-full resize-y bg-transparent text-base leading-[1.95] tracking-wide text-[var(--sg-ink)] placeholder:text-[var(--sg-ink-faint)] focus:outline-none"
                  />

                  {error && <p role="alert" className="text-xs text-[var(--sg-rose)]">{error}</p>}

                  <div className="flex items-center justify-between border-t border-[var(--sg-line)] pt-4">
                    <span className="shrink-0 font-[var(--font-mono)] text-[11px] text-[var(--sg-ink-faint)]">
                      {editing.body.length} 字
                    </span>
                    <div className="flex items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => {
                          stopActiveRecorder()
                          clearPreviewAudio()
                          setEditing(null)
                          setError(null)
                          if (notes.length === 0) setMobileDetail(false)
                        }}
                        disabled={saving}
                        className="sg-btn-ghost cursor-pointer whitespace-nowrap rounded-full px-3 py-2 text-xs tracking-widest sm:px-5"
                      >
                        取消
                      </button>
                      <button
                        type="submit"
                        disabled={saving || recording}
                        className="sg-btn-primary cursor-pointer whitespace-nowrap rounded-full px-3 py-2 text-xs tracking-widest sm:px-6"
                      >
                        {saving ? '正在收好…' : '收好这封信'}
                      </button>
                    </div>
                  </div>
                </form>
              ) : selectedNote ? (
                isSealedNote(selectedNote) ? (
                  <article data-testid="sealed-letter-view" className="flex h-full flex-col justify-between">
                    <div className="flex flex-1 flex-col items-center justify-center py-8 text-center">
                      <div className="flex h-16 w-16 items-center justify-center rounded-full border-2 border-[#fffaf5]/35 bg-[var(--sg-rose)] text-xl tracking-widest text-[#fffaf5] shadow-md">
                        拾
                      </div>
                      <p className="mt-4 font-[var(--font-latin)] text-[11px] tracking-[0.26em] text-[var(--sg-ink-faint)] uppercase">
                        Sealed Time Capsule
                      </p>
                      <h2 className="mt-2 text-xl tracking-wide text-[var(--sg-ink)] sm:text-2xl">
                        {selectedNote.title}
                      </h2>
                      <p className="mt-3 rounded-full bg-[var(--sg-rose-soft)] px-4 py-1.5 text-xs tracking-wider text-[var(--sg-rose)]">
                        距 {formatDisplayDate(selectedNote.unlockAt ?? '')} 自动启封还有{' '}
                        {daysUntilDate(selectedNote.unlockAt ?? today, today)} 天
                      </p>
                      <p className="mt-3 max-w-sm text-xs leading-relaxed text-[var(--sg-ink-soft)]">
                        写于 {formatDisplayDate(selectedNote.date)} · 到达约定那一天，火漆会悄悄化开，这封信就会展现在你眼前。
                      </p>
                      <button
                        type="button"
                        onClick={() => handleEarlyOpen(selectedNote)}
                        className={`mt-6 cursor-pointer rounded-full border px-5 py-2 text-xs tracking-widest transition-colors ${
                          armedEarlySource === selectedNote.source
                            ? 'border-[var(--sg-rose)] bg-[var(--sg-rose)] text-[#fffaf5]'
                            : 'border-[var(--sg-line-strong)] bg-[var(--sg-surface)] text-[var(--sg-ink-soft)] hover:border-[var(--sg-rose)] hover:text-[var(--sg-rose)]'
                        }`}
                      >
                        {armedEarlySource === selectedNote.source ? '确认提前拆开这封信？' : '提前拆封'}
                      </button>
                    </div>

                    {(mobileDetail || canEdit) && (
                      <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--sg-line)] pt-5">
                        {mobileDetail ? (
                          <button
                            type="button"
                            onClick={() => setMobileDetail(false)}
                            className="sg-btn-ghost inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-full px-4 py-1.5 text-xs tracking-widest lg:hidden"
                          >
                            <span>返回目录</span>
                          </button>
                        ) : (
                          <span className="hidden lg:inline" />
                        )}
                        {canEdit && (
                          <button
                            type="button"
                            onClick={() => void handleDelete(selectedNote)}
                            disabled={deleting}
                            className={`ml-auto cursor-pointer rounded-full border px-4 py-1.5 text-xs tracking-widest transition-colors ${
                              armedDelete
                                ? 'border-[var(--sg-rose)] bg-[var(--sg-rose)] text-[#fffaf5]'
                                : 'border-[var(--sg-line)] text-[var(--sg-ink-faint)] hover:border-[var(--sg-rose)] hover:text-[var(--sg-rose)]'
                            }`}
                          >
                            {deleting ? '正在删除…' : armedDelete ? '确认删除？' : '删除'}
                          </button>
                        )}
                      </div>
                    )}
                  </article>
                ) : (
                  <article className="flex h-full flex-col justify-between">
                    <div>
                      <div className="flex flex-wrap items-baseline justify-between gap-3 border-b border-[var(--sg-line)] pb-5">
                        <div>
                          <h2 className="text-xl tracking-wide text-[var(--sg-ink)] sm:text-2xl">
                            {selectedNote.title}
                          </h2>
                          {selectedNote.unlockAt && (
                            <p className="mt-1.5 text-[11px] tracking-wider text-[var(--sg-gold)]">
                              ✦ 时光胶囊已于 {formatDisplayDate(selectedNote.unlockAt)} 如约启封
                            </p>
                          )}
                        </div>
                        <span className="flex items-center gap-1 font-[var(--font-mono)] text-xs tracking-widest text-[var(--sg-gold)]">
                          {formatDisplayDate(selectedNote.date)}
                          <Favorite label="信件" id={'note/' + selectedNote.source} />
                        </span>
                      </div>

                      {/* Voice postcard player */}
                      {selectedNote.audioBlob && (
                        <div
                          data-testid="voice-note-player"
                          className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--sg-line)] bg-[var(--sg-bg-soft)]/70 px-4 py-3"
                        >
                          <div className="flex items-center gap-3">
                            <button
                              type="button"
                              disabled={!activeAudioUrl}
                              onClick={() => void toggleVoicePlayback()}
                              aria-label={audioPlaying ? '暂停语音小纸条' : '播放语音小纸条'}
                              className="sg-btn-primary flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-xs"
                            >
                              {audioPlaying ? '❚❚' : '▶'}
                            </button>
                            <div>
                              <p className="text-xs font-medium tracking-wider text-[var(--sg-ink)]">
                                附带语音小纸条
                              </p>
                              <p className="mt-0.5 font-[var(--font-mono)] text-[11px] text-[var(--sg-ink-faint)]">
                                {activeAudioUrl
                                  ? `${formatDuration(selectedNote.audioDuration)} · 端到端加密录音`
                                  : failedAudioBlobs[selectedNote.audioBlob]
                                    ? '语音读取失败'
                                    : '正在解码语音…'}
                              </p>
                            </div>
                          </div>

                          {activeAudioUrl ? (
                            <audio
                              ref={audioPlayerRef}
                              src={activeAudioUrl}
                              onEnded={() => setAudioPlaying(false)}
                              onPause={() => setAudioPlaying(false)}
                              onPlay={() => setAudioPlaying(true)}
                              className="hidden"
                            />
                          ) : failedAudioBlobs[selectedNote.audioBlob] ? (
                            <button
                              type="button"
                              onClick={() => {
                                setFailedAudioBlobs((prev) => {
                                  const next = { ...prev }
                                  delete next[selectedNote.audioBlob!]
                                  return next
                                })
                                setRetryTick((t) => t + 1)
                              }}
                              className="sg-btn-ghost cursor-pointer rounded-full px-3 py-1 text-xs"
                            >
                              重试
                            </button>
                          ) : null}
                        </div>
                      )}

                      <div className="mt-6 whitespace-pre-wrap text-[16.5px] leading-[1.98] tracking-wide text-[var(--sg-ink)]">
                        {bodies[selectedNote.hash] !== undefined ? (
                          bodies[selectedNote.hash] || <span className="text-[var(--sg-ink-faint)]">这封信暂时还是空白的。</span>
                        ) : failedHashes[selectedNote.hash] ? (
                          <div className="flex items-center gap-3 text-sm text-[var(--sg-rose)]">
                            <span>信件内容暂未读取成功</span>
                            <button
                              type="button"
                              onClick={() => {
                                setFailedHashes((prev) => {
                                  const next = { ...prev }
                                  delete next[selectedNote.hash]
                                  return next
                                })
                                setRetryTick((t) => t + 1)
                              }}
                              className="sg-btn-ghost cursor-pointer rounded-full px-3 py-1 text-xs"
                            >
                              重新加载
                            </button>
                          </div>
                        ) : (
                          <span className="text-sm text-[var(--sg-ink-faint)]">正在展开信纸…</span>
                        )}
                      </div>
                    </div>

                    {error && <p role="alert" className="mt-4 text-xs text-[var(--sg-rose)]">{error}</p>}

                    {(mobileDetail || canEdit) && (
                      <div className="mt-10 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--sg-line)] pt-5">
                        {mobileDetail ? (
                          <button
                            type="button"
                            onClick={() => setMobileDetail(false)}
                            className="sg-btn-ghost inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-full px-4 py-1.5 text-xs tracking-widest lg:hidden"
                          >
                            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" className="h-3.5 w-3.5" aria-hidden="true">
                              <path d="M10 3.5 5.5 8 10 12.5" strokeLinecap="round" strokeLinejoin="round" />
                            </svg>
                            <span>返回目录</span>
                          </button>
                        ) : (
                          <span className="hidden lg:inline" />
                        )}

                        {canEdit && (
                          <div className="ml-auto flex items-center gap-2.5">
                            <button
                              type="button"
                              onClick={() => void handleDelete(selectedNote)}
                              disabled={deleting}
                              className={`cursor-pointer rounded-full border px-4 py-1.5 text-xs tracking-widest transition-colors ${
                                armedDelete
                                  ? 'border-[var(--sg-rose)] bg-[var(--sg-rose)] text-[#fffaf5]'
                                  : 'border-[var(--sg-line)] text-[var(--sg-ink-faint)] hover:border-[var(--sg-rose)] hover:text-[var(--sg-rose)]'
                              }`}
                            >
                              {deleting ? '正在删除…' : armedDelete ? '确认删除？' : '删除'}
                            </button>
                            <button
                              type="button"
                              onClick={() => startEdit(selectedNote)}
                              className="sg-btn-ghost cursor-pointer rounded-full px-5 py-1.5 text-xs tracking-widest"
                            >
                              编辑
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </article>
                )
              ) : null}
            </div>
          </div>
        </div>
      )}
    </section>
  )
}
