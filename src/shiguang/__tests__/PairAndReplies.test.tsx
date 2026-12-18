import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { DailyPairCard } from '../components/DailyPairCard'
import { PhotoReplies } from '../components/PhotoReplies'
import { localSeason, localSky, ThemeProvider, useTheme } from '../theme'
import { todayLocalIso } from '../lib/imagePrep'
import * as imagePrep from '../lib/imagePrep'
import { exportPair, pairTheme } from '../lib/dailyPair'

const vault = vi.hoisted(() => ({
  photos: [{ source: 'a', caption: '合成图', thumb: 'thumb' }],
  canEdit: true,
  savePairHalf: vi.fn().mockResolvedValue({ ok: true }),
  sendPhotoReply: vi.fn().mockResolvedValue({ ok: true }),
  deletePhotoReply: vi.fn().mockResolvedValue({ ok: true }),
  dailyPairs: [{
    date: '2000-01-01', theme: '昨天的主题',
    girl: { photoSource: 'missing', updatedAt: 1, caption: '早安' },
    boy: { photoSource: 'a', updatedAt: 2, caption: '晚安' },
  }],
  photoReplies: [
    { id: 'mine', photoSource: 'a', role: 'girl', text: '我发的', createdAt: 1 },
    { id: 'other', photoSource: 'a', role: 'boy', text: '他发的', createdAt: 2 },
    { id: 'unrelated', photoSource: 'b', role: 'girl', text: '其他照片', createdAt: 3 },
  ],
}))
vi.mock('../../darkroom/VaultBridge', () => ({ useDarkroomVault: () => vault }))
vi.mock('../pet/PetContext', () => ({ usePet: () => ({ role: 'girl' }) }))
vi.mock('../components/Thumbnail', () => ({ Thumbnail: ({ alt }: { alt: string }) => <span>{alt}</span> }))

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.useRealTimers()
  localStorage.clear()
})

it('reopens a historic pair read-only and keeps the caption for missing photos', () => {
  render(<DailyPairCard date="2000-01-01" />)
  for (const text of ['昨天的主题', '早安', '晚安', '照片已移出', '导出双人明信片']) expect(screen.getByText(text)).toBeVisible()
  expect(screen.queryByText('重选我的一半')).toBeNull()
})

it('saves only the current half using an existing photo and the local date', async () => {
  const date = todayLocalIso()
  render(<DailyPairCard date={date} />)
  fireEvent.click(screen.getByText('加入合拍'))
  fireEvent.click(screen.getByText('从相册选'))
  fireEvent.click(screen.getByText('合成图'))
  fireEvent.change(screen.getByLabelText('合拍配文'), { target: { value: ' 天空 ' } })
  fireEvent.click(screen.getByText('保存我的一半'))
  await screen.findByText('加入合拍')
  expect(vault.savePairHalf).toHaveBeenCalledWith({ date, role: 'girl', photoSource: 'a', theme: pairTheme(date), caption: '天空', location: '' })
})

it('isolates replies by photo and allows withdrawing only your own reply', async () => {
  const step = vi.fn()
  render(<div onKeyDown={step} onTouchEnd={step}><PhotoReplies source="a" disabled={false} onOpen={vi.fn()} /></div>)
  const dialog = document.querySelector('dialog')!
  dialog.showModal = () => dialog.setAttribute('open', '')
  fireEvent.click(screen.getByText(/♡ 照片回应/))
  expect(screen.getByText('他发的')).toBeVisible()
  expect(screen.queryByText('其他照片')).toBeNull()
  fireEvent.keyDown(screen.getByLabelText('写下回应'), { key: 'ArrowRight' })
  fireEvent.touchEnd(dialog)
  expect(step).not.toHaveBeenCalled()
  fireEvent.click(screen.getByLabelText('发送❤️'))
  await waitFor(() => expect(screen.getByText('撤回')).toBeEnabled())
  expect(vault.sendPhotoReply).toHaveBeenCalledWith('a', 'girl', '❤️')
  fireEvent.click(screen.getByText('撤回'))
  await waitFor(() => expect(screen.getByText('撤回')).toBeEnabled())
  expect(vault.deletePhotoReply).toHaveBeenCalledWith('mine', 'girl')
})

function Controls() {
  const { auto, setAuto, theme, toggleTheme } = useTheme()
  return <button onClick={() => auto ? toggleTheme() : setAuto(true)}>{theme}</button>
}

it('detects local seasons and light, keeping manual daytime as the default', () => {
  expect([5, 11, 17, 20].map(h => localSky(new Date(2026, 0, 1, h)))).toEqual(['morning', 'noon', 'dusk', 'evening'])
  expect([2, 5, 8, 11].map(m => localSeason(new Date(2026, m, 1)))).toEqual(['春', '夏', '秋', '冬'])
  vi.useFakeTimers()
  vi.setSystemTime(new Date(2026, 0, 1, 22))
  render(<ThemeProvider><Controls /></ThemeProvider>)
  fireEvent.click(screen.getByText('day'))
  expect(localStorage.getItem('shiguang.auto')).toBe('true')
  fireEvent.click(screen.getByText('night'))
  expect(localStorage.getItem('shiguang.auto')).toBe('false')
  expect(screen.getByText('day')).toBeVisible()
})

it('saves local uploads through the JPEG preparation pipeline', async () => {
  vi.stubGlobal('URL', { createObjectURL: () => 'blob:preview', revokeObjectURL: vi.fn() })
  const prepared = { full: new Uint8Array([1]), thumb: new Uint8Array([2]), width: 100, height: 100 }
  const prepare = vi.spyOn(imagePrep, 'preparePhotoUpload').mockResolvedValue(prepared)
  const file = new File(['synthetic'], 'sample.png', { type: 'image/png' })
  const date = todayLocalIso()
  render(<DailyPairCard date={date} />)
  fireEvent.click(screen.getByText('加入合拍'))
  fireEvent.change(screen.getByLabelText('选择本地图片'), { target: { files: [file] } })
  fireEvent.click(screen.getByText('保存我的一半'))
  await screen.findByText('加入合拍')
  expect(prepare).toHaveBeenCalledWith(file)
  expect(vault.savePairHalf).toHaveBeenLastCalledWith({
    date, role: 'girl', theme: pairTheme(date), caption: '', location: '',
    photo: { ...prepared, date, caption: '', location: '' },
  })
})

it('prints both photos and their metadata into one local JPEG', async () => {
  vi.useFakeTimers()
  vi.stubGlobal('Image', class {
    naturalWidth = 600
    naturalHeight = 400
    decode() { return Promise.resolve() }
  })
  const revoke = vi.fn()
  vi.stubGlobal('URL', { createObjectURL: () => 'blob:print', revokeObjectURL: revoke })
  const ctx = { drawImage: vi.fn(), fillText: vi.fn(), fillRect: vi.fn(), strokeRect: vi.fn() }
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as unknown as CanvasRenderingContext2D)
  const encode = vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(cb => cb(new Blob()))
  const download = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  await exportPair({
    date: '2026-01-01', theme: '一人一半',
    girl: { photoSource: 'a', updatedAt: 1, caption: '早安', location: '杭州' },
    boy: { photoSource: 'b', updatedAt: 2, caption: '晚安', location: '苏州' },
  }, ['blob:a', 'blob:b'])
  expect(ctx.drawImage).toHaveBeenCalledTimes(2)
  const labels = ctx.fillText.mock.calls.map(([label]) => label).join(' ')
  for (const text of ['2026-01-01', '一人一半', '早安', '晚安', '杭州', '苏州']) expect(labels).toContain(text)
  expect(encode).toHaveBeenCalledWith(expect.any(Function), 'image/jpeg', expect.any(Number))
  expect(download).toHaveBeenCalledOnce()
  vi.advanceTimersByTime(30000)
  expect(revoke).toHaveBeenCalledWith('blob:print')
})
