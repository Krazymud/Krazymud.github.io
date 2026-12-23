import { StrictMode } from 'react'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { Thumbnail } from '../components/Thumbnail'
import { clearBlobUrlCache, getOrCreateBlobUrl, peekBlobUrl } from '../lib/blobUrlCache'
import { PetProvider } from '../pet/PetContext'
import { ThemeProvider } from '../theme'
import { HomeView } from '../views/HomeView'

const vault = vi.hoisted(() => ({
  readBlob: vi.fn(),
  retrySync: vi.fn(),
  loading: false,
  syncUnavailable: true,
  photos: [],
  notes: [
    { title: '封存信件', date: '2026-12-18', unlockAt: '2999-10-10' },
    { title: '已公开信件', date: '2026-10-10' },
  ],
  qna: [{ id: 'a', date: '2026-12-18', question: '喜欢什么花？', boy: { text: '尚未揭晓的答案' } }],
}))
vi.mock('../../darkroom/VaultBridge', () => ({ useDarkroomVault: () => vault }))

afterEach(() => {
  clearBlobUrlCache()
  vault.loading = false
  vi.unstubAllGlobals()
  vi.clearAllMocks()
  localStorage.clear()
})

it('hides sealed notes and answers, updates pending questions by identity and retries offline sync', () => {
  render(<ThemeProvider><PetProvider><HomeView /></PetProvider></ThemeProvider>)
  const home = screen.getByTestId('home-view')
  expect(home).toHaveTextContent('喜欢什么花？')
  expect(home).not.toHaveTextContent('尚未揭晓的答案')
  expect(home).toHaveTextContent('已公开信件')
  expect(home).not.toHaveTextContent('封存信件')
  fireEvent.click(screen.getByText('重试同步'))
  expect(vault.retrySync).toHaveBeenCalledOnce()
  fireEvent.click(screen.getByText('我是男生'))
  expect(home).not.toHaveTextContent('喜欢什么花？')
  expect(screen.getByRole('button', { name: '找不同' })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: '云鲸旅店' })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: '差一帧' })).not.toBeInTheDocument()
})

it('waits for vault hydration before a static miss can trigger a cloud read', async () => {
  vi.stubGlobal('IntersectionObserver', undefined)
  vi.stubGlobal('URL', { createObjectURL: () => 'blob:ready', revokeObjectURL: vi.fn() })
  vault.loading = true
  vault.readBlob.mockResolvedValueOnce(new Uint8Array([1]))
  const { rerender } = render(<Thumbnail blobKey="slow" alt="slow" />)
  expect(vault.readBlob).not.toHaveBeenCalled()
  vault.loading = false
  rerender(<Thumbnail blobKey="slow" alt="slow" />)
  expect(await screen.findByAltText('slow')).toHaveAttribute('src', 'blob:ready')
})

it('does not cache a decrypted result that completed after locking', async () => {
  const createObjectURL = vi.fn(() => 'blob:late')
  vi.stubGlobal('URL', { createObjectURL })
  const read = getOrCreateBlobUrl('late', async () => new Uint8Array([42]))
  clearBlobUrlCache()
  expect(await read).toBeNull()
  expect(peekBlobUrl('late')).toBeUndefined()
  expect(createObjectURL).not.toHaveBeenCalled()
})

it('only reads nearby thumbnails, limits concurrent reads, drops stale jobs and retries decode errors', async () => {
  const observers = new Set<(near: boolean) => void>()
  vi.stubGlobal('IntersectionObserver', class {
    notify: (near: boolean) => void
    constructor(callback: (entries: { isIntersecting: boolean }[]) => void) {
      this.notify = near => callback([{ isIntersecting: near }])
    }
    observe() { observers.add(this.notify) }
    disconnect() { observers.delete(this.notify) }
  })
  vi.stubGlobal('URL', { createObjectURL: () => 'blob:test', revokeObjectURL: vi.fn() })
  const resolveReads: (() => void)[] = []
  vault.readBlob.mockImplementation(() => new Promise(resolve => {
    resolveReads.push(() => resolve(new Uint8Array([1])))
  }))
  render(<StrictMode>
    {Array.from({ length: 8 }, (_, i) => <Thumbnail key={i} blobKey={String(i)} alt={'photo' + i} />)}
  </StrictMode>)
  expect(vault.readBlob).not.toHaveBeenCalled()
  const notify = [...observers]
  notify.forEach(fn => fn(true))
  expect(vault.readBlob).toHaveBeenCalledTimes(4)
  notify.slice(4).forEach(fn => fn(false))
  await act(async () => resolveReads.splice(0).forEach(resolve => resolve()))
  expect(screen.getAllByRole('img')).toHaveLength(4)
  expect(vault.readBlob).toHaveBeenCalledTimes(4)
  fireEvent.error(screen.getByAltText('photo0'))
  fireEvent.click(screen.getByRole('button', { name: '重试缩略图' }))
  const retry = [...observers].at(-1)!
  retry(true)
  expect(vault.readBlob).toHaveBeenLastCalledWith('0')
  expect(vault.readBlob).toHaveBeenCalledTimes(5)
  await act(async () => resolveReads.splice(0).forEach(resolve => resolve()))
  await waitFor(() => expect(screen.getByAltText('photo0')).toBeInTheDocument())
})
