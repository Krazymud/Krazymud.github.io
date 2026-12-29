import brook from './sounds/brook.mp3'
import market from './sounds/lanterns.mp3'
import winter from './sounds/plum.mp3'
import water from './sounds/water.mp3'
import rain from './sounds/rain.mp3'
import grove from './sounds/grove.mp3'
import shore from './sounds/shore.mp3'
import type {Ambience} from './salon/venues'
const air={water,rain,grove,shore}

export const themes={
  bamboo:{url:brook,name:'溪上闲局'},
  lantern:{url:market,name:'灯影小集'},
  snow:{url:winter,name:'梅下听雪'},
} as const
export type Scene=keyof typeof themes
export type SoundGroup='voice'|'effects'|'music'|'nature'
export type Mixer=Record<SoundGroup,boolean>&{levels:Record<SoundGroup,number>}
type Layer='music'|'nature'
type Stream={el:HTMLAudioElement;gain?:GainNode;source?:MediaElementAudioSourceNode;url:string;blocked:boolean}

export function setGain(param:AudioParam,value:number,time:number,speed=.07) {
  param.cancelScheduledValues(time)
  param.setTargetAtTime(value,time,speed)
}

// Stream only the selected music. Decoding all three in memory would cost
// more than the rest of the game on a phone. The same context mixes the cues.
export class Soundtrack {
  private streams=new Map<Layer,Stream>()
  private scene:Scene='bamboo'
  private nature:Ambience='water'
  private ready=false
  private context?:AudioContext
  private mix?:Mixer
  private chat=false
  private ducked=false
  private duckTimer=0
  private retired=new Map<Stream,number>()

  setScene(scene:Scene,nature:Ambience='water') {
    if (scene===this.scene && nature===this.nature) return
    this.nature=nature
    this.scene=scene
    this.update()
  }
  conversation(joined:boolean) {
    this.chat=joined
    this.levels()
  }
  start(mix:Mixer,ctx?:AudioContext){
    this.context=ctx
    if (!this.ready || this.mix!==mix) {
      this.ready=true
      this.mix=mix
      this.update()
    } else {
      for (const [layer,s] of this.streams) {
        if(s.blocked && mix[layer] && mix.levels[layer]>0 && !document.hidden) this.play(s)
      }
    }
  }
  private play(stream:Stream){
    stream.blocked=false
    void stream.el.play().catch(()=>{stream.blocked=true})
  }
  private make(url:string,layer:Layer) {
    const el=new Audio()
    el.dataset.group=layer
    el.loop=true
    el.src=url
    el.preload='auto'
    const stream:Stream={el,url,blocked:false}
    const ctx=this.context
    if(ctx && typeof ctx.createMediaElementSource==='function'){
      try {
        const gain=ctx.createGain()
        gain.gain.value=0
        stream.source=ctx.createMediaElementSource(el)
        stream.source.connect(gain).connect(ctx.destination)
        stream.gain=gain
      } catch { /* Volume on the media element is the fallback. */ }
    }
    this.streams.set(layer,stream)
    return stream
  }
  private volume(layer:Layer) {
    const level=(this.mix?.levels[layer]??0)/100
    const focus=this.chat?.18:this.ducked?.31:1
    return level*focus*(layer==='music'?.65:.83)
  }
  private adjust(stream:Stream,value:number,speed=.075) {
    if (stream.gain && this.context) setGain(stream.gain.gain,value,this.context.currentTime,speed)
    else stream.el.volume=value
  }
  private levels(){
    for(const [key,s] of this.streams) this.adjust(s,this.volume(key),this.ducked || this.chat?.045:.19)
  }
  duck(ms:number) {
    if (!this.streams.size) return
    window.clearTimeout(this.duckTimer)
    this.ducked=true
    this.levels()
    this.duckTimer=window.setTimeout(()=>{this.ducked=false;this.levels()},ms)
  }
  private dispose(s:Stream){
    s.el.pause()
    s.source?.disconnect()
    s.gain?.disconnect()
    s.el.removeAttribute('src')
    s.el.load()
    this.retired.delete(s)
  }
  private update(){
    if (!this.ready || !this.mix || document.hidden) return
    for (const layer of ['music','nature'] as const) {
      const url=layer==='music'?themes[this.scene].url:air[this.nature]
      let stream=this.streams.get(layer)
      if (stream && stream.url!==url) {
        const old=stream
        this.adjust(old,0,.065)
        this.retired.set(old,window.setTimeout(()=>this.dispose(old),360))
        this.streams.delete(layer)
        stream=undefined
      }
      if (!this.mix[layer] || !this.mix.levels[layer]) {
        stream?.el.pause()
        continue
      }
      const s=stream??this.make(url,layer)
      this.adjust(s,this.volume(layer))
      if(s.el.paused) this.play(s)
    }
  }
  configure(mix:Mixer) {
    this.mix=mix
    this.update()
  }
  pause() {
    window.clearTimeout(this.duckTimer)
    this.ducked=false
    this.streams.forEach(s=>s.el.pause())
    this.retired.forEach((id,s)=>{window.clearTimeout(id);this.dispose(s)})
  }
  resume() { this.update() }
  destroy(){
    this.pause()
    this.streams.forEach(s=>this.dispose(s))
    this.streams.clear()
    this.ready=false
    this.context=undefined
  }
}
