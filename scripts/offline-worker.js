// create-worker.mjs supplies the matching entry document and hashed static files.
// No public vault responses, COS requests, tokens or user text pass through this cache.
const prefix = 'shiguang-shell-'
const name = prefix + shell.version
const extras = [...shell.scenery, '/manifest.webmanifest', '/icons/icon-192.png', '/icons/icon-512.png',
  '/icons/icon-maskable-512.png', '/icons/apple-touch-icon.png', '/fonts/shiguang-cover.woff2']

// Native media needs byte seeks to reach each spoken call in a voice reel.
// Cache only complete files. Build single-range responses from the cached
// bytes rather than returning the entire reel starting at "碰" on every seek.
async function cachedSound(response, range) {
  const match = /^bytes=(\d*)-(\d*)$/i.exec(range.trim())
  if (!match || !(match[1] || match[2])) return response
  const audio = await response.blob()
  const total = audio.size
  const first = match[1] ? Number(match[1]) : Math.max(total - Number(match[2]), 0)
  const last = match[1] && match[2] ? Math.min(Number(match[2]), total - 1) : total - 1
  if (first > last) return new Response(null, {
    status: 416, headers: { 'Content-Range': 'bytes */' + total },
  })
  return new Response(audio.slice(first, last + 1), {
    status: 206,
    headers: {
      'Content-Type': 'audio/mpeg',
      'Accept-Ranges': 'bytes',
      'Content-Length': String(last - first + 1),
      'Content-Range': 'bytes ' + first + '-' + last + '/' + total,
    },
  })
}

// Never cache a stale patch, error page or partial image under a valid game URL.
async function cacheFrame(cache, path) {
  const response = await fetch(path, {
    integrity: shell.frame[path], cache: 'reload', redirect: 'error', signal: AbortSignal.timeout(10000),
  })
  if (response.status !== 200) throw Error('Missing Frame image')
  // Quota pressure should not keep a valid network response from the player.
  await cache.put(path, response.clone()).catch(() => {})
  return response
}

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(name)
    await Promise.all(shell.assets.map(async path => {
      const response = await fetch(path, { cache: 'reload', redirect: 'error' })
      const type = response.headers.get('content-type') || ''
      if (!response.ok || !(path.endsWith('.css') ? /text\/css/ : /javascript/).test(type)) throw Error('Incomplete release')
      await cache.put(path, response)
    }))
    // Missing optional art must not prevent installation of the rest of the site.
    await Promise.allSettled([
      ...extras.map(path => cache.add(path)),
      ...shell.sounds.map(async path => {
        const response = await fetch(path, { redirect:'error', signal:AbortSignal.timeout(12000) })
        // COS serves MP3 as audio/mpeg and GitHub Pages uses audio/mp3.
        const type = (response.headers.get('content-type') || '').split(';', 1)[0].trim().toLowerCase()
        if (response.status === 200 && ['audio/mpeg', 'audio/mp3', 'application/octet-stream'].includes(type))
          await cache.put(path, response)
      }),
      ...Object.keys(shell.frame).map(path => cacheFrame(cache, path)),
    ])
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
  const frame = Object.hasOwn(shell.frame, url.pathname)
  const sound = shell.sounds.includes(url.pathname)
  if (url.search || (!frame && !shell.assets.includes(url.pathname) && !sound && !extras.includes(url.pathname))) return
  event.respondWith((async () => {
    const cache = await caches.open(name)
    const existing = await cache.match(frame || sound ? url.pathname : req)
    if (existing && sound && req.headers.has('range')) return cachedSound(existing, req.headers.get('range'))
    if (existing) return existing
    if (frame) return cacheFrame(cache, url.pathname)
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
