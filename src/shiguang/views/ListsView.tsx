import { useEffect, useRef, useState } from 'react'
import { copy } from '../../config/copy'
import { useDarkroomVault } from '../../darkroom/VaultBridge'
import type { ListContent, ListEntry } from '../../vault/types'
import { usePet } from '../pet/PetContext'

export function ListsView() {
  const { lists, readBlob, saveList, deleteList, toggleListItem, canEdit } = useDarkroomVault()
  const { celebrate } = usePet()

  const [contents, setContents] = useState<Record<string, ListContent>>({})
  const [failedHashes, setFailedHashes] = useState<Record<string, boolean>>({})
  const [retryTick, setRetryTick] = useState(0)
  const [draftItems, setDraftItems] = useState<Record<string, string>>({})
  const [creating, setCreating] = useState(false)
  const [newTitle, setNewTitle] = useState('')
  const [armedDeleteSource, setArmedDeleteSource] = useState<string | null>(null)
  const [busySource, setBusySource] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const mountedRef = useRef(true)
  const contentsRef = useRef(contents)
  contentsRef.current = contents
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

  const totalStats = lists.reduce(
    (acc, l) => {
      const items = contents[l.hash]?.items ?? []
      acc.total += items.length
      acc.done += items.filter((it) => it.done).length
      return acc
    },
    { done: 0, total: 0 },
  )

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
    setBusySource(list.source)
    setError(null)
    const res = await toggleListItem(list.source, index, !currentDone)
    setBusySource(null)
    if (!res.ok) {
      setError(res.reason === 'locked' ? '正在同步或尚未校验，请稍等再试' : copy.darkroom.saveFailed)
      return
    }
    if (!currentDone) celebrate('又一起实现了一个心愿 ♥')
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
                            className="underline cursor-pointer"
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
                    {items.map((item, idx) => (
                      <li key={idx} className="group flex items-center gap-3 py-2.5">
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
                      </li>
                    ))}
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
    </section>
  )
}
