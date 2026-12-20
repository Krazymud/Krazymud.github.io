import { useRef } from 'react'
import { useDarkroomVault } from '../../darkroom/VaultBridge'
import type { PianoPlayer } from '../music'
import { usePet, type ShiguangTab } from '../pet/PetContext'
import { useTheme } from '../theme'
import { MusicPill } from './MusicPill'
import { useCompanion } from './Companion'

interface AppChromeProps {
  activeTab: ShiguangTab
  onTabChange: (tab: ShiguangTab) => void
  player: PianoPlayer
  unsealing?: boolean
}

const TABS: { id: ShiguangTab; label: string }[] = [
  { id: 'home', label: '今天' },
  { id: 'gallery', label: '相册' },
  { id: 'notes', label: '留言' },
  { id: 'lists', label: '清单' },
  { id: 'qna', label: '问答' },
]

export function AppChrome({ activeTab, onTabChange, player, unsealing = false }: AppChromeProps) {
  const { theme, toggleTheme } = useTheme()
  const { role } = usePet()
  const hasMail = (useCompanion()?.unread ?? 0) > 0
  const swipe = useRef<{ x: number; y: number } | null>(null)
  const suppressTap = useRef(false)
  const { qna, loading, syncing, syncUnavailable, unsynced, tokenError, retrySync, lock } = useDarkroomVault()

  const other = role === 'girl' ? 'boy' : 'girl'
  const pending = qna.some(q => q[other]?.text.trim() && !q[role]?.text.trim())
  const badge = pending && (
    <span aria-hidden="true" className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-[var(--sg-gold)]" />
  )

  const syncTone = tokenError || unsynced || syncUnavailable
    ? 'text-[var(--sg-rose)] bg-[var(--sg-rose-soft)]'
    : syncing
      ? 'text-[var(--sg-gold)] bg-[var(--sg-gold-soft)]'
      : 'text-[var(--sg-sage)] bg-[var(--sg-sage-soft)]'

  const syncLabel = tokenError ? '校验异常' : loading || syncing ? '同步中' : unsynced ? '待同步' : syncUnavailable ? '连接失败' : '已存妥'

  return (
    <>
      {/* Top floating header */}
      <header
        className={`sticky top-0 z-20 px-2 pt-[max(0.875rem,env(safe-area-inset-top))] min-[360px]:px-2.5 min-[420px]:px-4 sm:px-6 sm:pt-[max(1rem,env(safe-area-inset-top))] ${
          unsealing ? 'sg-unseal-bloom' : ''
        }`}
      >
        <div
          className="sg-glass mx-auto flex w-full max-w-6xl items-center justify-between gap-1 rounded-full px-2 py-1.5 min-[360px]:gap-1.5 min-[360px]:px-2.5 sm:gap-3 sm:px-5 sm:py-2"
        >
          {/* Left brand */}
          <div className="flex shrink-0 items-center gap-1 whitespace-nowrap min-[390px]:gap-1.5 sm:gap-2.5">
            <span
              className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--sg-rose-soft)] text-[11px] text-[var(--sg-rose)] sm:h-7 sm:w-7 sm:text-xs"
              aria-hidden="true"
            >
              ✦
            </span>
            <span className="text-sm tracking-[0.12em] text-[var(--sg-ink)] sm:text-base sm:tracking-[0.22em]">拾光</span>
            <span className="hidden font-[var(--font-latin)] text-[11px] tracking-[0.18em] text-[var(--sg-ink-faint)] lg:inline">
              FOR TWO
            </span>
          </div>

          {/* Center desktop navigation */}
          <nav aria-label="主导航" className="hidden shrink-0 items-center gap-1 rounded-full bg-[var(--sg-bg-soft)] p-1 md:flex">
            {TABS.map((tab) => {
              const active = activeTab === tab.id
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onTabChange(tab.id)}
                  aria-current={active ? 'page' : undefined}
                  className={`relative cursor-pointer rounded-full px-1.5 py-1.5 text-sm min-[880px]:px-3 tracking-[0.14em] transition-all duration-200 lg:px-5 ${
                    active
                      ? 'bg-[var(--sg-surface-solid)] text-[var(--sg-ink)] shadow-sm'
                      : 'text-[var(--sg-ink-soft)] hover:text-[var(--sg-ink)]'
                  }`}
                >
                  {tab.label}{tab.id === 'qna' && badge}{tab.id === 'home' && hasMail && <i className="absolute top-1 right-1 size-1.5 rounded-full bg-[var(--sg-rose)]" />}
                </button>
              )
            })}
          </nav>

          {/* Right controls: Piano, Theme, Sync, Lock */}
          <div className="flex min-w-0 items-center gap-0.5 min-[360px]:gap-1 min-[420px]:gap-1.5 sm:gap-2">
            <MusicPill player={player} />

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'day' ? '切换暮夜模式' : '切换晴昼模式'}
              title={theme === 'day' ? '切换暮夜 · 晚灯微光' : '切换晴昼 · 树影晴光'}
              className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-full text-[var(--sg-ink-soft)] transition-colors hover:bg-[var(--sg-bg-soft)] hover:text-[var(--sg-ink)] sm:h-8 sm:w-8"
            >
              {theme === 'day' ? (
                <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" className="h-4 w-4" aria-hidden="true">
                  <path d="M15.8 12.6A6.5 6.5 0 0 1 7.4 4.2a6.5 6.5 0 1 0 8.4 8.4Z" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              ) : (
                <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" className="h-4 w-4" aria-hidden="true">
                  <circle cx="10" cy="10" r="3.5" />
                  <path d="M10 2.5v1.8M10 15.7v1.8M2.5 10h1.8M15.7 10h1.8M4.7 4.7l1.3 1.3M14 14l1.3 1.3M15.3 4.7L14 6M6 14l-1.3 1.3" strokeLinecap="round" />
                </svg>
              )}
            </button>

            <button
              type="button"
              onClick={() => void retrySync()}
              disabled={syncing || loading}
              aria-label="云端同步与刷新"
              title={tokenError || (loading || syncing ? '正在同步' : syncUnavailable ? '连接失败，点击重试' : unsynced ? '有未上传改动，点击立即同步' : '已同步 · 点击刷新对方最新动态')}
              className={`inline-flex min-h-6 shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-full px-1.5 py-1 text-[10px] tracking-normal transition-opacity min-[420px]:px-2 min-[420px]:tracking-wider sm:gap-1.5 sm:px-2.5 sm:text-[11px] ${syncTone}`}
            >
              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-current" aria-hidden="true" />
              <span>{syncLabel}</span>
            </button>

            <button
              type="button"
              onClick={lock}
              aria-label="锁上"
              title="锁上拾光"
              className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center gap-1 whitespace-nowrap rounded-full px-0 text-xs tracking-wider text-[var(--sg-ink-faint)] transition-colors hover:bg-[var(--sg-bg-soft)] hover:text-[var(--sg-rose)] sm:h-8 sm:w-auto sm:px-2.5"
            >
              <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.35" className="h-3.5 w-3.5 shrink-0" aria-hidden="true">
                <rect x="3" y="7" width="10" height="7" rx="2" />
                <path d="M5.2 7V5a2.8 2.8 0 0 1 5.6 0v2" strokeLinecap="round" />
              </svg>
              <span className="hidden sm:inline">锁上</span>
            </button>
          </div>
        </div>
      </header>

      {/* Mobile bottom floating navigation dock */}
      <nav
        aria-label="移动端主导航"
        onPointerDown={event => {
          suppressTap.current = false
          swipe.current = event.isPrimary && event.pointerType === 'touch' ? { x: event.clientX, y: event.clientY } : null
        }}
        onPointerCancel={() => { swipe.current = null }}
        onPointerUp={event => {
          const start = swipe.current
          swipe.current = null
          if (!start) return
          const dx = event.clientX - start.x
          if (Math.abs(dx) < 40 || Math.abs(dx) < Math.abs(event.clientY - start.y) * 1.5) return
          suppressTap.current = true
          const next = TABS[TABS.findIndex(t => t.id === activeTab) + (dx > 0 ? -1 : 1)]
          if (next) onTabChange(next.id)
        }}
        onClickCapture={event => { if (suppressTap.current && event.detail) event.stopPropagation() }}
        className="sg-glass fixed bottom-[max(14px,env(safe-area-inset-bottom))] left-1/2 z-20 grid w-[min(23rem,calc(100%-1rem))] -translate-x-1/2 touch-pan-y grid-cols-5 items-center gap-0.5 rounded-full p-1.5 md:hidden"
      >
        {TABS.map((tab) => {
          const active = activeTab === tab.id
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onTabChange(tab.id)}
              aria-current={active ? 'page' : undefined}
              className={`relative min-w-0 cursor-pointer whitespace-nowrap rounded-full px-1 py-2 text-sm tracking-[0.12em] transition-all duration-200 ${
                active
                  ? 'bg-[var(--sg-rose)] text-[#fffaf5] shadow-sm'
                  : 'text-[var(--sg-ink-soft)] hover:text-[var(--sg-ink)]'
              }`}
            >
              {tab.label}{tab.id === 'qna' && badge}{tab.id === 'home' && hasMail && <i className="absolute top-1 right-1 size-1.5 rounded-full bg-[var(--sg-rose)]" />}
            </button>
          )
        })}
      </nav>
    </>
  )
}
