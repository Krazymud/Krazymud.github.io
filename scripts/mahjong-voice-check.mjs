// Loopback only. Replace the input device with a deterministic signal; use the
// real capture worklet, transport, decoder, jitter queue and output graph.
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { once } from 'node:events'
import { chromium, webkit } from 'playwright'
import { createTableServer } from '../mahjong-server/main.ts'
import { chooseDealer } from './lib/mahjong-draw.mjs'
const engine=process.argv.includes('--webkit')?webkit:chromium
const browser=await engine.launch(existsSync(engine.executablePath())?{executablePath:engine.executablePath()}:{channel:'chrome'})
const server=createTableServer()
server.listen(0,'127.0.0.1')
await once(server,'listening')
const origin='http://127.0.0.1:'+server.address().port
const errors=[]
const clicks=(p,s)=>p.getByRole('button',{name:s,exact:true}).click()
async function open(code='') {
  const p=await browser.newPage({viewport:{width:844,height:390},hasTouch:true,isMobile:true})
  p.setDefaultTimeout(8000)
  p.on('pageerror',e=>errors.push(e.message))
  p.on('response',res=>{if(res.status()>=400)errors.push(res.status())})
  await p.addInitScript(()=>{
    window.testSound={mic:0,received:0,compact:0,requests:0}
    const out=window.testSound
    const send=window.fetch
    window.fetch=function(input,init){
      if (String(input).includes('/mahjong/api') && JSON.parse(init.body).op==='voice') out.requests++
      return send.call(this,input,init)
    }
    Object.defineProperty(document,'fullscreenEnabled',{configurable:true,value:false})
    Object.defineProperty(navigator,'mediaDevices',{value:{async getUserMedia(){
      out.mic++
      if(out.reject) throw new DOMException('denied','NotAllowedError')
      const ctx=new AudioContext()
      const tone=ctx.createOscillator()
      tone.frequency.value=460
      const dest=ctx.createMediaStreamDestination()
      tone.connect(dest)
      tone.start()
      await ctx.resume()
      out.track=dest.stream.getAudioTracks()[0]
      return dest.stream
    }}})
    if(!window.AudioContext) return
    const start=AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start=function(...args){
      if (this.buffer?.sampleRate===8000 && this.buffer.length===1280 &&
        this.buffer.getChannelData(0).some(s=>Math.abs(s)>.04)) out.compact++
      if (this.buffer?.sampleRate===12000 && this.buffer.length===1920 &&
        this.buffer.getChannelData(0).some(s=>Math.abs(s)>.04)) out.received++
      return start.apply(this,args)
    }
    Object.defineProperty(window,'speechSynthesis',{configurable:true,value:{
      cancel(){},speak(phrase){out.phrase=phrase.text},
    }})
    Object.defineProperty(window,'SpeechSynthesisUtterance',{configurable:true,value:class { constructor(text){this.text=text} }})
  })
  await p.goto(origin+'/mahjong'+(code?'?room='+code:''))
  await p.locator('button[type=submit]').click()
  await p.locator('.seating').waitFor()
  return p
}
async function exercise() {
  const a=await open()
  const code=await a.locator('.invite strong').innerText()
  const b=await open(code)
  const four=process.argv.includes('--four')
  const extras=four?[await open(code),await open(code)]:[]
  for(const p of extras) await clicks(p,'准备')
  await clicks(b,'准备')
  await clicks(a,'开始对局')
  await chooseDealer(a,b,...extras)
  await b.locator('.table').waitFor()
  await clicks(a,'好友语音')
  assert.equal(await a.evaluate(()=>testSound.requests),0)
  await clicks(a,'加入语音 · 只听')
  if (!await a.evaluate(()=>!!window.AudioContext)) {
    await a.getByText(/此浏览器不支持实时语音/).waitFor()
    assert.equal(await a.evaluate(()=>testSound.requests+testSound.mic),0)
    await clicks(a,'等我一下')
    await b.locator('[data-signal=minute]').waitFor()
    assert.deepEqual(errors,[])
    console.log(engine.name(),'no Web Audio in this engine, tested unsupported notice and text fallback only')
    return
  }
  await clicks(b,'好友语音')
  await clicks(b,'加入语音 · 只听')
  await b.getByText('开启麦克风').waitFor()
  assert.equal(await b.evaluate(()=>testSound.mic),0)
  await clicks(a,'开启麦克风')
  await a.getByText('关闭麦克风').waitFor()
  await b.waitForFunction(()=>testSound.received>=3)
  if (four) {
    for(const p of extras) {
      await clicks(p,'好友语音')
      await clicks(p,'加入语音 · 只听')
      await clicks(p,'开启麦克风')
    }
    await clicks(b,'开启麦克风')
    for(const p of [a,b,...extras]) await p.waitForFunction(()=>testSound.compact>=8)
    await a.locator('.voice-list>div[data-speaking=true]').nth(2).waitFor()
    for(const p of [a,b,...extras]) {
      await clicks(p,'退出语音')
      assert.equal(await p.evaluate(()=>testSound.track.readyState),'ended')
    }
    assert.deepEqual(errors,[])
    console.log(engine.name(),'four seats sending concurrently, compact sound and four track releases passed')
    return
  }
  if (process.argv.includes('--shots')) await b.screenshot({path:'scripts/.cache/party-voice.png'})
  await clicks(b,'单独静音')
  const count=await b.evaluate(()=>testSound.received)
  await b.waitForTimeout(750)
  assert.equal(await b.evaluate(()=>testSound.received),count)
  await clicks(b,'取消静音')
  await b.waitForFunction(n=>testSound.received>n,count)
  await clicks(a,'关闭麦克风')
  assert.equal(await a.evaluate(()=>testSound.track.readyState),'ended')
  await b.evaluate(()=>{testSound.reject=true})
  await clicks(b,'开启麦克风')
  await b.getByText(/未能开启麦克风/).waitFor()
  await b.evaluate(()=>{testSound.reject=false})
  await clicks(b,'开启麦克风')
  await a.waitForFunction(()=>testSound.received>=2)
  await clicks(a,'打得漂亮')
  await b.waitForFunction(()=>testSound.phrase==='打得漂亮')
  await b.evaluate(()=>window.dispatchEvent(new Event('pagehide')))
  await b.getByText('加入语音 · 只听').waitFor()
  assert.equal(await b.evaluate(()=>testSound.track.readyState),'ended')
  await clicks(a,'好友语音')
  await clicks(a,'退出语音')
  assert.deepEqual(errors,[])
  console.log(engine.name(),'two-way encoded sound, receive-only, refusal, track release, peer mute, quick phrase, pagehide passed')
}
try {
  await exercise()
}finally{
  await browser.close()
  server.closeAllConnections()
  server.close()
}
