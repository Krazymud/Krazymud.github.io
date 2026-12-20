import { useEffect, useMemo, useRef, useState } from 'react'
import type { VaultKey } from '../../vault/crypto'
import { useDarkroomVault } from '../../darkroom/VaultBridge'
import { usePet } from '../pet/PetContext'
import { freshVisit, presenceChannel, VISIT_TTL, type Visit } from './presence'

const preference = 'shiguang.sharePresence'
function hasOptedIn() {
  try { return localStorage.getItem(preference) === 'yes' } catch { return false }
}

export function usePresence(dek: VaultKey, gate: string | undefined, api: typeof fetch) {
  const { role, roomOpen, celebrate } = usePet()
  const { loading, tokenError } = useDarkroomVault()
  const other = role === 'girl' ? 'boy' : 'girl'
  const [enabled, setEnabled] = useState(hasOptedIn)
  const [remote, setRemote] = useState<Visit | null>(null)
  const [readFailed, setReadFailed] = useState(false)
  const [writeFailed, setWriteFailed] = useState(false)
  const failed = readFailed || writeFailed
  const [photo, setPhoto] = useState<string>()
  const [following, setFollowing] = useState(false)
  const [visible, setVisible] = useState(() => !document.hidden && navigator.onLine)
  const available = enabled && !loading && !tokenError && visible && !!gate
  const channel = useMemo(() => gate ? presenceChannel(dek, gate, api) : null, [dek, gate, api])
  const lastSeen = useRef<Visit | null>(null)
  const peer = available && !failed ? freshVisit(remote, other, Date.now()) : null

  useEffect(() => {
    const sync = () => setVisible(!document.hidden && navigator.onLine)
    const hide = () => setVisible(false)
    const storage = () => setEnabled(hasOptedIn())
    document.addEventListener('visibilitychange', sync)
    window.addEventListener('pageshow', sync)
    window.addEventListener('pagehide', hide)
    window.addEventListener('offline', hide)
    window.addEventListener('online', sync)
    window.addEventListener('storage', storage)
    return () => {
      document.removeEventListener('visibilitychange', sync)
      window.removeEventListener('pageshow', sync)
      window.removeEventListener('pagehide', hide)
      window.removeEventListener('offline', hide)
      window.removeEventListener('online', sync)
      window.removeEventListener('storage', storage)
    }
  }, [])

  useEffect(() => {
    setPhoto(undefined)
    setFollowing(false)
    lastSeen.current = null
    setRemote(null)
  }, [role, enabled])

  useEffect(() => {
    if (!available || !channel) {
      setRemote(null)
      setFollowing(false)
      return
    }
    let active = true
    let timer = 0
    let expires = 0
    async function poll() {
      try {
        const visit = await channel!.read(other)
        if (!active) return
        setReadFailed(false)
        setRemote(visit)
        if (visit?.room && !lastSeen.current?.room) celebrate('对方回到小屋啦')
        lastSeen.current = visit
        window.clearTimeout(expires)
        if (visit) expires = window.setTimeout(() => setRemote(null), Math.max(0, visit.at + VISIT_TTL - Date.now()))
      } catch {
        if (active) { setReadFailed(true); setRemote(null) }
      } finally {
        if (active) timer = window.setTimeout(poll, following ? 2400 : 6000)
      }
    }
    void poll()
    return () => { active = false; window.clearTimeout(timer); window.clearTimeout(expires) }
  }, [available, channel, other, following, celebrate])

  useEffect(() => {
    if (!peer?.photo) setFollowing(false)
  }, [peer?.photo])

  // Clear only on leaving the session, not on every slide or room change.
  useEffect(() => {
    if (!available || !channel) return
    return () => { void channel.write(role, null).catch(() => {}) }
  }, [available, channel, role])

  useEffect(() => {
    if (!available || !channel) return
    let active = true
    let timer = 0
    async function pulse() {
      try {
        await channel!.write(role, { role, at: Date.now(), room: roomOpen, ...(photo ? { photo } : {}) })
        if (active) setWriteFailed(false)
      } catch {
        if (active) setWriteFailed(true)
      } finally {
        if (active) timer = window.setTimeout(pulse, 16_000)
      }
    }
    const start = window.setTimeout(pulse, 160)
    return () => { active = false; window.clearTimeout(start); window.clearTimeout(timer) }
  }, [role, roomOpen, available, channel, photo])

  function toggle() {
    try { localStorage.setItem(preference, enabled ? 'no' : 'yes') } catch { /* session only */ }
    setEnabled(!enabled)
  }
  return { enabled, toggle, peer, failed: enabled && (failed || !gate || !navigator.onLine || !!tokenError),
    photo, setPhoto, following, setFollowing }
}
