import { decodeVoice, downsample, encodeVoice, frameMs, frameSize, sampleRate } from './voiceCodec'
import captureURL from './voice-capture.js?url&no-inline'
import type { VoiceBatch, VoiceCommand } from './protocol'

export type VoiceLink=(cmd:VoiceCommand,signal?:AbortSignal)=>Promise<VoiceBatch>
export class Call {
  link:VoiceLink
  fail:(message:string)=>void
  talking:(seats:number[])=>void
  context=new AudioContext({latencyHint:'interactive'})
  channel=Array.from(crypto.getRandomValues(new Uint8Array(12)),n=>n.toString(16).padStart(2,'0')).join('')
  private muted=new Set<number>()
  private outputs=new Map<number,{gain:GainNode;end:number}>()
  private packets:string[]=[]
  private seq=0
  private cursor=0
  private stopped=false
  private joined=false
  private capture?:AudioWorkletNode
  private input?:MediaStream
  private source?:MediaStreamAudioSourceNode
  private filter?:BiquadFilterNode
  private compact=false
  private worklet?:Promise<void>
  private timer?:number
  private pending=new Set<AbortController>()
  private alive=Date.now()
  private activeSpeech=''
  constructor(link:VoiceLink,fail:(s:string)=>void,talking:(seats:number[])=>void){
    this.link=link
    this.fail=fail
    this.talking=talking
  }
  private command(action:VoiceCommand['action']):VoiceCommand {
    return {op:'voice',action,channel:this.channel,seq:++this.seq}
  }
  async start(){
    const [,result]=await Promise.all([this.context.resume(),this.link(this.command('join'),AbortSignal.timeout(4000)).then(batch=>{
      this.joined=true
      if (this.stopped) this.hangup()
      return batch
    })])
    if(this.stopped) return
    this.cursor=result.cursor
    this.alive=Date.now()
    if(!this.stopped) this.timer=window.setInterval(()=>this.tick(),frameMs)
  }
  async speak(){
    if (!navigator.mediaDevices?.getUserMedia || !this.context.audioWorklet) throw Error('此浏览器暂不支持开麦，请使用只听模式。')
    const stream=await navigator.mediaDevices.getUserMedia({video:false,audio:{
      echoCancellation:true,noiseSuppression:true,autoGainControl:true,channelCount:1,
    }})
    if (this.stopped || document.hidden) {stream.getTracks().forEach(track=>track.stop());return}
    this.input=stream
    try {
      await this.context.resume()
      this.worklet??=this.context.audioWorklet.addModule(captureURL)
      await this.worklet
      if (this.stopped || stream!==this.input) return
      const node=new AudioWorkletNode(this.context,'mahjong-capture',{
        processorOptions:{size:frameSize,rate:sampleRate},outputChannelCount:[1],
      })
      this.capture=node
      const source=this.context.createMediaStreamSource(stream)
      this.source=source
      const filter=this.context.createBiquadFilter()
      filter.type='lowpass'
      this.filter=filter
      this.bandwidth(this.compact)
      source.connect(filter).connect(node).connect(this.context.destination)
      node.port.onmessage=e=>{
        if (node!==this.capture || document.hidden) return
        this.packets.push(encodeVoice(this.compact?downsample(e.data):e.data))
        if (this.packets.length>2) this.packets.shift()
      }
      stream.getAudioTracks()[0].onended=()=>this.fail('麦克风已断开，请重新加入。')
    } catch {
      this.silence()
      throw Error('麦克风初始化失败，可以继续只听。')
    }
  }
  bandwidth(compact:boolean) {
    this.compact=compact
    if (this.filter) this.filter.frequency.value=compact?3300:5100
  }
  silence(){
    this.packets=[]
    if(this.capture) {
      this.capture.port.onmessage=null
      this.capture.port.close()
      this.capture.disconnect()
    }
    this.source?.disconnect()
    this.input?.getTracks().forEach(track=>{track.onended=null;track.stop()})
    this.capture=undefined
    this.source=undefined
    this.filter=undefined
    this.input=undefined
  }
  mute(seat:number,muted:boolean){
    if (muted) this.muted.add(seat)
    else this.muted.delete(seat)
    const output=this.outputs.get(seat)
    if(output) output.gain.gain.value=muted?0:.78
  }
  private play({packet,from}:VoiceBatch['frames'][number]){
    if (this.muted.has(from) || this.context.state!=='running') return
    const ctx=this.context
    if(!this.outputs.has(from)){
      const gain=ctx.createGain()
      gain.gain.value=.78
      gain.connect(ctx.destination)
      this.outputs.set(from,{gain,end:0})
    }
    const lane=this.outputs.get(from)!
    if(lane.end>ctx.currentTime+.42) return
    const samples=decodeVoice(packet)
    const buffer=ctx.createBuffer(1,samples.length,samples.length===frameSize?sampleRate:8000)
    buffer.getChannelData(0).set(samples)
    const source=ctx.createBufferSource()
    source.buffer=buffer
    source.connect(lane.gain)
    const start=lane.end>ctx.currentTime?lane.end:ctx.currentTime+.07
    source.start(start)
    lane.end=start+buffer.duration
  }
  private async tick() {
    if (this.stopped || document.hidden) return
    if (Date.now()-this.alive>3200 || this.context.state!=='running') {
      this.fail('语音连接中断，已退出语音。')
      return
    }
    if(this.pending.size>=3) return
    const controller=new AbortController()
    this.pending.add(controller)
    const timeout=window.setTimeout(()=>controller.abort(),1200)
    try {
      const batch=await this.link({...this.command('sync'),after:this.cursor,mic:!!this.capture,packet:this.packets.shift()},controller.signal)
      if (this.stopped || document.hidden) return
      this.alive=Date.now()
      for(const f of batch.frames) if(f.id>this.cursor) this.play(f)
      this.cursor=Math.max(this.cursor,batch.cursor)
      const seats=[...this.outputs].filter(([i,o])=>!this.muted.has(i) && o.end>this.context.currentTime).map(([i])=>i)
      if (this.activeSpeech!==seats.join()) {
        this.activeSpeech=seats.join()
        this.talking(seats)
      }
    } catch { /* No replay of late audio. A prolonged loss closes the channel. */ }
    finally { clearTimeout(timeout);this.pending.delete(controller) }
  }
  private hangup(){
    if(this.joined) void this.link(this.command('leave')).catch(()=>{})
  }
  close(){
    if(this.stopped) return
    this.stopped=true
    window.clearInterval(this.timer)
    this.pending.forEach(controller=>controller.abort())
    this.silence()
    this.hangup()
    void this.context.close().catch(()=>{})
  }
}
