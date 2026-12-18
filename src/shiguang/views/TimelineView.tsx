import { useMemo, useState } from 'react'
import { useDarkroomVault } from '../../darkroom/VaultBridge'
import { DailyPairCard } from '../components/DailyPairCard'
import { Thumbnail } from '../components/Thumbnail'
import { formatDisplayDate, todayLocalIso } from '../lib/imagePrep'
import { buildTimeline, filters, type TimelineFilter } from '../lib/timeline'
import { useWishContents } from '../lib/useWishContents'
import { usePet } from '../pet/PetContext'

export function TimelineView() {
  const { photos, notes, lists, qna, photoReplies, dailyPairs } = useDarkroomVault()
  const { requestOpenNote, requestOpenQuestion, requestOpenWish, requestOpenPhoto, setActiveTab } = usePet()
  const { contents, loadingLists, partial, retryLists } = useWishContents()
  const [filter, setFilter] = useState<TimelineFilter>('全部')
  const [month, setMonth] = useState('')
  const [limit, setLimit] = useState(24)
  const [expanded, setExpanded] = useState<string | null>(null)
  const today = todayLocalIso()
  const events = useMemo(() => buildTimeline({ photos, notes, lists, qna, photoReplies, dailyPairs }, contents, today),
    [photos, notes, lists, qna, photoReplies, dailyPairs, contents, today])
  const months = [...new Set(events.map(item => item.date.slice(0, 7)).filter(Boolean))]
  const matches = events.filter(item => (!month || item.date.startsWith(month)) && (filter === '全部' || filter === item.kind))

  function open(target: typeof events[number]['target']) {
    switch (target.type) {
      case 'photo': return requestOpenPhoto(target.index, target.replySource)
      case 'note': return requestOpenNote(target.id)
      case 'question': return requestOpenQuestion(target.id)
      case 'wish': return requestOpenWish(target.wish)
      case 'pair': return setExpanded(expanded === target.date ? null : target.date)
    }
  }

  return (
    <section data-testid="timeline-view" className="sg-animate-in mx-auto max-w-3xl px-4 pb-44 pt-7 text-[var(--sg-ink)] sm:px-7">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <button type="button" onClick={() => setActiveTab('home')} className="mb-3 cursor-pointer py-1 text-xs text-[var(--sg-rose)]"><span aria-hidden="true">← </span>返回今天</button>
          <h1 className="text-2xl tracking-[0.1em] sm:text-3xl">共同时间轴</h1>
        </div>
        <select aria-label="时间轴月份" value={month} className="sg-input rounded-full px-3 py-2 text-xs"
          onChange={e => { setMonth(e.target.value); setLimit(24) }}>
          <option value="">全部月份</option>
          {months.map(key => <option value={key} key={key}>{key.replace('-', ' 年 ')} 月</option>)}
        </select>
      </div>
      <div className="mb-6 grid grid-cols-7 gap-1 min-[500px]:flex min-[500px]:flex-wrap min-[500px]:gap-2" role="group" aria-label="筛选回忆">
        {filters.map(kind => <button type="button" key={kind} aria-pressed={filter === kind}
          onClick={() => { setFilter(kind); setLimit(24) }}
          className="cursor-pointer whitespace-nowrap rounded-full border border-[var(--sg-line)] py-2.5 text-xs tracking-wider aria-pressed:border-transparent aria-pressed:bg-[var(--sg-rose)] aria-pressed:text-[#fffaf5] min-[500px]:px-3">
          {kind}
        </button>)}
      </div>
      {partial && <button className="sg-btn-ghost mb-3 rounded-full px-4 py-2 text-xs" onClick={retryLists}>部分心愿加载失败，点此重试</button>}
      {!matches.length && <p role="status" className="sg-card rounded-2xl px-4 py-10 text-center text-sm text-[var(--sg-ink-soft)]">
        {loadingLists ? '正在整理回忆…' : '这里还没有记录，换个分类或月份看看吧。'}
      </p>}
      <ol className="ml-2 border-l border-[var(--sg-line-strong)] pl-5 sm:pl-8">
        {matches.slice(0, limit).map((item, i) => {
          const showDate = i === 0 || matches[i - 1].date !== item.date
          const isPair = item.kind === '合拍'
          const isOpen = isPair && expanded === item.date
          return <li key={item.key} className="relative mb-3">
            {showDate && <h2 className="relative mb-3 mt-7 text-sm tracking-wider text-[var(--sg-gold)]">
              <span aria-hidden="true" className="absolute -left-[25px] top-1.5 h-2 w-2 rounded-full bg-[var(--sg-gold)] sm:-left-[37px]" />
              {item.date === today ? '今天 · ' : ''}{item.date ? formatDisplayDate(item.date) : '早期心愿 · 未记录日期'}
            </h2>}
            <button type="button" aria-expanded={isPair ? isOpen : undefined} onClick={() => open(item.target)}
              className="sg-card flex w-full cursor-pointer items-center gap-3 rounded-2xl px-4 py-3.5 text-left hover:border-[var(--sg-rose)] sm:gap-4">
              {item.thumb && <span className="h-14 w-14 shrink-0 overflow-hidden rounded-xl sm:h-16 sm:w-16">
                <Thumbnail blobKey={item.thumb} alt="" className="h-full w-full object-cover" />
              </span>}
              <span className="min-w-0 flex-1">
                <span className="block text-[11px] tracking-widest text-[var(--sg-rose)]">{item.kind}</span>
                <span className="mt-1 line-clamp-2 text-sm [overflow-wrap:anywhere] sm:text-base">{item.title}</span>
                {item.detail && <span className="mt-1 block truncate text-xs text-[var(--sg-ink-soft)]">{item.detail}</span>}
              </span>
              <span aria-hidden="true" className="text-[var(--sg-gold)]">{isPair ? isOpen ? '−' : '+' : '›'}</span>
            </button>
            {isOpen && <div className="mt-2"><DailyPairCard date={item.date} /></div>}
          </li>
        })}
      </ol>
      {matches.length > limit && <button type="button" onClick={() => setLimit(n => n + 24)}
        className="sg-btn-ghost mx-auto mt-6 block cursor-pointer rounded-full px-5 py-2 text-sm">翻看更多</button>}
    </section>
  )
}
