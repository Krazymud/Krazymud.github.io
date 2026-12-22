import { describe, expect, it } from 'vitest'
import { focus, geographic, greatCircle, hit, labels, mileage, orthographic, planar, unit } from './globeMath'
import { land } from './worldLand'

const zero = { lat: 0, lon: 0 }
describe('travel projections', () => {
  it('round trips coordinates and hides the opposite hemisphere', () => {
    const p = { lat: 31, lon: 121 }
    expect(geographic(unit(p)).lat).toBeCloseTo(31)
    expect(geographic(unit(p)).lon).toBeCloseTo(121)
    const project = orthographic(p)
    expect(project(unit(p)).x).toBeCloseTo(0)
    expect(project(unit(p)).y).toBeCloseTo(0)
    expect(project(unit(p)).visible).toBe(true)
    expect(project(unit({ lat: -31, lon: -59 })).visible).toBe(false)
    expect(planar({ lat: 90, lon: 180 }, zero)).toEqual({ x: 1, y: -0.5 })
  })
  it('takes the short arc across the date line and handles antipodes', () => {
    const sample = greatCircle({ lat: 0, lon: 170 }, { lat: 0, lon: -170 })
    expect(Math.abs(geographic(sample(0.5)).lon)).toBeCloseTo(180)
    expect(sample(0.5).height).toBeGreaterThan(0)
    expect(sample(1).height).toBeCloseTo(0)
    expect(greatCircle(zero, { lat: 0, lon: 180 })(0.5).x).toBeCloseTo(1)
    expect(greatCircle(zero, zero)(0.5).z).toBe(1)
  })
  it('focuses regional clusters and backs out for distant stops', () => {
    const east = focus([
      { lat: 22, lon: 114 },
      { lat: 40, lon: 116 },
    ])
    expect(east.lat).toBeCloseTo(31, 1)
    expect(east.zoom).toBeGreaterThan(2)
    expect(focus([zero, { lat: 0, lon: 180 }]).zoom).toBe(1)
    expect(focus([]).zoom).toBe(1)
  })
  it('sums adjacent visits in order', () => {
    expect(mileage([0, 1, 0].map((lon) => ({ coords: { lat: 0, lon } })))).toBeCloseTo(222.39, 1)
    expect(mileage([])).toBe(0)
  })
  it('chooses closest pin and gives touch a wider margin', () => {
    const points = [
      { x: 20, y: 0 },
      { x: 19, y: 0 },
    ]
    expect(hit(points, { x: 0, y: 0 }, false)).toBeUndefined()
    expect(hit(points, { x: 0, y: 0 }, true)).toBe(points[1])
    const a = { x: 0, y: 0, width: 24, count: 2, selected: false }
    const b = { ...a, x: 10, count: 1, selected: true }
    expect(labels([a, b])).toEqual([b])
    expect(labels([a, { ...b, x: 50 }])).toHaveLength(2)
  })
  it('keeps island rings independent of the mainland', () => {
    for (const [lon, lat] of [
      [121, 23],
      [110, 19],
      [-19, 65],
      [138, 36],
      [-2, 54],
      [170, -44],
      [114, 0],
    ]) {
      expect(
        land.some((ring) => {
          const xs = ring.map((p) => p.lon),
            ys = ring.map((p) => p.lat)
          return (
            Math.min(...xs) < lon &&
            Math.max(...xs) > lon &&
            Math.min(...ys) < lat &&
            Math.max(...ys) > lat &&
            Math.max(...xs) - Math.min(...xs) < 25
          )
        }),
      ).toBe(true)
    }
  })
})
