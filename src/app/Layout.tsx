import { useEffect, useState } from 'react'
import { Outlet } from 'react-router'
import { stopAll, unlockAudio } from '../audio/sound'
import { perfEnabled } from '../perf/perf'
import { PerfOverlay } from '../perf/PerfOverlay'
import { ImmersiveContext } from './immersive'

export function Layout() {
  const [, setImmersive] = useState(false)

  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') stopAll()
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => document.removeEventListener('visibilitychange', onVisibility)
  }, [])

  return (
    <ImmersiveContext.Provider value={setImmersive}>
      <div
        data-shell="immersive"
        onPointerDownCapture={unlockAudio}
        onClickCapture={unlockAudio}
        onKeyDownCapture={unlockAudio}
        className="relative min-h-dvh bg-[var(--sg-bg)] text-[var(--sg-ink)] transition-colors duration-500"
      >
        <main className="relative z-10">
          <Outlet />
        </main>
        {perfEnabled && <PerfOverlay />}
      </div>
    </ImmersiveContext.Provider>
  )
}
