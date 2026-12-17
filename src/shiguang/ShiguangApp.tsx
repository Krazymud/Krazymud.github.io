import { Suspense, lazy, useEffect } from 'react'
import { useDarkroomVault } from '../darkroom/VaultBridge'
import { AmbientBackdrop } from './components/AmbientBackdrop'
import { AppChrome } from './components/AppChrome'
import { usePianoPlayer } from './music'
import { usePet } from './pet/PetContext'
import { PixelCouplePet } from './pet/PixelCouplePet'
import { GalleryView } from './views/GalleryView'
import { ListsView } from './views/ListsView'
import { NotesView } from './views/NotesView'

const QnaView = lazy(() => import('./views/QnaView').then((m) => ({ default: m.QnaView })))

export function ShiguangApp({ justUnsealed = false }: { justUnsealed?: boolean }) {
  const { activeTab, setActiveTab, setMusicPlaying } = usePet()
  const { tokenError, unsynced, syncing, retrySync, lock } = useDarkroomVault()
  const player = usePianoPlayer()

  useEffect(() => {
    setMusicPlaying(player.playing)
  }, [player.playing, setMusicPlaying])

  return (
    <div data-testid="shiguang-app" className="relative min-h-dvh">
      <AmbientBackdrop />
      {/* Keep fixed overlays outside the animated elements, even during the first frame. */}
      <AppChrome activeTab={activeTab} onTabChange={setActiveTab} player={player} unsealing={justUnsealed} />

      {tokenError && (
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

      {unsynced && !syncing && !tokenError && (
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

      <div className={`relative z-10 ${justUnsealed ? 'sg-unseal-bloom' : ''}`}>
        {activeTab === 'gallery' && <GalleryView />}
        {activeTab === 'notes' && <NotesView />}
        {activeTab === 'lists' && <ListsView />}
        {activeTab === 'qna' && (
          <Suspense
            fallback={
              <div className="py-16 text-center text-xs tracking-widest text-[var(--sg-ink-faint)]">
                正在翻开问答年鉴…
              </div>
            }
          >
            <QnaView />
          </Suspense>
        )}
      </div>

      <PixelCouplePet />
    </div>
  )
}
