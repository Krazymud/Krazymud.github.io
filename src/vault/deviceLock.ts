// Only a revocation id travels between pages. Unlocking always happens in
// the current page with its own passphrase or an explicitly remembered key.
export const lockSignal = 'shiguang.device-lock.v2'
export function lockVersion(): string | null {
  try {
    return localStorage.getItem(lockSignal) ?? 'initial'
  } catch {
    return null
  }
}

function channel() {
  try {
    return new BroadcastChannel(lockSignal)
  } catch {
    return null
  }
}

export function announceLock() {
  const version = Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-')
  try {
    localStorage.setItem(lockSignal, version)
  } catch {
    /* BroadcastChannel still covers open tabs when storage is restricted. */
  }
  const bus = channel()
  try {
    bus?.postMessage(version)
  } catch {
    // Local revocation must still complete if messaging is unavailable.
  } finally {
    bus?.close()
  }
  return version
}

export function watchLocks(onLock: () => void) {
  const bus = channel()
  let last = lockVersion()
  const receive = (value: string | null) => {
    if (last === value) return
    last = value
    onLock()
  }
  const check = () => receive(lockVersion())
  function storage(event: StorageEvent) {
    if (event.key === lockSignal || event.key === null) check()
  }
  if (bus)
    bus.onmessage = (event) => {
      if (typeof event.data === 'string') receive(event.data)
    }
  window.addEventListener('storage', storage)
  window.addEventListener('pageshow', check)
  window.addEventListener('focus', check)
  document.addEventListener('visibilitychange', check)
  return {
    // The initiating tab receives neither its own storage event nor a second
    // logout when focus changes while its IndexedDB writes are finishing.
    note(version: string) {
      last = version
    },
    dispose() {
      bus?.close()
      window.removeEventListener('storage', storage)
      window.removeEventListener('pageshow', check)
      window.removeEventListener('focus', check)
      document.removeEventListener('visibilitychange', check)
    },
  }
}
