import { useEffect, useMemo, useRef, useState } from 'react'
import { copy } from '../../config/copy'
import { useDarkroomVault } from '../../darkroom/VaultBridge'
import type { NoteEntry } from '../../vault/types'
import { formatDisplayDate, todayLocalIso } from '../lib/imagePrep'
import { usePet } from '../pet/PetContext'

type EditorState = {
  source?: string
  title: string
  date: string
  body: string
}

export function NotesView() {
  const { notes, readBlob, saveNote, deleteNote, canEdit } = useDarkroomVault()
  const { celebrate, pendingNoteSource, clearPendingNote } = usePet()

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
  const [retryTick, setRetryTick] = useState(0)
  const [editing, setEditing] = useState<EditorState | null>(null)
  const [saving, setSaving] = useState(false)
  const [armedDelete, setArmedDelete] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const mountedRef = useRef(true)
  const bodiesRef = useRef(bodies)
  bodiesRef.current = bodies
  const pendingBlobsRef = useRef<Set<string>>(new Set())
  const pendingNewSourcesRef = useRef<Set<string> | null>(null)
  const armTimerRef = useRef<number | null>(null)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      if (armTimerRef.current !== null) window.clearTimeout(armTimerRef.current)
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

  // Lazily decrypt notes (StrictMode-safe: uses mountedRef instead of local effect closure)
  useEffect(() => {
    sortedNotes.forEach((n) => {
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
  }, [sortedNotes, readBlob, retryTick])

  const selectedNote: NoteEntry | undefined = sortedNotes.find((n) => n.source === selectedSource) ?? sortedNotes[0]

  const startNew = () => {
    setArmedDelete(false)
    setError(null)
    setEditing({ title: '', date: todayLocalIso(), body: '' })
    setMobileDetail(true)
  }

  const startEdit = (note: NoteEntry) => {
    setArmedDelete(false)
    setError(null)
    setEditing({
      source: note.source,
      title: note.title,
      date: note.date,
      body: bodies[note.hash] ?? '',
    })
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!editing || saving) return
    setSaving(true)
    setError(null)
    const isNew = !editing.source
    if (isNew) {
      pendingNewSourcesRef.current = new Set(notes.map((n) => n.source))
    }
    const res = await saveNote({
      source: editing.source,
      title: editing.title,
      date: editing.date,
      body: editing.body,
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
    celebrate('这封信已经好好收进匣子里啦 ♥')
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
              const preview = bodies[note.hash]?.trim().slice(0, 56) || ''
              return (
                <button
                  key={note.source}
                  type="button"
                  onClick={() => {
                    setEditing(null)
                    setArmedDelete(false)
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
                    <span className="truncate text-sm font-normal tracking-wide text-[var(--sg-ink)]">
                      {note.title}
                    </span>
                    <span className="shrink-0 font-[var(--font-mono)] text-[10px] tracking-wider text-[var(--sg-ink-faint)]">
                      {formatDisplayDate(note.date)}
                    </span>
                  </div>
                  {preview && (
                    <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-[var(--sg-ink-soft)]">
                      {preview}
                    </p>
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
                <form onSubmit={(e) => void handleSave(e)} className="space-y-5">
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

                  <textarea
                    rows={11}
                    value={editing.body}
                    onChange={(e) => setEditing({ ...editing, body: e.target.value })}
                    placeholder="从这一行开始慢慢写…"
                    aria-label="信件正文"
                    className="w-full resize-y bg-transparent text-base leading-[1.95] tracking-wide text-[var(--sg-ink)] placeholder:text-[var(--sg-ink-faint)] focus:outline-none"
                  />

                  {error && <p role="alert" className="text-xs text-[var(--sg-rose)]">{error}</p>}

                  <div className="flex items-center justify-between border-t border-[var(--sg-line)] pt-4">
                    <span className="font-[var(--font-mono)] text-[11px] text-[var(--sg-ink-faint)]">
                      {editing.body.length} 字
                    </span>
                    <div className="flex items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => {
                          setEditing(null)
                          setError(null)
                          if (notes.length === 0) setMobileDetail(false)
                        }}
                        disabled={saving}
                        className="sg-btn-ghost cursor-pointer rounded-full px-5 py-2 text-xs tracking-widest"
                      >
                        取消
                      </button>
                      <button
                        type="submit"
                        disabled={saving}
                        className="sg-btn-primary cursor-pointer rounded-full px-6 py-2 text-xs tracking-widest"
                      >
                        {saving ? '正在收好…' : '收好这封信'}
                      </button>
                    </div>
                  </div>
                </form>
              ) : selectedNote ? (
                <article className="flex h-full flex-col justify-between">
                  <div>
                    <div className="flex flex-wrap items-baseline justify-between gap-3 border-b border-[var(--sg-line)] pb-5">
                      <h2 className="text-xl tracking-wide text-[var(--sg-ink)] sm:text-2xl">
                        {selectedNote.title}
                      </h2>
                      <span className="font-[var(--font-mono)] text-xs tracking-widest text-[var(--sg-gold)]">
                        {formatDisplayDate(selectedNote.date)}
                      </span>
                    </div>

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
              ) : null}
            </div>
          </div>
        </div>
      )}
    </section>
  )
}
