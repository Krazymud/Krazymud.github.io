import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import type { PhotoEntry } from '../../vault/types'
import { FootprintView } from './FootprintView'

vi.mock('../theme', () => ({ useTheme: () => ({ theme: 'day' }) }))
vi.mock('./Thumbnail', () => ({ Thumbnail: () => null }))
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

function photo(location: string, date: string) {
  return { location, date, caption: date, source: location + date } as PhotoEntry
}
const hidden = photo('未知秘境', '2020-01-01')
const photos = [hidden, photo('深圳', '2023-01-01'), photo('东京', '2022-02-02'), photo('深圳', '2021-01-01')]
function mount(entries: PhotoEntry[]) {
  const open = vi.fn()
  render(<FootprintView photos={entries} onOpenPhoto={open} />)
  return open
}
const click = (name: string) => fireEvent.click(screen.getByText(name))
it('renders an empty journal without a map', () => {
  mount([])
  expect(screen.getByText(/还没有点亮/)).toBeTruthy()
  expect(document.querySelector('canvas')).toBeNull()
})
it('opens an unlocated photograph by original index', () => {
  const open = mount([photo('', ''), hidden])
  expect(document.querySelector('canvas')).toBeNull()
  click('未定位')
  click(hidden.date)
  expect(open).toHaveBeenCalledWith(1)
})
it('sorts stamps, switches views and toggles the same photo panel', () => {
  const open = mount(photos)
  const first = () => within(screen.getByTestId('footprint-passport')).getAllByRole('button')[0].textContent
  expect(first()).toContain('深圳')
  click('时间线')
  expect(first()).toContain('未知秘境')
  click('平面地图')
  click('东京')
  expect(screen.getByText(/第 2 站/)).toBeTruthy()
  click('2022-02-02')
  expect(open).toHaveBeenCalledWith(2)
  click('东京')
  expect(screen.queryByText('收起')).toBeNull()
  click('未知秘境')
  expect(screen.getByText(/在「未知秘境」/)).toBeTruthy()
})
it('tours located stops chronologically and pauses', () => {
  vi.useFakeTimers()
  mount(photos)
  click('自动巡游')
  expect(screen.getByText(/第 1 站 · 深圳/)).toBeTruthy()
  act(() => vi.advanceTimersByTime(4500))
  expect(screen.getByText(/第 2 站 · 东京/)).toBeTruthy()
  click('暂停')
  act(() => vi.advanceTimersByTime(5000))
  expect(screen.getByText(/在「东京」/)).toBeTruthy()
  click('上一站')
  expect(screen.getByText(/在「深圳」/)).toBeTruthy()
  click('下一站')
  click('复位聚焦')
  expect(screen.queryByText('收起')).toBeNull()
})

it('projects the focused pin, opens it from canvas and reflects stamp selection', () => {
  const noop = () => {}
  const context = new Proxy(
    {
      createRadialGradient: () => ({ addColorStop: noop }),
      measureText: () => ({ width: 24 }),
    },
    { get: (target, key) => Reflect.get(target, key) ?? noop },
  )
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(
    context as unknown as CanvasRenderingContext2D,
  )
  vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(400)
  vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(400)
  vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: noop, removeEventListener: noop }))
  let frame: FrameRequestCallback = noop
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    frame = callback
    return 1
  })
  vi.stubGlobal('cancelAnimationFrame', noop)
  mount([hidden, photos[1]])
  const canvas = screen.getByLabelText(/旅行足迹/)
  canvas.setPointerCapture = noop
  act(() => frame(100))
  const tap = () => {
    const point = { clientX: 200, clientY: 200, pointerId: 1, button: 0, pointerType: 'touch' }
    fireEvent.pointerDown(canvas, point)
    fireEvent.pointerUp(canvas, point)
  }
  tap()
  expect(screen.getByText(/在「深圳」/)).toBeTruthy()
  expect(screen.getByText('深圳').closest('button')?.getAttribute('aria-pressed')).toBe('true')
  tap()
  expect(screen.queryByText('收起')).toBeNull()
})
