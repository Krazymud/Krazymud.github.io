import { act, renderHook, waitFor } from '@testing-library/react'
import { IDBFactory } from 'fake-indexeddb'
import { expect, it, vi } from 'vitest'
import { generateDek } from './crypto'
import { makeTestVault } from './testVault'
import { useVaultMutate } from './useVaultMutate'
import { createWebStore } from './webStore'
import { openWorking } from './working'

it('recovers pending interactions from encrypted IndexedDB without network or a readable plaintext copy', async () => {
  const store = createWebStore(new IDBFactory())!
  const test = await makeTestVault()
  const options = {
    ...test, manifest: { photos: [], notes: [], lists: [] }, store,
    apiFetch: vi.fn(async () => { throw new Error('offline') }),
    initialGate: 'test', clock: { uuid: () => 'offline-signal', now: () => 10 },
  }
  const first = renderHook(() => useVaultMutate(options))
  await waitFor(() => expect(first.result.current.canEdit).toBe(true))
  await act(async () => {
    expect(await first.result.current.changeConnection('boy',{ type: 'send', kind: 'heart' })).toEqual({ ok: true })
  })
  expect(first.result.current.unsynced).toBe(true)
  first.unmount()
  const pending = await store.loadVaultPending()
  expect(pending).toBeTruthy()
  expect(pending).not.toContain('offline-signal')
  await expect(openWorking(await generateDek(),pending!)).rejects.toThrow()
  const second = renderHook(() => useVaultMutate(options))
  await waitFor(() => expect(second.result.current.canEdit).toBe(true))
  expect(second.result.current.manifest.connection?.signals).toEqual([{ role: 'boy', at: 10, id: 'offline-signal', kind: 'heart' }])
  second.unmount()
})
