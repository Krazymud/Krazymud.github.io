import announcer from './sounds/announcer.mp3'
import mechanism from './sounds/mechanism.mp3'
import teaware from './sounds/teaware.mp3'
import { Soundtrack,setGain,type Scene,type Mixer } from './soundtrack'
import type { Ambience } from './salon/venues'
import type { Cue } from './events'

const tracks = {
  mechanics: {url:mechanism,slot:2,rate:1,volume:.72},
  voice: { url: announcer, slot: 1.2, rate: 1.1, volume: .78 },
  effects: { url: teaware, slot: 1.8, rate: 1, volume: .85 },
}
type Track = keyof typeof tracks
const bus=(track:Track)=>track==='mechanics'?'effects':track
const hits = {tap:10, fan:11, ready:12, clock:13, move:16, token:17}
export const panFor=(seat:number,you:number)=>[0,.58,0,-.58][(seat-you+4)%4]

// Some embedded browsers can play MP3 but do not implement AudioContext.
// Seek the same assets. Stop before the following slot, including after a stall.
class MediaTrack {
  private player = new Audio()
  private stopTimer = 0
  private priming = true
  private metadata: Promise<boolean>
  volume(v:number){ this.player.volume=v }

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
  private active = new Map<AudioBufferSourceNode, {track:Track;gain:GainNode;pan?:StereoPannerNode}>()
  private generation = { voice: 0, effects: 0, mechanics:0 }
  private mix?: Mixer
  private stream=new Soundtrack()
  private chat=false
  private index=0
  private draw=0
  private effectTimer=0
  private scheduled=new Set<number>()
  private opportunity=0
  private atTable=false

  setAtTable(active: boolean) {
    this.atTable=active
    if (active && this.mix && this.context) this.warmTracks(this.mix)
  }

  setScene(scene:Scene,air:Ambience){this.stream.setScene(scene,air)}
  conversation(enabled:boolean){
    this.chat=enabled
    this.stream.conversation(enabled)
    this.levels()
  }

  private volume(track:Track){
    return (this.mix?.levels[bus(track)]??0)/100*tracks[track].volume*(this.chat?(track==='voice'?.68:.52):1)
  }
  private levels(){
    this.active.forEach(({gain,track})=>{
      if(this.context)setGain(gain.gain,this.volume(track),this.context.currentTime,.02)
    })
    this.players.forEach((player,track)=>player.volume(this.volume(track)))
  }

  // Use a single context unlocked by a user gesture, including after refresh.
  unlock(mix: Mixer) {
    this.mix = mix
    if (!mix.voice && !mix.effects && !mix.music && !mix.nature) return
    try {
      if (typeof AudioContext !== 'undefined') this.context ??= new AudioContext()
      if (this.context && this.context.state !== 'running') void this.context.resume().catch(() => {})
      this.stream.start(mix,this.context)
      this.warmTracks(mix)
    } catch { /* Text and on-table feedback remain available. */ }
  }

  private warmTracks(mix: Mixer) {
    for (const track of ['effects','mechanics','voice'] as const) {
      if (!mix[bus(track)] || !mix.levels[bus(track)]) continue
      if (this.context) {
        // The lobby needs button cues only. Load the other two reels once
        // seated, or on explicit preview. MediaTrack still needs a gesture.
        if (this.atTable || track==='effects') void this.load(track).catch(() => {})
      } else if (!this.players.has(track)) {
        const player=new MediaTrack(tracks[track])
        player.volume(this.volume(track))
        this.players.set(track,player)
      }
    }
  }

  private load(track: Track) {
    const context = this.context!
    let pending = this.buffers.get(track)
    if (!pending) {
      pending = fetch(tracks[track].url, { credentials: 'omit', priority: 'low' })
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
      if (name.track === track) {
        source.stop()
        this.active.delete(source)
      }
    }
  }

  configure(mix: Mixer) {
    this.mix = mix
    this.stream.configure(mix)
    this.levels()
    if (!mix.voice) this.stop('voice')
    if (!mix.effects) {this.stop('effects');this.stop('mechanics')}
  }

  stopCues() {
    this.stop('voice')
    this.stop('effects')
    this.stop('mechanics')
    for (const id of this.scheduled) window.clearTimeout(id)
    this.scheduled.clear()
    this.opportunity++
  }

  silence(){ this.stopCues(); this.stream.pause() }
  resume(){ this.stream.resume() }

  destroy() {
    this.stopCues()
    this.stream.destroy()
    void this.context?.close().catch(() => {})
    this.context = undefined
    this.buffers.clear()
    this.players.forEach(player => player.destroy())
    this.players.clear()
  }

  private async sample(track: Track, slot: number, delay = 0, balance=0, gainScale=1, rate=1) {
    const context = this.context
    if (!this.mix?.[bus(track)] || !this.mix.levels[bus(track)] || document.hidden) return false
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
      node.playbackRate.value = spec.rate*rate
      gain.gain.value = this.volume(track)*gainScale
      const pan=balance && context.createStereoPanner ? context.createStereoPanner():undefined
      if(pan){
        pan.pan.value=balance
        node.connect(pan).connect(gain)
      } else node.connect(gain)
      gain.connect(context.destination)
      this.active.set(node, {track,gain,pan})
      node.onended = () => {
        this.active.delete(node)
        node.disconnect()
        gain.disconnect()
        pan?.disconnect()
      }
      node.start(context.currentTime + Math.max(0,delay-(performance.now()-start)/1000), slot * spec.slot, spec.slot)
      return true
    } catch { return false }
  }

  feedback(name:keyof typeof hits){
    if(name==='tap'){
      const now=performance.now()
      if (this.effectTimer && now-this.effectTimer<85) return
      this.effectTimer=now
    }
    void this.sample('effects',hits[name])
  }

  private later(ms:number,fn:()=>void) {
    const id=window.setTimeout(()=>{
      this.scheduled.delete(id)
      if(!document.hidden)fn()
    },ms)
    this.scheduled.add(id)
  }
  private dealing=false
  dealBeat(beat:number,duration:number){
    this.dealing=true
    if(duration<1500){
      if(beat===4)void this.sample('effects',8,0,0,.74,1.46)
      if(beat===6)void this.sample('effects',9,0,0,.54,1.45)
      return
    }
    const speed=duration>5000?1:1.68
    // Each cue is tied to a visible machine event. An accelerated opening
    // uses fewer layers so that the motor never buries the dice.
    if(beat===0 && speed===1)void this.sample('mechanics',0)
    if(beat===1)void this.sample('mechanics',1,0,0,.92,speed)
    if(beat===2 && speed===1)void this.sample('mechanics',2,0,0,.82)
    if(beat===3)void this.sample('mechanics',3,0,0,1,speed)
    if(beat===4)void this.sample('mechanics',4,0,0,1,speed)
    if(beat===5)void this.sample('effects',10)
    if(beat===6 && speed!==1)void this.sample('effects',9)
    if(beat===7)void this.sample('mechanics',6,0,0,.92,speed)
  }
  packet(batch:number,seat:number){
    if(this.context && batch%2===0)void this.sample('mechanics',5,0,panFor(seat,0),.60,.92+batch%5*.04)
  }
  endOpening(){
    if(!this.dealing)return
    this.dealing=false
    this.stop('mechanics')
  }
  rollForDealer(){
    void this.sample('mechanics',4,0,0,.92,1.51)
  }
  opening(){
    void this.sample('effects',8)
    this.later(475,()=>void this.sample('effects',9))
  }
  play(cue:Cue,you=0,animated=true,points=0,canWin=false,physical=false) {
    const turn=++this.opportunity
    const dir=cue.action ? panFor(cue.action.seat,you):0
    const wait=animated && cue.effect===1?(physical?.231:.166):0
    if(cue.effect===1){
      const index=this.index++%4
      if(physical && index===3)void this.sample('mechanics',12,wait,dir,.76)
      else void this.sample('effects',[1,5,6,1][index],wait,dir)
      if(physical && this.context)void this.sample('mechanics',10,0,dir,.38)
    }else if(cue.effect===4) {
      const victory=()=>{
        if(turn!==this.opportunity)return
        void this.sample('effects',4)
        if(points>=13 && this.context){
          void this.sample('effects',15)
          this.later(315,()=>void this.sample('effects',14))
        }
      }
      if(physical && animated){
        void this.sample('mechanics',8,.305,dir,.87,1.32)
        this.later(1160,victory)
      }else victory()
    }else if(cue.effect!==undefined){
      const action=cue.action?.kind
      if(physical && action==='补杠')void this.sample('mechanics',7,.29,dir)
      else void this.sample('effects',cue.call===40?11:cue.effect,physical && action?.endsWith('杠')?.13:0,dir)
      if(physical && cue.effect===2 && this.context)void this.sample('mechanics',5,.28,dir)
    }
    if(cue.draw!==undefined){
      const slot=this.draw++%3,pan=panFor(cue.draw,you)
      const delay=cue.effect===undefined?0:cue.effect===3?.41:.279
      if(physical && slot===2)void this.sample('mechanics',11,delay,pan)
      else void this.sample('effects',slot===1?7:0,delay,pan)
    }
    if(canWin && this.context)this.later(515,()=>{
      if(turn===this.opportunity)this.feedback('ready')
    })
    if(cue.call!==undefined && this.mix?.voice && this.mix.levels.voice) {
      this.stream.duck(900+wait*1000)
      void this.sample('voice',cue.call,wait+.058)
    } else if(cue.effect===4) this.stream.duck(1400)
  }

  async preview(mix:Mixer) {
    this.unlock(mix)
    const clips=[]
    if (mix.effects && mix.levels.effects) clips.push(this.sample('effects',1))
    if (mix.voice && mix.levels.voice) {
      this.stream.duck(1000)
      clips.push(this.sample('voice',31,.1))
    }
    return (await Promise.all(clips)).every(Boolean)
  }
}
