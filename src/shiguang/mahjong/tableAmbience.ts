import type { Scene, TileBack } from './tableStyle'

export type PropSound = 'tea' | 'knock' | 'peanut' | 'face' | 'pet'
export type StingKind = 'chase' | 'decider' | 'bigWin'
export type DramaSound = 'slam' | 'objection' | 'shock' | 'vs' | 'blipGirl' | 'blipBoy' | 'blipCat'

export const SCENE_AMBIENCE_LABELS: Record<Scene, string> = {
  river: '江南雨夜 · 细雨檐滴',
  tea: '午后茶馆 · 竹风雀鸣',
  snow: '雪夜围炉 · 炭火冬风',
  roof: '霓虹天台 · 夜风微岚',
}

export const MATERIAL_ACOUSTICS: Record<TileBack, { rate: number; freq: number; gain: number }> = {
  jade: { rate: 1.04, freq: 3400, gain: 1.0 },
  bamboo: { rate: 0.99, freq: 2450, gain: 0.97 },
  amber: { rate: 0.95, freq: 1950, gain: 1.04 },
  porcelain: { rate: 1.07, freq: 4100, gain: 0.96 },
}

function createPinkNoiseBuffer(ctx: AudioContext, seconds = 3): AudioBuffer {
  const length = Math.max(1, Math.floor(ctx.sampleRate * seconds))
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate)
  const out = buffer.getChannelData(0)
  let b0 = 0
  let b1 = 0
  let b2 = 0
  let b3 = 0
  let b4 = 0
  let b5 = 0
  let b6 = 0
  // Deterministic LCG so offline tests and playback are reproducible and click-free.
  let seed = 0x51a9d31
  for (let i = 0; i < length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    const white = (seed / 0xffffffff) * 2 - 1
    b0 = 0.99886 * b0 + white * 0.0555179
    b1 = 0.99332 * b1 + white * 0.0750759
    b2 = 0.96900 * b2 + white * 0.1538520
    b3 = 0.86650 * b3 + white * 0.3104856
    b4 = 0.55000 * b4 + white * 0.5329522
    b5 = -0.7616 * b5 - white * 0.0168980
    out[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.045
    b6 = white * 0.115926
  }
  // Short fade at loop boundary to eliminate seam clicks.
  const edge = Math.min(256, Math.floor(length / 10))
  for (let i = 0; i < edge; i++) {
    const k = i / edge
    out[i] *= k
    out[length - 1 - i] *= k
  }
  return buffer
}

export interface SceneAmbienceController {
  setScene: (scene: Scene) => void
  setEnabled: (on: boolean) => void
  dispose: () => void
}

export function createSceneAmbience(
  ctx: AudioContext,
  destination: AudioNode,
  initialScene: Scene = 'river',
): SceneAmbienceController {
  let scene: Scene = initialScene
  let enabled = false
  let disposed = false
  let noiseBuffer: AudioBuffer | null = null
  let noiseNode: AudioBufferSourceNode | null = null
  let bedFilter: BiquadFilterNode | null = null
  let bedGain: GainNode | null = null
  let accentTimer: number | null = null
  let tick = 0

  function clearAccent() {
    if (accentTimer !== null) {
      window.clearTimeout(accentTimer)
      accentTimer = null
    }
  }

  function stopBed() {
    clearAccent()
    if (noiseNode) {
      try {
        noiseNode.stop()
      } catch {
        /* Already stopped. */
      }
      try {
        noiseNode.disconnect()
      } catch {
        /* Ignore. */
      }
      noiseNode = null
    }
    if (bedFilter) {
      try {
        bedFilter.disconnect()
      } catch {
        /* Ignore. */
      }
      bedFilter = null
    }
    if (bedGain) {
      try {
        bedGain.disconnect()
      } catch {
        /* Ignore. */
      }
      bedGain = null
    }
  }

  function bedParams(s: Scene): { type: BiquadFilterType; freq: number; q: number; level: number } {
    switch (s) {
      case 'river':
        return { type: 'bandpass', freq: 920, q: 0.62, level: 0.34 }
      case 'tea':
        return { type: 'bandpass', freq: 560, q: 1.05, level: 0.18 }
      case 'snow':
        return { type: 'lowpass', freq: 290, q: 0.75, level: 0.38 }
      case 'roof':
        return { type: 'bandpass', freq: 360, q: 0.9, level: 0.22 }
    }
  }

  function triggerAccent() {
    if (disposed || !enabled || ctx.state !== 'running') return
    const now = ctx.currentTime
    tick++
    try {
      if (scene === 'river') {
        // Gentle raindrop off eaves into pond.
        const osc = ctx.createOscillator()
        const g = ctx.createGain()
        const base = 1180 + ((tick * 173) % 420)
        osc.type = 'sine'
        osc.frequency.setValueAtTime(base, now)
        osc.frequency.exponentialRampToValueAtTime(base * 0.66, now + 0.055)
        g.gain.setValueAtTime(0.0001, now)
        g.gain.linearRampToValueAtTime(0.055, now + 0.008)
        g.gain.exponentialRampToValueAtTime(0.0001, now + 0.07)
        osc.connect(g).connect(destination)
        osc.start(now)
        osc.stop(now + 0.08)
      } else if (scene === 'tea') {
        // Distant soft tea-garden chime / bird harmonic.
        const osc = ctx.createOscillator()
        const g = ctx.createGain()
        const f1 = 1980 + ((tick * 131) % 340)
        osc.type = 'sine'
        osc.frequency.setValueAtTime(f1, now)
        osc.frequency.exponentialRampToValueAtTime(f1 * 1.18, now + 0.09)
        osc.frequency.exponentialRampToValueAtTime(f1 * 1.04, now + 0.19)
        g.gain.setValueAtTime(0.0001, now)
        g.gain.linearRampToValueAtTime(0.028, now + 0.025)
        g.gain.exponentialRampToValueAtTime(0.0001, now + 0.22)
        osc.connect(g).connect(destination)
        osc.start(now)
        osc.stop(now + 0.24)
      } else if (scene === 'snow') {
        // Subtle hearth charcoal crackle.
        if (!noiseBuffer) return
        const src = ctx.createBufferSource()
        const flt = ctx.createBiquadFilter()
        const g = ctx.createGain()
        src.buffer = noiseBuffer
        flt.type = 'bandpass'
        flt.frequency.value = 2100 + ((tick * 257) % 1200)
        flt.Q.value = 3.2
        g.gain.setValueAtTime(0.0001, now)
        g.gain.linearRampToValueAtTime(0.18, now + 0.004)
        g.gain.exponentialRampToValueAtTime(0.0001, now + 0.028)
        src.connect(flt).connect(g).connect(destination)
        src.start(now, (tick * 0.37) % 2.4, 0.04)
      } else if (scene === 'roof') {
        // Soft distant neon rooftop harmonic hum.
        const osc = ctx.createOscillator()
        const g = ctx.createGain()
        osc.type = 'triangle'
        osc.frequency.value = tick % 2 === 0 ? 220 : 330
        g.gain.setValueAtTime(0.0001, now)
        g.gain.linearRampToValueAtTime(0.018, now + 0.45)
        g.gain.exponentialRampToValueAtTime(0.0001, now + 1.4)
        osc.connect(g).connect(destination)
        osc.start(now)
        osc.stop(now + 1.45)
      }
    } catch {
      /* Optional ambient accents. */
    }
    scheduleAccent()
  }

  function scheduleAccent() {
    clearAccent()
    if (disposed || !enabled) return
    const base = scene === 'snow' ? 1200 : scene === 'river' ? 1800 : scene === 'tea' ? 3200 : 3800
    const spread = ((tick * 487 + 311) % 1400)
    accentTimer = window.setTimeout(triggerAccent, base + spread)
  }

  function startBed() {
    if (disposed || !enabled || noiseNode) return
    try {
      if (!noiseBuffer) noiseBuffer = createPinkNoiseBuffer(ctx, 3)
      const src = ctx.createBufferSource()
      src.buffer = noiseBuffer
      src.loop = true
      const flt = ctx.createBiquadFilter()
      const g = ctx.createGain()
      const p = bedParams(scene)
      flt.type = p.type
      flt.frequency.value = p.freq
      flt.Q.value = p.q
      g.gain.setValueAtTime(0.0001, ctx.currentTime)
      g.gain.setTargetAtTime(p.level, ctx.currentTime, 0.35)
      src.connect(flt).connect(g).connect(destination)
      src.start()
      noiseNode = src
      bedFilter = flt
      bedGain = g
      scheduleAccent()
    } catch {
      /* Gracefully skip if WebAudio lacks buffer/filter support in mocks. */
    }
  }

  return {
    setScene(next: Scene) {
      if (disposed || next === scene) return
      scene = next
      if (bedFilter && bedGain) {
        const p = bedParams(scene)
        const now = ctx.currentTime
        bedFilter.type = p.type
        bedFilter.frequency.setTargetAtTime(p.freq, now, 0.28)
        bedFilter.Q.setTargetAtTime(p.q, now, 0.28)
        bedGain.gain.setTargetAtTime(p.level, now, 0.28)
        scheduleAccent()
      }
    },
    setEnabled(on: boolean) {
      if (disposed) return
      enabled = on
      if (on) startBed()
      else stopBed()
    },
    dispose() {
      disposed = true
      stopBed()
      noiseBuffer = null
    },
  }
}

export function playPropSound(ctx: AudioContext, destination: AudioNode, prop: PropSound) {
  if (ctx.state !== 'running') return
  const now = ctx.currentTime
  try {
    if (prop === 'tea') {
      // Soft pouring water sweep + warm porcelain clink.
      const buf = createPinkNoiseBuffer(ctx, 0.55)
      const src = ctx.createBufferSource()
      const flt = ctx.createBiquadFilter()
      const g = ctx.createGain()
      src.buffer = buf
      flt.type = 'bandpass'
      flt.frequency.setValueAtTime(620, now)
      flt.frequency.exponentialRampToValueAtTime(1280, now + 0.42)
      flt.Q.value = 3.6
      g.gain.setValueAtTime(0.001, now)
      g.gain.linearRampToValueAtTime(0.32, now + 0.08)
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.48)
      src.connect(flt).connect(g).connect(destination)
      src.start(now)
      src.stop(now + 0.5)

      const clink = ctx.createOscillator()
      const cg = ctx.createGain()
      clink.type = 'sine'
      clink.frequency.setValueAtTime(2580, now + 0.44)
      cg.gain.setValueAtTime(0.001, now + 0.44)
      cg.gain.linearRampToValueAtTime(0.08, now + 0.45)
      cg.gain.exponentialRampToValueAtTime(0.0005, now + 0.62)
      clink.connect(cg).connect(destination)
      clink.start(now + 0.44)
      clink.stop(now + 0.64)
    } else if (prop === 'knock') {
      // Three warm wooden knocks on the walnut rail.
      for (const [idx, dt] of [0, 0.135, 0.27].entries()) {
        const osc = ctx.createOscillator()
        const g = ctx.createGain()
        osc.type = 'triangle'
        osc.frequency.setValueAtTime(210 - idx * 8, now + dt)
        osc.frequency.exponentialRampToValueAtTime(88, now + dt + 0.055)
        g.gain.setValueAtTime(0.001, now + dt)
        g.gain.linearRampToValueAtTime(0.36, now + dt + 0.005)
        g.gain.exponentialRampToValueAtTime(0.0008, now + dt + 0.075)
        osc.connect(g).connect(destination)
        osc.start(now + dt)
        osc.stop(now + dt + 0.085)
      }
    } else if (prop === 'peanut') {
      // Light bouncing peanut taps on felt & wood.
      for (const [dt, f, amp] of [
        [0.02, 540, 0.16],
        [0.24, 960, 0.22],
        [0.36, 1180, 0.13],
      ] as const) {
        const osc = ctx.createOscillator()
        const g = ctx.createGain()
        osc.type = 'sine'
        osc.frequency.setValueAtTime(f, now + dt)
        osc.frequency.exponentialRampToValueAtTime(f * 0.55, now + dt + 0.038)
        g.gain.setValueAtTime(0.001, now + dt)
        g.gain.linearRampToValueAtTime(amp, now + dt + 0.004)
        g.gain.exponentialRampToValueAtTime(0.0008, now + dt + 0.048)
        osc.connect(g).connect(destination)
        osc.start(now + dt)
        osc.stop(now + dt + 0.055)
      }
    } else if (prop === 'face') {
      // Playful cheeky glissando chirp.
      const osc = ctx.createOscillator()
      const g = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(480, now)
      osc.frequency.exponentialRampToValueAtTime(790, now + 0.11)
      osc.frequency.exponentialRampToValueAtTime(610, now + 0.22)
      g.gain.setValueAtTime(0.001, now)
      g.gain.linearRampToValueAtTime(0.16, now + 0.02)
      g.gain.exponentialRampToValueAtTime(0.0008, now + 0.25)
      osc.connect(g).connect(destination)
      osc.start(now)
      osc.stop(now + 0.27)
    } else if (prop === 'pet') {
      // Warm gentle kitten purr + tiny happy chirp.
      const osc = ctx.createOscillator()
      const g = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(680, now)
      osc.frequency.exponentialRampToValueAtTime(920, now + 0.09)
      osc.frequency.exponentialRampToValueAtTime(760, now + 0.18)
      g.gain.setValueAtTime(0.001, now)
      g.gain.linearRampToValueAtTime(0.14, now + 0.02)
      g.gain.exponentialRampToValueAtTime(0.0008, now + 0.22)
      osc.connect(g).connect(destination)
      osc.start(now)
      osc.stop(now + 0.24)
    }
  } catch {
    /* Optional procedural sound. */
  }
}

export function playTableSting(ctx: AudioContext, destination: AudioNode, kind: StingKind) {
  if (ctx.state !== 'running') return
  const now = ctx.currentTime
  try {
    if (kind === 'chase') {
      // Resonant low wooden-drum pulse signaling chase start.
      const osc = ctx.createOscillator()
      const g = ctx.createGain()
      osc.type = 'triangle'
      osc.frequency.setValueAtTime(164, now)
      osc.frequency.exponentialRampToValueAtTime(98, now + 0.28)
      g.gain.setValueAtTime(0.001, now)
      g.gain.linearRampToValueAtTime(0.28, now + 0.012)
      g.gain.exponentialRampToValueAtTime(0.0008, now + 0.36)
      osc.connect(g).connect(destination)
      osc.start(now)
      osc.stop(now + 0.38)
    } else if (kind === 'decider') {
      // Ceremonial bronze chime for sudden-death tie-breaker.
      for (const [freq, amp, decay] of [
        [392, 0.16, 1.15],
        [784, 0.08, 0.78],
        [1174.6, 0.04, 0.52],
      ] as const) {
        const osc = ctx.createOscillator()
        const g = ctx.createGain()
        osc.type = 'sine'
        osc.frequency.value = freq
        g.gain.setValueAtTime(0.001, now)
        g.gain.linearRampToValueAtTime(amp, now + 0.018)
        g.gain.exponentialRampToValueAtTime(0.0005, now + decay)
        osc.connect(g).connect(destination)
        osc.start(now)
        osc.stop(now + decay + 0.05)
      }
    } else if (kind === 'bigWin') {
      // Pentatonic jade-bell arpeggio celebration for >= 8 pt big hands.
      const notes = [523.25, 587.33, 659.25, 783.99, 1046.5]
      notes.forEach((freq, i) => {
        const t = now + 0.08 + i * 0.068
        const osc = ctx.createOscillator()
        const g = ctx.createGain()
        osc.type = 'sine'
        osc.frequency.value = freq
        g.gain.setValueAtTime(0.001, t)
        g.gain.linearRampToValueAtTime(0.11, t + 0.01)
        g.gain.exponentialRampToValueAtTime(0.0006, t + 0.42)
        osc.connect(g).connect(destination)
        osc.start(t)
        osc.stop(t + 0.45)
      })
    }
  } catch {
    /* Optional procedural sting. */
  }
}

export function playDramaCue(ctx: AudioContext, destination: AudioNode, kind: DramaSound) {
  if (ctx.state !== 'running') return
  const now = ctx.currentTime
  try {
    if (kind === 'slam') {
      // Ace Attorney crisp wooden desk slam + short slap burst.
      const osc = ctx.createOscillator()
      const g = ctx.createGain()
      osc.type = 'triangle'
      osc.frequency.setValueAtTime(185, now)
      osc.frequency.exponentialRampToValueAtTime(52, now + 0.14)
      g.gain.setValueAtTime(0.001, now)
      g.gain.linearRampToValueAtTime(0.42, now + 0.008)
      g.gain.exponentialRampToValueAtTime(0.0008, now + 0.19)
      osc.connect(g).connect(destination)
      osc.start(now)
      osc.stop(now + 0.21)

      const buf = createPinkNoiseBuffer(ctx, 0.12)
      const src = ctx.createBufferSource()
      const flt = ctx.createBiquadFilter()
      const ng = ctx.createGain()
      src.buffer = buf
      flt.type = 'bandpass'
      flt.frequency.value = 1400
      flt.Q.value = 1.2
      ng.gain.setValueAtTime(0.001, now)
      ng.gain.linearRampToValueAtTime(0.32, now + 0.005)
      ng.gain.exponentialRampToValueAtTime(0.0008, now + 0.09)
      src.connect(flt).connect(ng).connect(destination)
      src.start(now)
      src.stop(now + 0.1)
    } else if (kind === 'objection') {
      // Dramatic Ace Attorney chord stab (desk slam + bright brassy triad).
      playDramaCue(ctx, destination, 'slam')
      for (const [freq, amp] of [
        [440, 0.13],
        [554.37, 0.1],
        [659.25, 0.11],
        [880, 0.08],
      ] as const) {
        const osc = ctx.createOscillator()
        const g = ctx.createGain()
        osc.type = 'sawtooth'
        const flt = ctx.createBiquadFilter()
        flt.type = 'lowpass'
        flt.frequency.setValueAtTime(2600, now + 0.02)
        flt.frequency.exponentialRampToValueAtTime(980, now + 0.42)
        osc.frequency.value = freq
        g.gain.setValueAtTime(0.001, now + 0.02)
        g.gain.linearRampToValueAtTime(amp, now + 0.045)
        g.gain.exponentialRampToValueAtTime(0.0006, now + 0.45)
        osc.connect(flt).connect(g).connect(destination)
        osc.start(now + 0.02)
        osc.stop(now + 0.47)
      }
    } else if (kind === 'shock') {
      // Classic Ace Attorney courtroom shock recoil (sharp hit + comic downward drop).
      const osc = ctx.createOscillator()
      const g = ctx.createGain()
      osc.type = 'triangle'
      osc.frequency.setValueAtTime(620, now)
      osc.frequency.exponentialRampToValueAtTime(145, now + 0.24)
      g.gain.setValueAtTime(0.001, now)
      g.gain.linearRampToValueAtTime(0.28, now + 0.012)
      g.gain.exponentialRampToValueAtTime(0.0008, now + 0.28)
      osc.connect(g).connect(destination)
      osc.start(now)
      osc.stop(now + 0.3)
    } else if (kind === 'vs') {
      // Electric VS split-screen clash.
      for (const [dt, f1, f2, amp] of [
        [0, 261.63, 392.0, 0.16],
        [0.09, 392.0, 523.25, 0.18],
        [0.18, 523.25, 783.99, 0.15],
      ] as const) {
        const osc = ctx.createOscillator()
        const g = ctx.createGain()
        osc.type = 'triangle'
        osc.frequency.setValueAtTime(f1, now + dt)
        osc.frequency.exponentialRampToValueAtTime(f2, now + dt + 0.14)
        g.gain.setValueAtTime(0.001, now + dt)
        g.gain.linearRampToValueAtTime(amp, now + dt + 0.015)
        g.gain.exponentialRampToValueAtTime(0.0006, now + dt + 0.34)
        osc.connect(g).connect(destination)
        osc.start(now + dt)
        osc.stop(now + dt + 0.36)
      }
    } else {
      // Soft Galgame / Ace Attorney character-pitched typewriter voice blip.
      const freq = kind === 'blipCat' ? 880 : kind === 'blipGirl' ? 635 : 375
      const osc = ctx.createOscillator()
      const g = ctx.createGain()
      osc.type = kind === 'blipBoy' ? 'triangle' : 'sine'
      osc.frequency.setValueAtTime(freq, now)
      osc.frequency.exponentialRampToValueAtTime(freq * 1.04, now + 0.032)
      g.gain.setValueAtTime(0.001, now)
      g.gain.linearRampToValueAtTime(0.042, now + 0.006)
      g.gain.exponentialRampToValueAtTime(0.0005, now + 0.042)
      osc.connect(g).connect(destination)
      osc.start(now)
      osc.stop(now + 0.048)
    }
  } catch {
    /* Optional procedural drama cue. */
  }
}
