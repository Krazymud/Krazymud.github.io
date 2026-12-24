import { getPrefs } from '../prefs/prefs'

export const READY_TIMEOUT_MS = 1500

type ContextFactory = () => AudioContext

const defaultFactory: ContextFactory = () => new AudioContext()
let createContext: ContextFactory = defaultFactory
let context: AudioContext | null = null
let buffer: Promise<AudioBuffer> | null = null
let playing: AudioBufferSourceNode | null = null

function warn(error: unknown): void {
  if (import.meta.env.DEV) console.warn('[sound]', error)
}

async function load(ctx: AudioContext): Promise<AudioBuffer> {
  const response = await fetch(`${import.meta.env.BASE_URL}audio/unseal.mp3`)
  if (!response.ok) throw new Error(`unseal: HTTP ${response.status}`)
  return ctx.decodeAudioData(await response.arrayBuffer())
}

export function unlockAudio(): void {
  try {
    context ??= createContext()
    if (!buffer && !getPrefs().muted) {
      buffer = load(context)
      buffer.catch(warn)
    }
    if (context.state === 'suspended') context.resume().catch(warn)
  } catch (error) {
    warn(error)
  }
}

function within<T>(promise: Promise<T>, ms: number): Promise<T | null> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => resolve(null), ms)
    promise.then(
      (value) => {
        clearTimeout(timer)
        resolve(value)
      },
      (error: unknown) => {
        clearTimeout(timer)
        reject(error)
      },
    )
  })
}

export function stopUnseal(): void {
  const source = playing
  if (!source) return
  playing = null
  try {
    source.stop()
  } catch (error) {
    warn(error)
  }
}

export async function playUnseal(): Promise<void> {
  const ctx = context
  if (ctx === null || !buffer || getPrefs().muted) return
  try {
    const ready = await within(buffer, READY_TIMEOUT_MS)
    if (ready === null || context !== ctx || getPrefs().muted) return
    stopUnseal()
    const source = ctx.createBufferSource()
    source.buffer = ready
    source.connect(ctx.destination)
    source.onended = () => {
      if (playing === source) playing = null
    }
    playing = source
    source.start()
  } catch (error) {
    warn(error)
  }
}

export function setAudioContextFactory(factory: ContextFactory | null): void {
  createContext = factory ?? defaultFactory
}

export function resetSound(): void {
  stopUnseal()
  if (typeof context?.close === 'function') context.close().catch(warn)
  context = null
  buffer = null
}
