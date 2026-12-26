import { useEffect, useRef, useState } from 'react'
import { musicPlayer, musicQueue, playlist } from './playlist'
import { chaseInsight, type Match } from './engine'
import type { Seat } from './rules'
import type { Scene, TileBack } from './tableStyle'
import {
  createSceneAmbience,
  MATERIAL_ACOUSTICS,
  playDramaCue,
  playPropSound,
  playTableSting,
  SCENE_AMBIENCE_LABELS,
  type DramaSound,
  type PropSound,
  type StingKind,
} from './tableAmbience'
import music from './sounds/riverside.mp3'
import lanterns from './sounds/lanterns.mp3'
import draw from './sounds/draw.mp3'
import drop from './sounds/drop.mp3'
import jade from './sounds/jade.mp3'
import bamboo from './sounds/bamboo.mp3'
import pong from './sounds/pong.mp3'
import kong from './sounds/kong.mp3'
import hu from './sounds/hu.mp3'
import mew from './sounds/mew.mp3'

const assets={music,lanterns,jade,bamboo,pong,kong,hu,mew,draw,drop}
export type Asset=keyof typeof assets
const defaults={music:25,ambience:42,voice:82,effects:65}
export type Bus=keyof typeof defaults
export type Levels=typeof defaults
export type InitLevels=Pick<Levels,'music'|'voice'|'effects'>&{ambience?:number}
export type AudioIssue='unsupported'|'blocked'|'timeout'|'load'
export const calls=['碰','杠','胡了','自摸','抢杠胡'] as const
export type Call=typeof calls[number]
export type Cue={call:Call;seat:Seat;big?:boolean;added?:boolean}

const NATIVE_LOAD_TIMEOUT_MS=3500
const SLOT_CLIP_END_SEC=1.80
const SEEK_TOLERANCE_SEC=0.25

export function isInlineAudioAssets(sources:Record<Asset,string>=assets){
  return Object.values(sources).some(src=>src.startsWith('data:'))
}

// Only act on confirmed deltas. A proposed added kong can still be robbed.
// The player who passes on the rob is not the one who says "杠".
export function cueBetween(before:Match|null|undefined,game:Match|null|undefined):Cue|null {
  if(!game||!before||before.id!==game.id||before.revision>=game.revision||before.past.length!==game.past.length)return null
  const r=game.round,last=game.steps.at(-1)
  const win=r.wins.at(-1)
  if(win&&r.wins.length>before.round.wins.length)return {
    call:win.source==='抢杠'?'抢杠胡':win.source==='自摸'?'自摸':'胡了',
    seat:win.seat,big:win.points>=8,
  }
  const payment=r.payments.at(-1)
  if(payment&&payment.winIndex===undefined&&r.payments.length>before.round.payments.length)
    return payment.label==='补杠'?{seat:payment.seat,call:'杠',added:true}:{seat:payment.seat,call:'杠'}
  return last?.move.type==='pong'?{seat:last.seat,call:'碰'}:null
}

const prefKey='mj.mix.v1'
function validLevel(v:unknown):v is number{return Number.isInteger(v)&&(v as number)>=0&&(v as number)<=100}
function preferences():Levels{
  try{
    const saved=JSON.parse(localStorage.getItem(prefKey)??'null')
    if(!saved&&localStorage.getItem('mj.sound')==='off')return {music:0,ambience:0,voice:0,effects:0}
    if(saved&&validLevel(saved.music)&&validLevel(saved.voice)&&validLevel(saved.effects)){
      const allOff=!saved.music&&!saved.voice&&!saved.effects
      const ambience=validLevel(saved.ambience)?saved.ambience:allOff?0:defaults.ambience
      return {music:saved.music,ambience,voice:saved.voice,effects:saved.effects}
    }
  }catch{ /* Optional settings. */ }
  return {...defaults}
}

type Sample={name:Asset;channel:'voice'|'effects';delay:number;gain:number;slot?:number}
export function cueSamples(cue:Cue,voice:boolean){
  const index=calls.indexOf(cue.call),win=index>=2
  const actor=cue.seat===0?'jade':'bamboo'
  // A more animated take replaces the regular line instead of talking over it.
  const slot=cue.added&&index===1?7:cue.big&&(index===2||index===3)?index+3:index
  const samples:Sample[]=[
    {name:actor,channel:'voice',delay:.05,gain:1,slot},
    {name:index===0?'pong':index===1?'kong':'hu',channel:'effects',delay:0,gain:win ? .75 : .85},
  ]
  if(win)samples.push({name:'mew',channel:'effects',delay:voice&&slot===6 ? 1.53 : 1.08,gain:.54})
  return samples
}

function classifyMediaError(err:unknown,el?:HTMLAudioElement|null):AudioIssue{
  const name=(err as {name?:string}|null)?.name
  if(name==='NotAllowedError')return 'blocked'
  if(name==='NotSupportedError')return 'unsupported'
  if(el?.error?.code===4)return 'unsupported'
  return 'load'
}

function isIgnorablePlayError(err:unknown,interactive=false){
  const name=(err as {name?:string}|null)?.name
  if(name==='AbortError')return true
  return !interactive&&name==='NotAllowedError'
}

function clearElementHandlers(el:HTMLAudioElement){
  el.onloadedmetadata=null
  el.onloadeddata=null
  el.oncanplay=null
  el.onplaying=null
  el.onseeked=null
  el.ontimeupdate=null
  el.onended=null
  el.onerror=null
}

function discardElement(el:HTMLAudioElement){
  clearElementHandlers(el)
  try{el.pause()}catch{ /* Ignore pause errors on disposed elements. */ }
  try{el.removeAttribute('src')}catch{ /* Ignore attribute cleanup errors. */ }
}

export interface NativeMixerOptions {
  timeoutMs?: number
  sources?: Record<Asset,string>
  trackChanged?:(index:number)=>void
}

// Some desktop WebKit builds support native media playback only. Handle media
// errors, stalled readyState timeouts, delayed seeks to voice slots, stop
// invalidation, and clean retries without hanging or bleeding slot 0.
export function createNativeMixer(
  initial:InitLevels,
  unavailable:(issue:AudioIssue)=>void,
  options:NativeMixerOptions={},
){
  const timeoutMs=options.timeoutMs??NATIVE_LOAD_TIMEOUT_MS
  const sources=options.sources??assets
  const queue=musicQueue(options.trackChanged)
  const sounds=new Map<Asset,HTMLAudioElement>()
  const failedSounds=new Set<Asset>()
  const elementRun=new WeakMap<HTMLAudioElement,number>()
  const timers=new Set<number>()
  let bed:HTMLAudioElement|null=null
  let bedFailed=false
  let bedProgressed=false
  let bedSerial=0
  let bedTimer:number|null=null
  let levels:Levels={ambience:defaults.ambience,...initial},serial=0,elSeq=0,disposed=false,moodRate=1

  function addTimer(fn:()=>void,ms:number){
    const id=window.setTimeout(()=>{
      timers.delete(id)
      fn()
    },ms)
    timers.add(id)
    return id
  }
  function clearTimer(id:number|null){
    if(id===null)return
    window.clearTimeout(id)
    timers.delete(id)
  }
  function clearBedTimer(){
    if(bedTimer!==null){
      window.clearTimeout(bedTimer)
      bedTimer=null
    }
  }
  function createAudio(src:string,preload:'none'|'auto',loop=false):HTMLAudioElement|null{
    if(typeof Audio==='undefined'){
      unavailable('unsupported')
      return null
    }
    const el=new Audio(src)
    el.preload=preload
    el.loop=loop
    return el
  }
  function nextTrack(){
    if(disposed||!queue.advance())return
    bedSerial++
    clearBedTimer()
    bedProgressed=false
    if(bed){
      clearElementHandlers(bed)
      bed.pause()
      bed.src=sources[queue.current]
    }
    startBed(true)
  }
  function startBed(forceRetry=false,hidden=document.hidden){
    if(disposed)return
    if(!levels.music||hidden){
      bedSerial++
      clearBedTimer()
      if(bed){
        clearElementHandlers(bed)
        try{bed.pause()}catch{ /* Ignore. */ }
      }
      return
    }
    if(bedFailed&&!forceRetry)return
    if(!bed||bedFailed||bed.error){
      if(bed)discardElement(bed)
      bed=createAudio(sources[queue.current],'none')
      bedFailed=false
      bedProgressed=false
      if(!bed)return
    }
    const el=bed
    el.volume=Math.max(0,Math.min(1,levels.music/100))
    try{if(el.playbackRate!==moodRate)el.playbackRate=moodRate}catch{ /* Optional. */ }
    // Repeated taps during loading must not reset the start deadline.
    if(!el.paused&&!el.error&&(bedTimer!==null||(bedProgressed&&el.readyState>=2)))return
    const run=++bedSerial
    clearBedTimer()
    let settled=false
    let playingAt:number|null=null
    const finish=()=>{
      settled=true
      if(run===bedSerial)clearBedTimer()
    }
    const fail=(issue:AudioIssue)=>{
      if(settled||disposed||run!==bedSerial)return
      finish()
      bedFailed=true
      bedProgressed=false
      clearElementHandlers(el)
      try{el.pause()}catch{ /* Ignore. */ }
      if(issue==='load'||issue==='unsupported'){
        if(queue.advance(true)){startBed(true);return}
      }
      unavailable(issue)
    }
    const checkProgress=()=>{
      if(settled||disposed||run!==bedSerial)return
      if(playingAt!==null&&el.readyState>=2&&!el.paused&&(el.currentTime-playingAt>=0.04||el.currentTime<playingAt-0.5)){
        bedProgressed=true
        queue.playing()
        finish()
      }
    }
    el.onplaying=()=>{
      if(disposed||run!==bedSerial)return
      if(playingAt===null)playingAt=el.currentTime
      checkProgress()
    }
    el.onended=()=>{if(!disposed&&bedSerial===run)nextTrack()}
    el.ontimeupdate=checkProgress
    el.onerror=()=>fail(classifyMediaError(null,el))
    bedTimer=window.setTimeout(()=>{
      bedTimer=null
      if(settled||disposed||run!==bedSerial||document.hidden||!levels.music)return
      if(el.error){fail(classifyMediaError(null,el));return}
      checkProgress()
      if(settled)return
      fail('timeout')
    },timeoutMs)
    try{
      const pending=el.play()
      if(pending&&typeof pending.then==='function'){
        void pending.catch((e:unknown)=>{
          if(settled||disposed||run!==bedSerial||document.hidden||!levels.music)return
          if(isIgnorablePlayError(e,false)){finish();return}
          fail(classifyMediaError(e,el))
        })
      }
    }catch(e){
      if(isIgnorablePlayError(e,false))finish()
      else fail(classifyMediaError(e,el))
    }
  }

  function stop(){
    serial++
    for(const id of timers)window.clearTimeout(id)
    timers.clear()
    sounds.forEach(el=>{
      elementRun.set(el,++elSeq)
      clearElementHandlers(el)
      try{el.pause()}catch{ /* Ignore. */ }
    })
  }

  function startSample(s:Sample,run:number,interactive:boolean){
    if(disposed||document.hidden||run!==serial||!levels[s.channel])return
    const existing=sounds.get(s.name)
    if(existing&&(failedSounds.has(s.name)||existing.error)){
      discardElement(existing)
      sounds.delete(s.name)
      failedSounds.delete(s.name)
    }
    let el=sounds.get(s.name)
    if(!el){
      const created=createAudio(sources[s.name],'auto',false)
      if(!created)return
      el=created
      sounds.set(s.name,el)
    }
    const myElRun=++elSeq
    elementRun.set(el,myElRun)
    clearElementHandlers(el)

    const targetVolume=Math.max(0,Math.min(1,levels[s.channel]*s.gain/100))
    const offset=(s.slot??0)*2
    const clipEnd=s.slot!==undefined?offset+SLOT_CLIP_END_SEC:null
    let seekDone=false
    let playingStarted=false
    let playingAt:number|null=null
    let progressed=false
    let clipEnded=false
    let loadTimer:number|null=null
    let endTimer:number|null=null

    const isStale=()=>disposed||run!==serial||elementRun.get(el)!==myElRun
    const cleanupTimers=()=>{
      clearTimer(loadTimer);loadTimer=null
      clearTimer(endTimer);endTimer=null
    }
    const finishClip=(pauseEl:boolean)=>{
      if(clipEnded)return
      clipEnded=true
      cleanupTimers()
      clearElementHandlers(el)
      if(pauseEl)try{el.pause()}catch{ /* Ignore. */ }
    }
    const failClip=(issue:AudioIssue)=>{
      if(clipEnded||isStale())return
      if(issue!=='blocked')failedSounds.add(s.name)
      finishClip(true)
      unavailable(issue)
    }
    const scheduleEndGuard=()=>{
      if(clipEnd===null||endTimer!==null||isStale()||clipEnded)return
      const remain=Math.max(150,Math.min(2200,(clipEnd-el.currentTime+0.08)*1000))
      endTimer=addTimer(()=>{
        endTimer=null
        if(!isStale()&&!clipEnded&&seekDone&&el.currentTime>=clipEnd-0.02)finishClip(true)
      },remain)
    }
    // Some mobile players keep volume under hardware control. Use muted
    // as well, so an unfinished seek never leaks the preceding voice.
    const setAudible=(audible:boolean)=>{
      el.volume=audible?targetVolume:0
      el.muted=!audible
    }
    const applySeek=()=>{
      // Seeking a cold native reel before metadata can strand WebKit at
      // HAVE_CURRENT_DATA forever. Start muted and seek on readiness instead.
      if(offset>0&&el.readyState<1){setAudible(false);return false}
      if(Math.abs(el.currentTime-offset)>0.08){
        setAudible(false)
        try{el.currentTime=offset}catch{ /* Wait for metadata/canplay. */ }
      }
      const close=Math.abs(el.currentTime-offset)<=SEEK_TOLERANCE_SEC
      if((offset===0&&close)||(el.readyState>=1&&close)){
        seekDone=true
        setAudible(!el.seeking)
        return true
      }
      seekDone=false
      setAudible(false)
      return false
    }
    const checkProgress=()=>{
      if(!playingStarted||!seekDone||el.seeking||el.readyState<2)return
      setAudible(true)
      if(playingAt===null){
        playingAt=el.currentTime
        scheduleEndGuard()
        return
      }
      if(el.currentTime-playingAt>=0.04){
        progressed=true
        clearTimer(loadTimer);loadTimer=null
        scheduleEndGuard()
      }
    }

    applySeek()
    const onReady=()=>{
      if(isStale()||clipEnded)return
      if(!seekDone)applySeek()
      checkProgress()
    }
    el.onloadedmetadata=onReady
    el.onloadeddata=onReady
    el.oncanplay=onReady
    el.onseeked=()=>{
      if(isStale()||clipEnded)return
      if(Math.abs(el.currentTime-offset)<=SEEK_TOLERANCE_SEC){
        seekDone=true
        setAudible(true)
        if(playingStarted)playingAt=el.currentTime
      }else{
        applySeek()
      }
      checkProgress()
    }
    el.onplaying=()=>{
      if(isStale()||clipEnded)return
      playingStarted=true
      if(!seekDone)applySeek()
      if(seekDone&&!el.seeking)playingAt=el.currentTime
      checkProgress()
    }
    el.ontimeupdate=()=>{
      if(isStale()||clipEnded)return
      if(!seekDone){
        if(!el.seeking)applySeek()
        checkProgress()
        return
      }
      if(el.muted&&!el.seeking)setAudible(true)
      checkProgress()
      if(clipEnd!==null&&el.currentTime>=clipEnd)finishClip(true)
    }
    el.onended=()=>{if(!isStale())finishClip(false)}
    el.onerror=()=>failClip(classifyMediaError(null,el))

    loadTimer=addTimer(()=>{
      loadTimer=null
      if(isStale()||clipEnded)return
      if(el.error){failClip(classifyMediaError(null,el));return}
      if(!seekDone&&!applySeek()){failClip('timeout');return}
      checkProgress()
      if(!progressed){failClip('timeout');return}
      setAudible(true)
      scheduleEndGuard()
    },timeoutMs)

    try{
      const pending=el.play()
      if(pending&&typeof pending.then==='function'){
        void pending.then(()=>{
          if(isStale()||clipEnded)return
          if(!seekDone&&el.readyState>=1)applySeek()
          checkProgress()
        }).catch((e:unknown)=>{
          if(isStale()||clipEnded)return
          if(isIgnorablePlayError(e,interactive)){finishClip(false);return}
          failClip(classifyMediaError(e,el))
        })
      }
    }catch(e){
      if(isIgnorablePlayError(e,interactive))finishClip(false)
      else failClip(classifyMediaError(e,el))
    }
  }

  return {
    webAudio:false,
    unlock(){
      startBed(false)
      if(!disposed&&!document.hidden&&levels.voice){
        for(const name of ['jade','bamboo'] as const){
          if(sounds.has(name))continue
          const reel=createAudio(sources[name],'auto')
          if(reel){
            sounds.set(name,reel)
            try{reel.load?.()}catch{ /* Retried when the cue is played. */ }
          }
        }
      }
    },
    nextTrack,
    setMood(intensity:0|1|2){
      moodRate=intensity===2?1.07:intensity===1?1.04:1
      if(bed)try{bed.playbackRate=moodRate}catch{ /* Optional. */ }
    },
    setScene(_scene:Scene){ /* Native fallback has no procedural ambience synth. */ },
    setBack(_back:TileBack){ /* Native fallback uses raw samples. */ },
    prop(kind:PropSound){
      if(!levels.effects||document.hidden||disposed)return
      const run=serial
      if(kind==='pet')startSample({name:'mew',channel:'effects',delay:0,gain:.42},run,false)
      else startSample({name:kind==='knock'?'drop':'draw',channel:'effects',delay:0,gain:.48},run,false)
    },
    sting(_kind:StingKind){ /* Procedural stings require Web Audio. */ },
    drama(_kind:DramaSound){ /* Procedural drama cues require Web Audio. */ },
    cancelCues:stop,
    retry(){
      if(disposed)return
      bedFailed=false
      for(const name of failedSounds){
        const el=sounds.get(name)
        if(el){discardElement(el);sounds.delete(name)}
      }
      failedSounds.clear()
      startBed(true)
    },
    set(next:InitLevels){
      stop()
      levels={ambience:levels.ambience,...next}
      startBed(true)
    },
    tap(name:'draw'|'drop',weight=1,delay=0){
      if(!levels.effects||document.hidden||disposed)return
      const run=serial
      const tap:Sample={name,channel:'effects',gain:Math.min(1,weight)*.86,delay}
      if(delay)addTimer(()=>startSample(tap,run,false),delay*1000)
      else startSample(tap,run,false)
    },
    play(cue:Cue,interactive=false){
      stop()
      if(disposed||document.hidden)return
      const run=serial
      for(const s of cueSamples(cue,!!levels.voice)){
        if(!levels[s.channel])continue
        // A preview must call play() within the activating tap on mobile.
        if(s.delay<=0||(interactive&&s.channel==='voice'))startSample(s,run,interactive)
        else addTimer(()=>startSample(s,run,interactive),s.delay*1000)
      }
    },
    visibility(hidden=document.hidden){
      if(hidden)stop()
      startBed(false,hidden)
    },
    dispose(){
      disposed=true
      stop()
      bedSerial++
      clearBedTimer()
      sounds.forEach(el=>discardElement(el))
      sounds.clear()
      failedSounds.clear()
      if(bed){discardElement(bed);bed=null}
    },
  }
}

function audioConstructor(){
  return window.AudioContext ?? (window as Window & {webkitAudioContext?:typeof AudioContext}).webkitAudioContext
}

function mixer(initial:Levels,unavailable:(issue:AudioIssue)=>void,trackChanged:(index:number)=>void,initialScene:Scene='river',initialBack:TileBack='jade'){
  const Context=audioConstructor()
  if(!Context)return createNativeMixer(initial,unavailable,{trackChanged})
  let ctx:AudioContext
  try{ctx=new Context()}catch{return createNativeMixer(initial,unavailable,{trackChanged})}
  const output=ctx.createDynamicsCompressor()
  output.threshold.value=-8
  output.connect(ctx.destination)
  function bus(value:number){
    const node=ctx.createGain()
    node.gain.value=value/100
    node.connect(output)
    return node
  }
  const buses={music:bus(initial.music),ambience:bus(initial.ambience),effects:bus(initial.effects),voice:bus(initial.voice)}
  const buffers=new Map<Asset,Promise<AudioBuffer>>()
  const active=new Set<AudioBufferSourceNode>()
  const controller=new AbortController()
  const tracks=musicPlayer(ctx,buses.music,load,trackChanged,()=>unavailable('load'))
  const ambience=createSceneAmbience(ctx,buses.ambience,initialScene)
  let levels={...initial},back:TileBack=initialBack,serial=0,tapCount=0,disposed=false

  async function load(name:Asset) {
    const response=await fetch(assets[name],{signal:controller.signal})
    if(!response.ok)throw Error('Missing sound')
    return ctx.decodeAudioData(await response.arrayBuffer())
  }
  function buffer(name:Asset){
    let result=buffers.get(name)
    if(!result){
      result=load(name)
      buffers.set(name,result)
      result.catch(()=>{buffers.delete(name);if(!disposed)unavailable('load')})
    }
    return result
  }
  function unlock(){
    if(disposed||document.hidden)return
    if(ctx.state!=='running')void ctx.resume().catch(()=>unavailable('load'))
    tracks.enable(levels.music>0)
    ambience.setEnabled(levels.ambience>0)
    if(levels.voice){void buffer('jade');void buffer('bamboo')}
    if(levels.effects){void buffer('draw');void buffer('drop');void buffer('pong');void buffer('kong');void buffer('hu');void buffer('mew')}
  }
  function stopCues(){
    serial++
    for(const src of active)src.stop()
    active.clear()
  }
  function play(cue:Cue,interactive=false){
    if(disposed||document.hidden)return
    if(interactive&&ctx.state!=='running'){
      void ctx.resume().catch(e=>{if(!disposed)unavailable(classifyMediaError(e))})
    }
    stopCues()
    const id=serial,now=ctx.currentTime
    const material=MATERIAL_ACOUSTICS[back]
    function sample(name:Asset,channel:'voice'|'effects',delay:number,gain:number,slot?:number){
      if(!levels[channel])return
      void buffer(name).then(data=>{
        const at=Math.max(now+delay,ctx.currentTime)
        if(disposed||!levels[channel]||id!==serial||document.hidden||at>now+delay+.7)return
        const src=ctx.createBufferSource()
        src.buffer=data
        // Subtle natural vocal inflection during live play (never alters preview slot timing).
        if(channel==='voice'&&!interactive){
          const inflection=cue.big?1.02:1+(((id*7)%5)-2)*.0075
          src.playbackRate.value=inflection
        }else if(channel==='effects'&&(name==='pong'||name==='kong')){
          src.playbackRate.value=material.rate
        }
        const mix=ctx.createGain()
        mix.gain.value=gain
        src.connect(mix).connect(buses[channel])
        active.add(src)
        src.onended=()=>active.delete(src)
        // The two voice reels use matching two-second slots, cut before
        // each next attack. Only one short line is played for a normal hand.
        if(slot===undefined)src.start(at)
        else src.start(at,slot*2,1.96)
      }).catch(()=>{})
    }
    const win=calls.indexOf(cue.call)>=2
    for(const s of cueSamples(cue,!!levels.voice))sample(s.name,s.channel,s.delay,s.gain,s.slot)
    if(cue.big&&levels.effects&&!interactive){
      playTableSting(ctx,buses.effects,'bigWin')
    }
    if(levels.music&&(levels.voice||levels.effects)){
      const bed=buses.music.gain
      bed.cancelScheduledValues(now)
      bed.setTargetAtTime(levels.music*(cue.big?.0024:.0038),now,.045)
      bed.setTargetAtTime(levels.music/100,now+(cue.big ? 1.82 : win ? 1.18 : .6),.3)
    }
  }
  return {
    webAudio:true,
    play,
    unlock,
    nextTrack:tracks.next,
    setMood(intensity:0|1|2){
      tracks.setTempo(intensity===2?1.075:intensity===1?1.04:1)
    },
    setScene(next:Scene){ambience.setScene(next)},
    setBack(next:TileBack){back=next},
    prop(kind:PropSound){
      if(disposed||!levels.effects||document.hidden)return
      if(ctx.state!=='running')void ctx.resume().catch(()=>{})
      playPropSound(ctx,buses.effects,kind)
    },
    sting(kind:StingKind){
      if(disposed||!levels.effects||document.hidden||ctx.state!=='running')return
      playTableSting(ctx,buses.effects,kind)
    },
    drama(kind:DramaSound){
      if(disposed||!levels.effects||document.hidden)return
      if(ctx.state!=='running')void ctx.resume().catch(()=>{})
      playDramaCue(ctx,buses.effects,kind)
    },
    cancelCues(){
      stopCues()
      buses.music.gain.cancelScheduledValues(ctx.currentTime)
      buses.music.gain.setTargetAtTime(levels.music/100,ctx.currentTime,.15)
    },
    retry(){unlock()},
    tap(name:'draw'|'drop',weight=1,delay=0){
      if(disposed||!levels.effects||document.hidden||ctx.state!=='running')return
      const at=ctx.currentTime+delay,id=serial
      const mat=MATERIAL_ACOUSTICS[back]
      const seq=++tapCount
      // Gentle pitch & tone variation by tile material and throw weight.
      const jitter=1+(((seq*13)%7)-3)*.012
      const rate=mat.rate*jitter*(weight>.8?.98:1.02)
      void buffer(name).then(data=>{
        if(disposed||id!==serial||!levels.effects||document.hidden||ctx.currentTime>at+.14)return
        const source=ctx.createBufferSource(),gain=ctx.createGain(),tone=ctx.createBiquadFilter()
        source.buffer=data
        source.playbackRate.value=rate
        tone.type='lowpass'
        tone.frequency.value=mat.freq*(0.72+Math.min(weight,1)*0.42)
        gain.gain.value=Math.min(weight,1)*.86*mat.gain
        source.connect(tone).connect(gain).connect(buses.effects)
        active.add(source)
        source.onended=()=>active.delete(source)
        source.start(Math.max(ctx.currentTime,at))
      }).catch(()=>{})
    },
    set(next:Levels){
      for(const b of Object.keys(next) as Bus[]){
        if(levels[b]===next[b])continue
        const gain=buses[b].gain
        gain.cancelScheduledValues(ctx.currentTime)
        gain.setTargetAtTime(next[b]/100,ctx.currentTime,.035)
      }
      levels={...next}
      ambience.setEnabled(levels.ambience>0&&!document.hidden)
      unlock()
    },
    visibility(hidden=document.hidden){
      if(hidden){
        stopCues()
        ambience.setEnabled(false)
        buses.music.gain.cancelScheduledValues(ctx.currentTime)
        buses.music.gain.value=levels.music/100
        void ctx.suspend().catch(()=>{})
      }else unlock()
    },
    dispose(){
      disposed=true
      controller.abort()
      stopCues()
      ambience.dispose()
      tracks.dispose()
      void ctx.close().catch(()=>{})
    },
  }
}

export function useTableAudio(game?:Match|null,scene:Scene='river',back:TileBack='jade'){
  const [levels,setLevels]=useState(preferences)
  const [track,setTrack]=useState(0)
  const [issue,setIssue]=useState<AudioIssue|null>(null)
  const ref=useRef<ReturnType<typeof mixer>|null>(null)
  const previous=useRef(game)
  const reportIssue=(next:AudioIssue)=>setIssue(prev=>prev==='unsupported'?prev:next)
  const inline=isInlineAudioAssets()
  const [webAudio,setWebAudio]=useState(()=>!!audioConstructor())

  function ensureMixer(currentLevels=levels){
    if(!ref.current){
      ref.current=mixer(currentLevels,reportIssue,setTrack,scene,back)
      setWebAudio(ref.current.webAudio)
    }
    return ref.current
  }
  useEffect(()=>{ref.current?.setScene(scene)},[scene])
  useEffect(()=>{ref.current?.setBack(back)},[back])
  function unlock(force=false){
    if(!force&&!Object.values(levels).some(Boolean))return
    try{
      const m=ensureMixer()
      if(force)m.retry()
      else m.unlock()
    }catch{reportIssue('load')}
  }
  useEffect(()=>{
    const visibility=()=>ref.current?.visibility()
    const hide=()=>ref.current?.visibility(true)
    document.addEventListener('visibilitychange',visibility)
    window.addEventListener('pagehide',hide)
    window.addEventListener('pageshow',visibility)
    return ()=>{
      document.removeEventListener('visibilitychange',visibility)
      window.removeEventListener('pagehide',hide)
      window.removeEventListener('pageshow',visibility)
      ref.current?.dispose()
      ref.current=null
    }
  },[])
  useEffect(()=>{
    const r=game?.round
    const chase=game?chaseInsight(game):null
    const active=r&&r.phase!=='result'&&r.phase!=='done'
    const intensity:0|1|2=!active?0:(r.suddenDeath||chase?.finalCycle)?2:chase?1:0
    ref.current?.setMood(intensity)
  },[game])
  useEffect(()=>{
    const before=previous.current
    const cue=cueBetween(before,game)
    previous.current=game
    // A quick chase can reach a rob decision before the previous win's
    // delayed cat response. Never carry it into the pending kong or lobby.
    if(before&&(before.id!==game?.id||before.past.length!==game.past.length||
        (game.round.phase==='rob'&&before.round.phase!=='rob')))ref.current?.cancelCues()
    const sound=ref.current
    if(!sound||!game)return
    if(cue){sound.play(cue);return}
    // Sound follows confirmed game events even if reduced motion is on.
    // Do not replay a discard on a refresh or at a handoff between players.
    if(!before||before.id!==game.id||before.past.length!==game.past.length){
      if(game.round.suddenDeath&&game.steps.length===0){
        sound.sting('decider')
      }
      if(game.round.phase==='swap'&&game.steps.length===0){
        for(let i=0;i<7;i++)sound.tap('draw',.27,.29+i*.056)
      }
      return
    }
    if(game.revision<=before.revision)return
    const last=game.steps.at(-1)?.move.type
    if(last==='chase')sound.sting('chase')
    if(last==='discard')sound.tap('drop',.95,.23)
    if(game.round.phase==='discard'&&game.round.drawn!==null){
      sound.tap('draw',game.round.afterKong?.76:.52,last==='discard' ? .49 : .29)
    }
  },[game])
  function change(bus:Bus,value:number){
    const next={...levels,[bus]:value}
    setIssue(null)
    setLevels(next)
    try{localStorage.setItem(prefKey,JSON.stringify(next))}catch{ /* Optional. */ }
    try{
      if(value||ref.current)ensureMixer(next).set(next)
    }catch{reportIssue('load')}
  }
  function retry(){
    setIssue(null)
    try{ensureMixer().retry()}catch{reportIssue('load')}
  }
  function preview(cue:Cue){
    setIssue(null)
    try{
      const m=ensureMixer()
      if(issue!==null)m.retry()
      else m.unlock()
      m.play(cue,true)
    }catch{reportIssue('load')}
  }
  return {
    levels,
    track:playlist[track],
    nextTrack:()=>{
      if(!levels.music)return
      setIssue(null)
      try{ensureMixer().nextTrack()}catch{reportIssue('load')}
    },
    error:issue!==null,
    issue,
    inline,
    webAudio,
    unlock,
    retry,
    change,
    toggle:(bus:Bus)=>change(bus,levels[bus]?0:defaults[bus]),
    preview,
    ambienceLabel:SCENE_AMBIENCE_LABELS[scene],
    prop:(kind:PropSound)=>{
      try{ensureMixer().prop(kind)}catch{ /* Optional prop effect. */ }
    },
    drama:(kind:DramaSound)=>{
      try{ensureMixer().drama(kind)}catch{ /* Optional drama cue. */ }
    },
    tap:(weight?:number,delay?:number)=>ref.current?.tap('draw',weight,delay),
  }
}
