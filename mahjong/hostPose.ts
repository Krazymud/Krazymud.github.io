export type HostAct = 'idle' | 'wave' | 'sip' | 'nap'

export const actMs: Record<HostAct, number> = {
  idle: 5000,
  wave: 2800,
  sip: 3600,
  nap: 3800,
}

export interface HostPose {
  breath: number
  tail: number
  turn: number
  nod: number
  blink: number
  wave: number
  wrist: number
  cup: number
  tilt: number
  steam: number
  sleep: number
  ear: number
}

type Key = readonly [t: number, v: number]

const TAU = Math.PI * 2

const clamp = (v: number, lo: number, hi: number) => {
  const out = v < lo ? lo : v > hi ? hi : v
  return out === 0 ? 0 : out
}
const finite = (v: number) => (Number.isFinite(v) ? v : 0)
const mod = (v: number, period: number) => ((v % period) + period) % period

// Quintic smootherstep: zero 1st and 2nd derivatives at endpoints for organic holds and settles.
const smooth = (t: number) => {
  const x = clamp(t, 0, 1)
  return x * x * x * (x * (x * 6 - 15) + 10)
}

function curve(u: number, keys: readonly Key[]): number {
  if (u <= keys[0][0]) return keys[0][1]
  for (let i = 1; i < keys.length; i++) {
    const [t1, v1] = keys[i]
    if (u <= t1) {
      const [t0, v0] = keys[i - 1]
      if (t1 === t0) return v1
      return v0 + (v1 - v0) * smooth((u - t0) / (t1 - t0))
    }
  }
  return keys[keys.length - 1][1]
}

function blinkPulse(t: number, start: number, duration: number): number {
  const p = (t - start) / duration
  if (p <= 0 || p >= 1) return 0
  if (p < 0.36) return smooth(p / 0.36)
  if (p < 0.5) return 1
  return 1 - smooth((p - 0.5) / 0.5)
}

// Clock-driven ambient layers: continuous across act switches and never clipped by state changes.
function ambientBreath(clock: number): number {
  const w = (clock * TAU) / 3900
  return ((Math.sin(w) + 0.14 * Math.sin(2 * w - 0.5)) / 1.14) * 0.78
}

function ambientTail(clock: number): number {
  return (
    0.56 * Math.sin((clock * TAU) / 4700 + 0.4) +
    0.2 * Math.sin((clock * TAU) / 7600 + 1.9)
  )
}

function ambientSteam(clock: number): number {
  return (
    0.42 +
    0.11 * Math.sin((clock * TAU) / 3100) +
    0.05 * Math.sin((clock * TAU) / 5300 + 1.2)
  )
}

function ambientEar(clock: number): number {
  return (
    0.065 * Math.sin((clock * TAU) / 3400 + 0.7) +
    0.035 * Math.sin((clock * TAU) / 5900 + 2.1)
  )
}

function ambientBlink(clock: number): number {
  const t = mod(clock, 10800)
  return Math.max(
    blinkPulse(t, 2900, 190),
    blinkPulse(t, 7600, 175),
    blinkPulse(t, 7940, 165),
  )
}

// Idle: quiet stillness alternating with a curious doorway glance and a cozy teacup check.
const idleTurn: readonly Key[] = [
  [0, 0], [0.14, 0], [0.19, 0.05], [0.32, -0.26], [0.42, -0.24],
  [0.52, 0], [0.58, 0], [0.68, 0.22], [0.76, 0.2], [0.86, -0.04], [0.92, 0], [1, 0],
]
const idleNod: readonly Key[] = [
  [0, 0], [0.22, 0], [0.34, 0.09], [0.44, 0.07], [0.54, 0],
  [0.62, 0], [0.7, 0.07], [0.84, 0], [1, 0],
]
const idleEar: readonly Key[] = [
  [0, 0], [0.14, 0], [0.25, 0.26], [0.33, 0.11], [0.4, 0.21], [0.5, 0],
  [0.6, 0], [0.68, -0.14], [0.8, 0.1], [0.9, 0], [1, 0],
]
const idleSteam: readonly Key[] = [
  [0, 0], [0.58, 0], [0.7, 0.07], [0.86, 0], [1, 0],
]

// Wave (迎宾): right-side anticipation -> brisk left-paw lift with overshoot -> 2.5 wrist waves -> settle rebound.
const waveRaise: readonly Key[] = [
  [0, 0], [0.08, 0], [0.23, 1], [0.29, 0.92], [0.48, 0.96],
  [0.68, 0.9], [0.85, 0.05], [0.93, 0], [1, 0],
]
const waveWristEnv: readonly Key[] = [
  [0, 0], [0.23, 0], [0.3, 1], [0.63, 1], [0.71, 0], [1, 0],
]
const waveTurn: readonly Key[] = [
  [0, 0], [0.09, 0.14], [0.24, -0.44], [0.31, -0.36],
  [0.68, -0.36], [0.86, 0.09], [0.96, 0], [1, 0],
]
const waveNod: readonly Key[] = [
  [0, 0], [0.09, 0.1], [0.22, 0.02], [0.34, 0.02],
  [0.49, 0.24], [0.65, 0.05], [0.84, 0], [1, 0],
]
const waveBlink: readonly Key[] = [
  [0, 0], [0.41, 0], [0.47, 0.86], [0.5, 0.86], [0.57, 0], [1, 0],
]
const waveEar: readonly Key[] = [
  [0, 0], [0.09, -0.18], [0.24, 0.58], [0.32, 0.38],
  [0.68, 0.36], [0.86, -0.11], [0.96, 0], [1, 0],
]
const waveEnv: readonly Key[] = [
  [0, 0], [0.16, 0.6], [0.3, 1], [0.7, 1], [0.92, 0], [1, 0],
]

// Sip (品茶): glance right -> lift cup to mouth -> aroma pause -> tilt & sip -> un-tilt -> lower & satisfied nod.
// Cup stays >= 0.98 across [0.30, 0.68] while tilt is strictly non-zero only inside (0.36, 0.64).
const sipCup: readonly Key[] = [
  [0, 0], [0.08, 0], [0.28, 1], [0.32, 0.98],
  [0.68, 0.98], [0.85, 0.05], [0.92, 0], [1, 0],
]
const sipTilt: readonly Key[] = [
  [0, 0], [0.36, 0], [0.45, 0.86], [0.53, 0.94], [0.64, 0], [1, 0],
]
const sipTurn: readonly Key[] = [
  [0, 0], [0.1, 0.22], [0.28, 0.34], [0.64, 0.34],
  [0.85, -0.09], [0.96, 0], [1, 0],
]
const sipNod: readonly Key[] = [
  [0, 0], [0.1, 0.07], [0.26, 0.04], [0.48, 0.2],
  [0.6, 0.16], [0.69, 0.05], [0.79, 0.22], [0.92, 0], [1, 0],
]
const sipBlink: readonly Key[] = [
  [0, 0], [0.29, 0], [0.41, 1], [0.58, 1], [0.73, 0], [1, 0],
]
const sipSteam: readonly Key[] = [
  [0, 0], [0.14, 0], [0.32, 0.32], [0.5, 0.38], [0.7, 0.2], [0.9, 0], [1, 0],
]
const sipEar: readonly Key[] = [
  [0, 0], [0.1, 0.16], [0.28, 0.1], [0.5, -0.24],
  [0.68, -0.08], [0.8, 0.28], [0.94, 0], [1, 0],
]
const sipBreath: readonly Key[] = [
  [0, 0], [0.24, 0], [0.36, 0.16], [0.62, -0.08], [0.88, 0], [1, 0],
]
const sipTailEnv: readonly Key[] = [
  [0, 0], [0.68, 0], [0.78, 1], [0.92, 0], [1, 0],
]

// Nap (打盹): drowsy blink & first bob -> deep droop & breathing sleep bubble -> sudden wake-up rebound.
const napNod: readonly Key[] = [
  [0, 0], [0.12, 0.18], [0.18, 0.12], [0.32, 0.86], [0.38, 0.78],
  [0.66, 0.94], [0.72, 0.94], [0.81, 0.05], [0.87, 0.14], [0.95, 0], [1, 0],
]
const napTurn: readonly Key[] = [
  [0, 0], [0.16, -0.18], [0.32, -0.42], [0.72, -0.42],
  [0.82, 0.2], [0.9, -0.06], [0.97, 0], [1, 0],
]
const napBlink: readonly Key[] = [
  [0, 0], [0.12, 0.72], [0.18, 0.42], [0.28, 1],
  [0.74, 1], [0.8, 0], [1, 0],
]
const napSleep: readonly Key[] = [
  [0, 0], [0.3, 0], [0.44, 0.88], [0.54, 0.68],
  [0.66, 1], [0.73, 0.85], [0.79, 0], [1, 0],
]
const napEar: readonly Key[] = [
  [0, 0], [0.16, -0.25], [0.34, -0.55], [0.72, -0.55],
  [0.81, 0.62], [0.9, -0.08], [0.97, 0], [1, 0],
]
const napCalmEnv: readonly Key[] = [
  [0, 0], [0.26, 0.7], [0.4, 1], [0.72, 1], [0.84, 0], [1, 0],
]

export function hostPose(act: HostAct, elapsed: number, clock: number): HostPose {
  const safeClock = finite(clock)
  const safeElapsed = finite(elapsed)
  const dur = actMs[act]
  const u =
    safeElapsed <= 0
      ? 0
      : act === 'idle'
        ? mod(safeElapsed, dur) / dur
        : clamp(safeElapsed / dur, 0, 1)

  const baseBreath = ambientBreath(safeClock)
  const baseTail = ambientTail(safeClock)
  const baseSteam = ambientSteam(safeClock)
  const baseEar = ambientEar(safeClock)
  const baseBlink = ambientBlink(safeClock)

  let breath = baseBreath
  let tail = baseTail
  let turn = 0
  let nod = 0
  let blink = baseBlink
  let wave = 0
  let wrist = 0
  let cup = 0
  let tilt = 0
  let steam = baseSteam
  let sleep = 0
  let ear = baseEar

  switch (act) {
    case 'idle': {
      turn = curve(u, idleTurn)
      nod = curve(u, idleNod)
      ear += curve(u, idleEar)
      steam += curve(u, idleSteam)
      break
    }
    case 'wave': {
      const env = curve(u, waveEnv)
      wave = curve(u, waveRaise)
      const wristEnv = curve(u, waveWristEnv)
      wrist = wristEnv * 0.94 * Math.sin(((u - 0.23) / 0.48) * Math.PI * 5)
      turn = curve(u, waveTurn)
      nod = curve(u, waveNod)
      blink = Math.max(baseBlink, curve(u, waveBlink))
      ear += curve(u, waveEar)
      breath += 0.12 * env
      tail += 0.2 * env * Math.sin(u * Math.PI * 6)
      break
    }
    case 'sip': {
      cup = curve(u, sipCup)
      // Hard physical guard: never tilt unless the cup is raised to the mouth.
      tilt = cup >= 0.95 ? curve(u, sipTilt) : 0
      turn = curve(u, sipTurn)
      nod = curve(u, sipNod)
      blink = Math.max(baseBlink, curve(u, sipBlink))
      steam += curve(u, sipSteam)
      ear += curve(u, sipEar)
      breath += curve(u, sipBreath)
      tail += 0.14 * curve(u, sipTailEnv) * Math.sin(u * Math.PI * 8)
      break
    }
    case 'nap': {
      const calm = curve(u, napCalmEnv)
      nod = curve(u, napNod)
      turn = curve(u, napTurn)
      blink = Math.max(baseBlink, curve(u, napBlink))
      sleep = curve(u, napSleep)
      ear += curve(u, napEar)
      breath = baseBreath * (1 + 0.24 * calm)
      tail = baseTail * (1 - 0.55 * calm)
      steam -= 0.1 * calm
      break
    }
  }

  return {
    breath: clamp(breath, -1, 1),
    tail: clamp(tail, -1, 1),
    turn: clamp(turn, -1, 1),
    nod: clamp(nod, 0, 1),
    blink: clamp(blink, 0, 1),
    wave: clamp(wave, 0, 1),
    wrist: clamp(wrist, -1, 1),
    cup: clamp(cup, 0, 1),
    tilt: clamp(tilt, 0, 1),
    steam: clamp(steam, 0, 1),
    sleep: clamp(sleep, 0, 1),
    ear: clamp(ear, -1, 1),
  }
}
