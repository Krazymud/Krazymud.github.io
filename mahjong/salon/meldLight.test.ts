import { describe, expect, it, vi } from 'vitest'
import {
  Group, InstancedMesh, Light, Matrix4, Mesh, Scene, ShaderMaterial, Vector3,
} from 'three'
import type { ActionScore } from '../actionScore'
import { seatAxis, tableFrame } from './layout'
import { MELD_MAX_MS, meldLight, type MeldKind } from './meldLight'
import type { Action, Path } from './moves'
import { rest, slotYaw, type Pose, type View } from './space'

function sampleView(): View {
  return tableFrame({ width: 1280, height: 720 }, 0, 515)
}

function makeMeldPose(
  v: View,
  seat: number,
  index: number,
  count: number,
  options: { face?: number; back?: boolean; stacked?: boolean; size?: number } = {},
): Pose {
  const size = options.size ?? v.unit
  const yaw = slotYaw(seat)
  const lateral = (index - (count - 1) / 2) * 1.022 * size
  const radius = seat % 2 ? v.rimX : v.rimY
  const pt = seatAxis(v, seat, lateral, radius)
  const baseZ = rest(0) * size
  const z = options.stacked ? baseZ + size * 0.682 : baseZ
  return {
    key: `set-${seat}-0-${index}${options.stacked ? '-top' : ''}`,
    place: 'set',
    seat,
    face: options.face ?? 9,
    size,
    x: pt.x,
    y: pt.y,
    z,
    yaw,
    pitch: 0,
    roll: 0,
    back: options.back ?? false,
    emphasis: 0,
  }
}

function makePath(to: Pose, kind: Path['kind'] = 'expose'): Path {
  return {
    from: { ...to, key: 'src-' + to.key, x: to.x - to.size * 2, z: to.z + to.size * 1.5 },
    to,
    kind,
    delay: 50,
    duration: 345,
  }
}

function makeScore(kind: ActionScore['kind'], impact: number): ActionScore {
  return {
    kind,
    flight: 310,
    stagger: 23,
    impact,
    drawAt: impact + 42,
    voiceAt: impact * 0.22,
    duration: impact + MELD_MAX_MS,
    banner: 1150,
  }
}

function makeAction(
  kind: ActionScore['kind'] | undefined,
  poses: Pose[],
  options: { impact?: number; withExtraPaths?: boolean; scoreNull?: boolean } = {},
): Action {
  const paths = new Map<string, Path>()
  for (const pose of poses) paths.set(pose.key, makePath(pose, 'expose'))
  if (options.withExtraPaths && poses.length) {
    // Realistic kong actions also include a tail draw and hand slides far away.
    const farDraw: Pose = {
      ...poses[0],
      key: 'hand-draw',
      place: 'hand',
      x: -poses[0].x - 220,
      y: -poses[0].y + 180,
    }
    const farSlide: Pose = {
      ...poses[0],
      key: 'hand-slide',
      place: 'hand',
      x: poses[0].x + 300,
      y: poses[0].y - 160,
    }
    paths.set(farDraw.key, makePath(farDraw, 'draw'))
    paths.set(farSlide.key, makePath(farSlide, 'slide'))
  }
  const impact = options.impact ?? 344
  const score: ActionScore | null = options.scoreNull
    ? null
    : kind === undefined
      ? ({ ...makeScore('碰', impact), kind: undefined } as unknown as ActionScore)
      : makeScore(kind, impact)
  return {
    time: 1000,
    paths,
    length: impact + MELD_MAX_MS,
    impact,
    score,
  }
}

function inspectRig(scene: Scene) {
  const root = scene.getObjectByName('meldLight') as Group
  const rim = root.getObjectByName('meldRim') as Mesh
  const sparks = root.getObjectByName('meldSparks') as InstancedMesh
  return {
    root,
    rim,
    rimMat: rim.material as ShaderMaterial,
    sparks,
    sparkMat: sparks.material as ShaderMaterial,
  }
}

describe('meldLight', () => {
  it('空闲、null、非副露动作、缺 score 或无 expose 路径时不绘制且不添加场景光源', () => {
    const scene = new Scene()
    const fx = meldLight(scene, 'ultra')
    const { root, rim, sparks } = inspectRig(scene)

    // No lights added to scene; capped at 2 lightweight meshes.
    let lights = 0
    let meshes = 0
    scene.traverse(obj => {
      if (obj instanceof Light) lights++
      if (obj instanceof Mesh) meshes++
    })
    expect(lights).toBe(0)
    expect(meshes).toBe(2)

    // Idle right after construction.
    expect(root.visible).toBe(false)
    expect(rim.visible).toBe(false)
    expect(sparks.visible).toBe(false)
    expect(sparks.count).toBe(0)

    const v = sampleView()
    const poses = [0, 1, 2].map(i => makeMeldPose(v, 1, i, 3))

    // Null action (disabled / reduced motion path from stage).
    fx.show(null, 400)
    expect(root.visible).toBe(false)

    // Non-meld kinds, null score, missing kind.
    for (const bad of [
      makeAction('打', poses),
      makeAction('胡', poses),
      makeAction('流局', poses),
      makeAction('摸', poses),
      makeAction(undefined, poses),
      makeAction('碰', poses, { scoreNull: true }),
    ]) {
      fx.show(bad, bad.impact + 50)
      expect(root.visible).toBe(false)
      expect(sparks.count).toBe(0)
    }

    // Meld kind but no expose paths (only draw/slide).
    const noExpose: Action = {
      time: 0,
      impact: 396,
      length: 761,
      paths: new Map([['d', makePath(poses[0], 'draw')]]),
      score: makeScore('明杠', 396),
    }
    fx.show(noExpose, 396 + 60)
    expect(root.visible).toBe(false)

    // Non-finite elapsed/impact safely hides.
    const valid = makeAction('碰', poses)
    fx.show(valid, valid.impact + 40)
    expect(root.visible).toBe(true)
    fx.show(valid, Number.NaN)
    expect(root.visible).toBe(false)

    fx.dispose()
  })

  it('严格遵循 elapsed - action.impact 计时并在落桌后 365ms 内彻底结束', () => {
    const scene = new Scene()
    const fx = meldLight(scene, 'ultra')
    const { root, rimMat, sparks } = inspectRig(scene)
    const v = sampleView()

    const cases: { kind: MeldKind; impact: number; poses: Pose[]; maxEnd: number }[] = [
      { kind: '碰', impact: 318, poses: [0, 1, 2].map(i => makeMeldPose(v, 0, i, 3)), maxEnd: 245 },
      { kind: '补杠', impact: 306, poses: [makeMeldPose(v, 1, 1, 3, { stacked: true })], maxEnd: 300 },
      { kind: '暗杠', impact: 423, poses: [0, 1, 2, 3].map(i => makeMeldPose(v, 2, i, 4, { face: -1, back: true })), maxEnd: 350 },
      { kind: '明杠', impact: 396, poses: [0, 1, 2, 3].map(i => makeMeldPose(v, 3, i, 4)), maxEnd: MELD_MAX_MS },
    ]

    for (const c of cases) {
      const action = makeAction(c.kind, c.poses, { impact: c.impact, withExtraPaths: true })

      // Before impact: completely idle.
      fx.show(action, action.impact - 1)
      expect(root.visible).toBe(false)

      // Right after impact: active and positive intensity.
      fx.show(action, action.impact + 36)
      expect(root.visible).toBe(true)
      expect(rimMat.uniforms.uIntensity.value).toBeGreaterThan(0)
      expect(Number.isFinite(rimMat.uniforms.uIntensity.value)).toBe(true)

      // Past its own duration and strictly by 365ms: completely hidden with 0 sparks.
      fx.show(action, action.impact + c.maxEnd)
      expect(root.visible).toBe(false)
      expect(sparks.count).toBe(0)

      fx.show(action, action.impact + MELD_MAX_MS)
      expect(root.visible).toBe(false)
      expect(sparks.count).toBe(0)
    }

    fx.dispose()
  })

  it('四方位按真实新增副露落点对齐，忽略并发摸牌/理牌轨迹，且补杠聚焦叠入单张', () => {
    const scene = new Scene()
    const fx = meldLight(scene, 'ultra')
    const { rim, rimMat } = inspectRig(scene)
    const v = sampleView()

    // Check 碰 across all 4 seats (0, 1, 2, 3).
    for (let seat = 0; seat < 4; seat++) {
      const poses = [0, 1, 2].map(i => makeMeldPose(v, seat, i, 3))
      const action = makeAction('碰', poses, { withExtraPaths: true })
      fx.show(action, action.impact + 45)

      const middle = poses[1]
      expect(rim.position.x).toBeCloseTo(middle.x, 4)
      expect(rim.position.y).toBeCloseTo(middle.y, 4)
      expect(rim.position.z).toBeGreaterThan(0.035)
      expect(rim.position.z).toBeLessThan(middle.size * 0.68)
      expect(rim.rotation.z).toBeCloseTo(slotYaw(seat), 5)
      // 3 adjacent tiles span ~3.044 * size -> halfBox.x ≈ 1.522.
      expect(rimMat.uniforms.uHalfBox.value.x).toBeGreaterThan(1.45)
      expect(rimMat.uniforms.uHalfBox.value.x).toBeLessThan(1.6)
    }

    // 补杠 focuses exclusively on the single stacked 4th tile at its join seam.
    const stacked = makeMeldPose(v, 1, 1, 3, { stacked: true })
    const lowerTop = stacked.size * 0.68
    const stackedTop = stacked.size * (0.682 + 0.68)
    const promoteAction = makeAction('补杠', [stacked], { withExtraPaths: true })
    fx.show(promoteAction, promoteAction.impact + 60)

    expect(rim.position.x).toBeCloseTo(stacked.x, 4)
    expect(rim.position.y).toBeCloseTo(stacked.y, 4)
    expect(rim.position.z).toBeGreaterThan(lowerTop)
    expect(rim.position.z).toBeLessThan(stackedTop)
    // Single tile footprint: halfBox ≈ (0.5, 0.67).
    expect(rimMat.uniforms.uHalfBox.value.x).toBeCloseTo(0.5, 3)
    expect(rimMat.uniforms.uHalfBox.value.y).toBeCloseTo(0.67, 3)

    // Compare 明杠 (4 tiles) vs 补杠 (1 tile) plane span.
    const promoteScaleX = rim.scale.x
    const exposedKong = makeAction('明杠', [0, 1, 2, 3].map(i => makeMeldPose(v, 1, i, 4)))
    fx.show(exposedKong, exposedKong.impact + 60)
    expect(rim.scale.x).toBeGreaterThan(promoteScaleX * 2.5)
    expect(rimMat.uniforms.uHalfBox.value.x).toBeGreaterThan(1.95)

    fx.dispose()
  })

  it('四种副露层次分化清晰，hd/ultra 档位控制粒子开销', () => {
    const v = sampleView()
    const run = (detail: 'hd' | 'ultra', kind: MeldKind, poses: Pose[]) => {
      const scene = new Scene()
      const fx = meldLight(scene, detail)
      const { rimMat, sparks } = inspectRig(scene)
      const action = makeAction(kind, poses)
      let peakSparks = 0
      let mode = -1
      let peakIntensity = 0
      for (let dt = 0; dt <= MELD_MAX_MS; dt += 15) {
        fx.show(action, action.impact + dt)
        if (rimMat.uniforms.uIntensity.value > peakIntensity) {
          peakIntensity = rimMat.uniforms.uIntensity.value
          mode = rimMat.uniforms.uMode.value
        }
        peakSparks = Math.max(peakSparks, sparks.count)
      }
      fx.dispose()
      return { mode, peakSparks, peakIntensity }
    }

    const pung = [0, 1, 2].map(i => makeMeldPose(v, 0, i, 3))
    const kong = [0, 1, 2, 3].map(i => makeMeldPose(v, 2, i, 4))
    const concealed = [0, 1, 2, 3].map(i => makeMeldPose(v, 2, i, 4, { face: -1, back: true }))
    const promote = [makeMeldPose(v, 3, 1, 3, { stacked: true })]

    const ultraPung = run('ultra', '碰', pung)
    const ultraMing = run('ultra', '明杠', kong)
    const ultraAn = run('ultra', '暗杠', concealed)
    const ultraBu = run('ultra', '补杠', promote)
    const hdMing = run('hd', '明杠', kong)
    const hdBu = run('hd', '补杠', promote)

    // Distinct shader modes for all 4 meld kinds.
    expect(new Set([ultraPung.mode, ultraMing.mode, ultraAn.mode, ultraBu.mode]).size).toBe(4)

    // 碰 uses 0 sparks (1 draw call only); 明杠 has the richest fine sparks.
    expect(ultraPung.peakSparks).toBe(0)
    expect(ultraMing.peakSparks).toBeGreaterThan(ultraAn.peakSparks)
    expect(ultraAn.peakSparks).toBeGreaterThan(0)
    expect(ultraBu.peakSparks).toBeGreaterThan(0)

    // Mobile / hd tier trims spark budget cleanly.
    expect(hdMing.peakSparks).toBeLessThan(ultraMing.peakSparks)
    expect(hdMing.peakSparks).toBeGreaterThan(0)
    expect(hdBu.peakSparks).toBeLessThanOrEqual(4)
  })

  it('不写深度、不遮牌面、火星始终位于副露外缘且低于牌顶，暗杠不读取不暴露牌面', () => {
    const scene = new Scene()
    const fx = meldLight(scene, 'ultra')
    const { rim, rimMat, sparks, sparkMat } = inspectRig(scene)
    const v = sampleView()

    // Material invariants: depth-tested, no depth write, no shadow casting.
    for (const mat of [rimMat, sparkMat]) {
      expect(mat.transparent).toBe(true)
      expect(mat.depthTest).toBe(true)
      expect(mat.depthWrite).toBe(false)
    }
    expect(rim.castShadow).toBe(false)
    expect(rim.receiveShadow).toBe(false)
    expect(sparks.castShadow).toBe(false)
    expect(sparks.receiveShadow).toBe(false)

    // Verify every active spark across all seats & kong kinds stays strictly
    // outside the meld box and strictly beneath the tile top face.
    const mat4 = new Matrix4()
    const pos = new Vector3()
    for (const seat of [0, 1, 2, 3]) {
      const yaw = slotYaw(seat)
      const rx = Math.cos(yaw)
      const ry = Math.sin(yaw)
      const fxAxis = -ry
      const fyAxis = rx

      const checks: { kind: MeldKind; poses: Pose[] }[] = [
        { kind: '明杠', poses: [0, 1, 2, 3].map(i => makeMeldPose(v, seat, i, 4)) },
        { kind: '暗杠', poses: [0, 1, 2, 3].map(i => makeMeldPose(v, seat, i, 4, { face: -1, back: true })) },
        { kind: '补杠', poses: [makeMeldPose(v, seat, 1, 3, { stacked: true })] },
      ]

      for (const item of checks) {
        const action = makeAction(item.kind, item.poses)
        const s = item.poses[0].size
        const minBottomZ = Math.min(...item.poses.map(p => Math.max(0, p.z - rest(p.pitch, p.roll) * p.size)))
        const tileTopZ = minBottomZ + 0.68 * s

        for (let dt = 10; dt < MELD_MAX_MS; dt += 25) {
          fx.show(action, action.impact + dt)
          if (!sparks.visible || sparks.count === 0) continue

          const hw = rimMat.uniforms.uHalfBox.value.x * s
          const hd = rimMat.uniforms.uHalfBox.value.y * s
          const cx = rim.position.x
          const cy = rim.position.y

          for (let i = 0; i < sparks.count; i++) {
            sparks.getMatrixAt(i, mat4)
            expect(mat4.elements.every(Number.isFinite)).toBe(true)
            pos.setFromMatrixPosition(mat4)

            // Strictly beneath the tile top face (never crosses over face/back).
            expect(pos.z).toBeLessThan(tileTopZ)
            expect(pos.z).toBeGreaterThanOrEqual(minBottomZ)

            // Strictly outside the meld footprint in local tile axes.
            const dx = pos.x - cx
            const dy = pos.y - cy
            const lu = Math.abs(dx * rx + dy * ry)
            const lv = Math.abs(dx * fxAxis + dy * fyAxis)
            expect(lu > hw || lv > hd).toBe(true)
          }
        }
      }
    }

    // Concealed kong anonymity: hidden faces (face=-1, back=true) produce
    // identical visuals to revealed faces at the exact same geometry.
    const hiddenPoses = [0, 1, 2, 3].map(i => makeMeldPose(v, 2, i, 4, { face: -1, back: true }))
    const revealedPoses = [0, 1, 2, 3].map(i => makeMeldPose(v, 2, i, 4, { face: 27, back: false }))
    const hiddenAction = makeAction('暗杠', hiddenPoses)
    const revealedAction = makeAction('暗杠', revealedPoses)

    fx.show(hiddenAction, hiddenAction.impact + 90)
    const hiddenPos = rim.position.clone()
    const hiddenIntensity = rimMat.uniforms.uIntensity.value
    const hiddenSparks = sparks.count

    fx.show(revealedAction, revealedAction.impact + 90)
    expect(rim.position.distanceTo(hiddenPos)).toBeCloseTo(0, 6)
    expect(rimMat.uniforms.uIntensity.value).toBeCloseTo(hiddenIntensity, 6)
    expect(sparks.count).toBe(hiddenSparks)

    fx.dispose()
  })

  it('dispose 完整回收几何体、材质与场景挂载，且重复调用和销毁后 show 均安全无副作用', () => {
    const scene = new Scene()
    const fx = meldLight(scene, 'hd')
    const { root, rim, rimMat, sparks, sparkMat } = inspectRig(scene)

    const rimGeoDispose = vi.spyOn(rim.geometry, 'dispose')
    const rimMatDispose = vi.spyOn(rimMat, 'dispose')
    const sparkGeoDispose = vi.spyOn(sparks.geometry, 'dispose')
    const sparkMatDispose = vi.spyOn(sparkMat, 'dispose')
    const sparkMeshDispose = vi.spyOn(sparks, 'dispose')

    const v = sampleView()
    const action = makeAction('明杠', [0, 1, 2, 3].map(i => makeMeldPose(v, 0, i, 4)))
    fx.show(action, action.impact + 50)
    expect(root.visible).toBe(true)

    fx.dispose()
    expect(scene.getObjectByName('meldLight')).toBeUndefined()
    expect(root.visible).toBe(false)
    expect(rimGeoDispose).toHaveBeenCalledTimes(1)
    expect(rimMatDispose).toHaveBeenCalledTimes(1)
    expect(sparkGeoDispose).toHaveBeenCalledTimes(1)
    expect(sparkMatDispose).toHaveBeenCalledTimes(1)
    expect(sparkMeshDispose).toHaveBeenCalledTimes(1)

    // Idempotent second dispose & post-dispose show do nothing.
    fx.dispose()
    fx.show(action, action.impact + 50)
    expect(scene.getObjectByName('meldLight')).toBeUndefined()
    expect(root.visible).toBe(false)
    expect(rimGeoDispose).toHaveBeenCalledTimes(1)
  })
})
