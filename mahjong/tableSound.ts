import announcer from './sounds/announcer.mp3'
import porcelain from './sounds/porcelain.mp3'
import type { Cue } from './events'

const tracks = {
  voice: { url: announcer, slot: 1.2, rate: 1.1, volume: .78 },
  effects: { url: porcelain, slot: .5, rate: 1, volume: .54 },
}
type Track = keyof typeof tracks
type Mix = Record<Track, boolean>

// Some embedded browsers can play MP3 but do not implement AudioContext.
// Seek the same assets. Stop before the following slot, including after a stall.
class MediaTrack {
  private player = new Audio()
  private stopTimer = 0
  private priming = true
  private metadata: Promise<boolean>

  constructor(spec: typeof tracks[Track]) {
    const el = this.player
    this.metadata = new Promise(resolve => {
      el.onloadedmetadata = () => resolve(Number.isFinite(el.duration))
      el.onerror = () => resolve(false)
    })
    el.preload = 'auto'
    el.src = spec.url
    el.volume = spec.volume
    el.muted = true
    // Prime the element during the gesture. Never play an audible cue here.
    void el.play().then(() => { if (this.priming) el.pause() }).catch(() => {})
  }

  stop() {
    this.priming = false
    window.clearTimeout(this.stopTimer)
    this.player.pause()
  }

  async play(spec: typeof tracks[Track], slot: number, current: () => boolean) {
    const el = this.player
    if (el.readyState < 1 && !await Promise.race([this.metadata, new Promise(resolve => setTimeout(() => resolve(false), 1400))])) return false
    if (!current() || document.hidden) return false
    this.stop()
    const start = spec.slot * slot
    const end = start + spec.slot - .045
    el.currentTime = start
    el.playbackRate = spec.rate
    el.muted = false
    await el.play()
    if (!current()) return false
    const check = () => {
      if (el.paused) return
      if (document.hidden || el.currentTime >= end || el.currentTime < start - .15) this.stop()
      else this.stopTimer = window.setTimeout(check, 25)
    }
    check()
    return !el.paused
  }

  destroy() {
    this.stop()
    this.player.removeAttribute('src')
    this.player.load()
  }
}

export class TableSound {
  private context?: AudioContext
  private players = new Map<Track, MediaTrack>()
  private buffers = new Map<Track, Promise<AudioBuffer>>()
  private active = new Map<AudioBufferSourceNode, Track>()
  private generation = { voice: 0, effects: 0 }
  private mix: Mix = { voice: false, effects: false }

  // Use a single context unlocked by a user gesture, including after refresh.
  unlock(mix: Mix) {
    this.mix = mix
    if (!mix.voice && !mix.effects) return
    try {
      if (typeof AudioContext !== 'undefined') this.context ??= new AudioContext()
      if (this.context && this.context.state !== 'running') void this.context.resume().catch(() => {})
      for (const track of ['voice', 'effects'] as const) {
        if (!mix[track]) continue
        if (this.context) void this.load(track).catch(() => {})
        else if (!this.players.has(track)) this.players.set(track, new MediaTrack(tracks[track]))
      }
    } catch { /* Text and on-table feedback remain available. */ }
  }

  private load(track: Track) {
    const context = this.context!
    let pending = this.buffers.get(track)
    if (!pending) {
      pending = fetch(tracks[track].url, { credentials: 'omit' })
        .then(response => {
          if (!response.ok) throw Error('Audio unavailable')
          return response.arrayBuffer()
        })
        .then(data => context.decodeAudioData(data))
        .catch(err => { this.buffers.delete(track); throw err })
      this.buffers.set(track, pending)
    }
    return pending
  }

  private stop(track: Track) {
    this.generation[track]++
    this.players.get(track)?.stop()
    for (const [source, name] of this.active) {
      if (name === track) {
        source.stop()
        this.active.delete(source)
      }
    }
  }

  configure(mix: Mix) {
    this.mix = mix
    if (!mix.voice) this.stop('voice')
    if (!mix.effects) this.stop('effects')
  }

  silence() {
    this.stop('voice')
    this.stop('effects')
  }

  destroy() {
    this.silence()
    void this.context?.close().catch(() => {})
    this.context = undefined
    this.buffers.clear()
    this.players.forEach(player => player.destroy())
    this.players.clear()
  }

  private async sample(track: Track, slot: number, delay = 0) {
    const context = this.context
    if (!this.mix[track] || document.hidden) return false
    if (track === 'voice') this.stop('voice')
    const token = this.generation[track]
    const start = performance.now()
    try {
      if (!context) {
        const player = this.players.get(track)
        if (!player) return false
        if (delay) await new Promise(resolve => setTimeout(resolve, delay * 1000))
        return await player.play(tracks[track], slot, () => token === this.generation[track])
      }
      const audio = await this.load(track)
      if (context.state !== 'running' || document.hidden || this.generation[track] !== token || performance.now() - start > 650) return false
      const spec = tracks[track]
      const node = context.createBufferSource()
      const gain = context.createGain()
      node.buffer = audio
      node.playbackRate.value = spec.rate
      gain.gain.value = spec.volume
      node.connect(gain).connect(context.destination)
      this.active.set(node, track)
      node.onended = () => {
        this.active.delete(node)
        node.disconnect()
        gain.disconnect()
      }
      node.start(context.currentTime + delay, slot * spec.slot, spec.slot)
      return true
    } catch { return false }
  }

  play(cue: Cue) {
    if (cue.effect !== undefined) void this.sample('effects', cue.effect)
    if (cue.draw !== undefined) void this.sample('effects', 0, cue.effect === undefined ? 0 : .19)
    if (cue.call !== undefined) void this.sample('voice', cue.call, .04)
  }

  async preview(mix: Mix) {
    this.unlock(mix)
    const tracks = []
    if (mix.effects) tracks.push(this.sample('effects', 1))
    if (mix.voice) tracks.push(this.sample('voice', 31, .1))
    return (await Promise.all(tracks)).every(Boolean)
  }
}
