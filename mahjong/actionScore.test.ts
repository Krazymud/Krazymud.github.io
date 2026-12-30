import { act, renderHook } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { actionScore, contactFraction, flatContact, revealMs } from './actionScore'
import { deal } from './game'
import { practice } from './protocol'
import { TableSound } from './tableSound'
import { useCues } from './useCues'

afterEach(()=>{
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

it('平面和三维牌桌按接触点编排，关动效时不等待，推倒结束才揭晓',()=>{
  for(const kind of ['打','碰','明杠','暗杠','补杠'] as const){
    const cue={action:{seat:1,kind,tile:kind==='暗杠'?-1:9}}
    const flat=actionScore(cue,false,true),physical=actionScore(cue,true,true)
    expect(flat.flight*flatContact).toBeCloseTo(flat.impact)
    expect(physical.flight*contactFraction).toBeLessThanOrEqual(physical.impact)
    for(const score of [flat,physical]){
      expect(score.kind).toBe(kind)
      expect(score.drawAt).toBeGreaterThan(score.impact)
      if(kind!=='打'){
        expect(score.voiceAt).toBeLessThan(score.impact)
        expect(score.duration).toBeLessThan(score.banner)
      }
    }
    expect(actionScore(cue,true,false)).toMatchObject({kind,impact:0,duration:0,voiceAt:0,drawAt:0})
  }
  expect(actionScore({effect:4},true,true).duration).toBe(revealMs)
  expect(actionScore({call:40,effect:0},true,true).kind).toBe('流局')
  expect(actionScore({draw:0},true,true).drawAt).toBe(0)
})

it('同一副露的字幕、画布和声音共享起点，轮询不重放，后台返回不追播',()=>{
  vi.useFakeTimers()
  vi.stubGlobal('matchMedia',()=>({matches:false}))
  const visible=vi.spyOn(document,'hidden','get').mockReturnValue(false)
  const sound=new TableSound()
  const play=vi.spyOn(sound,'play')
  const initial=practice(deal('classic'))
  const {result,rerender,unmount}=renderHook(room=>useCues(room,sound,true,true,true),{initialProps:initial})
  const after=structuredClone(initial)
  after.table!.history.push({kind:'打',tile:7,seat:1},{kind:'碰',tile:7,seat:2})
  rerender(after)
  const flash=result.current.flash!
  expect(flash.score.kind).toBe('碰')
  expect(result.current.present()).toBe(flash)
  expect(play.mock.calls[0][0]).toBe(flash)
  act(()=>vi.advanceTimersByTime(200))
  rerender(structuredClone(after))
  expect(result.current.flash).toBe(flash)
  expect(result.current.present()).toBeNull()
  visible.mockReturnValue(true)
  act(()=>document.dispatchEvent(new Event('visibilitychange')))
  expect(result.current.flash).toBeNull()
  visible.mockReturnValue(false)
  act(()=>document.dispatchEvent(new Event('visibilitychange')))
  const catchUp=structuredClone(after)
  catchUp.table!.history.push({kind:'打',tile:7,seat:2})
  rerender(catchUp)
  expect(play).toHaveBeenCalledTimes(1)
  unmount()
})

it('新动作与静音清掉待播落牌声，独立摸牌更新不会取消上一张的声音',async()=>{
  vi.useFakeTimers()
  const sources:{stop:ReturnType<typeof vi.fn>;start:ReturnType<typeof vi.fn>}[]=[]
  vi.stubGlobal('AudioContext',class {
    state='running'
    currentTime=1
    decodeAudioData=async()=>({})
    close=async()=>{}
    createGain(){return {gain:{value:1,cancelScheduledValues(){},setTargetAtTime(){}},connect(){}}}
    createBufferSource(){
      const source={playbackRate:{value:1},connect(){},stop:vi.fn(),start:vi.fn()}
      sources.push(source)
      return source
    }
  })
  vi.stubGlobal('fetch',async()=>new Response(new Uint8Array(1)))
  const sound=new TableSound()
  const mix={music:false,nature:false,voice:false,effects:true,levels:{music:0,nature:0,voice:90,effects:80}}
  sound.unlock(mix)
  const cue={action:{kind:'碰' as const,seat:0,tile:6},effect:2}
  sound.play({...cue,score:actionScore(cue,true,true),time:performance.now()})
  await vi.advanceTimersByTimeAsync(0)
  expect(sources).toHaveLength(1)
  expect(sources[0].start.mock.calls[0][0]).toBeCloseTo(1+.318-.146)
  sound.play({draw:1})
  expect(sources[0].stop).not.toHaveBeenCalled()
  // A 289 ms stall leaves only 29 ms until the scheduled contact.
  sound.play({...cue,score:actionScore(cue,true,true),time:performance.now()-289})
  expect(sources[0].stop).toHaveBeenCalledOnce()
  await vi.advanceTimersByTimeAsync(0)
  expect(sources).toHaveLength(2)
  expect(sources[1].start.mock.calls[0][1]).toBeCloseTo(3.84+.117)
  sound.configure({...mix,effects:false})
  expect(sources[1].stop).toHaveBeenCalledOnce()
  sound.destroy()
})
