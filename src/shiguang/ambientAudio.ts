import { useCallback, useEffect, useRef, useState } from 'react'

export type AmbientTrackId = 'rain' | 'waves' | 'fire' | 'vinyl'

export interface AmbientTrackMeta {
  id: AmbientTrackId
  label: string
  hint: string
}

export const AMBIENT_TRACKS: AmbientTrackMeta[] = [
  { id: 'rain', label: '细雨', hint: '雨滴敲窗' },
  { id: 'waves', label: '海浪', hint: '晚潮拍岸' },
  { id: 'fire', label: '壁炉', hint: '微火噼啪' },
  { id: 'vinyl', label: '黑胶', hint: '沙沙底噪' },
]

export type AmbientPresetId = 'rainy-piano' | 'ocean-breeze'

const VOL_STORAGE_KEY = 'shiguang.ambientVols'

type VolumeMap = Record<AmbientTrackId, number>
type ActiveMap = Record<AmbientTrackId, boolean>

const DEFAULT_VOLUMES: VolumeMap = {
  rain: 0.48,
  waves: 0.45,
  fire: 0.42,
  vinyl: 0.35,
}

const DEFAULT_ACTIVE: ActiveMap = {
  rain: false,
  waves: false,
  fire: false,
  vinyl: false,
}

function readSavedVolumes(): VolumeMap {
  try {
    const raw = localStorage.getItem(VOL_STORAGE_KEY)
    if (!raw) return { ...DEFAULT_VOLUMES }
    const parsed = JSON.parse(raw) as Partial<VolumeMap>
    return {
      rain: typeof parsed.rain === 'number' ? Math.max(0, Math.min(1, parsed.rain)) : DEFAULT_VOLUMES.rain,
      waves: typeof parsed.waves === 'number' ? Math.max(0, Math.min(1, parsed.waves)) : DEFAULT_VOLUMES.waves,
      fire: typeof parsed.fire === 'number' ? Math.max(0, Math.min(1, parsed.fire)) : DEFAULT_VOLUMES.fire,
      vinyl: typeof parsed.vinyl === 'number' ? Math.max(0, Math.min(1, parsed.vinyl)) : DEFAULT_VOLUMES.vinyl,
    }
  } catch {
    return { ...DEFAULT_VOLUMES }
  }
}

function getAudioContextCtor(): typeof AudioContext | null {
  if (typeof window === 'undefined') return null
  const w = window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext }
  return w.AudioContext ?? w.webkitAudioContext ?? null
}

function createNoiseBuffer(ctx: AudioContext, id: AmbientTrackId): AudioBuffer {
  const seconds = id === 'waves' ? 4 : 3
  const length = Math.max(1, Math.floor(ctx.sampleRate * seconds))
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate)
  const data = buffer.getChannelData(0)

  let b0 = 0
  let b1 = 0
  let b2 = 0
  for (let i = 0; i < length; i += 1) {
    const white = Math.random() * 2 - 1
    b0 = 0.997 * b0 + white * 0.029
    b1 = 0.985 * b1 + white * 0.032
    b2 = 0.95 * b2 + white * 0.048
    let sample = b0 + b1 + b2 + white * 0.14
    if (id === 'fire' && Math.random() < 0.0018) {
      sample += (Math.random() - 0.5) * 1.4
    } else if (id === 'vinyl' && Math.random() < 0.0007) {
      sample += (Math.random() - 0.5) * 0.85
    }
    data[i] = Math.max(-1, Math.min(1, sample * 0.25))
  }
  return buffer
}

interface ActiveGraph {
  masterGain: GainNode
  cleanup: () => void
}

function buildTrackGraph(ctx: AudioContext, id: AmbientTrackId, volume: number): ActiveGraph {
  const source = ctx.createBufferSource()
  source.buffer = createNoiseBuffer(ctx, id)
  source.loop = true

  const masterGain = ctx.createGain()
  const now = ctx.currentTime
  masterGain.gain.setValueAtTime(0.0001, now)
  masterGain.gain.exponentialRampToValueAtTime(Math.max(0.001, volume * 0.55), now + 0.25)

  const extraNodes: AudioNode[] = []

  if (id === 'rain') {
    const hp = ctx.createBiquadFilter()
    hp.type = 'highpass'
    hp.frequency.value = 320
    const bp = ctx.createBiquadFilter()
    bp.type = 'bandpass'
    bp.frequency.value = 1050
    bp.Q.value = 0.55
    source.connect(hp)
    hp.connect(bp)
    bp.connect(masterGain)
    extraNodes.push(hp, bp)
  } else if (id === 'waves') {
    const lp = ctx.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.value = 460
    const swell = ctx.createGain()
    swell.gain.value = 0.55
    const lfo = ctx.createOscillator()
    lfo.type = 'sine'
    lfo.frequency.value = 0.11
    const lfoGain = ctx.createGain()
    lfoGain.gain.value = 0.32
    lfo.connect(lfoGain)
    lfoGain.connect(swell.gain)
    lfo.start()
    source.connect(lp)
    lp.connect(swell)
    swell.connect(masterGain)
    extraNodes.push(lp, swell, lfo, lfoGain)
    masterGain.connect(ctx.destination)
    source.start()
    return {
      masterGain,
      cleanup: () => {
        try {
          source.stop()
          lfo.stop()
        } catch {
          /* ignore */
        }
        source.disconnect()
        extraNodes.forEach((n) => n.disconnect())
        masterGain.disconnect()
      },
    }
  } else if (id === 'fire') {
    const lp = ctx.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.value = 620
    source.connect(lp)
    lp.connect(masterGain)
    extraNodes.push(lp)
  } else {
    const bp = ctx.createBiquadFilter()
    bp.type = 'bandpass'
    bp.frequency.value = 2200
    bp.Q.value = 0.7
    source.connect(bp)
    bp.connect(masterGain)
    extraNodes.push(bp)
  }

  masterGain.connect(ctx.destination)
  source.start()
  return {
    masterGain,
    cleanup: () => {
      try {
        source.stop()
      } catch {
        /* ignore */
      }
      source.disconnect()
      extraNodes.forEach((n) => n.disconnect())
      masterGain.disconnect()
    },
  }
}

export interface AmbientMixer {
  active: ActiveMap
  volumes: VolumeMap
  activeCount: number
  toggle: (id: AmbientTrackId) => void
  setTrackActive: (id: AmbientTrackId, on: boolean) => void
  setVolume: (id: AmbientTrackId, value: number) => void
  applyPreset: (preset: AmbientPresetId) => void
  stopAll: () => void
}

export function useAmbientMixer(): AmbientMixer {
  const [active, setActive] = useState<ActiveMap>(DEFAULT_ACTIVE)
  const [volumes, setVolumes] = useState<VolumeMap>(readSavedVolumes)

  const ctxRef = useRef<AudioContext | null>(null)
  const graphsRef = useRef<Partial<Record<AmbientTrackId, ActiveGraph>>>({})
  const volumesRef = useRef(volumes)
  const activeRef = useRef(active)
  volumesRef.current = volumes
  activeRef.current = active

  const ensureCtx = useCallback((): AudioContext | null => {
    const Ctor = getAudioContextCtor()
    if (!Ctor) return null
    if (!ctxRef.current) ctxRef.current = new Ctor()
    if (ctxRef.current.state === 'suspended') {
      void ctxRef.current.resume().catch(() => undefined)
    }
    return ctxRef.current
  }, [])

  const stopGraph = useCallback((id: AmbientTrackId) => {
    const g = graphsRef.current[id]
    if (!g) return
    delete graphsRef.current[id]
    g.cleanup()
  }, [])

  const startGraph = useCallback(
    (id: AmbientTrackId) => {
      if (graphsRef.current[id]) return
      const ctx = ensureCtx()
      if (!ctx) return
      graphsRef.current[id] = buildTrackGraph(ctx, id, volumesRef.current[id])
    },
    [ensureCtx],
  )

  const setTrackActive = useCallback(
    (id: AmbientTrackId, on: boolean) => {
      setActive((prev) => ({ ...prev, [id]: on }))
      if (on) {
        startGraph(id)
      } else {
        stopGraph(id)
      }
    },
    [startGraph, stopGraph],
  )

  const toggle = useCallback(
    (id: AmbientTrackId) => {
      const next = !activeRef.current[id]
      setTrackActive(id, next)
    },
    [setTrackActive],
  )

  const setVolume = useCallback((id: AmbientTrackId, value: number) => {
    const clamped = Math.max(0, Math.min(1, Number(value.toFixed(2))))
    setVolumes((prev) => {
      const next = { ...prev, [id]: clamped }
      try {
        localStorage.setItem(VOL_STORAGE_KEY, JSON.stringify(next))
      } catch {
        /* ignore */
      }
      return next
    })
    const g = graphsRef.current[id]
    const ctx = ctxRef.current
    if (g && ctx) {
      g.masterGain.gain.setTargetAtTime(Math.max(0.0001, clamped * 0.55), ctx.currentTime, 0.08)
    }
  }, [])

  const stopAll = useCallback(() => {
    setActive({ ...DEFAULT_ACTIVE })
    ;(['rain', 'waves', 'fire', 'vinyl'] as AmbientTrackId[]).forEach(stopGraph)
  }, [stopGraph])

  const applyPreset = useCallback(
    (preset: AmbientPresetId) => {
      if (preset === 'rainy-piano') {
        setTrackActive('rain', true)
        setTrackActive('fire', true)
        setTrackActive('waves', false)
        setTrackActive('vinyl', false)
      } else {
        setTrackActive('waves', true)
        setTrackActive('vinyl', true)
        setTrackActive('rain', false)
        setTrackActive('fire', false)
      }
    },
    [setTrackActive],
  )

  useEffect(() => {
    return () => {
      ;(['rain', 'waves', 'fire', 'vinyl'] as AmbientTrackId[]).forEach((id) => {
        graphsRef.current[id]?.cleanup()
        delete graphsRef.current[id]
      })
      if (ctxRef.current) {
        void ctxRef.current.close().catch(() => undefined)
        ctxRef.current = null
      }
    }
  }, [])

  const activeCount = (Object.values(active) as boolean[]).filter(Boolean).length

  return {
    active,
    volumes,
    activeCount,
    toggle,
    setTrackActive,
    setVolume,
    applyPreset,
    stopAll,
  }
}
