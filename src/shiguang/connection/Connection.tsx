import { createContext, useContext, useEffect, useMemo, useRef, useState, type PropsWithChildren } from 'react'
import { useDarkroomVault } from '../../darkroom/VaultBridge'
import type { ConnectionChange, Gesture } from '../../vault/connection'
import { todayLocalIso } from '../lib/imagePrep'
import { usePet } from '../pet/PetContext'
import { DailyPairCard } from '../components/DailyPairCard'
import { catalog, categories, decodeRows, inbox, receipt, type Row } from './catalog'

const tabs = { inbox: '消息', search: '搜索', favorites: '收藏' }
type Tab = keyof typeof tabs
type Incoming = { id: string; kind: Gesture }
type Connection = {
  unread: number
  open: (tab: Tab) => void
  send: (kind: Gesture) => Promise<boolean>
  incoming: Incoming | null
}
const Context = createContext<Connection>({ unread: 0, open: () => {}, send: async () => false, incoming: null })
export function useConnection() {
  return useContext(Context)
}

export function ConnectionProvider({ children }: PropsWithChildren) {
  const { role } = usePet()
  const v = useDarkroomVault()
  const { photos, notes, lists, moods, dailyPairs, photoReplies, qna, connection, loading } = v
  const [tab, open] = useState<Tab | null>(null)
  const [today, setToday] = useState(todayLocalIso)
  useEffect(() => {
    const timer = window.setInterval(() => setToday(todayLocalIso()), 30000)
    return () => window.clearInterval(timer)
  }, [])
  const rows = useMemo(() => catalog({ photos, notes, lists, moods, dailyPairs, photoReplies, qna, connection }, role, today),
    [photos, notes, lists, moods, dailyPairs, photoReplies, qna, connection, role, today])
  const messages = useMemo(() => inbox(rows,role,connection?.read), [rows,role,connection])
  const unread = messages.filter(m => m.unread).length
  const [incoming, setIncoming] = useState<Incoming | null>(null)
  const session = useRef<{ role: string; since: number; seen: Set<string> } | null>(null)
  useEffect(() => {
    const signals = connection?.signals ?? []
    if (loading || session.current?.role !== role) {
      session.current = loading ? null : { role, since: Date.now(), seen: new Set(signals.map(s => s.id)) }
      setIncoming(null)
      return
    }
    const { seen, since } = session.current
    const latest = signals.find(s => s.role !== role && !seen.has(s.id) && s.at >= since)
    for (const s of signals) seen.add(s.id)
    if (latest) setIncoming({ id: latest.id, kind: latest.kind })
  }, [role,loading,connection])
  useEffect(() => {
    if (!incoming) return
    const timer = window.setTimeout(() => setIncoming(null), 4000)
    return () => window.clearTimeout(timer)
  }, [incoming])

  async function save(change: ConnectionChange) {
    try { return (await v.changeConnection(role, change)).ok } catch { return false }
  }

  return <Context.Provider value={{ unread: loading ? 0 : unread, open, send: kind => save({ type: 'send', kind }),
    incoming: session.current?.role === role && !loading ? incoming : null }}>
    {children}
    {tab && !loading && <Panel key={role} tab={tab} open={open} rows={rows} messages={messages} save={save} />}
  </Context.Provider>
}

function Panel({ tab, open, rows, messages, save }: {
  tab: Tab; open: (tab: Tab | null) => void; rows: Row[]; messages: ReturnType<typeof inbox>
  save: (change: ConnectionChange) => Promise<boolean>
}) {
  const pet = usePet()
  const { role } = pet
  const { readBlob, photos, canEdit, connection, syncing } = useDarkroomVault()
  const dialog = useRef<HTMLDialogElement>(null)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('全部')
  const [limit, setLimit] = useState(40)
  const [pair, setPair] = useState('')
  const [error, setError] = useState(false)
  const [retry, setRetry] = useState(0)
  const [bodies,setBodies] = useState<Record<string, Row[] | null>>({})
  const term = query.trim().toLowerCase()
  const stars = connection?.stars
  const star = (id: string) => stars?.[role + '/' + id]
  const matches = (row: Row) => filter === '全部' || row.kind === filter
  const jobs = rows.filter(r => r.blob && matches(r) && (tab === 'search' && term ||
    tab === 'favorites' && r.kind === '清单' && Object.keys(stars ?? {}).some(k => k.startsWith(role + '/wish/' + r.source + '/') && stars?.[k].on)))
  const pending = jobs.some(r => bodies[r.blob!] === undefined)
  const partial = jobs.some(r => bodies[r.blob!] === null)
  const cache = useRef(new Map<string, Row[] | null>())
  // Reuse the same two slots even when a slow blob read outlives its query.
  const workers = useRef([Promise.resolve(), Promise.resolve()])
  useEffect(() => {
    const node = dialog.current!
    if (node.showModal) node.showModal()
    else node.open = true
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { node.close?.(); document.body.style.overflow = overflow }
  }, [])
  useEffect(() => {
    let stopped = false
    const queue = jobs.filter(r => !cache.current.has(r.blob!))
    async function worker() {
      while (!stopped) {
        const row = queue.shift()
        if (!row) return
        const key = row.blob!
        let result: Row[] | null = null
        try {
          const bytes = await readBlob(key)
          if (stopped) return
          result = await decodeRows(row,bytes)
        } catch { /* A missing blob must not block the rest of the search. */ }
        if (stopped) return
        cache.current.set(key,result)
        setBodies(prev => ({ ...prev, [key]: result }))
      }
    }
    const timer = window.setTimeout(() => {
      workers.current = workers.current.map(slot => slot.then(worker))
    }, 250)
    return () => { stopped = true; window.clearTimeout(timer) }
  }, [rows,term,filter,tab,readBlob,retry,stars,role])

  async function apply(change: ConnectionChange) {
    setError(false)
    if (!await save(change)) setError(true)
  }
  const unread = messages.filter(m => m.unread)
  const mark = (ids: string[]) => void apply({ type: 'read', ids })
  function visit(r: Row) {
    if (canEdit && unread.some(m => m.id === r.id)) mark([receipt(r)])
    if (r.kind === '合拍') { setPair(r.date); return }
    open(null)
    switch (r.kind) {
      case '信件': return pet.requestOpenNote(r.source!)
      case '问答': return pet.requestOpenQuestion(r.source!)
      case '清单': return pet.requestOpenWish(r.wish ?? { source: r.source!, index: -1, text: r.title })
      case '回应':
      case '照片': return pet.requestOpenPhoto(photos.findIndex(p => p.source === r.source), r.kind === '回应' ? r.source : undefined)
      case '互动': pet.celebrate(r.title); break
      case '心情': pet.setActiveTab('home'); window.scrollTo?.(0,0)
    }
  }
  const results = tab === 'inbox' ? messages : rows.filter(matches)
    .flatMap(r => {
      if (tab === 'favorites' && r.kind === '信件') return [r]
      const loaded = r.blob && bodies[r.blob]
      if (!loaded || (tab === 'search' && !term)) return [r]
      if (r.kind === '清单' && loaded[0]?.wish) return [r,...loaded]
      return loaded
    })
    .filter(r => tab === 'favorites' ? star(r.id)?.on : [r.title,r.detail,r.date].join(' ').toLowerCase().includes(term))
    .sort((a,b) => tab === 'favorites' ? star(b.id)!.at-star(a.id)!.at : b.date.localeCompare(a.date))
  const btn = 'min-h-10 cursor-pointer rounded-full px-3 text-xs hover:bg-[var(--sg-bg-soft)] disabled:opacity-50'
  return <dialog ref={dialog} aria-label="两个人的消息与收藏" onCancel={e => { e.preventDefault(); open(null) }}
    onKeyDown={e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); open(null) } }}
    onClick={e => { if (e.target === dialog.current) open(null) }}
    className="fixed inset-0 m-auto max-h-none w-[min(94vw,36rem)] max-w-none rounded-3xl bg-[var(--sg-surface-solid)] p-0 text-[var(--sg-ink)] shadow-2xl backdrop:bg-black/45">
    <div className="flex h-[min(82dvh,44rem)] flex-col p-3 sm:p-5">
      <div className="flex items-center gap-1">
        {(Object.keys(tabs) as Tab[]).map(t => <button key={t} aria-pressed={tab === t}
          className={btn + (tab === t ? ' bg-[var(--sg-rose-soft)] font-bold text-[var(--sg-rose)]' : '')}
          onClick={() => { open(t); setPair(''); setLimit(40); setFilter('全部') }}>{tabs[t]}</button>)}
        <button className={btn + ' ml-auto text-lg'} aria-label="关闭" onClick={() => open(null)}>×</button>
      </div>
      {pair ? <div className="overflow-y-auto"><button className={btn} onClick={() => setPair('')}>← 返回</button><DailyPairCard date={pair} /></div> : <>
        {tab === 'inbox' ? <div className="flex items-center justify-between px-2 py-2 text-xs">
          <span>来自对方 · {unread.length} 条未读</span>
          <button className={btn} disabled={!canEdit || !unread.length} onClick={() => mark(unread.map(receipt))}>全部已读</button>
        </div> : <div className="my-3 flex gap-2">
          {tab === 'search' && <input type="search" aria-label="搜索回忆" placeholder="内容、地点或日期" autoComplete="off"
            className="min-w-0 flex-1 rounded-xl bg-[var(--sg-bg-soft)] px-3 text-base"
            value={query} onChange={e => { setQuery(e.target.value); setLimit(40) }} />}
          <select aria-label="分类" className="h-11 rounded-xl bg-[var(--sg-bg-soft)] px-2 text-sm"
            value={filter} onChange={e => { setFilter(e.target.value); setLimit(40) }}>
            {['全部',...categories].map(c => <option key={c}>{c}</option>)}
          </select>
        </div>}
        <div aria-live="polite" className="px-2 text-xs text-[var(--sg-ink-soft)]">
          {error ? '保存失败，请稍后再试' : !canEdit && !syncing ? '只读模式，暂时无法更新已读和收藏' : null}
          {tab === 'search' && !term && '输入关键词可搜索信件正文和清单内容'}
          {pending && ' 正在本机检索正文…'}
          {partial && <button className={btn} onClick={() => {
            for (const [key,value] of cache.current) if (!value) cache.current.delete(key)
            setBodies(Object.fromEntries(cache.current)); setRetry(n => n+1)
          }}>部分正文未加载 · 重试</button>}
        </div>
        <div key={tab+filter+term} className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          {!results.length && !pending && <p className="mt-16 px-5 text-center text-sm text-[var(--sg-ink-soft)]">
            {tab === 'inbox' ? '这里会收到对方的消息和小心意' : tab === 'favorites' ? '点亮星星，把喜欢的回忆留在这里' : '没有找到回忆，换个词试试吧'}
          </p>}
          {results.slice(0,limit).map(r => {
            const on = !!star(r.id)?.on
            const isNew = tab === 'inbox' && 'unread' in r && !!r.unread
            const start = term && tab === 'search' ? Math.max(0,(r.detail?.toLowerCase().indexOf(term) ?? 0)-18) : 0
            return <div key={r.id} className="flex items-center border-b border-[var(--sg-line-strong)] py-2">
              <button className="min-w-0 flex-1 cursor-pointer rounded-xl p-2 text-left hover:bg-[var(--sg-bg-soft)]" onClick={() => visit(r)}>
                <span className="text-xs text-[var(--sg-ink-soft)]">{isNew && <b className="text-[var(--sg-rose)]">未读 · </b>}{r.kind}　{r.date}
                  {tab === 'inbox' && r.at !== undefined && ' ' + new Date(r.at).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}
                </span>
                <strong className="mt-1 line-clamp-2 break-all text-sm">{r.title}</strong>
                {r.detail && <span className="mt-1 line-clamp-2 break-all text-xs leading-5 text-[var(--sg-ink-soft)]">{start ? '…' : ''}{r.detail.slice(start,start+140)}</span>}
              </button>
              <div className="flex shrink-0 flex-col items-center">
                <button className={btn + ' text-xl text-[var(--sg-gold)]'} aria-label={on ? '取消收藏' : '收藏这条回忆'} aria-pressed={on}
                  disabled={!canEdit} onClick={() => void apply({ type: 'star', id: r.id, on: !on })}>{on ? '★' : '☆'}</button>
                {isNew && <button className={btn} disabled={!canEdit} onClick={() => mark([receipt(r)])}>标已读</button>}
              </div>
            </div>
          })}
          {results.length > limit && <button className={btn + ' w-full'} onClick={() => setLimit(n => n+40)}>查看更多</button>}
        </div>
      </>}
    </div>
  </dialog>
}
