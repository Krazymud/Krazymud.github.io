import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { useRoom } from './useRoom'

const key = 'zhujian.mahjong.seat.v1'
const session = JSON.stringify({ code: '123456', token: 'a'.repeat(48) })

beforeEach(() => {
  sessionStorage.setItem(key, session)
  vi.useFakeTimers()
})
afterEach(() => {
  sessionStorage.removeItem(key)
  sessionStorage.removeItem('zhujian.mahjong.progress.v1')
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('pauses background heartbeats, synchronizes immediately on return and reports a takeover only once', async () => {
  const response = (count:number) => Response.json({room:{
    code:'123456',you:1,version:count,members:[{},{}],table:{dealer:0},
    automatic:{count,discards:count,recent:count?[{id:1,kind:'打',tile:30}]:[]},
  }})
  const fetch = vi.fn(async () => response(1)).mockResolvedValueOnce(response(0))
  vi.stubGlobal('fetch',fetch)
  let hidden=false
  const visibility=vi.spyOn(document,'hidden','get').mockImplementation(()=>hidden)
  const {result,unmount}=renderHook(useRoom)
  try {
    await act(()=>vi.advanceTimersByTimeAsync(0))
    hidden=true
    window.document.dispatchEvent(new Event('visibilitychange'))
    await act(()=>vi.advanceTimersByTimeAsync(24000))
    expect(fetch).toHaveBeenCalledTimes(1)
    hidden=false
    await act(async()=>{
      document.dispatchEvent(new Event('visibilitychange'))
      await vi.advanceTimersByTimeAsync(0)
    })
    expect(fetch).toHaveBeenCalledTimes(2)
    expect(result.current.recap).toContain('已回到南家 · 电脑代打 1 张')
    expect(result.current.recap).toContain('北风')
    await act(()=>vi.advanceTimersByTimeAsync(5200))
    expect(result.current.recap).toBe('')
    window.dispatchEvent(new Event('pagehide'))
    await act(async()=>{
      window.dispatchEvent(new Event('pageshow'))
      await vi.advanceTimersByTimeAsync(0)
    })
    expect(result.current.recap).toBe('已回到南家 · 已同步')
  } finally {
    unmount()
    visibility.mockRestore()
  }
})

function snapshot(version: number) {
  return Response.json({ room: { version } })
}

it('stops room polling as soon as navigation starts and resumes the seat once', async () => {
  const fetch = vi.fn(async () => snapshot(1))
  vi.stubGlobal('fetch', fetch)
  const { unmount, result } = renderHook(useRoom)
  await act(() => vi.advanceTimersByTimeAsync(0))
  expect(result.current.room?.version).toBe(1)
  expect(fetch).toHaveBeenCalledTimes(1)

  const event = new Event('beforeunload', { cancelable: true })
  window.dispatchEvent(event)
  expect(event.defaultPrevented).toBe(false)
  await act(() => vi.advanceTimersByTimeAsync(5000))
  expect(fetch).toHaveBeenCalledTimes(1)
  window.dispatchEvent(new Event('pagehide'))
  expect(sessionStorage.getItem(key)).toBe(session)

  await act(async () => {
    window.dispatchEvent(new Event('pageshow'))
    window.dispatchEvent(new Event('pageshow'))
    await vi.advanceTimersByTimeAsync(650)
  })
  expect(fetch).toHaveBeenCalledTimes(3)
  unmount()
  window.dispatchEvent(new Event('pageshow'))
  await vi.advanceTimersByTimeAsync(5000)
  expect(fetch).toHaveBeenCalledTimes(3)
})

it('ignores a delayed response belonging to the old page after restore', async () => {
  let resolve!: (r: Response) => void
  const old = new Promise<Response>(done => { resolve = done })
  const fetch = vi.fn(async () => snapshot(2)).mockReturnValueOnce(old)
  vi.stubGlobal('fetch', fetch)
  const { result, unmount } = renderHook(useRoom)
  window.dispatchEvent(new Event('pagehide'))
  await act(async () => {
    window.dispatchEvent(new Event('pageshow'))
    await vi.advanceTimersByTimeAsync(0)
    resolve(snapshot(1))
    await vi.advanceTimersByTimeAsync(650)
  })
  expect(fetch).toHaveBeenCalledTimes(3)
  expect(result.current.room?.version).toBe(2)
  expect(result.current.retrying).toBe(false)
  unmount()
})
