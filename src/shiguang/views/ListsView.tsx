import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { copy } from '../../config/copy'
import { useDarkroomVault } from '../../darkroom/VaultBridge'
import type { ListContent, ListEntry, PhotoEntry } from '../../vault/types'
import { getOrCreateBlobUrl, peekBlobUrl } from '../lib/blobUrlCache'
import { formatDisplayDate, todayLocalIso } from '../lib/imagePrep'
import { usePet } from '../pet/PetContext'

interface MemoryEditorState {
  list: ListEntry
  index: number
  itemText: string
  photoSource: string
  memoryNote: string
}

interface DrawCandidate {
  list: ListEntry
  index: number
  text: string
}

export function ListsView() {
  const { lists, photos, readBlob, saveList, deleteList, toggleListItem, canEdit } = useDarkroomVault()
  const { celebrate, requestOpenPhoto } = usePet()

  const [contents, setContents] = useState<Record<string, ListContent>>({})
  const [failedHashes, setFailedHashes] = useState<Record<string, boolean>>({})
  const [retryTick, setRetryTick] = useState(0)
  const [thumbUrls, setThumbUrls] = useState<Record<string, string>>(() => {
    const initial: Record<string, string> = {}
    photos.forEach((p) => {
      const cached = peekBlobUrl(p.thumb)
      if (cached) initial[p.thumb] = cached.url
    })
    return initial
  })

  const [draftItems, setDraftItems] = useState<Record<string, string>>({})
  const [creating, setCreating] = useState(false)
  const [newTitle, setNewTitle] = useState('')
  const [armedDeleteSource, setArmedDeleteSource] = useState<string | null>(null)
  const [busySource, setBusySource] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const [justCompleted, setJustCompleted] = useState<{
    list: ListEntry
    index: number
    itemText: string
  } | null>(null)
  const [memoryEditor, setMemoryEditor] = useState<MemoryEditorState | null>(null)
  const [drawOpen, setDrawOpen] = useState(false)
  const [drawScope, setDrawScope] = useState<string>('all')
  const [drawnWish, setDrawnWish] = useState<DrawCandidate | null>(null)

  const mountedRef = useRef(true)
  const contentsRef = useRef(contents)
  contentsRef.current = contents
  const thumbUrlsRef = useRef(thumbUrls)
  thumbUrlsRef.current = thumbUrls
  const pendingRef = useRef<Set<string>>(new Set())
  const armTimerRef = useRef<number | null>(null)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      if (armTimerRef.current !== null) window.clearTimeout(armTimerRef.current)
    }
  }, [])

  // Lazily decrypt each list JSON (StrictMode-safe: uses mountedRef instead of local effect closure)
  useEffect(() => {
    lists.forEach((l) => {
      if (contentsRef.current[l.hash] !== undefined || pendingRef.current.has(l.hash)) return
      pendingRef.current.add(l.hash)
      readBlob(l.blob)
        .then((bytes) => {
          pendingRef.current.delete(l.hash)
          if (!mountedRef.current) return
          const parsed = JSON.parse(new TextDecoder().decode(bytes)) as ListContent
          setFailedHashes((prev) => {
            if (!prev[l.hash]) return prev
            const next = { ...prev }
            delete next[l.hash]
            return next
          })
          setContents((prev) => ({
            ...prev,
            [l.hash]: Array.isArray(parsed?.items) ? parsed : { items: [] },
          }))
        })
        .catch(() => {
          pendingRef.current.delete(l.hash)
          if (!mountedRef.current) return
          setFailedHashes((prev) => ({ ...prev, [l.hash]: true }))
        })
    })
  }, [lists, readBlob, retryTick])

  // Hydrate photo thumbnails needed by wish memory chips / picker
  const referencedPhotoSources = useMemo(() => {
    const set = new Set<string>()
    lists.forEach((l) => {
      contents[l.hash]?.items.forEach((it) => {
        if (it.photoSource) set.add(it.photoSource)
      })
    })
    return set
  }, [lists, contents])

  useEffect(() => {
    const needed = memoryEditor
      ? photos
      : photos.filter((p) => referencedPhotoSources.has(p.source))
    needed.forEach((p) => {
      const cached = peekBlobUrl(p.thumb)
      if (cached) {
        if (!thumbUrlsRef.current[p.thumb]) {
          setThumbUrls((prev) => ({ ...prev, [p.thumb]: cached.url }))
        }
        return
      }
      getOrCreateBlobUrl(p.thumb, () => readBlob(p.thumb))
        .then((entry) => {
          if (!mountedRef.current || !entry) return
          setThumbUrls((prev) => (prev[p.thumb] === entry.url ? prev : { ...prev, [p.thumb]: entry.url }))
        })
        .catch(() => {
          /* ignore broken thumbnail */
        })
    })
  }, [photos, referencedPhotoSources, memoryEditor, readBlob])

  const photoBySource = useMemo(() => {
    const map = new Map<string, { photo: PhotoEntry; index: number }>()
    photos.forEach((photo, index) => map.set(photo.source, { photo, index }))
    return map
  }, [photos])

  const totalStats = lists.reduce(
    (acc, l) => {
      const items = contents[l.hash]?.items ?? []
      acc.total += items.length
      acc.done += items.filter((it) => it.done).length
      return acc
    },
    { done: 0, total: 0 },
  )

  const incompleteCandidates = useMemo<DrawCandidate[]>(() => {
    const pool: DrawCandidate[] = []
    lists.forEach((list) => {
      const items = contents[list.hash]?.items ?? []
      items.forEach((item, index) => {
        if (!item.done) pool.push({ list, index, text: item.text })
      })
    })
    return pool
  }, [lists, contents])

  const pickRandomWish = (scope: string): DrawCandidate | null => {
    const scoped =
      scope === 'all'
        ? incompleteCandidates
        : incompleteCandidates.filter((c) => c.list.source === scope)
    if (scoped.length === 0) return null
    if (scoped.length === 1) return scoped[0]
    const filtered =
      drawnWish && scoped.some((c) => c.list.source !== drawnWish.list.source || c.index !== drawnWish.index)
        ? scoped.filter((c) => c.list.source !== drawnWish.list.source || c.index !== drawnWish.index)
        : scoped
    return filtered[Math.floor(Math.random() * filtered.length)] ?? scoped[0]
  }

  const openDrawModal = () => {
    const initialScope = 'all'
    setDrawScope(initialScope)
    setDrawnWish(pickRandomWish(initialScope))
    setDrawOpen(true)
  }

  const handleCreateList = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!newTitle.trim() || busySource) {
      if (!newTitle.trim()) setError(copy.darkroom.badTitle)
      return
    }
    setBusySource('__new__')
    setError(null)
    const res = await saveList({ title: newTitle.trim(), items: [] })
    setBusySource(null)
    if (!res.ok) {
      setError(res.reason === 'locked' ? '正在同步或尚未校验，请稍等再试' : copy.darkroom.saveFailed)
      return
    }
    setNewTitle('')
    setCreating(false)
    celebrate('添了一份新的共同心愿 ✦')
  }

  const handleToggle = async (list: ListEntry, index: number, currentDone: boolean) => {
    if (!canEdit || busySource) return
    const items = contents[list.hash]?.items ?? []
    setBusySource(list.source)
    setError(null)
    const res = await toggleListItem(list.source, index, !currentDone)
    setBusySource(null)
    if (!res.ok) {
      setError(res.reason === 'locked' ? '正在同步或尚未校验，请稍等再试' : copy.darkroom.saveFailed)
      return
    }
    if (!currentDone) {
      celebrate('又一起实现了一个心愿 ♥')
      if (items[index]) {
        setJustCompleted({ list, index, itemText: items[index].text })
      }
    }
  }

  const handleAddItem = async (list: ListEntry) => {
    const text = (draftItems[list.source] ?? '').trim()
    if (!text || !canEdit || busySource) return
    const current = contents[list.hash]?.items ?? []
    setBusySource(list.source)
    setError(null)
    const res = await saveList({
      source: list.source,
      title: list.title,
      items: [...current, { text, done: false }],
    })
    setBusySource(null)
    if (!res.ok) {
      setError(res.reason === 'locked' ? '正在同步或尚未校验，请稍等再试' : copy.darkroom.saveFailed)
      return
    }
    setDraftItems((prev) => ({ ...prev, [list.source]: '' }))
    celebrate('小心愿已记进清单啦 ✦')
  }

  const handleRemoveItem = async (list: ListEntry, index: number) => {
    if (!canEdit || busySource) return
    const current = contents[list.hash]?.items ?? []
    const next = current.filter((_, i) => i !== index)
    setBusySource(list.source)
    setError(null)
    const res = await saveList({ source: list.source, title: list.title, items: next })
    setBusySource(null)
    if (!res.ok) setError(copy.darkroom.saveFailed)
  }

  const handleDeleteList = async (list: ListEntry) => {
    if (!canEdit || busySource) return
    if (armedDeleteSource !== list.source) {
      setArmedDeleteSource(list.source)
      if (armTimerRef.current !== null) window.clearTimeout(armTimerRef.current)
      armTimerRef.current = window.setTimeout(() => setArmedDeleteSource(null), 3200)
      return
    }
    if (armTimerRef.current !== null) window.clearTimeout(armTimerRef.current)
    setBusySource(list.source)
    setError(null)
    const res = await deleteList(list.source)
    setBusySource(null)
    setArmedDeleteSource(null)
    if (!res.ok) setError('删除清单失败，请稍后重试')
  }

  const openMemoryEditor = (list: ListEntry, index: number) => {
    const item = contents[list.hash]?.items[index]
    if (!item) return
    setJustCompleted(null)
    setMemoryEditor({
      list,
      index,
      itemText: item.text,
      photoSource: item.photoSource ?? '',
      memoryNote: item.memoryNote ?? '',
    })
  }

  const handleSaveMemory = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!memoryEditor || !canEdit || busySource) return
    const current = contents[memoryEditor.list.hash]?.items ?? []
    const next = current.map((item, idx) =>
      idx === memoryEditor.index
        ? {
            ...item,
            photoSource: memoryEditor.photoSource.trim(),
            memoryNote: memoryEditor.memoryNote.trim(),
            doneDate: item.doneDate || todayLocalIso(),
          }
        : item,
    )
    setBusySource(memoryEditor.list.source)
    setError(null)
    const res = await saveList({
      source: memoryEditor.list.source,
      title: memoryEditor.list.title,
      items: next,
    })
    setBusySource(null)
    if (!res.ok) {
      setError(res.reason === 'locked' ? '正在同步或尚未校验，请稍等再试' : copy.darkroom.saveFailed)
      return
    }
    setMemoryEditor(null)
    celebrate('把实现的心愿和回忆牵在一起啦 ♥')
  }

  const scopedDrawCount =
    drawScope === 'all'
      ? incompleteCandidates.length
      : incompleteCandidates.filter((c) => c.list.source === drawScope).length

  return (
    <section data-testid="lists-view" className="sg-animate-in mx-auto max-w-6xl px-4 pb-28 pt-6 sm:px-6 md:pb-16">
      {/* Header */}
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4 border-b border-[var(--sg-line)] pb-6">
        <div>
          <p className="font-[var(--font-latin)] text-xs tracking-[0.24em] text-[var(--sg-ink-faint)] uppercase">
            Wishes Together
          </p>
          <h1 className="mt-1.5 text-2xl font-normal tracking-[0.12em] text-[var(--sg-ink)] sm:text-3xl">
            心愿清单
          </h1>
          <p className="mt-1.5 text-sm text-[var(--sg-ink-soft)]">
            {totalStats.total > 0
              ? `共 ${lists.length} 份清单 · 已一起完成 ${totalStats.done} / ${totalStats.total} 件小事`
              : '一起想去的地方、想吃的店、想做的小事'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            data-testid="wish-draw-btn"
            onClick={openDrawModal}
            disabled={incompleteCandidates.length === 0}
            title={incompleteCandidates.length === 0 ? '所有心愿都实现啦' : '随机抽取一个未完成的心愿'}
            className="sg-btn-ghost flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-2.5 text-xs tracking-[0.12em] sm:text-sm"
          >
            <span aria-hidden="true" className="text-[var(--sg-gold)]">✦</span>
            <span>替我们决定</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setCreating((v) => !v)
              setError(null)
            }}
            disabled={!canEdit}
            className="sg-btn-primary flex cursor-pointer items-center gap-2 rounded-full px-5 py-2.5 text-sm tracking-[0.14em]"
          >
            <span aria-hidden="true">+</span>
            <span>新建清单</span>
          </button>
        </div>
      </div>

      {/* Gentle prompt bar right after checking off a wish */}
      {justCompleted && (
        <div
          data-testid="wish-completed-prompt"
          className="sg-card sg-animate-in mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border-[var(--sg-rose)]/30 bg-[var(--sg-rose-soft)]/50 px-4 py-3 text-xs text-[var(--sg-ink)]"
        >
          <span>
            ✦ 「<strong>{justCompleted.itemText}</strong>」完成啦！要不要关联一张纪念照片或写句感言？
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => openMemoryEditor(justCompleted.list, justCompleted.index)}
              className="sg-btn-primary cursor-pointer rounded-full px-3.5 py-1 text-[11px] tracking-wider"
            >
              关联回忆
            </button>
            <button
              type="button"
              onClick={() => setJustCompleted(null)}
              className="cursor-pointer rounded-full px-2.5 py-1 text-[11px] text-[var(--sg-ink-soft)] hover:text-[var(--sg-ink)]"
            >
              暂不
            </button>
          </div>
        </div>
      )}

      {/* Inline new list composer */}
      {creating && (
        <form
          onSubmit={(e) => void handleCreateList(e)}
          className="sg-card sg-animate-in mb-6 flex flex-wrap items-center gap-3 rounded-2xl p-4 sm:p-5"
        >
          <input
            type="text"
            value={newTitle}
            onChange={(e) => {
              setNewTitle(e.target.value)
              setError(null)
            }}
            placeholder="给新清单起个名字（例如：秋天一起去做的事）…"
            aria-label="新清单名称"
            className="sg-input min-w-[200px] flex-1 rounded-xl px-4 py-2 text-sm"
          />
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setCreating(false)}
              className="sg-btn-ghost cursor-pointer rounded-full px-4 py-2 text-xs tracking-widest"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={busySource === '__new__'}
              className="sg-btn-primary cursor-pointer rounded-full px-5 py-2 text-xs tracking-widest"
            >
              {busySource === '__new__' ? '创建中…' : '创建'}
            </button>
          </div>
        </form>
      )}

      {error && (
        <p role="alert" className="mb-4 text-xs text-[var(--sg-rose)]">
          {error}
        </p>
      )}

      {lists.length === 0 ? (
        <div className="sg-card mx-auto my-12 max-w-md rounded-3xl px-8 py-12 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[var(--sg-sage-soft)] text-xl text-[var(--sg-sage)]">
            ✓
          </div>
          <p className="mt-4 text-base tracking-wide text-[var(--sg-ink)]">还没有清单</p>
          <p className="mt-2 text-xs leading-relaxed text-[var(--sg-ink-soft)]">
            建一份清单，把想一起看的海、想吃的夜宵都放进来
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          {lists.map((list) => {
            const content = contents[list.hash]
            const items = content?.items ?? []
            const doneCount = items.filter((it) => it.done).length
            const pct = items.length > 0 ? Math.round((doneCount / items.length) * 100) : 0
            const armed = armedDeleteSource === list.source
            const draft = draftItems[list.source] ?? ''

            return (
              <div key={list.source} className="sg-card flex flex-col justify-between rounded-[26px] p-5 sm:p-6">
                <div>
                  {/* Card title + progress */}
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h2 className="text-lg tracking-wide text-[var(--sg-ink)]">{list.title}</h2>
                      {content ? (
                        <p className="mt-1 font-[var(--font-mono)] text-[11px] tracking-wider text-[var(--sg-ink-faint)]">
                          {doneCount} / {items.length} 已完成
                        </p>
                      ) : failedHashes[list.hash] ? (
                        <div className="mt-1 flex items-center gap-2 text-[11px] text-[var(--sg-rose)]">
                          <span>读取失败</span>
                          <button
                            type="button"
                            onClick={() => {
                              setFailedHashes((prev) => {
                                const next = { ...prev }
                                delete next[list.hash]
                                return next
                              })
                              setRetryTick((t) => t + 1)
                            }}
                            className="cursor-pointer underline"
                          >
                            重试
                          </button>
                        </div>
                      ) : (
                        <p className="mt-1 font-[var(--font-mono)] text-[11px] tracking-wider text-[var(--sg-ink-faint)]">
                          正在打开…
                        </p>
                      )}
                    </div>

                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => void handleDeleteList(list)}
                        disabled={busySource === list.source}
                        className={`cursor-pointer rounded-full border px-3 py-1 text-[11px] tracking-wider transition-colors ${
                          armed
                            ? 'border-[var(--sg-rose)] bg-[var(--sg-rose)] text-[#fffaf5]'
                            : 'border-[var(--sg-line)] text-[var(--sg-ink-faint)] hover:border-[var(--sg-rose)] hover:text-[var(--sg-rose)]'
                        }`}
                      >
                        {armed ? '确认删除？' : '删除'}
                      </button>
                    )}
                  </div>

                  {/* Slim gradient progress bar */}
                  <div className="mt-3.5 h-1.5 w-full overflow-hidden rounded-full bg-[var(--sg-bg-soft)]">
                    <div
                      className="h-full rounded-full transition-all duration-500 ease-out"
                      style={{
                        width: `${pct}%`,
                        background: 'linear-gradient(90deg, var(--sg-rose), var(--sg-gold), var(--sg-sage))',
                      }}
                    />
                  </div>

                  {/* Items */}
                  <ul className="mt-4 divide-y divide-[var(--sg-line)]">
                    {items.map((item, idx) => {
                      const linked = item.photoSource ? photoBySource.get(item.photoSource) : undefined
                      const linkedThumb = linked ? thumbUrls[linked.photo.thumb] : ''
                      const hasMemory = Boolean(linked || item.memoryNote)

                      return (
                        <li key={idx} className="py-2.5">
                          <div className="group flex items-center gap-3">
                            <button
                              type="button"
                              role="checkbox"
                              aria-checked={item.done}
                              aria-label={item.text}
                              disabled={!canEdit || busySource === list.source}
                              onClick={() => void handleToggle(list, idx, item.done)}
                              className={`flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded-md border transition-all ${
                                item.done
                                  ? 'border-[var(--sg-rose)] bg-[var(--sg-rose)] text-[#fffaf5]'
                                  : 'border-[var(--sg-line-strong)] bg-transparent hover:border-[var(--sg-rose)]'
                              }`}
                            >
                              {item.done && (
                                <svg viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-3 w-3" aria-hidden="true">
                                  <path d="M2.5 6.2 5 8.7 9.5 3.5" strokeLinecap="round" strokeLinejoin="round" />
                                </svg>
                              )}
                            </button>

                            <span
                              className={`flex-1 text-sm leading-relaxed transition-colors ${
                                item.done ? 'text-[var(--sg-ink-faint)] line-through' : 'text-[var(--sg-ink)]'
                              }`}
                            >
                              {item.text}
                            </span>

                            {item.done && canEdit && (
                              <button
                                type="button"
                                onClick={() => openMemoryEditor(list, idx)}
                                aria-label={`为${item.text}关联回忆`}
                                className="cursor-pointer rounded-full border border-[var(--sg-line)] px-2 py-0.5 text-[10px] text-[var(--sg-ink-soft)] transition-colors hover:border-[var(--sg-gold)] hover:text-[var(--sg-gold)]"
                              >
                                {hasMemory ? '编辑回忆' : '关联照片'}
                              </button>
                            )}

                            {canEdit && (
                              <button
                                type="button"
                                onClick={() => void handleRemoveItem(list, idx)}
                                disabled={busySource === list.source}
                                aria-label={`移除 ${item.text}`}
                                className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-xs text-[var(--sg-ink-faint)] opacity-0 transition-opacity hover:bg-[var(--sg-bg-soft)] hover:text-[var(--sg-rose)] group-hover:opacity-100 focus:opacity-100"
                              >
                                ×
                              </button>
                            )}
                          </div>

                          {hasMemory && (
                            <div
                              data-testid="wish-memory-chip"
                              className="ml-8 mt-2 flex items-center gap-2.5 rounded-xl border border-[var(--sg-line)] bg-[var(--sg-bg-soft)]/60 p-2"
                            >
                              {linked && (
                                <button
                                  type="button"
                                  onClick={() => requestOpenPhoto(linked.index)}
                                  aria-label={`查看关联照片：${linked.photo.caption || '拾光照片'}`}
                                  className="h-9 w-9 shrink-0 cursor-pointer overflow-hidden rounded-lg bg-[var(--sg-bg-soft)] ring-1 ring-[var(--sg-line)] transition-transform hover:scale-105"
                                >
                                  {linkedThumb ? (
                                    <img
                                      src={linkedThumb}
                                      alt={linked.photo.caption || '关联照片'}
                                      className="h-full w-full object-cover"
                                    />
                                  ) : (
                                    <span className="flex h-full w-full items-center justify-center text-[10px] text-[var(--sg-gold)]">
                                      ✦
                                    </span>
                                  )}
                                </button>
                              )}
                              <div className="min-w-0 flex-1 text-[11px] leading-snug">
                                {item.memoryNote && (
                                  <p className="text-[var(--sg-ink)]">{item.memoryNote}</p>
                                )}
                                <p className="text-[var(--sg-ink-faint)]">
                                  {linked ? `${linked.photo.caption || '纪念瞬间'} · ` : ''}
                                  {item.doneDate ? formatDisplayDate(item.doneDate) : ''}
                                </p>
                              </div>
                            </div>
                          )}
                        </li>
                      )
                    })}
                  </ul>
                </div>

                {/* Quick add row */}
                {canEdit && content && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault()
                      void handleAddItem(list)
                    }}
                    className="mt-4 flex items-center gap-2 border-t border-[var(--sg-line)] pt-3.5"
                  >
                    <input
                      type="text"
                      value={draft}
                      onChange={(e) => setDraftItems((prev) => ({ ...prev, [list.source]: e.target.value }))}
                      placeholder="+ 添一个小心愿…"
                      aria-label={`向${list.title}添加心愿`}
                      className="sg-input min-w-0 flex-1 rounded-xl px-3 py-2 text-xs"
                    />
                    <button
                      type="submit"
                      disabled={!draft.trim() || busySource === list.source}
                      className="sg-btn-ghost cursor-pointer rounded-xl px-3.5 py-2 text-xs tracking-wider"
                    >
                      添一项
                    </button>
                  </form>
                )}
              </div>
            )
          })}
        </div>
      )}

      {/* Random Wish Draw Modal ("替我们决定") */}
      {drawOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label="替我们决定"
            data-testid="wish-draw-modal"
            onClick={() => setDrawOpen(false)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-md"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="sg-card sg-animate-in w-full max-w-md rounded-[26px] p-6 sm:p-7"
            >
              <div className="flex items-start justify-between">
                <div>
                  <h2 className="text-lg tracking-[0.12em] text-[var(--sg-ink)]">替我们决定</h2>
                  <p className="mt-1 text-xs text-[var(--sg-ink-faint)]">
                    从还没实现的小心愿里，随机抽一件今天就出发
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setDrawOpen(false)}
                  aria-label="关闭抽签"
                  className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-sm text-[var(--sg-ink-faint)] hover:bg-[var(--sg-bg-soft)]"
                >
                  ✕
                </button>
              </div>

              <div className="mt-4 flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setDrawScope('all')
                    setDrawnWish(pickRandomWish('all'))
                  }}
                  className={`cursor-pointer rounded-full px-3 py-1 text-[11px] transition-colors ${
                    drawScope === 'all'
                      ? 'bg-[var(--sg-rose)] text-[#fffaf5]'
                      : 'bg-[var(--sg-bg-soft)] text-[var(--sg-ink-soft)]'
                  }`}
                >
                  全部清单
                </button>
                {lists.map((l) => {
                  const hasTodo = incompleteCandidates.some((c) => c.list.source === l.source)
                  if (!hasTodo) return null
                  return (
                    <button
                      key={l.source}
                      type="button"
                      onClick={() => {
                        setDrawScope(l.source)
                        setDrawnWish(pickRandomWish(l.source))
                      }}
                      className={`cursor-pointer rounded-full px-3 py-1 text-[11px] transition-colors ${
                        drawScope === l.source
                          ? 'bg-[var(--sg-rose)] text-[#fffaf5]'
                          : 'bg-[var(--sg-bg-soft)] text-[var(--sg-ink-soft)]'
                      }`}
                    >
                      {l.title}
                    </button>
                  )
                })}
              </div>

              <div
                data-testid="wish-draw-result"
                className="mt-5 rounded-2xl border border-[var(--sg-gold)]/30 bg-[var(--sg-gold-soft)]/45 p-5 text-center"
              >
                {drawnWish ? (
                  <>
                    <p className="font-[var(--font-mono)] text-[10px] tracking-[0.2em] text-[var(--sg-gold)] uppercase">
                      ✦ {drawnWish.list.title} ✦
                    </p>
                    <p className="mt-2.5 text-lg tracking-wide text-[var(--sg-ink)]">
                      「{drawnWish.text}」
                    </p>
                  </>
                ) : (
                  <p className="text-sm text-[var(--sg-ink-soft)]">这个分类下暂无待完成心愿</p>
                )}
              </div>

              <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const next = pickRandomWish(drawScope)
                    setDrawnWish(next)
                    if (next) celebrate(`今天不如就「${next.text}」吧 ✦`)
                  }}
                  disabled={scopedDrawCount === 0}
                  className="sg-btn-ghost cursor-pointer rounded-full px-4 py-2 text-xs tracking-wider"
                >
                  再抽一签
                </button>
                {drawnWish && canEdit && (
                  <button
                    type="button"
                    onClick={() => {
                      const target = drawnWish
                      setDrawOpen(false)
                      void handleToggle(target.list, target.index, false)
                    }}
                    className="sg-btn-primary cursor-pointer rounded-full px-5 py-2 text-xs tracking-wider"
                  >
                    这就去完成
                  </button>
                )}
              </div>
            </div>
          </div>,
          document.body,
        )}

      {/* Wish Memory Link Modal */}
      {memoryEditor &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label="关联完愿回忆"
            data-testid="wish-memory-modal"
            onClick={() => setMemoryEditor(null)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-md"
          >
            <form
              onClick={(e) => e.stopPropagation()}
              onSubmit={(e) => void handleSaveMemory(e)}
              className="sg-card sg-animate-in max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-[26px] p-6 sm:p-7"
            >
              <div className="flex items-start justify-between">
                <div>
                  <h2 className="text-lg tracking-[0.12em] text-[var(--sg-ink)]">留下一份完愿回忆</h2>
                  <p className="mt-1 text-xs text-[var(--sg-ink-faint)]">
                    「{memoryEditor.itemText}」
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setMemoryEditor(null)}
                  aria-label="关闭回忆弹窗"
                  className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-sm text-[var(--sg-ink-faint)] hover:bg-[var(--sg-bg-soft)]"
                >
                  ✕
                </button>
              </div>

              <div className="mt-4">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-xs tracking-wider text-[var(--sg-ink-soft)]">
                    选择一张那天拍的照片（选填）
                  </span>
                  {memoryEditor.photoSource && (
                    <button
                      type="button"
                      onClick={() => setMemoryEditor({ ...memoryEditor, photoSource: '' })}
                      className="cursor-pointer text-[11px] text-[var(--sg-ink-faint)] hover:text-[var(--sg-rose)]"
                    >
                      不关联照片
                    </button>
                  )}
                </div>

                {photos.length === 0 ? (
                  <p className="rounded-xl bg-[var(--sg-bg-soft)] px-3 py-2 text-xs text-[var(--sg-ink-faint)]">
                    相册暂时还是空的，可以直接写一句完愿感言～
                  </p>
                ) : (
                  <div className="grid max-h-48 grid-cols-3 gap-2 overflow-y-auto pr-0.5 sm:grid-cols-4">
                    {photos.map((p) => {
                      const selected = memoryEditor.photoSource === p.source
                      const url = thumbUrls[p.thumb]
                      return (
                        <button
                          key={p.source}
                          type="button"
                          onClick={() =>
                            setMemoryEditor({
                              ...memoryEditor,
                              photoSource: selected ? '' : p.source,
                            })
                          }
                          aria-pressed={selected}
                          aria-label={`选择照片 ${p.caption || formatDisplayDate(p.date)}`}
                          className={`group relative aspect-square cursor-pointer overflow-hidden rounded-xl border-2 transition-all ${
                            selected
                              ? 'border-[var(--sg-rose)] ring-2 ring-[var(--sg-rose-soft)]'
                              : 'border-transparent opacity-85 hover:opacity-100'
                          }`}
                        >
                          {url ? (
                            <img src={url} alt={p.caption || '相册照片'} className="h-full w-full object-cover" />
                          ) : (
                            <div className="sg-shimmer h-full w-full" />
                          )}
                          {p.caption && (
                            <span className="absolute inset-x-0 bottom-0 truncate bg-black/45 px-1 py-0.5 text-[9px] text-white">
                              {p.caption}
                            </span>
                          )}
                        </button>
                      )
                    })}
                  </div>
                )}
              </div>

              <div className="mt-4">
                <label htmlFor="sg-wish-memory-note" className="mb-1.5 block text-xs tracking-wider text-[var(--sg-ink-soft)]">
                  写一句实现时的感言（选填）
                </label>
                <textarea
                  id="sg-wish-memory-note"
                  rows={2}
                  maxLength={200}
                  value={memoryEditor.memoryNote}
                  onChange={(e) => setMemoryEditor({ ...memoryEditor, memoryNote: e.target.value })}
                  placeholder="那天发生了什么好玩的事…"
                  className="sg-input block w-full resize-none rounded-xl px-3 py-2 text-xs leading-relaxed"
                />
              </div>

              <div className="mt-5 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setMemoryEditor(null)}
                  className="sg-btn-ghost cursor-pointer rounded-full px-4 py-2 text-xs"
                >
                  取消
                </button>
                <button
                  type="submit"
                  disabled={busySource === memoryEditor.list.source}
                  className="sg-btn-primary cursor-pointer rounded-full px-5 py-2 text-xs"
                >
                  保存回忆
                </button>
              </div>
            </form>
          </div>,
          document.body,
        )}
    </section>
  )
}
