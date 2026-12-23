import { useEffect, useMemo, useState } from 'react'
import { useDarkroomVault } from '../../darkroom/VaultBridge'
import { Thumbnail } from '../components/Thumbnail'
import { DailyPairCard } from '../components/DailyPairCard'
import { TodayTools, Together } from '../components/Companion'
import { useWishContents } from '../lib/useWishContents'
import { plannedDates } from '../lib/timeline'
import { todayLocalIso } from '../lib/imagePrep'
import { computeMemoryRecall } from '../lib/memoryRecall'
import { usePet } from '../pet/PetContext'
import { PixelBoySprite, PixelGirlSprite, PixelHeart } from '../pet/sprites'
import { useTheme } from '../theme'

const timeFormat = new Intl.DateTimeFormat('zh-CN', {
  month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false,
})

function newest<T extends { date: string }>(items: T[]) {
  return items.reduce<T | undefined>((best, item) => !best || best.date < item.date ? item : best, undefined)
}

function EmptyAlbum() {
  const night = useTheme().theme === 'night'
  return (
    <svg aria-hidden="true" viewBox="0 0 320 256" className="h-full w-full" preserveAspectRatio="xMidYMid slice">
      <defs>
        <linearGradient id="sg-empty-sky" x2="0" y2="1">
          <stop stopColor={night ? '#222a47' : '#d89c87'} />
          <stop offset="1" stopColor={night ? '#a07889' : '#ffe3ac'} />
        </linearGradient>
      </defs>
      <path fill="url(#sg-empty-sky)" d="M0 0h320v162H0z" />
      <circle fill="#fff0c5" cx="200" cy={night ? 72 : 123} r="27" />
      <path fill="#fff1c6" d="m82 54 1 5 5 1-5 1-1 5-1-5-5-1 5-1zm179-14 1 4 4 1-4 1-1 4-1-4-4-1 4-1zM113 32h2v2h-2zM40 83h3v3h-3zM153 71h2v2h-2z" />
      <path fill={night ? '#5a516b' : '#bc8273'} d="m0 121 42-16 70 25 34-6 60 21 74-37 40 17v43H0z" />
      <path fill={night ? '#383852' : '#866778'} d="m0 135 35-7 56 17 34-8 51 17 83-21 61 13v31H0z" />
      <path fill={night ? '#615b78' : '#e5ad8d'} d="M0 156h320v100H0z" />
      <path stroke="#ffe4ac" strokeWidth="2" strokeLinecap="round" d="M181 160h36m-26 6h30m-40 7h21m8 0h5m-26 9h19m-30 10h12m13 0h15m-22 9h15" />
      <path fill={night ? '#272943' : '#695568'} d="m0 173 46 13 40 26 100 24 134-44v64H0z" />
      <path fill={night ? '#1b1e34' : '#514557'} d="M0 203q75 9 150 25t170-9v37H0z" />
      <g stroke="#382f43" strokeWidth="4" fill="none">
        <path d="M60 206v-32h66v42M60 184h66m-72 10h78m-63 0v14m48-14v20" />
        <path strokeWidth="1.6" d="M106 86q5-1 9 4 2-6 8-7m5-10q4 0 6 3 3-4 7-4" />
      </g>
    </svg>
  )
}

export function HomeView() {
  const { photos, notes, moods, qna, lists = [], photoReplies = [], sharedHome, setPartnerMood, canEdit, lastSyncedAt, loading,
    syncUnavailable, retrySync, syncing, tokenError, unsynced, frameLog = [] } = useDarkroomVault()
  const { role, setRole, setActiveTab, setRoomOpen, requestOpenPhoto, requestOpenNote, requestOpenQuestion, requestOpenWish, celebrate } = usePet()
  const { contents, partial, retryLists } = useWishContents(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(false)
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const refresh = () => setNow(new Date())
    const timer = window.setInterval(refresh, 60000)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [])
  const today = todayLocalIso()
  const plans = useMemo(() => plannedDates(lists, contents), [lists, contents])
  const nextDate = plans.find(item => item.plan.date >= today) ?? plans.at(-1)
  const hour = now.getHours()
  const greeting = hour < 5 ? '夜深了' : hour < 11 ? '早上好' : hour < 14 ? '中午好' : hour < 18 ? '下午好' : '晚上好'
  const memory = useMemo(() => computeMemoryRecall(photos, [], today)?.items[0], [photos, today])
  const photo = useMemo(() => newest(photos), [photos])
  const note = useMemo(() => newest(notes.filter(n => !n.unlockAt || n.unlockAt <= today)), [notes, today])
  const other = role === 'girl' ? 'boy' : 'girl'
  const joined = new Set(frameLog.filter(e => e.role === role || e.type === 'leave').map(e => e.game))
  const invitation = frameLog.some(e => e.type === 'invite' && !joined.has(e.game))
  const reply = photoReplies.findLast(r => r.role === other)
  const replyPhoto = reply ? photos.findIndex(p => p.source === reply.photoSource) : -1
  const pending = qna.filter(q => q[other]?.text.trim() && !q[role]?.text.trim())
  const question = newest(pending)

  async function send(text: string) {
    setSaving(true)
    setError(false)
    try {
      const result = await setPartnerMood(role, { text })
      if (result.ok) celebrate('心情更新啦 ♥')
      else setError(true)
    } catch {
      setError(true)
    } finally {
      setSaving(false)
    }
  }

  const updates = [
    { label: '最近照片', title: photo?.caption || (photo ? '温柔一瞬' : '收进第一张照片'), date: photo?.date,
      open: () => photo ? requestOpenPhoto(photos.indexOf(photo)) : setActiveTab('gallery') },
    { label: '最近信件', title: note?.title || (note ? '无题信笺' : '写一封信'), date: note?.date,
      open: () => note ? requestOpenNote(note.source) : setActiveTab('notes') },
    { label: question ? pending.length + ' 个待回复' : '每日问答', title: question?.question || '看看今天的问题', date: question?.date,
      open: () => question ? requestOpenQuestion(question.id) : setActiveTab('qna') },
  ]

  return (
    <section data-testid="home-view" className="sg-animate-in mx-auto max-w-5xl px-4 pb-52 pt-7 text-[var(--sg-ink)] sm:px-8 sm:pt-12">
      <div className="grid grid-cols-1 items-center gap-7 md:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] md:gap-12">
        <section className="min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--sg-gold)]">
            <span className="tracking-[0.16em]">{now.toLocaleDateString('zh-CN', { month: 'long', day: 'numeric', weekday: 'long' })}</span>
            <button type="button" className="sg-btn-ghost flex cursor-pointer items-center gap-2 rounded-full px-3 py-2" onClick={() => setActiveTab('timeline')}>
              共同时间轴 <span aria-hidden="true">↗</span>
            </button>
          </div>
          <h1 className="my-5 flex items-center gap-3 text-[clamp(1.75rem,8.6vw,2.75rem)] tracking-wider md:text-[clamp(2rem,4.6vw,2.75rem)]">
            {greeting}，亲爱的<PixelHeart className="w-6 sm:w-8" />
          </h1>
          <TodayTools />
          {question && (
            <button type="button" onClick={() => requestOpenQuestion(question.id)}
              className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-2xl border border-[var(--sg-gold)]/30 bg-[var(--sg-gold-soft)]/70 px-3 py-2.5 text-xs text-[var(--sg-ink-soft)]">
              <span>✦ 有 {pending.length} 道问题等你回应</span>
              <span className="text-[var(--sg-rose)]">去回答 →</span>
            </button>
          )}
          <div className="mt-6 flex flex-wrap items-center justify-between gap-y-2 text-sm">
            <h2 className="tracking-widest">两个人的心情</h2>
            <div className="flex rounded-full bg-[var(--sg-bg-soft)] p-1 text-xs" role="group" aria-label="我的身份">
              {(['girl', 'boy'] as const).map(r => (
                <button key={r} disabled={saving} aria-pressed={role === r} onClick={() => setRole(r)}
                  className="cursor-pointer rounded-full px-3 py-1.5 aria-pressed:bg-[var(--sg-surface-solid)] aria-pressed:text-[var(--sg-rose)] aria-pressed:shadow-sm">
                  {r === 'girl' ? '我是女生' : '我是男生'}
                </button>
              ))}
            </div>
          </div>
          <div className="my-4 grid grid-cols-2 gap-3">
            {(['girl', 'boy'] as const).map(r => {
              const Sprite = r === 'girl' ? PixelGirlSprite : PixelBoySprite
              const mood = moods?.[r]
              return (
                <div key={r} className="sg-card min-w-0 rounded-2xl p-3 sm:p-4">
                  <div className="flex items-center gap-2 text-xs text-[var(--sg-ink-soft)]">
                    <Sprite className="h-10 w-8" blush />
                    {r === role ? '我' : r === 'girl' ? '她' : '他'}
                  </div>
                  <p className="mt-2 break-all text-sm">{mood?.text || '还没写心情'}</p>
                  {mood?.updatedAt && <p className="mt-1 text-[11px] text-[var(--sg-ink-faint)]">{timeFormat.format(mood.updatedAt)} 更新</p>}
                </div>
              )
            })}
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-[var(--sg-ink-soft)]">我的心情</span>
            {['想你了', '抱抱', '辛苦啦'].map(text => (
              <button key={text} disabled={saving || !canEdit} onClick={() => void send(text)}
                className="cursor-pointer rounded-full bg-[var(--sg-rose-soft)] px-3 py-2 text-[var(--sg-rose)] hover:shadow-sm disabled:opacity-50">
                {text}
              </button>
            ))}
          </div>
          {error && <p role="alert" className="mt-2 text-xs text-[var(--sg-rose)]">心情更新失败，请再试一次</p>}
          <Together key={role} />
          <div className="mt-3 grid grid-cols-2 gap-2.5" role="group" aria-label="我们的小家">
            <button type="button" aria-label="像素小屋" className="sg-shortcut" onClick={() => setRoomOpen(true)}>
              <svg viewBox="0 0 104 92" aria-hidden>
                <circle cx="67" cy="39" r="26" fill="#ffdea0"/>
                <path fill="#ab6557" d="M65 19h10v20H65z"/>
                <path fill="#fbcd8b" d="M20 49 51 26 83 49v32H20z"/>
                <path fill="#974d48" d="M11 50 51 17l41 33h-9L51 26 20 50z"/>
                <path fill="#754b4a" d="M46 60h12v21H46zM27 53h12v14H27zM65 53h12v14H65z"/>
                <path fill="#ffedbe" d="M29 55h8v10h-8zM67 55h8v10h-8z"/>
                <path fill="#597870" d="M0 92V79l8-15 6 8 6-22 12 32 13-4 17 4 18-5 11-32 13 37v10z"/>
              </svg>
              <strong>像素小屋</strong><small>去看{sharedHome?.petName?.value || '奶糖'}</small>
            </button>
            <button type="button" aria-label="回忆动画" className="sg-shortcut sg-express" onClick={() => setActiveTab('story')}>
              <svg viewBox="0 0 104 92" aria-hidden>
                <circle cx="69" cy="24" r="14" fill="#ffedbc"/>
                <path d="m20 15 2 4 4 1-4 1-2 5-1-5-4-1 4-1zM43 31h3v3h-3zM92 10h2v2h-2z" fill="#ffeab5"/>
                <path d="M0 76 40 41 55 52 88 34 104 46V92H0Z" fill="#706080"/>
                <path d="M0 92 63 48 104 65v27Z" fill="#3b436a"/>
                <path fill="#ffe1a7" d="M0 57h72q14 0 14 16v5H0z"/>
                <path stroke="#774139" strokeDasharray="8 4" strokeWidth="7" d="M0 65h79"/>
                <path stroke="#427373" strokeWidth="6" d="M0 75h86"/>
                <path fill="#ffdf92" d="M84 70 104 63V79L84 73Z" />
                <path fill="#1e2c46" d="M0 79h104v13H0Z"/>
              </svg>
              <strong>回忆动画</strong><small>夜行列车 ›</small>
            </button>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
          <button type="button" className="sg-frame-open sg-mahjong-open" aria-label="双人麻将" onClick={()=>setActiveTab('mahjong')}>
            <svg viewBox="0 0 108 84" aria-hidden>
              <circle cx="69" cy="41" r="36" fill="#fed18c" opacity=".22"/>
              <g transform="rotate(-13 40 40)">
                <rect x="17" y="16" rx="6" width="39" height="53" fill="#082d26"/>
                <rect x="17" y="11" rx="6" width="39" height="53" fill="#ffefd0"/>
                <path d="M36 18v39M24 27h24v18H24z" fill="none" stroke="#b53828" strokeWidth="4.6" strokeLinejoin="round"/>
              </g>
              <g transform="rotate(13 70 50)">
                <rect x="51" y="26" rx="6" width="39" height="53" fill="#082d26"/>
                <rect x="51" y="21" rx="6" width="39" height="53" fill="#fff2d8"/>
                <circle cx="70.5" cy="47" r="13" fill="none" stroke="#086857" strokeWidth="4.3"/>
                <circle cx="70.5" cy="47" r="7" fill="none" stroke="#114357" strokeWidth="3.2"/>
                <circle cx="70.5" cy="47" r="3" fill="#ab3b2b"/>
              </g>
            </svg>
            <strong>双人麻将</strong><small>正宗场</small>
          </button>
          <button type="button" className="sg-frame-open" aria-label="找不同" onClick={()=>setActiveTab('frame')}>
            <svg viewBox="0 0 108 84" aria-hidden>
              <g transform="rotate(-10 47 50)"><rect x="8" y="22" width="67" height="50" rx="7" fill="#fff0bc"/>
                <rect x="14" y="27" width="55" height="33" fill="#398d87"/><circle cx="28" cy="37" r="6" fill="#ffe195"/>
                <path d="M13 60 34 42 45 49 54 36 70 60Z" fill="#153654"/></g>
              <path d="M72 51 97 77" stroke="#34264c" strokeWidth="11" strokeLinecap="round"/>
              <circle cx="61" cy="36" r="24" fill="#fad97c88" stroke="#30264b" strokeWidth="6"/>
              <path d="M63 19 66 29 77 33 66 36 63 46 59 36 49 33 59 29Z" fill="#fff5dc"/>
            </svg>
            <strong>找不同</strong><small>{invitation?'收到挑战':'双人对战'}</small>
          </button>
          </div>
        </section>
        <button className="sg-polaroid-paper relative mx-auto block w-[94%] min-w-0 max-w-sm rotate-2 cursor-pointer rounded-sm p-3 text-left text-[#49382c] transition-transform hover:rotate-0"
          onClick={() => memory?.kind === 'photo' ? requestOpenPhoto(memory.photoIndex) : setActiveTab('gallery')}>
          <span aria-hidden="true" className="absolute -top-2 left-1/2 z-10 h-6 w-24 -translate-x-1/2 -rotate-6 bg-[#e5cb99]/65" />
          <span className="block aspect-[5/4] overflow-hidden bg-[#efe3d2]">
            {memory?.kind === 'photo'
              ? <Thumbnail blobKey={memory.photo.thumb} alt={memory.photo.caption || '今日重温'} className="h-full w-full object-cover" />
              : <EmptyAlbum />}
          </span>
          <span className="mt-4 flex flex-wrap gap-x-3 px-1 text-xs tracking-widest text-[#926545]">
            今日重温 <span>{memory?.date}</span>
          </span>
          <span className="block truncate px-1 py-2 text-lg tracking-wide">
            {memory?.kind === 'photo' ? memory.photo.caption || '一起看这一天' : '去相册，留下第一帧 →'}
          </span>
        </button>
      </div>
      {nextDate && <button type="button" data-testid="next-date" onClick={() => requestOpenWish(nextDate)}
        className="mt-8 flex w-full cursor-pointer items-center gap-3 rounded-2xl border border-[var(--sg-gold)]/30 bg-[var(--sg-gold-soft)]/70 px-4 py-4 text-left text-sm sm:px-6">
        <span className="min-w-0 flex-1">
          <span className="block text-xs tracking-wider text-[var(--sg-gold)]">{nextDate.plan.date < today ? '待确认的约会' : '下一次约会'} · {nextDate.plan.date} {nextDate.plan.time}</span>
          <span className="mt-1.5 block truncate">{nextDate.text}{nextDate.plan.place && ' · ' + nextDate.plan.place}</span>
        </span>
        <span className="shrink-0 text-xs text-[var(--sg-ink-soft)]">看安排 ›</span>
      </button>}
      {partial && <button type="button" onClick={retryLists} className="mt-3 text-xs text-[var(--sg-rose)]">约会加载失败，重试</button>}
      <div className="mt-8 grid min-w-0 grid-cols-1 items-start gap-7 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <DailyPairCard key={today} date={today} />
        <section className="min-w-0">
          <h2 className="mb-3 text-lg tracking-widest">最近的拾光</h2>
          <div className="sg-card divide-y divide-[var(--sg-line)] overflow-hidden rounded-3xl">
            {updates.map((item, i) => (
              <button key={item.label} onClick={item.open}
                className="flex w-full cursor-pointer items-center gap-3 px-4 py-4 text-left text-sm hover:bg-[var(--sg-bg-soft)] sm:px-6">
                <span className="w-20 shrink-0 text-xs text-[var(--sg-rose)]">
                  {i === 2 && question && <span aria-hidden="true">● </span>}{item.label}
                </span>
                <span className="min-w-0 flex-1 truncate">{item.title}</span>
                <span className="hidden text-xs text-[var(--sg-ink-faint)] sm:inline">{item.date}</span>
                <span aria-hidden="true">›</span>
              </button>
            ))}
            {reply && replyPhoto >= 0 && <button type="button" className="flex w-full cursor-pointer items-center gap-3 px-4 py-4 text-left text-sm hover:bg-[var(--sg-bg-soft)] sm:px-6"
              onClick={() => requestOpenPhoto(replyPhoto, reply.photoSource)}>
              <span className="w-20 shrink-0 text-xs text-[var(--sg-rose)]">照片回应</span>
              <span className="min-w-0 flex-1 truncate">{reply.text}</span>
              <span aria-hidden="true">›</span>
            </button>}
          </div>
          <div className="mt-5 flex flex-wrap items-center gap-3 text-xs text-[var(--sg-ink-soft)]">
            {lastSyncedAt ? '上次同步成功 · ' + timeFormat.format(lastSyncedAt) : loading ? '正在获取最新动态…' : '暂无成功同步记录'}
            {tokenError ? '校验异常' : syncUnavailable ? '网络连接异常' : unsynced ? '有改动待同步' : null}
            {!tokenError && <button disabled={syncing || loading} className="cursor-pointer py-2 text-[var(--sg-rose)]" onClick={() => void retrySync()}>
              {syncing ? '同步中…' : syncUnavailable ? '重试同步' : '刷新'}
            </button>}
          </div>
        </section>
      </div>
    </section>
  )
}
