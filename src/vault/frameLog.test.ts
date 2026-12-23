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
import { mergeFrameLog, type FrameEvent } from './frameLog'
import { emptyWorking, mergeWorking, postFrame, sealVaultFile, sealWorking } from './working'

vi.mock('./cosVault', async original => ({
  ...(await original<typeof import('./cosVault')>()),
  readVaultFile: vi.fn(), putVaultUpdate: vi.fn(), readBlobFile: vi.fn(),
}))
vi.mock('./stsTicket', async original => ({
  ...(await original<typeof import('./stsTicket')>()),
  fetchStsTicket: async () => ({ expiredTime: 9_999_999_999 }),
}))

const game = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const move = { game: game(1), type: 'ready' as const, round: 0, data: '' }
const event: FrameEvent = { ...move, type: 'invite', role: 'girl', id: 'Z', at: 7 }
const clock = { now: () => 42, uuid: () => 'a' }
const archive = { retiredLog: [{ id: 'old', payload: { value: 1 } }] }

it('orders concurrent edits consistently and deduplicates retries', () => {
  const ready = { ...event, ...move, id: 'a' }
  const a = [ready, event]
  const b = [{ ...ready }, { ...ready, id: 'B', at: 9 }]
  expect(mergeFrameLog(a, b).map(e => e.id)).toEqual(['Z', 'a', 'B'])
  expect(mergeFrameLog(b, a)).toEqual(mergeFrameLog(a, b))
})

it('evicts whole games by invitation time and keeps standalone pending moves', () => {
  const invites = Array.from({ length: 13 }, (_, i) => ({ ...event, game: game(i), id: String(i), at: i }))
  const moves = invites.map(e => ({ ...e, type: 'finish' as const, id: 'f' + e.id, at: 100 - e.at }))
  expect(mergeFrameLog(moves)).toHaveLength(13)
  const log = mergeFrameLog(invites, moves)
  expect(log).toHaveLength(24)
  expect(log.some(e => e.game === game(0))).toBe(false)
})

it('validates before saving and ignores malformed events on merge', () => {
  const base = emptyWorking({ notes: [], lists: [], photos: [] })
  for (const patch of [{ game: 'bad' }, { round: -1 }, { round: 100 }, { round: 1.5 }, { data: 'x'.repeat(4097) }]) {
    expect(() => postFrame(base, 'boy', { ...move, ...patch }, clock)).toThrow()
    expect(mergeFrameLog([{ ...event, ...patch }])).toEqual([])
  }
  const max = { ...move, round: 99, data: 'x'.repeat(4096) }
  expect(postFrame(base, 'boy', max, clock).manifest.frameLog?.[0]).toMatchObject(max)
})

it('leaves legacy manifests sparse and preserves history through CLI rebuilds', async () => {
  const { dek } = await makeTestVault()
  const { manifest } = await buildVault([], null, dek)
  expect(mergeWorking(emptyWorking(manifest), emptyWorking(manifest)).manifest).not.toHaveProperty('frameLog')
  expect((await buildVault([], manifest, dek)).manifest).not.toHaveProperty('frameLog')
  const rebuilt = await buildVault([], { ...manifest, frameLog: [event], ...archive }, dek)
  expect(rebuilt.manifest).toMatchObject({ frameLog: [event], ...archive })
})

it('restores pending history offline, rebases only local edits and retries with the same ID', async () => {
  const vault = await makeTestVault()
  const manifest = await decryptJson<VaultManifest>(vault.dek, vault.file.manifest)
  const store = createWebStore(new IDBFactory())!
  await store.saveToken('test', vault.dek)
  const uuid = vi.fn(() => 'a')
  const mount = () => renderHook(() => useVaultMutate({ ...vault, manifest, store, clock: { ...clock, uuid }, apiFetch: vi.fn() }))
  const read = vi.mocked(readVaultFile)
  const put = vi.mocked(putVaultUpdate)
  const remote = async (frameLog: FrameEvent[], etag: string) => ({
    file: await sealVaultFile(vault.dek, emptyWorking({ ...manifest, frameLog, ...archive }), vault.file), etag,
  })
  read.mockResolvedValueOnce(await remote([event], 'start')).mockRejectedValue(new Error('offline'))
  put.mockRejectedValueOnce(new Error('offline'))
  const first = mount()
  await waitFor(() => expect(first.result.current.canEdit).toBe(true))
  await act(async () => { await first.result.current.postFrame('boy', move) })
  expect(first.result.current.unsynced).toBe(true)
  first.unmount()

  const second = mount()
  await waitFor(() => expect(second.result.current.canEdit).toBe(true))
  const local = { ...move, role: 'boy' as const, id: 'a', at: 42 }
  expect(second.result.current.manifest.frameLog).toEqual([event, local])
  const partner = { ...event, id: 'B', at: 42, type: 'start' as const }
  read.mockResolvedValueOnce(await remote([partner], 'next'))
    .mockResolvedValueOnce(await remote([partner, local], 'retry'))
  put.mockRejectedValueOnce(new CosConflictError()).mockResolvedValueOnce({ etag: 'ok' })
  await act(async () => { await second.result.current.retrySync() })
  expect(put.mock.calls.map(([call]) => call.etag)).toEqual(['start', 'next', 'retry'])
  for (const [call] of put.mock.calls.slice(1)) {
    const saved = await decryptJson<VaultManifest>(vault.dek, call.vaultFile.manifest)
    expect(saved).toMatchObject({ frameLog: [partner, local], ...archive })
  }
  expect(uuid).toHaveBeenCalledTimes(1)
  expect(await store.loadVaultPending()).toBeNull()
  read.mockResolvedValueOnce(await remote([event], 'poll'))
  await act(async () => {
    const pull = second.result.current.pollFrames()
    await second.result.current.pollFrames()
    expect(second.result.current.syncing).toBe(false)
    await pull
  })
  expect(second.result.current.manifest.frameLog).toEqual([event])
  expect(put).toHaveBeenCalledTimes(3)
  second.unmount()
})

it('keeps archived pending events without replaying stale snapshots or duplicating a retry', async () => {
  const vault = await makeTestVault()
  const manifest = await decryptJson<VaultManifest>(vault.dek, vault.file.manifest)
  const store = createWebStore(new IDBFactory())!
  await store.saveToken('test', vault.dek)
  const queued = { id: 'queued', payload: { value: 2 } }
  const previous = { ...manifest, retiredLog: [{ id: 'stale' }, queued] }
  const pending = emptyWorking(previous)
  pending.updatedAt['retired/queued'] = 10
  await store.saveVaultPending(await sealWorking(vault.dek, pending))
  const remote = async (current: VaultManifest, etag: string) => ({
    file: await sealVaultFile(vault.dek, emptyWorking(current), vault.file), etag,
  })
  const base = { ...manifest, ...archive }
  const latest = { ...manifest, retiredLog: [...archive.retiredLog, queued] }
  vi.mocked(readVaultFile).mockResolvedValueOnce(await remote(base, 'base'))
    .mockResolvedValueOnce(await remote(latest, 'new'))
  const put = vi.mocked(putVaultUpdate).mockClear()
  put.mockRejectedValueOnce(new CosConflictError()).mockResolvedValueOnce({ etag: 'ok' })
  const view = renderHook(() => useVaultMutate({ ...vault, manifest, store, clock, apiFetch: vi.fn() }))
  await waitFor(() => expect(put).toHaveBeenCalledTimes(2))
  await waitFor(() => expect(view.result.current.unsynced).toBe(false))
  for (const [call] of put.mock.calls) {
    const saved = await decryptJson<VaultManifest>(vault.dek, call.vaultFile.manifest)
    expect(saved).toMatchObject({ retiredLog: latest.retiredLog })
    expect(saved).not.toHaveProperty('frameLog')
  }
  expect(await store.loadVaultPending()).toBeNull()
  view.unmount()
})
