import { render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { GATE_DENIED } from '../../vault/vaultErrors'
import { ReelShellHost } from './ReelShellHost'

const mockContentWindow = vi.hoisted(() => ({ postMessage: vi.fn() }))

const vault = vi.hoisted(() => ({
  photos: [
    {
      source: 'photos/p1',
      thumb: 'photos/p1-thumb',
      full: 'photos/p1-full',
      caption: 'a',
      date: '2024-01-01',
      width: 1,
      height: 1,
      hash: 'ph1',
    },
    {
      source: 'photos/p2',
      thumb: 'photos/p2-thumb',
      full: 'photos/p2-full',
      caption: 'b',
      date: '2024-01-02',
      width: 1,
      height: 1,
      hash: 'ph2',
    },
  ],
  notes: [
    {
      source: 'notes/n1',
      title: '夜',
      date: '2026-03-01',
      blob: 'notes/n1.blob',
      hash: 'nh1',
    },
  ],
  lists: [] as { source: string; title: string; blob: string; hash: string }[],
  loading: false,
  lock: vi.fn(),
  readBlob: vi.fn(async () => new Uint8Array([0xff, 0xd8, 0xff])),
  saveNote: vi.fn(),
  saveList: vi.fn(),
  deleteNote: vi.fn(),
  deleteList: vi.fn(),
  addPhoto: vi.fn(),
  deletePhoto: vi.fn(),
  tokenSaved: false,
  syncing: false,
  unsynced: false,
  tokenError: null as string | null,
  saveToken: vi.fn(async () => undefined),
  forgetToken: vi.fn(async () => undefined),
  retrySync: vi.fn(async () => undefined),
}))

vi.mock('../VaultBridge', () => ({ useDarkroomVault: () => vault }))

beforeEach(() => {
  vi.clearAllMocks()
  sessionStorage.clear()
  vault.loading = false
  vault.notes = [
    {
      source: 'notes/n1',
      title: '夜',
      date: '2026-03-01',
      blob: 'notes/n1.blob',
      hash: 'nh1',
    },
  ]
  URL.createObjectURL = vi.fn(() => 'blob:test')
  URL.revokeObjectURL = vi.fn()
  Object.defineProperty(HTMLIFrameElement.prototype, 'contentWindow', {
    configurable: true,
    get() {
      return mockContentWindow as unknown as Window
    },
  })
})

describe('ReelShellHost', () => {
  it('keeps iframe key stable when only note hashes change', async () => {
    const { rerender } = render(<ReelShellHost />)
    const iframe = await screen.findByTestId('reel-shell')

    vault.notes = [
      {
        source: 'notes/n1',
        title: '夜',
        date: '2026-03-01',
        blob: 'notes/n1.blob',
        hash: 'nh-changed',
      },
    ]
    rerender(<ReelShellHost />)
    await waitFor(() => expect(vault.readBlob.mock.calls.length).toBeGreaterThan(2))
    const iframeAfter = screen.getByTestId('reel-shell')
    expect(iframeAfter).toBe(iframe)
  })

  it('handles paper-save for notes and posts paper-result', async () => {
    vault.saveNote.mockResolvedValue({ ok: false, reason: 'title' })
    render(<ReelShellHost />)
    await screen.findByTestId('reel-shell')
    window.dispatchEvent(
      new MessageEvent('message', {
        data: {
          roll: 'paper-save',
          kind: 'note',
          id: 'p1',
          page: { source: 'notes/n1', title: '夜', date: '2026-03-01', body: '风' },
        },
        source: mockContentWindow as unknown as Window,
      }),
    )

    await waitFor(() =>
      expect(vault.saveNote).toHaveBeenCalledWith({
        source: 'notes/n1',
        title: '夜',
        date: '2026-03-01',
        body: '风',
      }),
    )
    await waitFor(() =>
      expect(mockContentWindow.postMessage).toHaveBeenCalledWith(
        { roll: 'paper-result', id: 'p1', ok: false, reason: 'title' },
        '*',
      ),
    )
  })

  it('paper-save kind list calls saveList with page items and posts paper-result', async () => {
    vault.saveList.mockResolvedValue({ ok: true })
    render(<ReelShellHost />)
    await screen.findByTestId('reel-shell')
    window.dispatchEvent(
      new MessageEvent('message', {
        data: {
          roll: 'paper-save',
          kind: 'list',
          id: 'l1',
          page: {
            source: 'lists/wish',
            title: '清单',
            items: [
              { text: 'a', done: false },
              { text: 'b', done: true },
            ],
          },
        },
        source: mockContentWindow as unknown as Window,
      }),
    )

    await waitFor(() =>
      expect(vault.saveList).toHaveBeenCalledWith({
        source: 'lists/wish',
        title: '清单',
        items: [
          { text: 'a', done: false },
          { text: 'b', done: true },
        ],
      }),
    )
    await waitFor(() =>
      expect(mockContentWindow.postMessage).toHaveBeenCalledWith(
        { roll: 'paper-result', id: 'l1', ok: true, reason: undefined },
        '*',
      ),
    )
  })

  it("paper-save note with source '' calls saveNote without a source property", async () => {
    vault.saveNote.mockResolvedValue({ ok: true })
    render(<ReelShellHost />)
    await screen.findByTestId('reel-shell')
    window.dispatchEvent(
      new MessageEvent('message', {
        data: {
          roll: 'paper-save',
          kind: 'note',
          id: 'n-new',
          page: { source: '', title: '新', date: '2026-03-02', body: '字' },
        },
        source: mockContentWindow as unknown as Window,
      }),
    )

    await waitFor(() =>
      expect(vault.saveNote).toHaveBeenCalledWith({
        title: '新',
        date: '2026-03-02',
        body: '字',
      }),
    )
    expect(vault.saveNote.mock.calls[0][0]).not.toHaveProperty('source')
  })

  it("paper-delete with source '' posts paper-result ok and does not call delete helpers", async () => {
    render(<ReelShellHost />)
    await screen.findByTestId('reel-shell')
    window.dispatchEvent(
      new MessageEvent('message', {
        data: { roll: 'paper-delete', kind: 'note', id: 'd1', source: '' },
        source: mockContentWindow as unknown as Window,
      }),
    )

    await waitFor(() =>
      expect(mockContentWindow.postMessage).toHaveBeenCalledWith(
        { roll: 'paper-result', id: 'd1', ok: true },
        '*',
      ),
    )
    expect(vault.deleteNote).not.toHaveBeenCalled()
    expect(vault.deleteList).not.toHaveBeenCalled()
  })

  it('paper-delete note with a source calls deleteNote with that source', async () => {
    vault.deleteNote.mockResolvedValue({ ok: true })
    render(<ReelShellHost />)
    await screen.findByTestId('reel-shell')
    window.dispatchEvent(
      new MessageEvent('message', {
        data: { roll: 'paper-delete', kind: 'note', id: 'd2', source: 'notes/n1' },
        source: mockContentWindow as unknown as Window,
      }),
    )

    await waitFor(() => expect(vault.deleteNote).toHaveBeenCalledWith('notes/n1'))
    await waitFor(() =>
      expect(mockContentWindow.postMessage).toHaveBeenCalledWith(
        { roll: 'paper-result', id: 'd2', ok: true, reason: undefined },
        '*',
      ),
    )
  })

  it('paper-delete kind list with a source calls deleteList', async () => {
    vault.deleteList.mockResolvedValue({ ok: true })
    render(<ReelShellHost />)
    await screen.findByTestId('reel-shell')
    window.dispatchEvent(
      new MessageEvent('message', {
        data: { roll: 'paper-delete', kind: 'list', id: 'd3', source: 'lists/wish' },
        source: mockContentWindow as unknown as Window,
      }),
    )

    await waitFor(() => expect(vault.deleteList).toHaveBeenCalledWith('lists/wish'))
    await waitFor(() =>
      expect(mockContentWindow.postMessage).toHaveBeenCalledWith(
        { roll: 'paper-result', id: 'd3', ok: true, reason: undefined },
        '*',
      ),
    )
    expect(vault.deleteNote).not.toHaveBeenCalled()
  })

  it('posts vault-sync-state and handles sync and lock messages from the shell', async () => {
    vault.tokenSaved = true
    vault.unsynced = true
    vault.tokenError = GATE_DENIED
    render(<ReelShellHost />)
    await screen.findByTestId('reel-shell')

    await waitFor(() =>
      expect(mockContentWindow.postMessage).toHaveBeenCalledWith(
        {
          roll: 'vault-sync-state',
          tokenSaved: true,
          syncing: false,
          unsynced: true,
          tokenError: GATE_DENIED,
        },
        '*',
      ),
    )

    window.dispatchEvent(
      new MessageEvent('message', {
        data: { roll: 'vault-save-token', gate: 'new-gate' },
        source: mockContentWindow as unknown as Window,
      }),
    )
    window.dispatchEvent(
      new MessageEvent('message', {
        data: { roll: 'vault-forget-token' },
        source: mockContentWindow as unknown as Window,
      }),
    )
    window.dispatchEvent(
      new MessageEvent('message', {
        data: { roll: 'vault-retry-sync' },
        source: mockContentWindow as unknown as Window,
      }),
    )
    window.dispatchEvent(
      new MessageEvent('message', {
        data: { roll: 'vault-lock' },
        source: mockContentWindow as unknown as Window,
      }),
    )

    await waitFor(() => expect(vault.saveToken).toHaveBeenCalledWith('new-gate'))
    expect(vault.forgetToken).toHaveBeenCalledTimes(1)
    expect(vault.retrySync).toHaveBeenCalledTimes(1)
    expect(vault.lock).toHaveBeenCalledTimes(1)
  })

  it('keeps iframe mounted across photo updates and handles photo-add, photo-delete, and photo-full', async () => {
    vault.addPhoto.mockResolvedValue({ ok: true })
    vault.deletePhoto.mockResolvedValue({ ok: true })
    const { rerender } = render(<ReelShellHost />)
    const iframe = await screen.findByTestId('reel-shell')

    vault.photos = [
      ...vault.photos,
      {
        source: 'web/photos/p3',
        thumb: 'photos/p3-thumb',
        full: 'photos/p3-full',
        caption: '新',
        date: '2026-11-28',
        width: 800,
        height: 600,
        hash: 'ph3',
      },
    ]
    rerender(<ReelShellHost />)
    await waitFor(() => expect(vault.readBlob).toHaveBeenCalledWith('photos/p3-thumb'))
    expect(screen.getByTestId('reel-shell')).toBe(iframe)

    const fullBuf = new Uint8Array([1, 2, 3]).buffer
    const thumbBuf = new Uint8Array([4, 5]).buffer
    window.dispatchEvent(
      new MessageEvent('message', {
        data: {
          roll: 'photo-add',
          id: 'pa1',
          photo: { caption: '海边', date: '2026-11-28', width: 1200, height: 900, full: fullBuf, thumb: thumbBuf },
        },
        source: mockContentWindow as unknown as Window,
      }),
    )
    await waitFor(() =>
      expect(vault.addPhoto).toHaveBeenCalledWith({
        caption: '海边',
        date: '2026-11-28',
        width: 1200,
        height: 900,
        full: new Uint8Array([1, 2, 3]),
        thumb: new Uint8Array([4, 5]),
      }),
    )
    await waitFor(() =>
      expect(mockContentWindow.postMessage).toHaveBeenCalledWith(
        { roll: 'photo-result', id: 'pa1', ok: true, reason: undefined },
        '*',
      ),
    )

    window.dispatchEvent(
      new MessageEvent('message', {
        data: { roll: 'photo-full', id: 'pf1', hash: 'ph1' },
        source: mockContentWindow as unknown as Window,
      }),
    )
    await waitFor(() => expect(vault.readBlob).toHaveBeenCalledWith('photos/p1-full'))
    await waitFor(() =>
      expect(mockContentWindow.postMessage).toHaveBeenCalledWith(
        { roll: 'photo-full-result', id: 'pf1', hash: 'ph1', url: 'blob:test' },
        '*',
      ),
    )

    window.dispatchEvent(
      new MessageEvent('message', {
        data: { roll: 'photo-delete', id: 'pd1', source: 'photos/p1' },
        source: mockContentWindow as unknown as Window,
      }),
    )
    await waitFor(() => expect(vault.deletePhoto).toHaveBeenCalledWith('photos/p1'))
    await waitFor(() =>
      expect(mockContentWindow.postMessage).toHaveBeenCalledWith(
        { roll: 'photo-result', id: 'pd1', ok: true, reason: undefined },
        '*',
      ),
    )
  })
})
