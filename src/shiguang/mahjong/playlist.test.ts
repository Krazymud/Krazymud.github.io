import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'
import {musicPlayer, type MusicKey} from './playlist'

function fixture(){
  const sources:Array<{start:ReturnType<typeof vi.fn>;stop:ReturnType<typeof vi.fn>;onended:null|(()=>void)}>=[]
  const ctx={
    currentTime:0,
    createBufferSource(){
      const node={connect:vi.fn(),disconnect:vi.fn(),start:vi.fn(),stop:vi.fn(),onended:null}
      sources.push(node)
      return node
    },
  }
  const load=vi.fn(async (_key:MusicKey)=>({duration:108} as AudioBuffer))
  const changed=vi.fn(),failed=vi.fn()
  const player=musicPlayer(ctx as unknown as AudioContext,{} as AudioNode,load,changed,failed)
  return {player,ctx,sources,load,changed,failed}
}

describe('牌桌配乐轮播',()=>{
  beforeEach(()=>vi.useFakeTimers())
  afterEach(()=>vi.useRealTimers())
  it('预热下一曲，播完两曲再回到第一曲，旧回调不得再次切歌',async()=>{
    const {player,load,sources,changed,failed}=fixture()
    player.enable(true)
    player.enable(true)
    await vi.advanceTimersByTimeAsync(102_000)
    expect(load.mock.calls).toEqual([['music']])
    await vi.advanceTimersByTimeAsync(1000)
    expect(load.mock.calls).toEqual([['music'],['lanterns']])
    const oldEnd=sources[0].onended!
    oldEnd()
    await vi.advanceTimersByTimeAsync(0)
    oldEnd()
    expect(sources).toHaveLength(2)
    expect(load).toHaveBeenCalledTimes(2)
    sources[1].onended!()
    await vi.advanceTimersByTimeAsync(0)
    expect(load.mock.calls).toEqual([['music'],['lanterns'],['music']])
    expect(changed.mock.calls).toEqual([[1],[0]])
    expect(failed).not.toHaveBeenCalled()
    player.dispose()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('手动切歌后丢弃旧的解码结果，静音恢复保留进度',async()=>{
    const {player,ctx,sources,load}=fixture()
    let finish!:(b:AudioBuffer)=>void
    load.mockImplementationOnce(()=>new Promise<AudioBuffer>(r=>{finish=r}))
    player.enable(true)
    player.next()
    await vi.advanceTimersByTimeAsync(0)
    finish({duration:108} as AudioBuffer)
    await vi.advanceTimersByTimeAsync(0)
    expect(sources).toHaveLength(1)
    ctx.currentTime=19
    player.enable(false)
    expect(sources[0].stop).toHaveBeenCalledOnce()
    ctx.currentTime=70
    player.enable(true)
    await vi.advanceTimersByTimeAsync(0)
    expect(sources[1].start).toHaveBeenCalledWith(0,19)
    player.dispose()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('一首加载失败时跳过，两首均失败时停止重试',async()=>{
    const {player,load,failed,sources}=fixture()
    load.mockRejectedValue(Error('offline'))
    player.enable(true)
    await vi.advanceTimersByTimeAsync(1000)
    expect(load.mock.calls).toEqual([['music'],['lanterns']])
    expect(failed).toHaveBeenCalledOnce()
    expect(sources).toHaveLength(0)
    player.dispose()
  })
})
