import { act, renderHook, waitFor } from '@testing-library/react'
import { IDBFactory } from 'fake-indexeddb'
import { expect, it, vi } from 'vitest'
import { buildVault } from '../../scripts/lib/vaultBuild'
import { CosConflictError, putVaultUpdate, readVaultFile } from './cosVault'
import { decryptJson } from './crypto'
import { makeTestVault } from './testVault'
import type { VaultManifest } from './types'
import { useVaultMutate } from './useVaultMutate'
import { createWebStore } from './webStore'
import { mergeWhaleLog, type WhaleEvent } from './whaleLog'
import { emptyWorking, mergeWorking, playWhale, sealVaultFile } from './working'

vi.mock('./cosVault', async original => ({
  ...(await original<typeof import('./cosVault')>()),
  readVaultFile: vi.fn(), putVaultUpdate: vi.fn(), readBlobFile: vi.fn(),
}))
vi.mock('./stsTicket', async original => ({
  ...(await original<typeof import('./stsTicket')>()),
  fetchStsTicket: async () => ({ expiredTime: 9_999_999_999 }),
}))

const move = { day: 1, kind: 'paint', target: 'room', value: 'blue' }
const event: WhaleEvent = { ...move, role: 'girl', id: 'Z', seq: 7 }
const clock = { now: () => 42, uuid: () => 'a' }

it('orders concurrent events by code unit and closes each day last', () => {
  const sail = { ...event, id: 'end', seq: 1, kind: 'sail' }
  const later = { ...event, id: 'later', day: 2, seq: 50 }
  const a = [later, sail, event]
  const b = [{ ...event, id: 'a' }, { ...event }, { ...event, id: 'z', seq: 2 }]
  expect(mergeWhaleLog(a, b).map(e => e.id)).toEqual(['z', 'Z', 'a', 'end', 'later'])
  expect(mergeWhaleLog(b, a)).toEqual(mergeWhaleLog(a, b))
  const base = emptyWorking({ notes: [], lists: [], photos: [], whaleLog: a })
  expect(playWhale(base, 'boy', move, clock).manifest.whaleLog?.[1]).toEqual({
    ...move, role: 'boy', id: 'a', seq: 8,
  })
})

it('leaves legacy manifests sparse and preserves history through CLI rebuilds', async () => {
  const { dek } = await makeTestVault()
  const { manifest } = await buildVault([], null, dek)
  expect(mergeWorking(emptyWorking(manifest), emptyWorking(manifest)).manifest).not.toHaveProperty('whaleLog')
  expect((await buildVault([], manifest, dek)).manifest).not.toHaveProperty('whaleLog')
  expect((await buildVault([], { ...manifest, whaleLog: [event] }, dek)).manifest.whaleLog).toEqual([event])
})

it('restores pending history offline, rebases only local edits and retries with the same ID', async () => {
  const vault = await makeTestVault()
  const manifest = await decryptJson<VaultManifest>(vault.dek, vault.file.manifest)
  const store = createWebStore(new IDBFactory())!
  await store.saveToken('test', vault.dek)
  const mount = () => renderHook(() => useVaultMutate({ ...vault, manifest, store, clock, apiFetch: vi.fn() }))
  const read = vi.mocked(readVaultFile)
  const put = vi.mocked(putVaultUpdate)
  const remote = async (whaleLog: WhaleEvent[], etag: string) => ({
    file: await sealVaultFile(vault.dek, emptyWorking({ ...manifest, whaleLog }), vault.file), etag,
  })
  read.mockResolvedValueOnce(await remote([event], 'start')).mockRejectedValue(new Error('offline'))
  put.mockRejectedValueOnce(new Error('offline'))
  const first = mount()
  await waitFor(() => expect(first.result.current.canEdit).toBe(true))
  await act(async () => { await first.result.current.playWhale('boy', move) })
  expect(first.result.current.unsynced).toBe(true)
  first.unmount()

  const second = mount()
  await waitFor(() => expect(second.result.current.canEdit).toBe(true))
  const local = { ...move, role: 'boy' as const, id: 'a', seq: 8 }
  expect(second.result.current.manifest.whaleLog).toEqual([event, local])
  const partner = { ...event, id: 'B', seq: 8 }
  read.mockResolvedValueOnce(await remote([partner], 'next'))
    .mockResolvedValueOnce(await remote([partner, local], 'retry'))
  put.mockRejectedValueOnce(new CosConflictError()).mockResolvedValueOnce({ etag: 'ok' })
  await act(async () => { await second.result.current.retrySync() })
  expect(put.mock.calls.map(([call]) => call.etag)).toEqual(['start', 'next', 'retry'])
  for (const [call] of put.mock.calls.slice(1)) {
    expect((await decryptJson<VaultManifest>(vault.dek, call.vaultFile.manifest)).whaleLog).toEqual([partner, local])
  }
  expect(await store.loadVaultPending()).toBeNull()
  second.unmount()
})
