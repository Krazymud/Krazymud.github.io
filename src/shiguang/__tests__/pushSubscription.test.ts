import { expect, it, vi } from 'vitest'
import { subscribeWith, subscriptionMatches } from '../lib/desktop'

function subscription(bytes: number[], expirationTime: number | null = null) {
  return {
    options: { applicationServerKey: new Uint8Array(bytes).buffer },
    unsubscribe: vi.fn(async () => true),
    expirationTime,
  } as unknown as PushSubscription
}

it('recognizes expired and rotated push subscriptions', () => {
  expect(subscriptionMatches(subscription([251, 255]), '-_8')).toBe(true)
  expect(subscriptionMatches(subscription([251, 255]), 'other')).toBe(false)
  expect(subscriptionMatches(subscription([251, 255], Date.now() - 1000), '-_8')).toBe(false)
})

it('renews a replaced key only after an explicit subscribe request', async () => {
  const old = subscription([0, 0]), fresh = subscription([251, 255])
  const subscribe = vi.fn().mockRejectedValueOnce(new DOMException('stale', 'InvalidStateError'))
    .mockResolvedValueOnce(fresh)
  const manager = { subscribe, getSubscription: async () => old } as unknown as PushManager
  const result = subscribeWith(manager, '-_8')
  expect(subscribe).toHaveBeenCalledTimes(1)
  expect(await result).toBe(fresh)
  expect(old.unsubscribe).toHaveBeenCalledOnce()
  expect(subscribe).toHaveBeenCalledTimes(2)
  expect(subscribe).toHaveBeenLastCalledWith({ applicationServerKey: '-_8', userVisibleOnly: true })
})

it('does not invalidate an existing device on a failed network request or denied permission', async () => {
  const old = subscription([0, 0])
  for (const name of ['NotAllowedError','NetworkError']) {
    const error = new DOMException('unavailable', name)
    const manager = { subscribe: async () => { throw error }, getSubscription: async () => old } as unknown as PushManager
    await expect(subscribeWith(manager, '-_8')).rejects.toBe(error)
  }
  expect(old.unsubscribe).not.toHaveBeenCalled()
})
