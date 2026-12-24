import { Suspense, lazy, useEffect, useLayoutEffect, useRef } from 'react'
import { useDarkroomVault } from '../darkroom/VaultBridge'
import { AmbientBackdrop } from './components/AmbientBackdrop'
import { AppChrome } from './components/AppChrome'
import { todayLocalIso } from './lib/imagePrep'
import { usePianoPlayer } from './music'
import { usePet } from './pet/PetContext'
import { PixelCouplePet } from './pet/PixelCouplePet'
import { HomeView } from './views/HomeView'

const GalleryView = lazy(() => import('./views/GalleryView').then(m => ({ default: m.GalleryView })))
const ListsView = lazy(() => import('./views/ListsView').then(m => ({ default: m.ListsView })))
const NotesView = lazy(() => import('./views/NotesView').then(m => ({ default: m.NotesView })))
const QnaView = lazy(() => import('./views/QnaView').then((m) => ({ default: m.QnaView })))
const TimelineView = lazy(() => import('./views/TimelineView').then(m => ({ default: m.TimelineView })))
const MemoriesView = lazy(() => import('./views/MemoriesView').then(m => ({ default: m.MemoriesView })))
const FrameView = lazy(() => import('./frame/FrameView'))
const MahjongView = lazy(() => import('./mahjong/MahjongView'))

// Compare only while unlocked. Don't persist an activity log or expose sealed content.
function useInteractionNotice() {
  const { role, celebrate } = usePet()
  const { photos, notes, qna, moods, dailyPairs, photoReplies, loading, syncing, unsynced } = useDarkroomVault()
  const other = role === 'girl' ? 'boy' : 'girl'
  const previous = useRef<{ photos: typeof photos; notes: typeof notes; qna: typeof qna; moods: typeof moods
    dailyPairs: typeof dailyPairs; photoReplies: typeof photoReplies } | null>(null)
  useEffect(() => {
    const before = previous.current
    previous.current = loading ? null : { photos, notes, qna, moods, dailyPairs, photoReplies }
    if (!before || loading || syncing || unsynced) return
    const today = todayLocalIso()
    const pair = dailyPairs.find(p => p.date === today)
    if (pair?.[other] && pair[other].updatedAt !== before.dailyPairs.find(p => p.date === today)?.[other]?.updatedAt) {
      celebrate(pair[role] ? '今天的双人明信片拼好啦' : '对方拍好了，等你来合拍')
      return
    }
    if (photoReplies !== before.photoReplies && photoReplies.length) {
      const known = new Set(before.photoReplies.map(reply => reply.id))
      if (photoReplies.some(reply => reply.role === other && !known.has(reply.id))) {
        celebrate('照片有新回应，去共同时间轴看看吧')
        return
      }
    }
    if (qna !== before.qna) {
      const times = new Map(before.qna.map(q => [q.id, q[other]?.updatedAt]))
      const answer = qna.find(q => q[other]?.text && q[other]?.updatedAt !== times.get(q.id))
      if (answer) {
        celebrate(answer[role]?.text ? '有一份双人回答可以重温了' : '有一道问答在等你回应')
        return
      }
    }
    if (moods?.[other]?.text && moods[other]?.updatedAt !== before.moods?.[other]?.updatedAt) {
      celebrate('对方更新了心情，去「今天」看看吧')
    } else if (notes.length > before.notes.length) {
      const known = new Set(before.notes.map(n => n.source))
      if (notes.some(n => !known.has(n.source) && (!n.unlockAt || n.unlockAt <= todayLocalIso()))) {
        celebrate('收到一封新信，去「留言」看看吧')
      }
    } else if (photos.length > before.photos.length) {
      celebrate('相册里有新照片啦')
    }
  }, [photos, notes, qna, moods, dailyPairs, photoReplies, loading, syncing, unsynced, other, role, celebrate])
}

export function ShiguangApp({ justUnsealed = false }: { justUnsealed?: boolean }) {
  const { activeTab, setActiveTab, setMusicPlaying, roomOpen } = usePet()
  const { tokenError, unsynced, syncing, retrySync, lock, syncNotice, dismissSyncNotice } = useDarkroomVault()
  const player = usePianoPlayer(activeTab === 'mahjong')
  const inStudio = activeTab === 'story'
  useInteractionNotice()

  useLayoutEffect(() => {
    document.documentElement.scrollTop = 0
  }, [activeTab])

  useEffect(() => {
    setMusicPlaying(player.playing)
  }, [player.playing, setMusicPlaying])

  const inGame = activeTab === 'frame' || activeTab === 'mahjong'

  return (
    <div data-testid="shiguang-app" inert={roomOpen} className="sg-app relative min-h-dvh">
      <AmbientBackdrop />
      {/* Keep fixed overlays outside the animated elements, even during the first frame. */}
      {!inGame && <AppChrome activeTab={activeTab === 'timeline' || inStudio ? 'home' : activeTab} onTabChange={setActiveTab} player={player} unsealing={justUnsealed} />}

      {!inGame && tokenError && (
        <div
          role="alert"
          className="relative z-10 mx-auto mt-3 max-w-6xl px-4 sm:px-6"
        >
          <div className="flex flex-wrap items-center justify-center gap-2.5 rounded-2xl border border-[var(--sg-rose)]/30 bg-[var(--sg-rose-soft)] px-4 py-2.5 text-center text-xs tracking-wide text-[var(--sg-rose)]">
            <span>{tokenError}</span>
            <button
              type="button"
              onClick={lock}
              className="cursor-pointer rounded-full border border-[var(--sg-rose)]/40 bg-[var(--sg-surface-solid)] px-3 py-1 text-[11px] font-medium tracking-wider text-[var(--sg-rose)] transition-colors hover:bg-[var(--sg-rose)] hover:text-[#fffaf5]"
            >
              重新验证口令
            </button>
          </div>
        </div>
      )}

      {!inGame && syncNotice && (
        <div role="status" data-testid="sync-notice" className="relative z-10 mx-auto mt-3 max-w-6xl px-4 sm:px-6">
          <div className="flex items-center justify-center gap-3 rounded-2xl border border-[var(--sg-gold)]/35 bg-[var(--sg-gold-soft)] px-4 py-2 text-sm text-[var(--sg-ink)]">
            <span>{syncNotice}</span>
            <button type="button" onClick={dismissSyncNotice} className="sg-btn-ghost shrink-0 rounded-full px-3 py-2 text-xs">知道了</button>
          </div>
        </div>
      )}

      {!inGame && unsynced && !syncing && !tokenError && (
        <div
          role="status"
          data-testid="unsynced-banner"
          className="relative z-10 mx-auto mt-3 max-w-6xl px-4 sm:px-6"
        >
          <div className="flex flex-wrap items-center justify-center gap-2.5 rounded-2xl border border-[var(--sg-gold)]/35 bg-[var(--sg-gold-soft)] px-4 py-2 text-center text-xs tracking-wide text-[var(--sg-gold)]">
            <span>有本地改动尚未同步到云端，对方暂时看不到</span>
            <button
              type="button"
              onClick={() => void retrySync()}
              className="cursor-pointer rounded-full border border-[var(--sg-gold)]/45 bg-[var(--sg-surface-solid)] px-3 py-0.5 text-[11px] font-medium tracking-wider text-[var(--sg-gold)] transition-colors hover:bg-[var(--sg-gold)] hover:text-[#fffaf5]"
            >
              立即同步
            </button>
          </div>
        </div>
      )}

      <div className={`relative ${inGame ? 'z-50' : 'z-10'} ${justUnsealed && !inGame ? 'sg-unseal-bloom' : ''}`}>
        <Suspense fallback={<div role="status" className="py-16 text-center text-xs tracking-widest text-[var(--sg-ink-faint)]">正在翻开这一页…</div>}>
          {activeTab === 'home' && <HomeView />}
          {activeTab === 'frame' && <FrameView />}
          {activeTab === 'mahjong' && <MahjongView />}
          {activeTab === 'timeline' && <TimelineView />}
          {inStudio && <MemoriesView />}
          {activeTab === 'gallery' && <GalleryView />}
          {activeTab === 'notes' && <NotesView />}
          {activeTab === 'lists' && <ListsView />}
          {activeTab === 'qna' && <QnaView />}
        </Suspense>
      </div>

      {/* Confine decorative particles to the pet layer, not the page scroll area. */}
      <div hidden={inGame} className="sg-pet-layer pointer-events-none absolute inset-0 z-30 overflow-clip">
        <PixelCouplePet />
      </div>
    </div>
  )
}
