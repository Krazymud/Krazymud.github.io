import { useEffect, useMemo, useRef, useState } from 'react'
import { useDarkroomVault } from '../../darkroom/VaultBridge'
import { usePet } from '../pet/PetContext'
import { PrivateFilm } from '../components/PrivateFilm'
import { todayLocalIso } from '../lib/imagePrep'
import { collectMemories, periods, periodTitle, highlightKeys, storyPages, MEMORY_LIMIT, type StoryPage, type Memory } from '../lib/memories'
import { useWishContents } from '../lib/useWishContents'
import { BOOK_HEIGHT, BOOK_WIDTH, paintBook, loadStoryMedia, type StoryMedia } from '../lib/storyRenderer'
import { bookImage, bookPdf, downloadStory } from '../lib/storyExport'

const ghost = 'sg-btn-ghost cursor-pointer rounded-full px-4 py-2.5 text-xs'
const primary = 'sg-btn-primary cursor-pointer rounded-full px-4 py-2.5 text-xs'
const toggle = 'cursor-pointer rounded-full px-4 py-2 text-xs tracking-wider aria-pressed:bg-[var(--sg-rose)] aria-pressed:text-[#fffaf5]'

function BookReader({ pages, media }: { pages: StoryPage[]; media: StoryMedia }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const [index, setIndex] = useState(0)
  const [task, setTask] = useState('')
  const [error, setError] = useState('')
  const job = useRef<AbortController | null>(null)
  const start = useRef<number | null>(null)
  const current = Math.min(index, pages.length - 1)
  const page = pages[current]

  useEffect(() => () => job.current?.abort(), [])
  useEffect(() => {
    const ctx = ref.current?.getContext('2d')
    if (ctx) paintBook(ctx, page, current, pages.length, media)
  }, [page, current, pages.length, media])

  async function save(pdf: boolean) {
    if (task) return
    job.current?.abort()
    const signal = (job.current = new AbortController()).signal
    setTask(pdf ? '正在排版…' : '正在生成…')
    setError('')
    try {
      const blob = await (pdf ? bookPdf : bookImage)(pages, media, signal)
      if (!signal.aborted) downloadStory(blob, '拾光-' + pages[0].date + '-回忆册.' + (pdf ? 'pdf' : 'jpg'))
    } catch {
      if (!signal.aborted) setError('未能导出，请减少收录内容或尝试其他浏览器。')
    } finally {
      if (!signal.aborted) setTask('')
    }
  }

  return <div className="min-w-0">
    <div className="mx-auto max-w-[390px] rounded-md border-l-4 border-[#8a5d45] bg-[#ecd8bb] p-1 shadow-lg"
      onTouchStart={event => { start.current = event.touches[0]?.clientX ?? null }}
      onTouchEnd={event => {
        const x = event.changedTouches[0]?.clientX
        if (start.current === null || x == null || Math.abs(x - start.current) < 48) return
        setIndex(Math.max(0, Math.min(pages.length - 1, current + (x < start.current ? 1 : -1))))
      }}>
      <canvas data-testid="book-page" key={page.key} ref={ref} width={BOOK_WIDTH} height={BOOK_HEIGHT}
        aria-label={page.kind + ' · ' + page.title} className="sg-animate-in block h-auto w-full touch-pan-y" />
      <span className="sr-only" aria-live="polite">{page.kind} {page.title} {page.noteBlob ? media.letters.get(page.noteBlob) : page.text}</span>
    </div>
    <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
      <button type="button" disabled={!current} className={ghost} onClick={() => setIndex(current - 1)}>上一页</button>
      <select aria-label="回忆册页码" value={current} onChange={event => setIndex(Number(event.target.value))}
        className="sg-input max-w-32 rounded-xl px-2 py-2 text-xs">
        {pages.map((p, i) => <option key={p.key} value={i}>{i + 1} / {pages.length} · {p.kind}</option>)}
      </select>
      <button type="button" disabled={current >= pages.length - 1} className={ghost} onClick={() => setIndex(current + 1)}>下一页</button>
    </div>
    <div className="mt-4 flex flex-wrap justify-center gap-2">
      <button disabled={!!task || !!media.missing.size} className={primary} onClick={() => void save(false)}>保存长图</button>
      <button disabled={!!task || !!media.missing.size} className={ghost} onClick={() => void save(true)}>下载 PDF</button>
    </div>
    <p className="mt-3 text-center text-xs leading-relaxed text-[var(--sg-ink-soft)]" role="status">
      {task || error || '长图和 PDF 保存在本机，导出后不再加密。'}
    </p>
  </div>
}

function Edition({ period, pool, cinema }: { period: string; pool: Memory[]; cinema: boolean }) {
  const [chosen, setChosen] = useState<string[] | null>(null)
  const [cover, setCover] = useState('')
  const [closing, setClosing] = useState('')
  const [recording, setRecording] = useState(false)
  const [retry, setRetry] = useState(0)
  const [limit, setLimit] = useState(24)
  const { readBlob } = useDarkroomVault()
  const { setActiveTab } = usePet()
  const selected = useMemo(() => {
    const keys = new Set(chosen ?? highlightKeys(pool, period.length === 4))
    return pool.filter(item => keys.has(item.key))
  }, [pool, period, chosen])
  const keys = new Set(selected.map(item => item.key))
  const pages = useMemo(() => storyPages(selected, period, cover, closing), [selected, period, cover, closing])
  const cache = useRef<StoryMedia | undefined>(undefined)
  const [loaded, setLoaded] = useState<{ signature: string; media: StoryMedia } | null>(null)
  // A sync can replace the manifest with structurally identical records. Only
  // changing media references needs a fresh decode or a player remount.
  const signature = JSON.stringify(selected.map(m => [m.key, m.noteBlob, ...m.pictures.map(p => p.thumb)]))
  const media = loaded?.signature === signature ? loaded.media : null

  useEffect(() => {
    if (!selected.length) { setLoaded(null); cache.current = undefined; return }
    const controller = new AbortController()
    const { signal } = controller
    void Promise.all([loadStoryMedia(selected, readBlob, signal, cache.current), document.fonts?.ready]).then(([media]) => {
      if (signal.aborted) return
      cache.current = media
      setLoaded({ signature, media })
    })
    return () => controller.abort()
  }, [signature, readBlob, retry])

  const controls = <fieldset disabled={recording} className="sg-card min-w-0 rounded-[24px] p-4 sm:p-5">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-base tracking-widest">本期选集</h2>
      <span className="text-xs text-[var(--sg-ink-soft)]">已选 {selected.length} / {pool.length} 份</span>
    </div>
    <p className="my-3 text-xs leading-relaxed text-[var(--sg-ink-soft)]">每期最多选 {MEMORY_LIMIT} 份。长文只取片段，选中的记录会带上关联照片。调整只在本次浏览生效。</p>
    <div className="mb-3 flex flex-wrap gap-2">
      <button type="button" className={ghost} onClick={() => setChosen(null)}>自动精选</button>
      <button type="button" className={ghost} onClick={() => setChosen([])}>清空选择</button>
      <button type="button" className={ghost} onClick={() => setActiveTab(cinema ? 'book' : 'cinema')}>
        {cinema ? '翻阅回忆册' : '放映这一期'}
      </button>
    </div>
    <div className="max-h-60 overflow-y-auto overscroll-contain rounded-xl border border-[var(--sg-line)] lg:max-h-72">
      {pool.slice(0, limit).map(item => <label key={item.key}
        className="flex cursor-pointer items-center gap-2 border-b border-[var(--sg-line)] px-3 py-2.5 text-xs last:border-0 hover:bg-[var(--sg-bg-soft)]">
        <input type="checkbox" checked={keys.has(item.key)} disabled={!keys.has(item.key) && keys.size >= MEMORY_LIMIT}
          className="h-4 w-4 shrink-0 accent-[var(--sg-rose)]" onChange={() => {
            const next = new Set(keys)
            if (next.has(item.key)) next.delete(item.key)
            else next.add(item.key)
            setChosen([...next])
          }} />
        <span className="shrink-0 tabular-nums text-[var(--sg-ink-soft)]">{item.date.slice(5)}</span>
        <span className="shrink-0 text-[var(--sg-rose)]">{item.kind}</span>
        <span className="min-w-0 truncate">{item.title}</span>
          {media && ((item.noteBlob && media.missing.has(item.noteBlob)) || item.pictures.some(p => media.missing.has(p.thumb))) &&
            <span className="shrink-0 text-[var(--sg-rose)]">读取失败</span>}
      </label>)}
      {limit < pool.length && <button className="w-full py-3 text-xs text-[var(--sg-rose)]" onClick={() => setLimit(limit + 24)}>更多记录</button>}
    </div>
    <div className="mt-4 grid min-w-0 gap-3 text-xs">
      <label>封面照片
        <select className="sg-input mt-1.5 block w-full min-w-0 rounded-xl px-3 py-2 text-sm" value={keys.has(cover) ? cover : ''}
          onChange={e => setCover(e.target.value)}>
          <option value="">自动选择</option>
          {selected.filter(item => item.pictures.length).map(item =>
            <option key={item.key} value={item.key}>{item.date.slice(5)} · {item.title}</option>)}
        </select>
      </label>
      <label>封底寄语
        <textarea rows={2} maxLength={76} className="sg-input mt-1.5 block w-full resize-none rounded-xl p-3 text-base sm:text-sm"
          placeholder={period.length === 4 ? '写给明年的我们…' : '写给下个月的我们…'}
          value={closing} onChange={e => setClosing(e.target.value)} />
      </label>
    </div>
  </fieldset>

  return <div className={cinema ? 'mx-auto max-w-4xl space-y-7' : 'grid min-w-0 grid-cols-1 items-start gap-7 lg:grid-cols-[1fr_0.92fr]'}>
    <div className="min-w-0" aria-busy={!!selected.length && !media}>
      {!selected.length ? <p className="sg-card rounded-2xl p-8 text-center text-sm">请在本期选集里勾选想收录的回忆。</p>
        : !media ? <p className="py-14 text-center text-sm" role="status">正在本地整理回忆…</p>
        : <>
          {media.missing.size > 0 && <p role="alert" className="mb-4 rounded-xl bg-[var(--sg-rose-soft)] p-3 text-sm">
            {media.missing.size} 份素材读取失败，重试或取消相关选择后再导出。
            <button className="ml-2 underline" onClick={() => { setLoaded(null); setRetry(n => n + 1) }}>重试</button>
          </p>}
          {cinema ? <PrivateFilm pages={pages} media={media} onRecording={setRecording} />
            : <BookReader pages={pages} media={media} />}
        </>}
    </div>
    {controls}
  </div>
}

export function MemoriesView({ cinema }: { cinema: boolean }) {
  const { setActiveTab } = usePet()
  const { photos, notes, lists, dailyPairs, qna, photoReplies, sharedHome, loading } = useDarkroomVault()
  const { contents, loadingLists, partial, retryLists } = useWishContents()
  const [yearly, setYearly] = useState(false)
  const [preferred, setPreferred] = useState('')
  const today = todayLocalIso()
  const all = useMemo(() => collectMemories({ photos, notes, lists, dailyPairs, qna, photoReplies, sharedHome }, contents, today),
    [photos, notes, lists, dailyPairs, qna, photoReplies, sharedHome, contents, today])
  const dates = periods(all, yearly, today)
  const latest = all.at(-1)?.date.slice(0, yearly ? 4 : 7)
  const period = preferred && dates.includes(preferred) ? preferred : latest ?? dates[0]
  const pool = useMemo(() => all.filter(m => m.date.startsWith(period)), [all, period])
  const selectMode = (annual: boolean) => {
    if (annual === yearly) return
    setPreferred(annual ? period.slice(0, 4) : periods(all, false, today).find(d => d.startsWith(period)) || '')
    setYearly(annual)
  }

  return <section data-testid="memories-view" className="sg-animate-in mx-auto max-w-5xl px-4 pb-52 pt-7 text-[var(--sg-ink)] sm:px-7">
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <button type="button" onClick={() => setActiveTab('home')} className="mb-3 cursor-pointer text-xs tracking-wider text-[var(--sg-rose)]">← 返回今天</button>
        <h1 className="text-2xl tracking-[0.12em] sm:text-3xl">{cinema ? '私人放映室' : '双人回忆册'}</h1>
      </div>
      <div className="flex max-w-full flex-wrap items-center gap-2">
        <div role="group" aria-label="回顾周期" className="inline-flex rounded-full bg-[var(--sg-bg-soft)] p-1">
          <button className={toggle} aria-pressed={!yearly} onClick={() => selectMode(false)}>月刊</button>
          <button className={toggle} aria-pressed={yearly} onClick={() => selectMode(true)}>年刊</button>
        </div>
        <select aria-label="选择刊期" className="sg-input min-w-0 rounded-xl px-3 py-2 text-sm" value={period} onChange={e => setPreferred(e.target.value)}>
          {dates.map(date => <option key={date} value={date}>{periodTitle(date)}</option>)}
        </select>
      </div>
    </div>
    {partial && <p role="alert" className="mb-4 text-sm">有清单暂时无法读取，回忆中可能缺少心愿。<button className="ml-2 underline" onClick={retryLists}>重新加载</button></p>}
    {loading || loadingLists ? <p role="status" className="py-14 text-center">正在打开回忆…</p>
      : pool.length ? <Edition key={period} pool={pool} period={period} cinema={cinema} />
      : <div className="sg-card rounded-3xl p-8 text-center">
        <p className="text-lg">{periodTitle(period)} 还没有可收录的回忆</p>
        <p className="mt-2 text-sm text-[var(--sg-ink-soft)]">已启封的信、双方写完的问答和完成的心愿都会出现在这里。</p>
        <button className={primary + ' mt-5'} onClick={() => setActiveTab('gallery')}>去相册</button>
      </div>}
  </section>
}
