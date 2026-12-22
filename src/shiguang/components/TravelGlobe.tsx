import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react'
import { useTheme } from '../theme'
import { drawBase, draw, radius, routes, type Pin, type Stop } from '../lib/drawGlobe'
import { clamp, distance, focus, hit, wrap, type Camera, type Point } from '../lib/globeMath'
import { formatDisplayDate } from '../lib/imagePrep'

interface Props {
  stops: Stop[]
  selected: string | null
  select: (city: string | null) => void
  playing: boolean
  play: (playing: boolean) => void
}

const limit = (zoom: number) => clamp(zoom, 0.85, 4.5)
const gap = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)

export function TravelGlobe({ stops, selected, select, playing, play }: Props) {
  const { theme } = useTheme()
  const [flat, setFlat] = useState(false)
  const base = useRef<HTMLCanvasElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const controls = useRef<{
    fly: (to: Partial<Camera>) => void
    scale: (k: number) => void
    paint: () => void
  } | null>(null)
  const home = useMemo(
    () => (flat ? { lat: 0, lon: 0, zoom: 1 } : focus(stops.map((s) => s.coords))),
    [stops, flat],
  )
  const paths = useMemo(() => routes(stops), [stops])
  const index = stops.findIndex((s) => s.city === selected)
  const stop = stops[index]
  const previous = stops[index - 1]

  function step(delta: number) {
    select(stops[(index + delta + stops.length) % stops.length].city)
  }
  const advance = useEffectEvent(() => step(1))
  useEffect(() => {
    if (!playing) return
    const timer = window.setInterval(advance, 4500)
    return () => window.clearInterval(timer)
  }, [playing, index, stops])

  const paintBase = useEffectEvent((ctx: CanvasRenderingContext2D, w: number, h: number, cam: Camera) =>
    drawBase(ctx, w, h, cam, flat, theme === 'night'),
  )
  const renderFrame = useEffectEvent(
    (ctx: CanvasRenderingContext2D, w: number, h: number, cam: Camera, phase: number) =>
      draw(ctx, w, h, cam, flat, theme === 'night', stops, paths, selected, phase),
  )
  const pause = useEffectEvent(() => play(false))
  const choose = useEffectEvent((city: string) => select(selected === city ? null : city))

  useEffect(() => {
    const el = canvas.current!
    if (!el.clientWidth && !window.ResizeObserver) return
    const ctx = el.getContext('2d')
    const background = base.current!
    const layer = background.getContext('2d')
    if (!ctx || !layer) return
    let cached = ''
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
    let cam = { ...home },
      target: Camera | null = null
    let w = 0,
      h = 0,
      frame = 0,
      lastTime = 0
    let vx = 0,
      vy = 0,
      pins: Pin[] = []
    const pointers = new Map<number, Point>()
    let origin = { x: 0, y: 0 },
      moved = false,
      lastMove = 0
    function paint() {
      if (!frame) frame = requestAnimationFrame(tick)
    }
    function tick(time: number) {
      frame = 0
      if (!w || !h) return
      const dt = clamp(time - lastTime, 1, 50)
      lastTime = time
      if (target) {
        const k = reduced.matches ? 1 : 1 - Math.exp(-dt / 140)
        const dx = wrap(target.lon - cam.lon),
          dy = target.lat - cam.lat,
          dz = target.zoom - cam.zoom
        cam.lon = wrap(cam.lon + dx * k)
        cam.lat += dy * k
        cam.zoom += dz * k
        if (k === 1 || Math.abs(dx) + Math.abs(dy) + Math.abs(dz) < 0.005) {
          cam = target
          target = null
        }
      } else if (!pointers.size) {
        if (reduced.matches || Math.hypot(vx, vy) < 0.0005) vx = vy = 0
        cam.lon = wrap(cam.lon + vx * dt)
        cam.lat = clampLat(cam.lat + vy * dt, cam.zoom)
        vx *= Math.exp(-dt / 240)
        vy *= Math.exp(-dt / 240)
      }
      const key = [cam.lon, cam.lat, cam.zoom].join(',')
      if (cached !== key) {
        paintBase(layer!, w, h, cam)
        cached = key
      }
      pins = renderFrame(ctx!, w, h, cam, reduced.matches ? 0 : time / 1800)
      if (target || vx || vy || (!reduced.matches && paths.length && !document.hidden)) paint()
    }
    function resize() {
      w = el.clientWidth
      h = el.clientHeight
      const dpr = window.devicePixelRatio || 1
      cached = ''
      background.width = el.width = Math.round(w * dpr)
      background.height = el.height = Math.round(h * dpr)
      layer!.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx!.setTransform(dpr, 0, 0, dpr, 0, 0)
      paint()
    }
    function clampLat(lat: number, zoom: number) {
      if (!flat) return clamp(lat, -90, 90)
      const bound = Math.max(0, 90 - 90 / Math.max(1, zoom))
      return clamp(lat, -bound, bound)
    }
    function fly(to: Partial<Camera>) {
      vx = vy = 0
      const next = { ...cam, ...to }
      next.lat = clampLat(next.lat, next.zoom)
      target = next
      paint()
    }
    function scale(k: number) {
      fly({ ...target, zoom: limit((target ?? cam).zoom * k) })
    }
    function local(e: MouseEvent) {
      const box = el.getBoundingClientRect()
      return { x: e.clientX - box.left, y: e.clientY - box.top }
    }
    function down(e: PointerEvent) {
      if (e.button !== 0) return
      pause()
      el.setPointerCapture(e.pointerId)
      target = null
      vx = vy = 0
      origin = local(e)
      pointers.set(e.pointerId, origin)
      moved = pointers.size > 1
      lastMove = e.timeStamp
    }
    function move(e: PointerEvent) {
      const prior = pointers.get(e.pointerId)
      if (!prior) return
      const p = local(e)
      if (!moved && gap(p, origin) < 4) return
      moved = true
      pointers.set(e.pointerId, p)
      if (pointers.size > 1) {
        const other = [...pointers.values()].find((q) => q !== p)!
        cam.zoom = limit((cam.zoom * gap(p, other)) / Math.max(1, gap(prior, other)))
        cam.lat = clampLat(cam.lat, cam.zoom)
        vx = vy = 0
      } else {
        const k = (flat ? 180 : 60) / (radius(w, h, flat) * cam.zoom)
        const dx = (prior.x - p.x) * k,
          dy = (p.y - prior.y) * k
        cam.lon = wrap(cam.lon + dx)
        cam.lat = clampLat(cam.lat + dy, cam.zoom)
        const dt = Math.max(12, e.timeStamp - lastMove)
        vx = dx / dt
        vy = dy / dt
      }
      lastMove = e.timeStamp
      paint()
    }
    function up(e: PointerEvent) {
      if (!pointers.delete(e.pointerId)) return
      if (e.type !== 'pointerup' || e.timeStamp - lastMove > 80) vx = vy = 0
      if (!moved && e.type === 'pointerup') {
        const pin = hit(pins, local(e), e.pointerType !== 'mouse')
        if (pin) choose(pin.city)
      }
      paint()
    }
    function wheel(e: WheelEvent) {
      e.preventDefault()
      pause()
      scale(Math.exp(-clamp(e.deltaY, -200, 200) * 0.002))
    }
    function double(e: MouseEvent) {
      const p = local(e),
        r = radius(w, h, flat) * cam.zoom
      const x = (p.x - w / 2) / r,
        y = (h / 2 - p.y) / r
      const a = (cam.lat * Math.PI) / 180,
        z = Math.sqrt(Math.max(0, 1 - x * x - y * y))
      const deg = 180 / Math.PI
      fly({
        zoom: limit(cam.zoom * 1.6),
        lat: flat
          ? clamp(cam.lat + y * 180, -90, 90)
          : Math.asin(clamp(z * Math.sin(a) + y * Math.cos(a), -1, 1)) * deg,
        lon: wrap(cam.lon + (flat ? x * 180 : Math.atan2(x, z * Math.cos(a) - y * Math.sin(a)) * deg)),
      })
    }
    controls.current = {
      fly,
      scale,
      paint: () => {
        cached = ''
        paint()
      },
    }
    resize()
    const observer = window.ResizeObserver ? new ResizeObserver(resize) : null
    observer?.observe(el)
    window.addEventListener('resize', resize)
    document.addEventListener('visibilitychange', paint)
    reduced.addEventListener('change', paint)
    el.addEventListener('pointerdown', down)
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', up)
    el.addEventListener('pointercancel', up)
    el.addEventListener('wheel', wheel, { passive: false })
    el.addEventListener('dblclick', double)
    return () => {
      controls.current = null
      cancelAnimationFrame(frame)
      observer?.disconnect()
      window.removeEventListener('resize', resize)
      document.removeEventListener('visibilitychange', paint)
      reduced.removeEventListener('change', paint)
      el.removeEventListener('pointerdown', down)
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerup', up)
      el.removeEventListener('pointercancel', up)
      el.removeEventListener('wheel', wheel)
      el.removeEventListener('dblclick', double)
    }
  }, [home, flat, paths])
  useEffect(() => {
    if (stop) controls.current?.fly(stop.coords)
    else controls.current?.paint()
  }, [stop, home])
  useEffect(() => controls.current?.paint(), [theme])

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-1 text-xs [&_button]:cursor-pointer [&_button]:rounded-full [&_button]:px-2.5 [&_button]:py-1.5 sm:[&_button]:px-3 sm:[&_button]:py-2 [&_button]:hover:bg-[var(--sg-gold-soft)] [&_button]:aria-pressed:bg-[var(--sg-gold-soft)]">
        <button type="button" aria-pressed={!flat} onClick={() => setFlat(false)}>
          3D 地球
        </button>
        <button type="button" aria-pressed={flat} onClick={() => setFlat(true)}>
          平面地图
        </button>
        <button type="button" aria-label="缩小" onClick={() => controls.current?.scale(0.8)}>
          −
        </button>
        <button type="button" aria-label="放大" onClick={() => controls.current?.scale(1.25)}>
          ＋
        </button>
        <button
          type="button"
          onClick={() => {
            play(false)
            select(null)
            controls.current?.fly(home)
          }}
        >
          复位聚焦
        </button>
        {stops.length > 1 && (
          <button
            type="button"
            className="ml-auto"
            aria-pressed={playing}
            onClick={() => {
              if (!stop) step(1)
              play(!playing)
            }}
          >
            自动巡游
          </button>
        )}
      </div>
      <div className="relative overflow-hidden rounded-2xl">
        <canvas ref={base} aria-hidden="true" className="absolute inset-0 h-full w-full" />
        <canvas
          ref={canvas}
          aria-label="旅行足迹，拖动探索或从下方城市邮戳选择"
          className="relative block h-[clamp(330px,52vh,540px)] w-full touch-none cursor-grab active:cursor-grabbing"
        />
        {stop && (
          <div className="sg-card absolute inset-x-3 bottom-3 mx-auto flex max-w-lg flex-wrap items-center justify-between gap-2 rounded-2xl px-4 py-2 text-xs">
            <div className="min-w-0">
              <p className="truncate">
                第 {index + 1} 站 · {stop.city} · {stop.items.length} 帧
              </p>
              <p className="mt-1 text-[var(--sg-ink-soft)]">
                {formatDisplayDate(stop.firstDate)}
                {previous && ' · 距上一站 ' + Math.round(distance(previous.coords, stop.coords)) + ' 公里'}
              </p>
            </div>
            {stops.length > 1 && (
              <div className="flex [&_button]:cursor-pointer [&_button]:p-2">
                <button type="button" onClick={() => step(-1)}>
                  上一站
                </button>
                <button type="button" onClick={() => play(!playing)}>
                  {playing ? '暂停' : '巡游'}
                </button>
                <button type="button" onClick={() => step(1)}>
                  下一站
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </>
  )
}
