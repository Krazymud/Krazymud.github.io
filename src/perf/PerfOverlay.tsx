import { useEffect, useState } from 'react'

const REFRESH_MS = 500
const TOP_FILES = 8

const ms = (value: number) => `${Math.round(value)}ms`
const kb = (bytes: number) => `${Math.round(bytes / 1024)}KB`

export function PerfOverlay() {
  const [, setTick] = useState(0)

  useEffect(() => {
    const id = window.setInterval(() => setTick((tick) => tick + 1), REFRESH_MS)
    return () => window.clearInterval(id)
  }, [])

  const browser = /MicroMessenger/i.test(navigator.userAgent) ? '微信' : /CriOS|Chrome/i.test(navigator.userAgent) ? 'Chrome' : 'Safari/其他'
  const files = (performance.getEntriesByType('resource') as PerformanceResourceTiming[])
    .filter((entry) => /\.(css|woff2|webp|js|mp3)(\?|$)/.test(entry.name))
    .sort((a, b) => b.duration - a.duration)

  return (
    <pre
      aria-hidden
      className="pointer-events-none fixed left-1 top-10 z-[60] max-h-[80dvh] max-w-[95vw] overflow-hidden whitespace-pre-wrap bg-black/80 p-2 font-mono text-[10px] leading-tight text-lime-300"
    >
      {[
        `${browser} · dpr ${window.devicePixelRatio}`,
        `— 下载（共 ${files.length} 个，耗时前 ${TOP_FILES}）`,
        ...files
          .slice(0, TOP_FILES)
          .map((entry) => `${ms(entry.duration).padStart(7)}  ${kb(entry.transferSize).padStart(6)}  ${entry.name.split('/').pop()?.split('?')[0]}`),
      ].join('\n')}
    </pre>
  )
}
