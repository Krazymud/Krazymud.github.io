// Playwright installs this in the synthetic test pages only. Observe source
// output without creating an extra audible connection to the destination.
export function observeAudio(disableWebAudio) {
  if (disableWebAudio) {
    for (const name of ['AudioContext','webkitAudioContext','AudioBufferSourceNode'])
      Object.defineProperty(window,name,{value:undefined,configurable:true})
  }
  const mode=typeof AudioContext==='function'?'webaudio':'native'
  const clipOf=src=>src.match(/\/(riverside|lanterns|jade|bamboo|pong|kong|hu|mew|draw|drop)-/)?.[1]
  const entries=[], errors=[]
  if (mode==='webaudio') {
    // The two voice reels have the same length. Track which file is actually
    // decoded instead of inferring the speaker just from a 14-second duration.
    const clipIds=new WeakMap()
    const read=Response.prototype.arrayBuffer
    Response.prototype.arrayBuffer=async function(){
      const buf=await read.call(this)
      const clip=clipOf(this.url)
      if(clip)clipIds.set(buf,clip)
      return buf
    }
    const decode=AudioContext.prototype.decodeAudioData
    AudioContext.prototype.decodeAudioData=function(bytes,...rest){
      const clip=clipIds.get(bytes)
      const promise=decode.call(this,bytes,...rest)
      if(clip)promise.then(data=>clipIds.set(data,clip),e=>errors.push(clip+' '+e.name))
      return promise
    }
    const start=AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start=function(...args){
      const clip=clipIds.get(this.buffer)
      if(!clip)return start.apply(this,args)
      const ctx=this.context
      const from=Math.max(ctx.currentTime,args[0]||0)
      const event={clip,duration:this.buffer.duration,offset:args[1]||0,loop:this.loop,
        length:args[2],peak:0,advance:0}
      const analyser=ctx.createAnalyser()
      analyser.fftSize=2048
      const pcm=new Float32Array(analyser.fftSize)
      this.connect(analyser)
      const result=start.apply(this,args)
      entries.push(event)
      const stop=()=>{
        clearInterval(timer)
        this.removeEventListener('ended',stop)
        this.disconnect(analyser)
      }
      const timer=setInterval(()=>{
        if(ctx.state==='closed'||ctx.currentTime-from>2.4){stop();return}
        if(ctx.state!=='running'||ctx.currentTime<=from)return
        event.advance=ctx.currentTime-from
        analyser.getFloatTimeDomainData(pcm)
        for(const v of pcm)event.peak=Math.max(event.peak,Math.abs(v))
      },20)
      this.addEventListener('ended',stop,{once:true})
      return result
    }
  } else {
    const play=HTMLMediaElement.prototype.play
    const tracked=new WeakMap()
    HTMLMediaElement.prototype.play=function(){
      const clip=clipOf(this.src||this.currentSrc||'')
      if(!clip)return play.call(this)
      const event={clip,loop:this.loop,maxReadyState:this.readyState,advance:0}
      entries.push(event)
      if(!tracked.has(this)){
        const sample=ev=>{
          const e=tracked.get(this)
          e.maxReadyState=Math.max(this.readyState,e.maxReadyState)
          if(ev.type==='error'){e.error='media-'+this.error?.code;return}
          // WebKit may emit its only playing event while a reused reel is
          // still muted for the seek. Remember the event, but only measure
          // from the first audible position after it, never during the seek.
          if(ev.type==='playing')e.started=true
          if(!e.started)return
          if(this.readyState<2||this.paused||this.seeking||this.muted||this.volume<=0)return
          e.offset??=this.currentTime
          e.duration=this.duration
          if(ev.type==='timeupdate'&&e.offset!==undefined)e.advance=Math.max(e.advance,this.currentTime-e.offset)
        }
        for(const type of ['loadedmetadata','canplay','playing','seeked','volumechange','timeupdate','error'])this.addEventListener(type,sample)
      }
      tracked.set(this,event)
      const result=play.call(this)
      result.then(()=>event.playResolved=true,e=>event.error=e.name)
      return result
    }
  }
  window.__mjAudio={
    nextId:()=>entries.length,
    diagnose:()=>({mode,errors,entries}),
    check(spec){
      for(const e of entries.slice(spec.minId??0)){
        if(e.clip!==spec.clip||e.loop!==spec.loop||e.error)continue
        if(!Number.isFinite(e.duration)||e.duration<spec.minDuration||e.duration>spec.maxDuration)continue
        if(mode==='native'&&!e.playResolved)continue
        if(spec.offset!==undefined){
          if(!Number.isFinite(e.offset))continue
          if(Math.abs(e.offset-spec.offset)>.25||e.offset+e.advance>spec.offset+2.1)
            return {fatal:true,reason:'Wrong voice position '+JSON.stringify(e)}
          if(mode==='webaudio'&&!(e.length>=1.5&&e.length<=2))continue
        }
        if(mode==='webaudio'&&e.peak<.001)continue
        if(e.advance>=spec.minAdvance)return {ok:true,mode,duration:e.duration,offset:e.offset,advance:+e.advance.toFixed(3)}
      }
      return {ok:false}
    },
  }
}

export async function verifyAudioClip(page,spec,timeoutMs=5400) {
  const deadline=Date.now()+timeoutMs
  while(Date.now()<deadline){
    const observed=await page.evaluate(x=>window.__mjAudio.check(x),spec)
    if(observed.ok||observed.fatal)return observed
    await page.waitForTimeout(80)
  }
  return {ok:false}
}

export function classifyAudioFailure(diag,hits,clip){
  // Only a genuine lack of native media support may be reported as unverified.
  // A missing clip, wrong offset, silence or missing cue always fails.
  const requested=diag.entries.filter(e=>e.clip===clip)
  const delivered=hits.some(h=>h.path.includes('/'+clip+'-')&&h.method==='GET'&&[200,206].includes(h.status))
  if(diag.mode==='native'&&requested.length&&delivered&&
    requested.every(e=>e.maxReadyState===0&&e.offset===undefined&&
       (!e.error||['NotSupportedError','AbortError','media-4'].includes(e.error)))&&
    !diag.entries.some(e=>e.advance>0)){
    return {envBlocked:true,reason:'Native media did not start despite successful HTTP delivery'}
  }
  return {envBlocked:false,reason:'Playback failed for '+clip+' '+JSON.stringify(diag)}
}
