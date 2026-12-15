import { useEffect } from 'react'
import { useDarkroomVault } from '../darkroom/VaultBridge'
import { AmbientBackdrop } from './components/AmbientBackdrop'
import { AppChrome } from './components/AppChrome'
import { usePianoPlayer } from './music'
import { usePet } from './pet/PetContext'
import { PixelCouplePet } from './pet/PixelCouplePet'
import { GalleryView } from './views/GalleryView'
import { ListsView } from './views/ListsView'
import { NotesView } from './views/NotesView'

export function ShiguangApp() {
  const { activeTab, setActiveTab, setMusicPlaying } = usePet()
  const { tokenError } = useDarkroomVault()
  const player = usePianoPlayer()

  useEffect(() => {
    setMusicPlaying(player.playing)
  }, [player.playing, setMusicPlaying])

  return (
    <div data-testid="shiguang-app" className="relative min-h-dvh">
      <AmbientBackdrop />
      <AppChrome activeTab={activeTab} onTabChange={setActiveTab} player={player} />

      {tokenError && (
        <div
          role="alert"
          className="relative z-10 mx-auto mt-3 max-w-6xl px-4 sm:px-6"
        >
          <div className="rounded-2xl border border-[var(--sg-rose)]/30 bg-[var(--sg-rose-soft)] px-4 py-2.5 text-center text-xs tracking-wide text-[var(--sg-rose)]">
            {tokenError}
          </div>
        </div>
      )}

      <div className="relative z-10">
        {activeTab === 'gallery' && <GalleryView />}
        {activeTab === 'notes' && <NotesView />}
        {activeTab === 'lists' && <ListsView />}
      </div>

      <PixelCouplePet />
    </div>
  )
}
