// Runs on the audio rendering thread. Convert the filtered microphone input
// into mono packets without ever connecting a live monitor to the speakers.
class MahjongCapture extends AudioWorkletProcessor {
  constructor({processorOptions:{size,rate}}) {
    super()
    this.rate=rate
    this.buffer=new Float32Array(size)
    this.offset=this.phase=this.energy=0
  }
  process(inputs) {
    const channel=inputs[0]?.[0]
    if (!channel) return true
    for (const sample of channel) {
      this.phase+=this.rate
      if (this.phase<sampleRate) continue
      this.phase-=sampleRate
      this.buffer[this.offset++]=sample
      this.energy+=sample*sample
      if (this.offset===this.buffer.length) {
        if (this.energy/this.offset>0.000001) this.port.postMessage(this.buffer)
        this.offset=this.energy=0
      }
    }
    return true
  }
}
registerProcessor('mahjong-capture',MahjongCapture)
