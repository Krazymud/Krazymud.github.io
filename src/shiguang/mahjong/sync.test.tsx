import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { generateDek } from '../../vault/crypto'
import { legacyCollectionKey, sealedCollection } from '../../vault/tableStorage'
import type { EncryptedObject, TableChannel } from '../../vault/tableChannel'
import { emptyCollection } from './collection'
import { useCollection } from './useCollection'
import { postReaction, recentReactions, useReactions, type Reaction } from './useReactions'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.useRealTimers()
  localStorage.clear()
  sessionStorage.clear()
})

function object(): EncryptedObject {
  let tag: string | null = null,
    data: unknown = null,
    rev = 0
  return {
    async read(old) {
      return { data: old === tag ? null : structuredClone(data), tag }
    },
    async write(next, old) {
      if (tag !== old) throw Error('conflict')
      data = structuredClone(next)
      tag = 'v' + ++rev
      return tag
    },
  }
}

describe('私人相册', () => {
  it('migrates the legacy value only after a verified encrypted write, separated by vault', async () => {
    const key = await generateDek()
    const value = { ...emptyCollection(), recordedRounds: ['test-private-hand'] }
    localStorage.setItem(legacyCollectionKey, JSON.stringify(value))
    const storage = sealedCollection(key, 'a')
    expect(await storage.loadLocal()).toEqual(value)
    expect(localStorage.getItem(legacyCollectionKey)).toBeNull()
    expect(JSON.stringify(localStorage)).not.toContain('test-private-hand')
    expect(await sealedCollection(key, 'b').loadLocal()).toBeNull()
    await expect(sealedCollection(await generateDek(), 'a').loadLocal()).rejects.toThrow()
    expect(await sealedCollection(key, 'a').loadLocal()).toEqual(value)
  })

  it('preserves the original if migration cannot be persisted', async () => {
    const storage = sealedCollection(await generateDek(), 'test')
    const old = JSON.stringify(emptyCollection())
    localStorage.setItem(legacyCollectionKey, old)
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw Error('quota')
    })
    await expect(storage.loadLocal()).rejects.toThrow()
    expect(localStorage.getItem(legacyCollectionKey)).toBe(old)
  })

  it('warns on write failure and saves the same pending value on retry', async () => {
    const storage = {
      loadLocal: async () => null,
      saveLocal: vi.fn().mockRejectedValueOnce(Error('quota')).mockResolvedValue(undefined),
    }
    const io: TableChannel = { ...object(), ...storage, collection: storage }
    const hook = renderHook(() => useCollection(io, false, true))
    await waitFor(() => expect(hook.result.current.ready).toBe(true))
    const record = { ...emptyCollection(), recordedRounds: ['one'] }
    act(() => hook.result.current.commit(record))
    await waitFor(() => expect(hook.result.current.saveState).toBe('failed'))
    act(() => hook.result.current.retry())
    await waitFor(() => expect(hook.result.current.saveState).toBe('ready'))
    expect(storage.saveLocal).toHaveBeenLastCalledWith(record)
  })

  it('merges two concurrent updates and does not rewrite an unchanged gallery', async () => {
    const port = object()
    const write = vi.spyOn(port, 'write')
    const local = { loadLocal: async () => null, saveLocal: async () => {} }
    const io = { ...object(), ...local, collection: local, sharedCollection: port }
    const a = renderHook(() => useCollection(io, true, true))
    const b = renderHook(() => useCollection(io, true, true))
    await waitFor(() => expect([a.result.current.cloud, b.result.current.cloud]).toEqual(['synced', 'synced']))
    expect(write).not.toHaveBeenCalled()
    act(() => {
      a.result.current.commit({ ...emptyCollection(), recordedRounds: ['one'] })
      b.result.current.commit({ ...emptyCollection(), recordedRounds: ['two'] })
    })
    await waitFor(async () => expect((await port.read()).data).toMatchObject({ recordedRounds: ['one', 'two'] }))
    const total = write.mock.calls.length
    act(() => window.dispatchEvent(new Event('online')))
    await waitFor(() => expect(a.result.current.collection).toEqual(b.result.current.collection))
    expect(write).toHaveBeenCalledTimes(total)
  })
})

describe('双向互动', () => {
  function event(n: number): Reaction {
    return { id: n.toString(16).padStart(32, '0'), kind: 'tea', from: 0, match: 'm', hand: 0, at: Date.now() }
  }
  it('rejects stale, cross-round, forged-kind and wrong-sender events', () => {
    const valid = event(1)
    const list = [
      { ...valid, at: Date.now() - 26000 },
      { ...valid, kind: 'invalid' },
      { ...valid, hand: 1 },
      { ...valid, from: 1 },
      { ...valid, match: 'previous' },
      valid,
    ]
    expect(recentReactions({ events: list }, 'm', 0, 0)).toEqual([valid])
  })
  it('handles a lost acknowledgement without delivering a second copy', async () => {
    const port = object(),
      write = port.write
    port.write = vi.fn(async (data, tag) => {
      await write(data, tag)
      throw Error('lost acknowledgement')
    })
    const tea = event(1)
    await postReaction(port, tea, () => true)
    expect(port.write).toHaveBeenCalledTimes(1)
    expect((await port.read()).data).toEqual({ events: [tea] })
  })
  it('handles simultaneous throws, reconnect and mount without replay', async () => {
    vi.useFakeTimers()
    const ports = [object(), object()] as const
    const a = renderHook(() => useReactions(ports, 'match', 0, 0, false))
    const b = renderHook(() => useReactions(ports, 'match', 0, 1, false))
    await act(async () => {
      a.result.current.send('tea')
      b.result.current.send('peanut')
      await vi.advanceTimersByTimeAsync(1500)
    })
    expect(a.result.current.incoming?.kind).toBe('peanut')
    expect(b.result.current.incoming?.kind).toBe('tea')
    b.unmount()
    const c = renderHook(() => useReactions(ports, 'match', 0, 1, false))
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000)
    })
    expect(c.result.current.incoming).toBeNull()
    await act(async () => {
      a.result.current.send('face')
      await vi.advanceTimersByTimeAsync(1500)
    })
    expect(c.result.current.incoming?.kind).toBe('face')
  })
})
