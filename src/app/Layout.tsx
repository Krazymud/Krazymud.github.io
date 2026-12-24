import { useEffect } from 'react'
import { DarkroomApp } from '../darkroom/DarkroomApp'
import { stopUnseal, unlockAudio } from '../audio/sound'
import { perfEnabled } from '../perf/perf'
import { PerfOverlay } from '../perf/PerfOverlay'

export function Layout() {
  useEffect(() => {
    // Legacy bookmarks and the Pages 404 entry lead to the same app.
    const home = () => {
      if (location.pathname !== '/') history.replaceState(history.state, '', '/')
    }
    home()
    window.addEventListener('popstate', home)
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') stopUnseal()
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      window.removeEventListener('popstate', home)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [])

  return (
    <div
      data-shell="immersive"
      onPointerDownCapture={unlockAudio}
      onClickCapture={unlockAudio}
      onKeyDownCapture={unlockAudio}
      className="relative min-h-dvh bg-[var(--sg-bg)] text-[var(--sg-ink)] transition-colors duration-500"
    >
      <main className="relative z-10">
        <DarkroomApp />
      </main>
      {perfEnabled && <PerfOverlay />}
    </div>
  )
}
