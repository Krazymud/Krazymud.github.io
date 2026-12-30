import { describe, expect, it } from 'vitest'
import { PerspectiveCamera, Vector3 } from 'three'
import { actionScore, contactFraction, revealMs, type ActionScore } from '../actionScore'
import { accent, teaCamera } from './camera'
import { seatAxis, tableFrame } from './layout'
import type { Action, Gesture, Path } from './moves'
import { alignCamera, rest, slotYaw, type Pose, type View } from './space'

function makeView(): View {
  return tableFrame({ width: 1280, height: 720 }, 0, 515)
}

function makeCamera(v: View) {
  const camera = new PerspectiveCamera()
  alignCamera(camera, v.width, v.height)
  return camera
}

function tileAt(v: View, seat: number, key: string, place: Pose['place'] = 'set', lateral = 0): Pose {
  const radial = seat % 2 ? v.rimX : v.rimY
  const pt = seatAxis(v, seat, lateral * v.unit, radial)
  return {
    key,
    face: 5,
    seat,
    place,
    size: v.unit,
    ...pt,
    z: v.unit * rest(0),
    yaw: slotYaw(seat),
    pitch: 0,
    roll: 0,
    back: false,
    emphasis: 0,
  }
}

function makeAction(v: View, score: ActionScore | null, seat: number, count: number, kind: Gesture = 'expose'): Action {
  const paths = new Map<string, Path>()
  const impact = score?.impact ?? 0
  const flight = score?.flight || 300
  const stagger = score?.stagger ?? 0
  const lastDelay = Math.max(0, impact - flight * contactFraction)
  const start = count > 1 ? Math.max(0, lastDelay - stagger * (count - 1)) : lastDelay
  for (let i = 0; i < count; i++) {
    const key = `tile-${seat}-${i}`
    const from = tileAt(v, seat, `from-${i}`, 'hand', i - 2)
    const to = tileAt(v, seat, key, kind === 'win' ? 'hand' : 'set', i - (count - 1) / 2)
    paths.set(key, {
      from,
      to,
      kind,
      delay: kind === 'win' ? 118 + i * 12 : start + i * stagger,
      duration: kind === 'win' ? 465 : flight,
    })
  }
  return {
    time: 0,
    paths,
    length: Math.max(score?.duration ?? 0, 600),
    impact,
    score,
  }
}

function sampleOffset(v: View, action: Action, elapsed: number) {
  const base = makeCamera(v)
  const camera = makeCamera(v)
  accent(camera, v, action, elapsed)
  return {
    delta: camera.position.clone().sub(base.position),
    angleDelta: camera.quaternion.angleTo(base.quaternion),
  }
}

function peakDisplacement(v: View, action: Action) {
  let maxNorm = 0
  let maxZ = 0
  let peakAt = 0
  for (let t = 0; t <= action.length; t += 2) {
    const { delta } = sampleOffset(v, action, t)
    const norm = delta.length()
    if (norm > maxNorm) {
      maxNorm = norm
      peakAt = t
    }
    maxZ = Math.max(maxZ, Math.abs(delta.z))
  }
  return { maxNorm, maxZ, peakAt }
}

describe('accent event-driven camera feedback', () => {
  it('杜绝用 expose 数量猜：碰与无 score（选牌/滑动/假 expose）完全不震', () => {
    const v = makeView()
    const pongScore = actionScore({ action: { kind: '碰', seat: 1, tile: 8 }, effect: 2, call: 35 }, true, true)
    const discardScore = actionScore({ action: { kind: '打', seat: 0, tile: 8 }, effect: 1, call: 8 }, true, true)
    const drawScore = actionScore({ draw: 0 }, true, true)
    const washScore = actionScore({ call: 40, effect: 0 }, true, true)
    const staticKong = actionScore({ action: { kind: '暗杠', seat: 1, tile: 8 }, effect: 3, call: 41 }, true, false)

    const silentActions = [
      makeAction(v, pongScore, 1, 3, 'expose'),
      makeAction(v, null, 1, 4, 'expose'),
      makeAction(v, staticKong, 1, 4, 'expose'),
      makeAction(v, null, 0, 1, 'pick'),
      makeAction(v, null, 0, 2, 'slide'),
      makeAction(v, discardScore, 0, 1, 'cast'),
      makeAction(v, drawScore, 0, 1, 'draw'),
      makeAction(v, washScore, 0, 0, 'slide'),
    ]

    for (const action of silentActions) {
      for (let t = 0; t <= 1200; t += 10) {
        const { delta, angleDelta } = sampleOffset(v, action, t)
        expect(delta.length()).toBe(0)
        expect(angleDelta).toBe(0)
      }
    }
  })

  it('明杠保留、暗杠稍加强、补杠单张轻震，严格满足 0 < 补杠 < 明杠 < 暗杠', () => {
    const v = makeView()
    const promoted = actionScore({ action: { kind: '补杠', seat: 1, tile: 5 }, effect: 3, call: 42 }, true, true)
    const openKong = actionScore({ action: { kind: '明杠', seat: 1, tile: 5 }, effect: 3, call: 36 }, true, true)
    const hiddenKong = actionScore({ action: { kind: '暗杠', seat: 1, tile: 5 }, effect: 3, call: 41 }, true, true)

    for (const seat of [0, 1, 2, 3]) {
      const p = peakDisplacement(v, makeAction(v, promoted, seat, 1, 'expose'))
      const m = peakDisplacement(v, makeAction(v, openKong, seat, 4, 'expose'))
      const a = peakDisplacement(v, makeAction(v, hiddenKong, seat, 4, 'expose'))

      expect(p.maxZ).toBeGreaterThan(0.03 * v.unit)
      expect(p.maxZ).toBeLessThan(m.maxZ)
      expect(m.maxZ).toBeLessThan(a.maxZ)
      expect(p.maxNorm).toBeLessThan(m.maxNorm)
      expect(m.maxNorm).toBeLessThan(a.maxNorm)
      // 暗杠力度适度加强，不夸张越界
      expect(a.maxZ / m.maxZ).toBeGreaterThan(1.2)
      expect(a.maxZ / m.maxZ).toBeLessThan(1.6)
      // 峰值落在落点之后短时间内
      expect(p.peakAt).toBeGreaterThan(promoted.impact)
      expect(p.peakAt).toBeLessThan(promoted.impact + 45)
      expect(m.peakAt).toBeGreaterThan(openKong.impact)
      expect(m.peakAt).toBeLessThan(openKong.impact + 45)
      expect(a.peakAt).toBeGreaterThan(hiddenKong.impact)
      expect(a.peakAt).toBeLessThan(hiddenKong.impact + 45)
    }
  })

  it('按落点方向反馈：左右家横向反号，远近家纵向差异明确', () => {
    const v = makeView()
    const score = actionScore({ action: { kind: '明杠', seat: 1, tile: 14 }, effect: 3, call: 36 }, true, true)
    const sampleAt = score.impact + 18

    const right = sampleOffset(v, makeAction(v, score, 1, 4, 'expose'), sampleAt).delta
    const left = sampleOffset(v, makeAction(v, score, 3, 4, 'expose'), sampleAt).delta
    expect(right.z).toBeGreaterThan(0)
    expect(left.z).toBeCloseTo(right.z, 6)
    expect(right.x).toBeGreaterThan(0)
    expect(left.x).toBeLessThan(0)
    expect(right.x).toBeCloseTo(-left.x, 4)

    const far = sampleOffset(v, makeAction(v, score, 2, 4, 'expose'), sampleAt).delta
    const near = sampleOffset(v, makeAction(v, score, 0, 4, 'expose'), sampleAt).delta
    expect(far.y).toBeGreaterThan(near.y)
    expect(Math.abs(far.x)).toBeLessThan(Math.abs(right.x) * 0.5)
  })

  it('触桌前静止、短时衰减，结尾平滑归零无突跳，且在 action.length 前完全复原', () => {
    const v = makeView()
    const cases: [ActionScore, number, number][] = [
      [actionScore({ action: { kind: '补杠', seat: 2, tile: 3 }, effect: 3, call: 42 }, true, true), 1, 190],
      [actionScore({ action: { kind: '明杠', seat: 1, tile: 3 }, effect: 3, call: 36 }, true, true), 4, 250],
      [actionScore({ action: { kind: '暗杠', seat: 3, tile: 3 }, effect: 3, call: 41 }, true, true), 4, 290],
    ]

    for (const [score, count, span] of cases) {
      const action = makeAction(v, score, 1, count, 'expose')

      // 触桌前和触桌瞬间为 0
      for (const t of [0, score.impact - 40, score.impact - 1, score.impact]) {
        expect(sampleOffset(v, action, t).delta.length()).toBe(0)
      }

      // 尾段单调包络平滑收敛，最后 1ms 几乎为 0，span 及之后严格为 0
      const peak = peakDisplacement(v, action).maxNorm
      const nearEnd = sampleOffset(v, action, score.impact + span - 2).delta.length()
      const atEnd = sampleOffset(v, action, score.impact + span).delta.length()
      const afterEnd = sampleOffset(v, action, score.impact + span + 20).delta.length()
      expect(nearEnd).toBeLessThan(peak * 0.005)
      expect(atEnd).toBe(0)
      expect(afterEnd).toBe(0)
      expect(score.impact + span).toBeLessThan(action.length)

      // 尾段相邻 1ms 采样无断崖跳变
      let prev = new Vector3()
      for (let t = score.impact + Math.floor(span * 0.7); t <= score.impact + span + 5; t++) {
        const cur = sampleOffset(v, action, t).delta
        if (t > score.impact + Math.floor(span * 0.7)) {
          expect(cur.distanceTo(prev)).toBeLessThan(peak * 0.12)
        }
        prev = cur
      }
    }
  })

  it('保留胡牌推进镜头与茶室开场后回位一致性', () => {
    const v = makeView()
    const winScore = actionScore({ action: { kind: '胡', seat: 2, tile: 11 }, effect: 4, call: 37 }, true, true)
    const winAction = makeAction(v, winScore, 2, 14, 'win')
    winAction.length = revealMs

    expect(sampleOffset(v, winAction, 0).delta.length()).toBeLessThan(1e-6)
    const mid = sampleOffset(v, winAction, 670)
    expect(mid.delta.length()).toBeGreaterThan(v.unit)
    expect(mid.angleDelta).toBeGreaterThan(0.05)
    const end = sampleOffset(v, winAction, revealMs)
    expect(end.delta.length()).toBeLessThan(1e-4)
    expect(end.angleDelta).toBeLessThan(1e-5)

    // 茶室完成开场后接续 accent：碰不变，杠结束后严格回到茶室牌桌相机
    const teaBase = makeCamera(v)
    teaCamera(teaBase, v, 1)
    const camera = makeCamera(v)
    teaCamera(camera, v, 1)
    const kongScore = actionScore({ action: { kind: '暗杠', seat: 1, tile: 9 }, effect: 3, call: 41 }, true, true)
    const kongAction = makeAction(v, kongScore, 1, 4, 'expose')

    accent(camera, v, kongAction, kongScore.impact + 20)
    expect(camera.position.distanceTo(teaBase.position)).toBeGreaterThan(0.05 * v.unit)

    teaCamera(camera, v, 1)
    accent(camera, v, kongAction, kongScore.duration)
    expect(camera.position.distanceTo(teaBase.position)).toBeLessThan(1e-6)
    expect(camera.quaternion.angleTo(teaBase.quaternion)).toBeLessThan(1e-6)
  })
})
