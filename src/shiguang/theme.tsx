import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'

export type ThemeMode = 'day' | 'night'

const STORAGE_KEY = 'shiguang.theme'

export function localSky(now: Date) {
  const hour = now.getHours()
  return hour < 5 || hour >= 20 ? 'evening' : hour < 11 ? 'morning' : hour < 17 ? 'noon' : 'dusk'
}

export function localSeason(now: Date) {
  return (['冬', '春', '夏', '秋'] as const)[Math.floor(((now.getMonth() + 1) % 12) / 3)]
}

function readFlag(key: string) {
  try { return localStorage.getItem(key) === 'true' } catch { return false }
}

interface ThemeContextValue {
  auto: boolean
  setAuto: (enabled: boolean) => void
  seasonal: boolean
  setSeasonal: (enabled: boolean) => void
  sky: ReturnType<typeof localSky>
  season: ReturnType<typeof localSeason>
  theme: ThemeMode
  setTheme: (next: ThemeMode) => void
  toggleTheme: () => void
}

const ThemeContext = createContext<ThemeContextValue | null>(null)

function readInitialTheme(): ThemeMode {
  try {
    return localStorage.getItem(STORAGE_KEY) === 'night' ? 'night' : 'day'
  } catch {
    return 'day'
  }
}

function applyThemeToDocument(theme: ThemeMode) {
  if (typeof document === 'undefined') return
  const root = document.documentElement
  root.dataset.theme = theme
  const bg = theme === 'night' ? '#100D0E' : '#FAF6F0'
  root.style.backgroundColor = bg
  const meta = document.querySelector('meta[name="theme-color"]')
  if (meta) meta.setAttribute('content', bg)
  const statusMeta = document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]')
  if (statusMeta) statusMeta.setAttribute('content', theme === 'night' ? 'black' : 'default')
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [manual, setManual] = useState<ThemeMode>(readInitialTheme)
  const [auto, setFollow] = useState(() => readFlag('shiguang.auto'))
  const [seasonal, setSeasons] = useState(() => readFlag('shiguang.seasonal'))
  const [now, setNow] = useState(() => new Date())
  const season = localSeason(now)
  const sky = auto ? localSky(now) : manual === 'night' ? 'evening' : 'noon'
  const theme = sky === 'evening' ? 'night' : 'day'

  useEffect(() => {
    if (!auto && !seasonal) return
    const refresh = () => setNow(new Date())
    refresh()
    const timer = window.setInterval(refresh, 60000)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [auto, seasonal])

  useEffect(() => {
    applyThemeToDocument(theme)
    try {
      localStorage.setItem(STORAGE_KEY, manual)
      localStorage.setItem('shiguang.auto', String(auto))
      localStorage.setItem('shiguang.seasonal', String(seasonal))
    } catch {
      /* Private browsing may disable persistence. */
    }
  }, [theme, manual, auto, seasonal])

  const setTheme = useCallback((next: ThemeMode) => {
    setFollow(false)
    setManual(next)
  }, [])
  const toggleTheme = useCallback(() => setTheme(theme === 'day' ? 'night' : 'day'), [theme, setTheme])

  return <ThemeContext.Provider value={{
    theme, setTheme, toggleTheme, auto, setAuto: setFollow,
    seasonal, setSeasonal: setSeasons, sky, season,
  }}>{children}</ThemeContext.Provider>
}
export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext)
  if (!ctx) throw new Error('useTheme must be used inside ThemeProvider')
  return ctx
}
