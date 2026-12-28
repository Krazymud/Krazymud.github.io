// Independent 160 ms mono packets, 12 kHz IMA ADPCM. Each carries its own
// predictor and step index so a late or missing frame cannot corrupt the next.
export const sampleRate=12000
export const frameSize=1920
export const frameMs=frameSize/sampleRate*1000
export const compactSize=1280
// If at least three people join the voice channel, reduce the sample rate
// after low-pass filtering. The packet duration stays at 160 ms.
export function downsample(samples:Float32Array) {
  const compact=new Float32Array(compactSize)
  for (let i=0,j=0;i<samples.length;i+=3,j+=2) {
    compact[j]=(2*samples[i]+samples[i+1])/3
    compact[j+1]=(samples[i+1]+2*samples[i+2])/3
  }
  return compact
}
const steps=[
  7,8,9,10,11,12,13,14,16,17,19,21,23,25,28,31,34,37,41,45,50,55,60,66,73,80,88,97,
  107,118,130,143,157,173,190,209,230,253,279,307,337,371,408,449,494,544,598,658,724,
  796,876,963,1060,1166,1282,1411,1552,1707,1878,2066,2272,2499,2749,3024,3327,3660,
  4026,4428,4871,5358,5894,6484,7132,7845,8630,9493,10442,11487,12635,13899,15289,
  16818,18500,20350,22385,24623,27086,29794,32767,
]
const adjustments=[-1,-1,-1,-1,2,4,6,8]
const clamp=(n:number)=>Math.max(-32768,Math.min(32767,n))
const pcm=(n:number)=>clamp(Math.round(n*32768))
function step(state:{value:number;index:number},code:number) {
  const s=steps[state.index]
  const diff=(s>>3)+(code&4?s:0)+(code&2?s>>1:0)+(code&1?s>>2:0)
  state.value=clamp(state.value+((code&8)?-diff:diff))
  state.index=Math.min(88,Math.max(0,state.index+adjustments[code&7]))
}

export function encodeVoice(samples:Float32Array) {
  if (samples.length!==frameSize && samples.length!==compactSize) throw Error('语音长度无效')
  const bytes=new Uint8Array(3+samples.length/2)
  const state={value:pcm(samples[0]),index:32}
  bytes[0]=state.value
  bytes[1]=state.value>>8
  bytes[2]=state.index
  for (let i=0;i<samples.length;i++) {
    const d=pcm(samples[i])-state.value
    const code=(d<0?8:0)|Math.min(7,Math.floor(4*Math.abs(d)/steps[state.index]))
    step(state,code)
    bytes[3+(i>>1)]|=code<<((i%2)*4)
  }
  return btoa(String.fromCharCode(...bytes))
}
export function decodeVoice(data:string) {
  const raw=atob(data)
  if (raw.length!==3+frameSize/2 && raw.length!==3+compactSize/2) throw Error('语音长度无效')
  const state={value:((raw.charCodeAt(1)<<8|raw.charCodeAt(0))<<16)>>16,index:Math.min(88,raw.charCodeAt(2))}
  const samples=new Float32Array((raw.length-3)*2)
  for (let i=0;i<samples.length;i++) {
    step(state,(raw.charCodeAt(3+(i>>1))>>((i%2)*4))&15)
    samples[i]=state.value/32768
  }
  return samples
}

// Packed downlink: cursor, then (frame id, sending seat, length, ADPCM).
export function readBatch(data:ArrayBuffer) {
  const view=new DataView(data)
  const frames=[]
  for (let p=4;p<view.byteLength;) {
    const id=view.getUint32(p)
    const from=view.getUint8(p+4)
    const length=view.getUint16(p+5)
    if ((length!==643 && length!==963) || from>3) throw Error('语音帧无效')
    frames.push({id,from,packet:btoa(String.fromCharCode(...new Uint8Array(data,p+7,length)))})
    p+=length+7
  }
  return {cursor:view.getUint32(0),frames}
}
