import { useEffect, useMemo, useState } from 'react'
import { analyze, slowShape, type Analysis, type Report } from './assistance'

const empty: Report = { waits: [], ready: [] }

// Poll responses replace every array. Keep a result while only the visible
// counts, clock or other seats change. No opponents' hands go to a worker.
export function useWaits(shape: Analysis | null) {
  const key = shape && JSON.stringify(shape)
  const stable = useMemo<Analysis | null>(() => key ? JSON.parse(key) : null, [key])
  const inline = useMemo(() => {
    if (!stable) return empty
    return slowShape(stable) ? null : analyze(stable)
  }, [stable])
  const [finished, setFinished] = useState<{ shape: Analysis; report: Report } | null>(null)

  useEffect(() => {
    if (!stable || inline !== null) return
    const job = stable
    let active = true
    let worker: Worker | undefined
    let fallback: ReturnType<typeof setTimeout>
    function computeLocally() {
      worker?.terminate()
      fallback = setTimeout(() => {
        if (active) setFinished({ shape: job, report: analyze(job) })
      }, 0)
    }
    try {
      worker = new Worker(new URL('./waits.worker.ts', import.meta.url), { type: 'module' })
      worker.onmessage = (event: MessageEvent<Report>) => {
        if (active) setFinished({ shape: job, report: event.data })
        worker?.terminate()
      }
      worker.onerror = event => { event.preventDefault(); computeLocally() }
      worker.postMessage(stable)
    } catch { computeLocally() }
    return () => {
      active = false
      clearTimeout(fallback)
      worker?.terminate()
    }
  }, [stable, inline])
  return inline ?? (finished?.shape === stable ? finished.report : null)
}
