import { useEffect, useRef, useState, type ImgHTMLAttributes } from 'react'
import { useDarkroomVault } from '../../darkroom/VaultBridge'
import { discardBrokenBlobUrl, getOrCreateBlobUrl, peekBlobUrl } from '../lib/blobUrlCache'

type Props = ImgHTMLAttributes<HTMLImageElement> & { blobKey: string }
const queue = new Set<() => Promise<void>>()
let running = 0

function drain() {
  while (running < 4 && queue.size) {
    const next = queue.values().next().value!
    queue.delete(next)
    running++
    void next().finally(() => {
      running--
      drain()
    })
  }
}

export function Thumbnail(props: Props) {
  return <ThumbnailImage key={props.blobKey} {...props} />
}

function ThumbnailImage({ blobKey, ...image }: Props) {
  const { readBlob, loading } = useDarkroomVault()
  const root = useRef<HTMLSpanElement>(null)
  const [url, setUrl] = useState(() => peekBlobUrl(blobKey)?.url)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    // Before hydration finishes a static miss cannot yet fall back to signed COS.
    if (loading || url || failed) return
    let active = true
    let started = false
    const load = async () => {
      started = true
      try {
        const entry = await getOrCreateBlobUrl(blobKey, () => readBlob(blobKey))
        if (active && entry) setUrl(entry.url)
        else if (active) setFailed(true)
      } catch {
        if (active) setFailed(true)
      }
    }
    const schedule = (near: boolean) => {
      if (!active || started) return
      if (near) queue.add(load)
      else queue.delete(load)
      drain()
    }
    const observer = typeof IntersectionObserver === 'undefined' ? null :
      new IntersectionObserver(entries => schedule(entries[entries.length - 1].isIntersecting), {
        rootMargin: '240px 0px',
      })
    if (observer) observer.observe(root.current!)
    else schedule(true)
    return () => {
      active = false
      observer?.disconnect()
      queue.delete(load)
    }
  }, [blobKey, readBlob, url, failed, loading])

  if (failed) return (
    <span
      role="button"
      tabIndex={0}
      aria-label="重试缩略图"
      className="relative z-10 flex h-full w-full cursor-pointer items-center justify-center bg-[var(--sg-bg-soft)] text-xs text-[var(--sg-ink-soft)]"
      onClick={event => { event.stopPropagation(); setFailed(false) }}
      onKeyDown={event => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault()
          event.stopPropagation()
          setFailed(false)
        }
      }}
    >↻ 重试</span>
  )
  if (!url) return <span ref={root} className="sg-shimmer block h-full w-full" />
  return <img {...image} src={url} onError={() => {
    discardBrokenBlobUrl(blobKey, url)
    setUrl(undefined)
    setFailed(true)
  }} />
}
