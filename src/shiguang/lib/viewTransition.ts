import { flushSync } from 'react-dom'

type ViewTransitionDoc = Document & {
  startViewTransition?: (callback: () => void) => { finished: Promise<void> }
}

/** Runs a React state update inside native View Transitions when supported and motion is enabled. */
export function runViewTransition(update: () => void): void {
  if (typeof document === 'undefined') {
    update()
    return
  }
  const doc = document as ViewTransitionDoc
  const reduced =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches

  if (typeof doc.startViewTransition !== 'function' || reduced) {
    update()
    return
  }

  try {
    doc.startViewTransition(() => {
      flushSync(update)
    })
  } catch {
    update()
  }
}
