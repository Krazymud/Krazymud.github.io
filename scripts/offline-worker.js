// create-worker.mjs supplies the matching entry document and hashed static files.
// No public vault responses, COS requests, tokens or user text pass through this cache.
const prefix = 'shiguang-shell-'
const name = prefix + shell.version
const extras = ['/manifest.webmanifest', '/favicon.svg', '/icons/icon-192.png', '/icons/icon-512.png',
  '/icons/icon-maskable-512.png', '/icons/apple-touch-icon.png', '/fonts/shiguang-cover.woff2']
self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(name)
    await Promise.all(shell.assets.map(async path => {
      const response = await fetch(path, { cache: 'reload', redirect: 'error' })
      const type = response.headers.get('content-type') || ''
      if (!response.ok || !(path.endsWith('.css') ? /text\/css/ : /javascript/).test(type)) throw Error('Incomplete release')
      await cache.put(path, response)
    }))
    await Promise.allSettled(extras.map(path => cache.add(path)))
  })())
})
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = (await caches.keys()).filter(key => key.startsWith(prefix) && key !== name)
    // Keep one previous set for tabs with an in-progress edit or export.
    await Promise.all(keys.slice(0, -1).map(key => caches.delete(key)))
    await self.clients.claim()
  })())
})
self.addEventListener('message', event => {
  if (event.data === 'activate-update') event.waitUntil(self.skipWaiting())
})
self.addEventListener('fetch', event => {
  const req = event.request
  const url = new URL(req.url)
  if (req.method !== 'GET' || url.origin !== self.location.origin || req.headers.has('authorization')) return
  if (req.mode === 'navigate' && ['/', '/index.html', '/404.html'].includes(url.pathname)) {
    event.respondWith(Promise.resolve(new Response(shell.html, {headers: {'Content-Type': 'text/html; charset=utf-8'}})))
    return
  }
  if (url.search || ![...shell.assets, ...extras].includes(url.pathname)) return
  event.respondWith((async () => {
    const cache = await caches.open(name)
    const existing = await cache.match(req)
    if (existing) return existing
    return fetch(req)
  })())
})
self.addEventListener('push', event => {
  // The relay sends no payload. Do not use message text from external events.
  event.waitUntil(self.registration.showNotification('拾光', {
    body: '有新的双人互动，打开拾光查看。', icon: '/icons/icon-192.png', tag: 'shiguang-message',
  }))
})
self.addEventListener('notificationclick', event => {
  event.notification.close()
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({type: 'window'})
    const tab = windows.find(w => new URL(w.url).pathname === '/')
    if (tab) { await tab.focus(); tab.postMessage('open-inbox') }
    else await self.clients.openWindow('/')
  })())
})
