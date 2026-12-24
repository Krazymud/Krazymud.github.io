import { useEffect, useState } from 'react'

interface InstallPrompt extends Event {
  prompt(): Promise<unknown>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}
let prompt: InstallPrompt | undefined
let update: ServiceWorker | undefined
let registration: ServiceWorkerRegistration | undefined
let installed = false
const notifyKey = 'shiguang.notices'
const announce = () => window.dispatchEvent(new Event('shiguang-desktop'))

export function registerDesktop() {
  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault()
    prompt = event as InstallPrompt
    announce()
  })
  window.addEventListener('appinstalled', () => { prompt = undefined; installed = true; announce() })
  if (!('serviceWorker' in navigator) || !import.meta.env.PROD) return
  void navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).then(reg => {
    registration = reg
    const check = () => {
      if (reg.waiting && navigator.serviceWorker.controller) update = reg.waiting
      announce()
    }
    function observe() {
      reg.installing?.addEventListener('statechange', check)
    }
    reg.addEventListener('updatefound', observe)
    observe()
    check()
    navigator.serviceWorker.addEventListener('controllerchange', () => { update = undefined; announce() })
    let checked = Date.now()
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && Date.now() > checked + 3600_000) {
        checked = Date.now()
        void reg.update().catch(() => {})
      }
    })
  }).catch(() => { /* restricted browsers still have the regular site */ })
}

export function useDesktop() {
  const [,refresh] = useState(0)
  useEffect(() => {
    const change = () => refresh(n => n + 1)
    window.addEventListener('shiguang-desktop', change)
    return () => window.removeEventListener('shiguang-desktop', change)
  }, [])
  return {
    ready: !!registration?.active,
    installed: installed || !!window.matchMedia?.('(display-mode: standalone)').matches ||
      !!(navigator as Navigator & { standalone?: boolean }).standalone,
    canInstall: !!prompt, canUpdate: !!update,
    async install() {
      if (!prompt) return
      const request = prompt
      prompt = undefined
      try {
        await request.prompt()
        installed = (await request.userChoice).outcome === 'accepted'
      } finally { announce() }
    },
    reload() {
      if (!update) return
      navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true })
      update.postMessage('activate-update')
    },
  }
}

export function notificationsEnabled() {
  try { return typeof Notification !== 'undefined' && Notification.permission === 'granted' && localStorage.getItem(notifyKey) === 'yes' }
  catch { return false }
}

export async function allowNotifications(enable: boolean) {
  if (enable && (typeof Notification === 'undefined' || await Notification.requestPermission() !== 'granted')) return false
  localStorage.setItem(notifyKey, enable ? 'yes' : 'no')
  return true
}

export function appBadge(count: number) {
  if (count) void navigator.setAppBadge?.(count).catch(() => {})
  else void navigator.clearAppBadge?.().catch(() => {})
}

export async function currentSubscription() {
  // Some WebKit hosts expose PushManager even when the push service is unavailable.
  // Avoid blocking offline updates and locking on a lookup before notification consent.
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return null
  return await registration?.pushManager?.getSubscription() ?? null
}

export function subscriptionMatches(current: PushSubscription, publicKey: string) {
  if (current.expirationTime != null && current.expirationTime <= Date.now()) return false
  const previous = current.options?.applicationServerKey
  if (!previous) return true // Older browsers do not expose the subscription's key.
  const encoded = btoa(String.fromCharCode(...new Uint8Array(previous)))
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
  return encoded === publicKey
}

// Called only by an explicit opt-in. Keep the first subscribe in the same
// activation as the tap. Never remove a valid subscription on a network error.
export async function subscribeWith(manager: PushManager, publicKey: string) {
  const request = () => manager.subscribe({ userVisibleOnly: true, applicationServerKey: publicKey })
  try {
    const result = await request()
    if (subscriptionMatches(result, publicKey)) return result
  } catch (error) {
    if ((error as {name?: string})?.name !== 'InvalidStateError') throw error
  }
  const existing = await manager.getSubscription()
  if (existing && subscriptionMatches(existing, publicKey)) return existing
  if (existing) await existing.unsubscribe()
  const next = await request()
  if (!subscriptionMatches(next, publicKey)) throw new Error('Subscription did not refresh')
  return next
}

export async function subscribe(publicKey: string) {
  if (!registration?.active || !registration.pushManager) throw new Error('Push unavailable')
  return subscribeWith(registration.pushManager, publicKey)
}

export async function stopSubscription() {
  const current = await currentSubscription()
  if (current) await current.unsubscribe()
}

export async function notifyPartner() {
  if (!notificationsEnabled()) return
  const options = { body: '有新的双人互动，打开拾光查看。', icon: '/icons/icon-192.png', tag: 'shiguang-message' }
  try {
    if (registration?.active) await registration.showNotification('拾光', options)
    else new Notification('拾光', options)
  } catch { /* unsupported on some mobile browsers */ }
}
