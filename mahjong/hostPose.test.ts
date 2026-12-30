import { describe, expect, it } from 'vitest'
import { actMs, hostPose, type HostAct, type HostPose } from './hostPose'

const ACTS: readonly HostAct[] = ['idle', 'wave', 'sip', 'nap']
const BIPOLAR: readonly (keyof HostPose)[] = ['breath', 'tail', 'turn', 'wrist', 'ear']
const UNIPOLAR: readonly (keyof HostPose)[] = ['nod', 'blink', 'wave', 'cup', 'tilt', 'steam', 'sleep']

function sample(act: HostAct, stepMs = 10, clockOffset = 1234): { t: number; pose: HostPose }[] {
  const out: { t: number; pose: HostPose }[] = []
  for (let t = 0; t <= actMs[act]; t += stepMs) {
    out.push({ t, pose: hostPose(act, t, clockOffset + t) })
  }
  return out
}

describe('hostPose', () => {
  it('各动作时长合理且为纯函数，全时段数值严格落在规定区间', () => {
    expect(actMs.wave).toBeGreaterThanOrEqual(2000)
    expect(actMs.wave).toBeLessThanOrEqual(4000)
    expect(actMs.sip).toBeGreaterThanOrEqual(2000)
    expect(actMs.sip).toBeLessThanOrEqual(4000)
    expect(actMs.nap).toBeGreaterThanOrEqual(2000)
    expect(actMs.nap).toBeLessThanOrEqual(4000)
    expect(actMs.idle).toBeGreaterThan(actMs.nap)

    const clocks = [-5000, 0, 2950, 7650, 123456.7]
    for (const act of ACTS) {
      for (const clock of clocks) {
        const times = [-200, 0, actMs[act] * 0.25, actMs[act] * 0.5, actMs[act] * 0.8, actMs[act], actMs[act] + 600]
        for (const elapsed of times) {
          const p = hostPose(act, elapsed, clock)
          expect(p).toEqual(hostPose(act, elapsed, clock))
          for (const k of BIPOLAR) {
            expect(Number.isFinite(p[k])).toBe(true)
            expect(p[k]).toBeGreaterThanOrEqual(-1)
            expect(p[k]).toBeLessThanOrEqual(1)
          }
          for (const k of UNIPOLAR) {
            expect(Number.isFinite(p[k])).toBe(true)
            expect(p[k]).toBeGreaterThanOrEqual(0)
            expect(p[k]).toBeLessThanOrEqual(1)
          }
        }
      }
    }

    // 非有限数值回退安全
    const fallback = hostPose('idle', Number.NaN, Number.POSITIVE_INFINITY)
    for (const k of [...BIPOLAR, ...UNIPOLAR]) {
      expect(Number.isFinite(fallback[k])).toBe(true)
    }
  })

  it('所有动作首尾均与 idle 自然衔接，且由 clock 维持呼吸/摇尾/蒸汽/眨眼连续不断档', () => {
    const clocks = [0, 810, 2960, 7680, 19450]
    for (const clock of clocks) {
      const idleStart = hostPose('idle', 0, clock)
      const idleEnd = hostPose('idle', actMs.idle, clock)
      expect(idleEnd).toEqual(idleStart)

      for (const act of ACTS) {
        expect(hostPose(act, 0, clock)).toEqual(idleStart)
        expect(hostPose(act, actMs[act], clock)).toEqual(idleStart)
      }
    }

    // 切换动作时若 clock 仅推进一帧 (16ms)，全局循环分量不会跳变
    const transitionClock = 1500
    const prev = hostPose('sip', actMs.sip, transitionClock)
    const next = hostPose('wave', 16, transitionClock + 16)
    expect(Math.abs(next.breath - prev.breath)).toBeLessThan(0.05)
    expect(Math.abs(next.tail - prev.tail)).toBeLessThan(0.05)
    expect(Math.abs(next.steam - prev.steam)).toBeLessThan(0.05)
    expect(Math.abs(next.ear - prev.ear)).toBeLessThan(0.05)

    // 即使 elapsed 固定在 0，breath / tail / steam 仍随 clock 缓慢连续变化
    const b0 = hostPose('idle', 0, 0).breath
    const b1 = hostPose('idle', 0, 975).breath
    const b2 = hostPose('idle', 0, 2925).breath
    expect(Math.abs(b1 - b0)).toBeGreaterThan(0.5)
    expect(b1).toBeGreaterThan(0)
    expect(b2).toBeLessThan(0)

    // clock 会驱动自然眨眼
    const blinkPeak = hostPose('idle', 0, 2980).blink
    expect(blinkPeak).toBeGreaterThan(0.9)
    expect(hostPose('idle', 0, 0).blink).toBe(0)
  })

  it('严守物理约束：任何动作任何时刻杯不在嘴前绝不倾斜', () => {
    for (const act of ACTS) {
      for (const { pose } of sample(act, 5, 420)) {
        if (pose.tilt > 0) {
          expect(pose.cup).toBeGreaterThanOrEqual(0.95)
        }
        if (pose.cup < 0.95) {
          expect(pose.tilt).toBe(0)
        }
      }
    }
  })

  it('idle 有静有动：含静止段与左右顾盼/耳叶轻动，不触发招手、喝茶或瞌睡', () => {
    const frames = sample('idle', 20, 0)
    // 开头和结尾安静段保持正位
    expect(hostPose('idle', 200, 0).turn).toBe(0)
    expect(hostPose('idle', actMs.idle - 200, 0).turn).toBe(0)
    // 中段存在左右顾盼和点头变化
    const minTurn = Math.min(...frames.map((f) => f.pose.turn))
    const maxTurn = Math.max(...frames.map((f) => f.pose.turn))
    const maxNod = Math.max(...frames.map((f) => f.pose.nod))
    expect(minTurn).toBeLessThan(-0.2)
    expect(maxTurn).toBeGreaterThan(0.15)
    expect(maxNod).toBeGreaterThan(0.05)

    for (const { pose } of frames) {
      expect(pose.wave).toBe(0)
      expect(pose.wrist).toBe(0)
      expect(pose.cup).toBe(0)
      expect(pose.tilt).toBe(0)
      expect(pose.sleep).toBe(0)
    }

    // 超出单周期继续循环而非僵死
    expect(hostPose('idle', actMs.idle + 1600, 100).turn).toBeLessThan(-0.2)
  })

  it('wave 迎宾含预备反向倾斜、举爪后挥腕、收爪回弹，腕动仅发生于举爪期', () => {
    const frames = sample('wave', 10, 0)
    // 预备段：头微向右 (turn > 0)，随后向左迎客 (turn < 0)
    const prepTurn = hostPose('wave', actMs.wave * 0.09, 0).turn
    const greetTurn = hostPose('wave', actMs.wave * 0.25, 0).turn
    const reboundTurn = hostPose('wave', actMs.wave * 0.86, 0).turn
    expect(prepTurn).toBeGreaterThan(0.08)
    expect(greetTurn).toBeLessThan(-0.35)
    expect(reboundTurn).toBeGreaterThan(0.04)

    const maxWave = Math.max(...frames.map((f) => f.pose.wave))
    const maxWrist = Math.max(...frames.map((f) => f.pose.wrist))
    const minWrist = Math.min(...frames.map((f) => f.pose.wrist))
    expect(maxWave).toBeGreaterThan(0.95)
    expect(maxWrist).toBeGreaterThan(0.7)
    expect(minWrist).toBeLessThan(-0.7)

    for (const { pose } of frames) {
      if (Math.abs(pose.wrist) > 0.01) {
        expect(pose.wave).toBeGreaterThan(0.8)
      }
      expect(pose.cup).toBe(0)
      expect(pose.tilt).toBe(0)
      expect(pose.sleep).toBe(0)
    }
  })

  it('sip 品茶按看杯→举杯→闻香停顿→倾杯闭眼→回正→落杯回味依次展开', () => {
    const frames = sample('sip', 10, 0)
    const firstCupAtMouth = frames.find((f) => f.pose.cup >= 0.95)!.t
    const firstTilt = frames.find((f) => f.pose.tilt > 0.01)!.t
    const lastTilt = [...frames].reverse().find((f) => f.pose.tilt > 0.01)!.t
    const lastCupAtMouth = [...frames].reverse().find((f) => f.pose.cup >= 0.95)!.t

    // 举杯到位后先停顿再倾杯；倾杯彻底回正后才落杯
    expect(firstTilt - firstCupAtMouth).toBeGreaterThanOrEqual(150)
    expect(lastCupAtMouth - lastTilt).toBeGreaterThanOrEqual(100)

    const peakTiltFrame = frames.reduce((a, b) => (b.pose.tilt > a.pose.tilt ? b : a))
    expect(peakTiltFrame.pose.tilt).toBeGreaterThan(0.85)
    expect(peakTiltFrame.pose.cup).toBeGreaterThanOrEqual(0.98)
    expect(peakTiltFrame.pose.blink).toBeGreaterThan(0.95)
    expect(peakTiltFrame.pose.turn).toBeGreaterThan(0.25)

    // 蒸汽在喝茶段明显高于同刻 idle 环境蒸汽
    const sipSteam = hostPose('sip', peakTiltFrame.t, peakTiltFrame.t).steam
    const idleSteam = hostPose('idle', 0, peakTiltFrame.t).steam
    expect(sipSteam - idleSteam).toBeGreaterThan(0.25)

    // 落杯后有满足点头和轻微左向回弹
    expect(hostPose('sip', actMs.sip * 0.79, 0).nod).toBeGreaterThan(0.18)
    expect(hostPose('sip', actMs.sip * 0.85, 0).turn).toBeLessThan(-0.04)

    for (const { pose } of frames) {
      expect(pose.wave).toBe(0)
      expect(pose.wrist).toBe(0)
      expect(pose.sleep).toBe(0)
    }
  })

  it('nap 打盹含犯困垂头、熟睡气泡起伏、摇尾放缓与惊醒耳立回弹', () => {
    const frames = sample('nap', 10, 0)
    // 熟睡段深度低头、闭眼、气泡有鼓缩变化
    const p1 = hostPose('nap', actMs.nap * 0.44, 0)
    const p2 = hostPose('nap', actMs.nap * 0.54, 0)
    const p3 = hostPose('nap', actMs.nap * 0.66, 0)
    expect(p1.nod).toBeGreaterThan(0.75)
    expect(p3.nod).toBeGreaterThan(0.9)
    expect(p1.blink).toBe(1)
    expect(p3.blink).toBe(1)
    expect(p1.sleep).toBeGreaterThan(0.8)
    expect(p2.sleep).toBeLessThan(p1.sleep - 0.1)
    expect(p3.sleep).toBeGreaterThan(p2.sleep + 0.2)

    // 熟睡时尾巴幅度比同刻 idle 明显放缓
    const activeTailClock = 1000
    const napTail = Math.abs(hostPose('nap', actMs.nap * 0.55, activeTailClock).tail)
    const idleTail = Math.abs(hostPose('idle', 0, activeTailClock).tail)
    expect(idleTail).toBeGreaterThan(0.4)
    expect(napTail).toBeLessThan(idleTail * 0.6)

    // 惊醒回弹：气泡消散、睁眼、耳叶从下垂猛地竖起、头向反方向微过冲
    const asleep = hostPose('nap', actMs.nap * 0.68, 0)
    const wake = hostPose('nap', actMs.nap * 0.81, 0)
    expect(asleep.ear).toBeLessThan(-0.4)
    expect(wake.sleep).toBe(0)
    expect(wake.blink).toBe(0)
    expect(wake.nod).toBeLessThan(0.1)
    expect(wake.ear).toBeGreaterThan(0.5)
    expect(wake.turn).toBeGreaterThan(0.12)

    for (const { pose } of frames) {
      expect(pose.wave).toBe(0)
      expect(pose.wrist).toBe(0)
      expect(pose.cup).toBe(0)
      expect(pose.tilt).toBe(0)
    }
  })

  it('连续帧采样无异常突变，动作过渡顺滑', () => {
    for (const act of ACTS) {
      let prev = hostPose(act, 0, 500)
      for (let t = 16; t <= actMs[act]; t += 16) {
        const cur = hostPose(act, t, 500 + t)
        // 除极速自然眨眼和惊醒瞬间外，其余肢体关节单帧变化温和
        for (const k of ['breath', 'tail', 'turn', 'wave', 'cup', 'tilt', 'steam'] as const) {
          expect(Math.abs(cur[k] - prev[k])).toBeLessThan(0.25)
        }
        expect(Math.abs(cur.wrist - prev.wrist)).toBeLessThan(0.32)
        expect(Math.abs(cur.nod - prev.nod)).toBeLessThan(0.3)
        expect(Math.abs(cur.ear - prev.ear)).toBeLessThan(0.35)
        expect(Math.abs(cur.sleep - prev.sleep)).toBeLessThan(0.35)
        prev = cur
      }
    }
  })
})
