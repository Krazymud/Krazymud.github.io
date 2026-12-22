import { haversineKm } from './cityLookup'

export type Geo = { lat: number; lon: number }
export type Point = { x: number; y: number }
type Vector = Point & { z: number }
export type Camera = Geo & { zoom: number }
const rad = Math.PI / 180
export const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n))
export const wrap = (lon: number) => lon - 360 * Math.floor((lon + 180) / 360)

export function unit({ lat, lon }: Geo): Vector {
  const c = Math.cos(lat * rad)
  return { x: c * Math.sin(lon * rad), y: Math.sin(lat * rad), z: c * Math.cos(lon * rad) }
}

export function geographic({ x, y, z }: Vector): Geo {
  return { lat: Math.atan2(y, Math.hypot(x, z)) / rad, lon: Math.atan2(x, z) / rad }
}

function dot(a: Vector, b: Vector) {
  return a.x * b.x + a.y * b.y + a.z * b.z
}

// Compute the camera basis once per frame. Screen y increases southward.
export function orthographic(center: Geo) {
  const front = unit(center)
  const east = unit({ lat: 0, lon: center.lon + 90 })
  const north = unit({ ...center, lat: center.lat + 90 })
  return (v: Vector) => {
    const z = dot(v, front)
    return { x: dot(v, east), y: -dot(v, north), z, visible: z >= -1e-10 }
  }
}

export function planar(p: Geo, center: Geo): Point {
  return { x: (p.lon - center.lon) / 180, y: (center.lat - p.lat) / 180 }
}

export function greatCircle(start: Geo, end: Geo) {
  const a = unit(start),
    b = unit(end)
  const cos = clamp(dot(a, b), -1, 1)
  const angle = Math.acos(cos)
  const tangent = { x: b.x - cos * a.x, y: b.y - cos * a.y, z: b.z - cos * a.z }
  const length = Math.sqrt(dot(tangent, tangent))
  const east = unit({ lat: 0, lon: start.lon + 90 })
  const axis = length < 1e-10 ? east : { x: tangent.x / length, y: tangent.y / length, z: tangent.z / length }
  return (t: number) => {
    const c = Math.cos(angle * t),
      s = Math.sin(angle * t)
    return {
      x: a.x * c + axis.x * s,
      y: a.y * c + axis.y * s,
      z: a.z * c + axis.z * s,
      height: Math.sin(Math.PI * t) * Math.min(0.075, angle * 0.045),
    }
  }
}

export function focus(points: Geo[]): Camera {
  if (!points.length) return { lat: 25, lon: 110, zoom: 1 }
  const sum = points.map(unit).reduce((a, b) => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z }))
  const center = dot(sum, sum) < 1e-8 ? points[0] : geographic(sum)
  const front = unit(center)
  const extent = Math.acos(clamp(Math.min(...points.map((p) => dot(unit(p), front))), -1, 1))
  return { ...center, zoom: extent > 1 ? 1 : Math.min(3, 0.74 / Math.sin(extent)) }
}

export function distance(a: Geo, b: Geo) {
  return haversineKm(a.lat, a.lon, b.lat, b.lon)
}

// Stops are already ordered by first visit by FootprintView.
export function mileage(stops: { coords: Geo }[]) {
  return stops.reduce((km, p, i) => km + (i ? distance(stops[i - 1].coords, p.coords) : 0), 0)
}

export function hit<T extends Point>(pins: T[], p: Point, touch: boolean) {
  let nearest: T | undefined
  let radius = touch ? 26 : 14
  for (const pin of pins) {
    const d = Math.hypot(pin.x - p.x, pin.y - p.y)
    if (d <= radius) {
      nearest = pin
      radius = d
    }
  }
  return nearest
}

export function labels<T extends Point & { width: number; selected: boolean; count: number }>(pins: T[]) {
  const shown: T[] = []
  for (const pin of [...pins].sort((a, b) => Number(b.selected) - Number(a.selected) || b.count - a.count)) {
    if (
      !shown.some((p) => Math.abs(p.y - pin.y) < 22 && Math.abs(p.x - pin.x) < (p.width + pin.width) / 2 + 10)
    )
      shown.push(pin)
  }
  return shown
}
