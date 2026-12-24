import { act, renderHook } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { PLAYLIST, usePianoPlayer } from '../music'

it('yields to the mahjong music and resumes only an already playing piano track', async () => {
  const audio = new Audio()
  const play = vi.spyOn(audio, 'play').mockResolvedValue(undefined)
  const pause = vi.spyOn(audio, 'pause').mockImplementation(() => {})
  vi.stubGlobal('Audio', class { constructor() { return audio } })
  try {
    const { result, rerender, unmount } = renderHook((active: boolean) => usePianoPlayer(active), { initialProps: false })
    rerender(true)
    rerender(false)
    expect(play).not.toHaveBeenCalled()
    await act(async () => result.current.toggle())
    audio.currentTime = 12
    rerender(true)
    expect(pause).toHaveBeenCalledTimes(1)
    expect(result.current.playing).toBe(false)
    rerender(false)
    expect(play).toHaveBeenCalledTimes(2)
    expect(audio.currentTime).toBe(12)
    expect(result.current.playing).toBe(true)
    unmount()
  } finally {
    vi.unstubAllGlobals()
  }
})

it('advances after the first play and stops listening when the player unmounts', async () => {
  const audio = new Audio()
  const play = vi.spyOn(audio, 'play').mockResolvedValue(undefined)
  const pause = vi.spyOn(audio, 'pause').mockImplementation(() => {})
  vi.stubGlobal('Audio', class { constructor() { return audio } })
  try {
    const { result, unmount } = renderHook(usePianoPlayer)
    await act(async () => result.current.toggle())
    expect(result.current.playing).toBe(true)
    await act(async () => { audio.dispatchEvent(new Event('ended')) })
    expect(result.current.track).toBe(PLAYLIST[1])
    expect(play).toHaveBeenCalledTimes(2)
    unmount()
    expect(pause).toHaveBeenCalled()
    audio.dispatchEvent(new Event('ended'))
    expect(play).toHaveBeenCalledTimes(2)
  } finally {
    vi.unstubAllGlobals()
  }
})
