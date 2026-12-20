import { act, renderHook } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { PLAYLIST, usePianoPlayer } from '../music'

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
