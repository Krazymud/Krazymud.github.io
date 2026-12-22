import { land } from './worldLand'
import {
  clamp,
  geographic,
  greatCircle,
  labels,
  orthographic,
  planar,
  unit,
  wrap,
  type Camera,
  type Geo,
  type Point,
} from './globeMath'

export type Stop = { city: string; coords: Geo; firstDate: string; items: unknown[] }
export type Pin = Point & { city: string }
const tau = Math.PI * 2
const rings = land.map((ring) => ring.map((p) => ({ ...p, ...unit(p) })))
const grid = [
  ...Array.from({ length: 12 }, (_, i) =>
    Array.from({ length: 91 }, (_, j) => ({ lon: i * 30 - 180, lat: j * 2 - 90 })),
  ),
  ...Array.from({ length: 5 }, (_, i) =>
    Array.from({ length: 181 }, (_, j) => ({ lon: j * 2 - 180, lat: i * 30 - 60 })),
  ),
]
export function routes(stops: Stop[]) {
  return stops.slice(1).map((stop, i) => {
    const sample = greatCircle(stops[i].coords, stop.coords)
    return Array.from({ length: 65 }, (_, j) => {
      const p = sample(j / 64)
      return { ...p, ...geographic(p) }
    })
  })
}

export function radius(w: number, h: number, flat: boolean) {
  return flat ? Math.min(w * 0.5, h) : Math.min(w, h) * 0.43
}

function circle(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  fill: string | CanvasGradient,
) {
  ctx.beginPath()
  ctx.arc(x, y, size, 0, tau)
  ctx.fillStyle = fill
  ctx.fill()
}
export function drawBase(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  cam: Camera,
  flat: boolean,
  night: boolean,
) {
  const cx = w / 2,
    cy = h / 2,
    r = radius(w, h, flat) * cam.zoom
  const project = orthographic(cam)
  const copies = flat ? [-2, 0, 2] : [0]
  ctx.fillStyle = night ? '#101725' : '#f6efde'
  ctx.fillRect(0, 0, w, h)
  if (night)
    for (let i = 1; i < 150; i++)
      circle(ctx, (i * 137.71) % w, (i * i * 73.31) % h, (i % 3) * 0.42, '#ffe8bd88')
  ctx.save()
  ctx.translate(cx, cy)
  ctx.scale(r, r)
  const sea = ctx.createRadialGradient(-0.36, -0.46, 0, 0, 0, 1.2)
  sea.addColorStop(0, night ? '#28445d' : '#e0eee5')
  sea.addColorStop(1, night ? '#09182c' : '#78aaa9')
  if (flat) {
    ctx.beginPath()
    ctx.rect(-1, cam.lat / 180 - 0.5, 2, 1)
    ctx.clip()
    ctx.fillStyle = sea
    ctx.fillRect(-1, -1, 2, 2)
  } else {
    ctx.shadowBlur = 32
    ctx.shadowColor = night ? '#6faac999' : '#69938c99'
    circle(ctx, 0, 0, 1, sea)
    ctx.shadowBlur = 0
    ctx.clip()
  }

  ctx.beginPath()
  for (const offset of copies)
    for (const line of grid) {
      let pen = false
      for (const p of line) {
        const q = flat ? { ...planar(p, cam), visible: true } : project(unit(p))
        if (q.visible) {
          if (pen) ctx.lineTo(q.x + offset, q.y)
          else ctx.moveTo(q.x + offset, q.y)
        }
        pen = q.visible
      }
    }
  ctx.strokeStyle = night ? '#ffe4ac29' : '#fff4c897'
  ctx.lineWidth = 0.7 / r
  ctx.stroke()

  // Collapse the hidden hemisphere onto the limb. A ring enclosing the
  // antipode winds around the entire disc once extra, so flip its parity.
  const back = { lon: wrap(cam.lon + 180), lat: -cam.lat }
  ctx.beginPath()
  for (const offset of copies)
    for (const ring of rings) {
      if (flat) {
        ring.forEach((p, i) => {
          const q = planar(p, cam)
          if (i) ctx.lineTo(q.x + offset, q.y)
          else ctx.moveTo(q.x + offset, q.y)
        })
      } else {
        let inside = false
        let prev = ring[0],
          last = project(prev)
        if (last.visible) ctx.moveTo(last.x, last.y)
        else {
          const a = Math.atan2(last.y, last.x)
          ctx.moveTo(Math.cos(a), Math.sin(a))
        }
        for (let i = 1; i < ring.length; i++) {
          const p = ring[i],
            q = project(p)
          if (
            prev.lat > back.lat !== p.lat > back.lat &&
            back.lon < prev.lon + ((p.lon - prev.lon) * (back.lat - prev.lat)) / (p.lat - prev.lat)
          )
            inside = !inside
          if (q.visible) ctx.lineTo(q.x, q.y)
          else {
            const a = Math.atan2(last.y, last.x),
              b = Math.atan2(q.y, q.x)
            ctx.arc(0, 0, 1, a, b, last.x * q.y - last.y * q.x < 0)
          }
          prev = p
          last = q
        }
        ctx.closePath()
        if (inside) {
          ctx.moveTo(1, 0)
          ctx.arc(0, 0, 1, 0, tau)
        }
      }
      ctx.closePath()
    }
  ctx.fillStyle = night ? '#414552' : '#e6ce98'
  ctx.fill('evenodd')
  ctx.lineWidth = 0.8 / r
  ctx.strokeStyle = night ? '#f9ce926b' : '#aa844a99'
  ctx.stroke()
  if (!flat) {
    const shade = ctx.createRadialGradient(-0.18, -0.25, 0.1, 0, 0, 1)
    shade.addColorStop(0, '#fff2ce12')
    shade.addColorStop(0.78, '#13233903')
    shade.addColorStop(1, night ? '#060d23ad' : '#32505b46')
    circle(ctx, 0, 0, 1, shade)
    ctx.strokeStyle = '#fff2cd99'
    ctx.lineWidth = 2 / r
    ctx.stroke()
  }
  ctx.restore()
}

export function draw(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  cam: Camera,
  flat: boolean,
  night: boolean,
  stops: Stop[],
  paths: ReturnType<typeof routes>,
  selected: string | null,
  phase: number,
) {
  const cx = w / 2,
    cy = h / 2,
    r = radius(w, h, flat) * cam.zoom
  const project = orthographic(cam)
  ctx.clearRect(0, 0, w, h)
  const pins: Pin[] = []
  ctx.save()
  if (flat) {
    ctx.beginPath()
    ctx.rect(cx - r, cy + r * (cam.lat / 180 - 0.5), 2 * r, r)
    ctx.clip()
  }
  ctx.beginPath()
  for (const path of paths) {
    let pen = false,
      lastX = 0
    for (const p of path) {
      const q = project(p),
        k = 1 + p.height
      const x = flat ? wrap(p.lon - cam.lon) / 180 : q.x * k
      const y = flat ? (cam.lat - p.lat) / 180 : q.y * k
      const visible = flat || q.visible
      if (visible) {
        if (pen && Math.abs(lastX - x) < 1) ctx.lineTo(cx + x * r, cy + y * r)
        else ctx.moveTo(cx + x * r, cy + y * r)
      }
      pen = visible
      lastX = x
    }
  }
  ctx.strokeStyle = night ? '#ffd19b' : '#ac593b'
  ctx.lineWidth = 1.5
  ctx.setLineDash([5, 4])
  ctx.lineDashOffset = -phase * 9
  ctx.stroke()
  ctx.restore()

  ctx.font = '600 12px system-ui'
  ctx.textAlign = 'center'
  const marks = stops
    .map((stop) => {
      const q = flat
        ? {
            ...planar({ ...stop.coords, lon: cam.lon + wrap(stop.coords.lon - cam.lon) }, cam),
            visible: true,
          }
        : project(unit(stop.coords))
      const x = cx + q.x * r,
        y = cy + q.y * r
      return {
        x,
        y,
        visible: q.visible,
        city: stop.city,
        selected: selected === stop.city,
        count: stop.items.length,
        width: Math.min(w * 0.6, ctx.measureText(stop.city).width),
      }
    })
    .filter((p) => p.visible && p.x >= 0 && p.y >= 0 && p.x <= w && p.y <= h)
    .sort((a, b) => Number(a.selected) - Number(b.selected))
  for (const p of marks) {
    pins.push(p)
    const color = p.selected ? (night ? '#ffaaa4' : '#b44345') : night ? '#ffcb73' : '#a56322'
    circle(ctx, p.x, p.y, p.selected ? 14 + 2 * Math.sin(phase * tau) : 9, color + '42')
    circle(ctx, p.x, p.y, p.selected ? 7 : 5, '#fff5de')
    circle(ctx, p.x, p.y, p.selected ? 5.5 : 3.7, color)
  }
  const captions = marks.map((p) => ({
    ...p,
    x: clamp(p.x, p.width / 2 + 5, w - p.width / 2 - 5),
    y: p.y < 32 ? p.y + 24 : p.y - 16,
  }))
  for (const p of labels(captions)) {
    ctx.lineWidth = 3
    ctx.lineJoin = 'round'
    ctx.strokeStyle = night ? '#182237' : '#fff5dd'
    ctx.fillStyle = night ? '#ffedcc' : '#533822'
    ctx.strokeText(p.city, p.x, p.y, p.width)
    ctx.fillText(p.city, p.x, p.y, p.width)
  }
  return pins
}
