import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import type { ConnectionData } from '../../vault/connection'
import { PetProvider, usePet } from '../pet/PetContext'
import { ConnectionProvider, useConnection } from './Connection'

const vault = vi.hoisted(() => ({
  photos: [], lists: [], qna: [], loading: false, canEdit: true,
  notes: [
    { source: 's', blob: 'sealed', title: '机密', unlockAt: '2999-01-01', date: '2026-12-01' },
    { source: 'a', blob: 'open', title: '海边', date: '2026-10-01' },
  ],
  readBlob: vi.fn(async () => new TextEncoder().encode('远处的灯塔')),
  changeConnection: vi.fn(async () => ({ ok: true })),
  connection: {} as ConnectionData,
}))
vi.mock('../../darkroom/VaultBridge', () => ({ useDarkroomVault: () => vault }))
afterEach(() => { vault.connection = {}; vi.clearAllMocks(); localStorage.clear() })

function Controls() {
  const c = useConnection()
  const pet = usePet()
  return <>
    <button onClick={() => c.open('search')}>查找</button>
    <button onClick={() => c.open('inbox')}>来信</button>
    <button onClick={() => pet.setRole(pet.role === 'girl' ? 'boy' : 'girl')}>切换</button>
    <output data-testid="status">{c.unread}/{c.incoming?.id}/{pet.pendingNoteSource}</output>
  </>
}
const app = () => <PetProvider><ConnectionProvider><Controls /></ConnectionProvider></PetProvider>

it('loads only permitted bodies on demand, saves by role, closes with Escape and jumps to the note', async () => {
  render(app())
  fireEvent.click(screen.getByText('查找'))
  expect(screen.queryByText('机密')).toBeNull()
  expect(vault.readBlob).not.toHaveBeenCalled()
  fireEvent.change(screen.getByLabelText('搜索回忆'), { target: { value: '灯塔' } })
  await screen.findByText('远处的灯塔')
  expect(vault.readBlob.mock.calls).toEqual([['open']])
  fireEvent.click(screen.getByLabelText('收藏这条回忆'))
  expect(vault.changeConnection).toHaveBeenCalledWith('girl',{ type: 'star', id: 'note/a', on: true })
  fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
  expect(screen.queryByRole('dialog')).toBeNull()
  fireEvent.click(screen.getByText('查找'))
  fireEvent.click(screen.getByText('海边'))
  expect(screen.getByTestId('status')).toHaveTextContent('0//a')
})

it('never replays history after load, delayed sync or identity changes and only marks incoming messages', async () => {
  const old = { id: 'old', role: 'boy' as const, at: Date.now(), kind: 'hug' as const }
  vault.connection = { signals: [old] }
  const view = render(app())
  const status = screen.getByTestId('status')
  expect(status).toHaveTextContent('1//')
  const stale = { ...old, at: 1, id: 'older' }
  vault.connection = { signals: [old,stale] }
  view.rerender(app())
  expect(status).toHaveTextContent('2//')
  vault.connection = { signals: [{ ...old, id: 'new', at: Date.now() },old,stale] }
  view.rerender(app())
  await waitFor(() => expect(status).toHaveTextContent('3/new/'))
  fireEvent.click(screen.getByText('切换'))
  expect(status).toHaveTextContent('0//')
  fireEvent.click(screen.getByText('切换'))
  expect(status).toHaveTextContent('3//')
  fireEvent.click(screen.getByText('来信'))
  fireEvent.click(screen.getByText('全部已读'))
  expect(vault.changeConnection).toHaveBeenCalledWith('girl',{ type: 'read', ids: expect.arrayContaining(['signal/older/1']) })
})
