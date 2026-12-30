import { describe, expect, it } from 'vitest'
import { PerspectiveCamera, Vector3 } from 'three'
import { teaCamera } from './camera'
import { tableFrame } from './layout'
import { alignCamera, fov, project, tilt, type View } from './space'
import { backY, field, floorZ, sideX } from './teaLight'
import { gardenY, gateR, gateZ } from './teaShell'

// Desktop, widescreen, ultrawide, phone landscape, compact, ultrawide phone, portrait tablet/phone.
const viewports: [string, number, number, number][] = [
  ['desktop 1280x720', 1280, 720, 515],
  ['desktop 1920x1032', 1920, 1032, 761],
  ['ultrawide 2560x970', 2560, 970, 756],
  ['phone 844x390', 844, 390, 280],
  ['compact 568x282', 568, 282, 211],
  ['ultrawide phone 740x270', 740, 270, 195],
  ['narrow phone 740x232', 740, 232, 150],
  ['tablet portrait 768x953', 768, 953, 694],
  ['phone portrait 390x844', 390, 844, 620],
]

function makeCamera(v: View) {
  const camera = new PerspectiveCamera()
  alignCamera(camera, v.width, v.height)
  return camera
}

function viewDepth(camera: PerspectiveCamera, point: Vector3) {
  return -point.clone().applyMatrix4(camera.matrixWorldInverse).z
}

function ndcOf(camera: PerspectiveCamera, x: number, y: number, z: number) {
  return new Vector3(x, y, z).project(camera)
}

function screenPixel(camera: PerspectiveCamera, v: View, x: number, y: number, z: number) {
  const p = ndcOf(camera, x, y, z)
  return { x: (p.x + 1) * v.width / 2, y: (1 - p.y) * v.height / 2, z: p.z }
}

function rayDirection(camera: PerspectiveCamera, nx: number, ny: number) {
  return new Vector3(nx, ny, 0.5).unproject(camera).sub(camera.position).normalize()
}

describe('teaCamera continuous lens invariants', () => {
  it.each(viewports)('首尾恢复到原牌桌视角且投影精确一致 (%s)', (_label, width, height, bottom) => {
    const v = tableFrame({ width, height }, 0, bottom)
    const base = makeCamera(v)
    const camera = makeCamera(v)

    // Jump from seated and mid-opening poses straight back to gameplay (t = 1),
    // ensuring fov, projectionMatrix, position and orientation all restore exactly.
    for (const resumeFrom of [0, 0.14, 0.44, 0.72]) {
      teaCamera(camera, v, resumeFrom)
      teaCamera(camera, v, 1)

      expect(camera.fov).toBeCloseTo(fov, 6)
      expect(camera.aspect).toBeCloseTo(base.aspect, 6)
      expect(camera.near).toBeCloseTo(base.near, 6)
      expect(camera.far).toBeCloseTo(base.far, 6)
      expect(camera.position.distanceTo(base.position)).toBeLessThan(1e-4)
      expect(camera.quaternion.angleTo(base.quaternion)).toBeLessThan(1e-5)
      for (let i = 0; i < 16; i++) {
        expect(camera.projectionMatrix.elements[i]).toBeCloseTo(base.projectionMatrix.elements[i], 5)
      }

      for (const y of [v.far, v.cy, v.near]) {
        for (const x of [-v.half, 0, v.half]) {
          for (const z of [0, 0.34 * v.unit, 1.36 * v.unit]) {
            const actual = screenPixel(camera, v, x, y, z)
            const expected = project(v, x, y, z)
            expect(actual.x).toBeCloseTo(expected.x, 4)
            expect(actual.y).toBeCloseTo(expected.y, 4)
            expect(actual.z).toBeGreaterThan(-1)
            expect(actual.z).toBeLessThan(1)
          }
        }
      }
    }

    // Out-of-range progress clamps cleanly to the start and end poses.
    teaCamera(camera, v, 0)
    const startPos = camera.position.clone()
    const startQuat = camera.quaternion.clone()
    const startFov = camera.fov

    teaCamera(camera, v, -0.35)
    expect(camera.position.distanceTo(startPos)).toBeLessThan(1e-5)
    expect(camera.quaternion.angleTo(startQuat)).toBeLessThan(1e-6)
    expect(camera.fov).toBeCloseTo(startFov, 6)

    teaCamera(camera, v, 1.35)
    expect(camera.position.distanceTo(base.position)).toBeLessThan(1e-4)
    expect(camera.quaternion.angleTo(base.quaternion)).toBeLessThan(1e-5)
    expect(camera.fov).toBeCloseTo(fov, 6)

    // Opening pose starts behind the near table edge with a flatter look into the room.
    teaCamera(camera, v, 0)
    expect(camera.rotation.x).toBeGreaterThan(tilt)
    expect(camera.position.y).toBeLessThan(v.near)
  })

  it.each(viewports)('过渡连续平滑、含居中微距并回到牌桌尺度 (%s)', (_label, width, height, bottom) => {
    const v = tableFrame({ width, height }, 0, bottom)
    const camera = makeCamera(v)
    const steps = 200
    let prevPos: Vector3 | null = null
    let prevQuat = camera.quaternion.clone()
    let prevFov = camera.fov
    let prevCenter: { x: number; y: number } | null = null
    let maxPosStep = 0
    let maxAngleStep = 0
    let maxFovStep = 0
    let maxCenterStep = 0
    let firstPosStep = 0
    let lastPosStep = 0
    let peakMag = 0
    let endMag = 0

    teaCamera(camera, v, 1)
    const baseSpan = Math.hypot(
      screenPixel(camera, v, v.unit, v.cy, 0.34 * v.unit).x - screenPixel(camera, v, 0, v.cy, 0.34 * v.unit).x,
      screenPixel(camera, v, v.unit, v.cy, 0.34 * v.unit).y - screenPixel(camera, v, 0, v.cy, 0.34 * v.unit).y,
    )
    expect(baseSpan).toBeGreaterThan(0)

    for (let i = 0; i <= steps; i++) {
      const t = i / steps
      teaCamera(camera, v, t)

      expect(Number.isFinite(camera.fov)).toBe(true)
      expect(camera.position.toArray().every(Number.isFinite)).toBe(true)
      expect(camera.projectionMatrix.elements.every(Number.isFinite)).toBe(true)

      const center = ndcOf(camera, 0, v.cy, 0)
      expect(Math.abs(center.x)).toBeLessThan(1)
      expect(Math.abs(center.y)).toBeLessThan(1)
      expect(center.z).toBeGreaterThan(-1)
      expect(center.z).toBeLessThan(1)

      const centerPx = { x: (center.x + 1) * width / 2, y: (1 - center.y) * height / 2 }
      const unitPx = screenPixel(camera, v, v.unit, v.cy, 0.34 * v.unit)
      const originPx = screenPixel(camera, v, 0, v.cy, 0.34 * v.unit)
      const mag = Math.hypot(unitPx.x - originPx.x, unitPx.y - originPx.y) / baseSpan
      if (t >= 0.25 && t <= 0.75) peakMag = Math.max(peakMag, mag)
      if (i === steps) endMag = mag

      if (prevPos && prevCenter) {
        const dp = camera.position.distanceTo(prevPos) / v.height
        const da = camera.quaternion.angleTo(prevQuat)
        const df = Math.abs(camera.fov - prevFov)
        const dc = Math.hypot(centerPx.x - prevCenter.x, centerPx.y - prevCenter.y) / Math.hypot(width, height)
        if (i === 1) firstPosStep = dp
        if (i === steps) lastPosStep = dp
        maxPosStep = Math.max(maxPosStep, dp)
        maxAngleStep = Math.max(maxAngleStep, da)
        maxFovStep = Math.max(maxFovStep, df)
        maxCenterStep = Math.max(maxCenterStep, dc)
      }
      prevPos = camera.position.clone()
      prevQuat = camera.quaternion.clone()
      prevFov = camera.fov
      prevCenter = centerPx
    }

    // No single-step jump or snap; eased start and stop settle calmly.
    expect(maxPosStep).toBeLessThan(0.25)
    expect(maxAngleStep).toBeLessThan(0.08)
    expect(maxFovStep).toBeLessThan(0.6)
    expect(maxCenterStep).toBeLessThan(0.08)
    expect(firstPosStep).toBeLessThan(maxPosStep * 0.25)
    expect(lastPosStep).toBeLessThan(maxPosStep * 0.25)

    // Mid-opening macro enlarges the dice zone noticeably before restoring 1x scale.
    expect(peakMag).toBeGreaterThan(1.2)
    expect(endMag).toBeCloseTo(1, 5)
  })

  it.each(viewports)('避免近远裁剪面无效裁剪 (%s)', (_label, width, height, bottom) => {
    const v = tableFrame({ width, height }, 0, bottom)
    const camera = makeCamera(v)
    const h = v.height
    const u = v.unit

    for (let i = 0; i <= 100; i++) {
      const t = i / 100
      teaCamera(camera, v, t)

      expect(camera.near).toBeGreaterThan(0)
      expect(camera.far).toBeGreaterThan(camera.near)
      // Camera stays above the felt and never slices into the floor plane.
      expect(camera.position.z).toBeGreaterThan(0)
      expect(camera.position.z - floorZ * h).toBeGreaterThan(camera.near)

      // Center dice/motor zone never gets clipped by near or far plane at any point.
      for (const dx of [-3.5 * u, 0, 3.5 * u]) {
        for (const dy of [-3.5 * u, 0, 3.5 * u]) {
          for (const dz of [0, 1.4 * u]) {
            const d = viewDepth(camera, new Vector3(dx, v.cy + dy, dz))
            expect(d).toBeGreaterThan(camera.near * 1.1)
            expect(d).toBeLessThan(camera.far * 0.95)
          }
        }
      }
    }

    // At the seated opening, the table span, moon gate and outdoor garden plane stay inside [near, far].
    teaCamera(camera, v, 0)
    const openingLandmarks = [
      new Vector3(0, v.near, 0),
      new Vector3(0, v.far, 0),
      new Vector3(0, backY * h, gateZ * h),
      new Vector3(0, gardenY * h, gateZ * h),
      new Vector3(0, gardenY * h, (gateZ - gateR * 0.8) * h),
      new Vector3(0, gardenY * h, (gateZ + gateR * 0.8) * h),
    ]
    for (const pt of openingLandmarks) {
      const d = viewDepth(camera, pt)
      expect(d).toBeGreaterThan(camera.near)
      expect(d).toBeLessThan(camera.far)
    }

    // At gameplay end, the full table footprint and stacked wall height stay inside viewport & clip planes.
    teaCamera(camera, v, 1)
    for (const x of [-v.half, v.half]) {
      for (const y of [v.near, v.far]) {
        for (const z of [0, 1.36 * u]) {
          const p = ndcOf(camera, x, y, z)
          expect(p.z).toBeGreaterThan(-1)
          expect(p.z).toBeLessThan(1)
        }
      }
    }
  })

  it.each(viewports)('多尺寸边缘视角留在茶室包络内且庭院可见无穿出 (%s)', (_label, width, height, bottom) => {
    const v = tableFrame({ width, height }, 0, bottom)
    const camera = makeCamera(v)
    const h = v.height
    const bayX = Math.max(sideX, v.half / h + 0.64) * h
    const floorHalf = field * 0.5 * h
    const backWallY = backY * h
    const floorPlaneZ = floorZ * h
    const gardenPlaneY = gardenY * h

    // Bay walls clear the table rails and stay inside the floor footprint.
    expect(bayX).toBeGreaterThan(v.half)
    expect(bayX).toBeLessThanOrEqual(floorHalf)

    // At seated opening, the moon gate aperture is visible inside the viewport.
    teaCamera(camera, v, 0)
    const gateCenter = ndcOf(camera, 0, backWallY, gateZ * h)
    expect(Math.abs(gateCenter.x)).toBeLessThan(1)
    expect(Math.abs(gateCenter.y)).toBeLessThan(1)
    expect(gateCenter.z).toBeGreaterThan(-1)
    expect(gateCenter.z).toBeLessThan(1)

    // Along the entire camera path, the camera stays inside the room and
    // viewport perimeter rays hit an enclosing surface (floor/walls/ceiling) within far clip.
    const edgeSamples = [-1, -0.5, 0, 0.5, 1]
    const perimeter: [number, number][] = []
    for (const s of edgeSamples) {
      perimeter.push([s, -1], [s, 1], [-1, s], [1, s])
    }

    for (let i = 0; i <= 50; i++) {
      const t = i / 50
      teaCamera(camera, v, t)

      expect(Math.abs(camera.position.x)).toBeLessThan(bayX)
      expect(camera.position.y).toBeLessThan(backWallY)
      expect(camera.position.z).toBeGreaterThan(floorPlaneZ)

      for (const [nx, ny] of perimeter) {
        const dir = rayDirection(camera, nx, ny)
        const hits: number[] = []

        // Floor plane (clamped at backY indoors, spans [-field/2, field/2] in X and >= -field/2 in Y).
        if (dir.z < -1e-6) {
          const s = (floorPlaneZ - camera.position.z) / dir.z
          if (s > 0) {
            const p = camera.position.clone().addScaledVector(dir, s)
            if (Math.abs(p.x) <= floorHalf && p.y >= -floorHalf && p.y <= backWallY + 1e-4) {
              hits.push(s)
            }
          }
        }
        // Back wall plane (and if passing through the moon gate, garden plane behind it).
        if (dir.y > 1e-6) {
          const s = (backWallY - camera.position.y) / dir.y
          if (s > 0) {
            const p = camera.position.clone().addScaledVector(dir, s)
            if (Math.abs(p.x) <= bayX + 1e-4 && p.z >= floorPlaneZ - 1e-4) {
              const inGate = Math.hypot(p.x, p.z - gateZ * h) < gateR * h
              if (inGate) {
                const sg = (gardenPlaneY - camera.position.y) / dir.y
                hits.push(sg)
              } else {
                hits.push(s)
              }
            }
          }
        }
        // Left & right side return walls.
        for (const sign of [-1, 1]) {
          if (dir.x * sign > 1e-6) {
            const s = (sign * bayX - camera.position.x) / dir.x
            if (s > 0) {
              const p = camera.position.clone().addScaledVector(dir, s)
              if (p.y <= backWallY + 1e-4 && p.z >= floorPlaneZ - 1e-4) {
                hits.push(s)
              }
            }
          }
        }

        expect(hits.length, `ray (${nx},${ny}) at t=${t.toFixed(2)} escaped room`).toBeGreaterThan(0)
        const nearest = Math.min(...hits)
        const hitPoint = camera.position.clone().addScaledVector(dir, nearest)
        const depth = viewDepth(camera, hitPoint)
        expect(depth, `ray (${nx},${ny}) at t=${t.toFixed(2)} clipped by far plane`).toBeLessThan(camera.far)
      }
    }
  })

  it('中途切换视口尺寸后仍保持平滑并精确恢复到新尺寸牌桌投影', () => {
    const seq: [number, number, number, number][] = [
      [1280, 720, 515, 0.08],
      [844, 390, 280, 0.28],
      [740, 270, 195, 0.48],
      [390, 844, 620, 0.78],
      [1280, 720, 515, 1],
    ]
    const camera = new PerspectiveCamera()
    let current = tableFrame({ width: 1280, height: 720 }, 0, 515)
    alignCamera(camera, current.width, current.height)
    teaCamera(camera, current, 0)

    for (const [width, height, bottom, t] of seq) {
      current = tableFrame({ width, height }, 0, bottom)
      alignCamera(camera, width, height)
      teaCamera(camera, current, t)

      expect(camera.aspect).toBeCloseTo(width / height, 6)
      const center = ndcOf(camera, 0, current.cy, 0)
      expect(Math.abs(center.x)).toBeLessThan(1)
      expect(Math.abs(center.y)).toBeLessThan(1)
      expect(center.z).toBeGreaterThan(-1)
      expect(center.z).toBeLessThan(1)
    }

    const base = makeCamera(current)
    expect(camera.fov).toBeCloseTo(fov, 6)
    expect(camera.position.distanceTo(base.position)).toBeLessThan(1e-4)
    for (const x of [-current.half, 0, current.half]) {
      for (const y of [current.far, current.cy, current.near]) {
        const px = screenPixel(camera, current, x, y, 0)
        const expected = project(current, x, y, 0)
        expect(px.x).toBeCloseTo(expected.x, 4)
        expect(px.y).toBeCloseTo(expected.y, 4)
      }
    }
  })
})
