import { useEffect, useRef, useState, useSyncExternalStore } from 'react'

export const layouts = { auto: '自动横屏', reverse: '反向横屏', system: '跟随系统' }
type Layout = keyof typeof layouts
type Lockable = ScreenOrientation & { lock?: (mode: 'landscape' | 'landscape-secondary') => Promise<void> }
const layoutKey = 'zhujian.mahjong.display.v1'

function readLayout(): Layout {
  try {
    const layout = sessionStorage.getItem(layoutKey)
    if (layout === 'reverse' || layout === 'system') return layout
  } catch { /* Storage is optional. */ }
  return 'auto'
}

function subscribe(refresh: () => void) {
  window.addEventListener('resize', refresh)
  document.addEventListener('fullscreenchange', refresh)
  return () => {
    window.removeEventListener('resize', refresh)
    document.removeEventListener('fullscreenchange', refresh)
  }
}

function isPhone() {
  return (matchMedia('(pointer: coarse)').matches || (navigator.maxTouchPoints > 0 && !matchMedia('(hover: hover)').matches))
    && Math.min(innerWidth, innerHeight) <= 600
    && Math.min(screen.width, screen.height) <= 600
}

// The physical keyboard follows the OS, even when the table is rotated using
// CSS. Fit just the focused form to the visible area until the keyboard closes.
function watchKeyboard(frame: HTMLElement) {
  const viewport = window.visualViewport
  let height = 0
  let width = 0
  let timer = 0
  function reset() {
    height = 0
    delete frame.dataset.keyboard
    frame.style.removeProperty('--keyboard-height')
    frame.style.removeProperty('--keyboard-top')
  }
  function resize() {
    if (!height) return
    const h = viewport?.height ?? innerHeight
    if (Math.abs(width - innerWidth) > 80 || height - h < 85) {
      if (frame.dataset.keyboard) reset()
      return
    }
    frame.dataset.keyboard = 'true'
    frame.style.setProperty('--keyboard-height', h + 'px')
    frame.style.setProperty('--keyboard-top', (viewport?.offsetTop ?? 0) + 'px')
  }
  function focus(event: FocusEvent) {
    if (!(event.target instanceof HTMLInputElement) || !['text','number','tel'].includes(event.target.type)) return
    clearTimeout(timer)
    if (height) return
    height = viewport?.height ?? innerHeight
    width = innerWidth
  }
  function blur() {
    clearTimeout(timer)
    timer = window.setTimeout(reset, 300)
  }
  frame.addEventListener('focusin', focus)
  frame.addEventListener('focusout', blur)
  viewport?.addEventListener('resize', resize)
  viewport?.addEventListener('scroll', resize)
  window.addEventListener('resize', resize)
  return () => {
    clearTimeout(timer)
    reset()
    frame.removeEventListener('focusin', focus)
    frame.removeEventListener('focusout', blur)
    viewport?.removeEventListener('resize', resize)
    viewport?.removeEventListener('scroll', resize)
    window.removeEventListener('resize', resize)
  }
}

export function useDisplay() {
  const frame = useRef<HTMLDivElement>(null)
  const [layout, setLayout] = useState<Layout>(readLayout)
  const phone = useSyncExternalStore(subscribe, isPhone)
  const fullscreen = useSyncExternalStore(subscribe, () => !!document.fullscreenElement)
  const autoEnter = useRef(true)
  const current = useRef(layout)
  const canFullscreen = !!document.fullscreenEnabled && !!document.documentElement.requestFullscreen

  useEffect(() => {
    if (phone && frame.current) return watchKeyboard(frame.current)
  }, [phone])

  function unlock() {
    try { screen.orientation?.unlock?.() } catch { /* The browser may own the lock. */ }
  }

  useEffect(() => {
    function changed() {
      if (!document.fullscreenElement) {
        autoEnter.current = false
        unlock()
      }
    }
    document.addEventListener('fullscreenchange', changed)
    return () => document.removeEventListener('fullscreenchange', changed)
  }, [])

  // Call synchronously from a tap. Never wait for a room API response first:
  // the browser's transient activation will be gone by then.
  async function enter(manual = false) {
    const orientation = screen.orientation as Lockable | undefined
    if (!phone || !canFullscreen) return
    if (!manual && (!autoEnter.current || current.current === 'system' || !orientation?.lock)) return
    try {
      if (!document.fullscreenElement) await document.documentElement.requestFullscreen()
      if (document.fullscreenElement && current.current !== 'system' && orientation?.lock) {
        await orientation.lock(current.current === 'reverse' ? 'landscape-secondary' : 'landscape')
      }
    } catch { /* The CSS layout also works with rotation lock or denied fullscreen. */ }
  }

  function choose(value: Layout) {
    current.current = value
    setLayout(value)
    try { sessionStorage.setItem(layoutKey, value) } catch { /* Use the in-memory preference. */ }
    if (value === 'system') unlock()
    else if (fullscreen) void enter(true)
  }

  async function toggleFullscreen() {
    if (!fullscreen) {
      await enter(true)
      return !!document.fullscreenElement
    }
    autoEnter.current = false
    unlock()
    try { await document.exitFullscreen() } catch { /* User agent may already be exiting. */ }
    return !document.fullscreenElement
  }

  return { frame, phone, layout, choose, canFullscreen, fullscreen, toggleFullscreen, enter }
}
