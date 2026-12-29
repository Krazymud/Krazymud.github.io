/// <reference types="vitest/config" />
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { tableLanding } from './scripts/mahjong-entry.ts'

const legacy = new Set(['/mahjong', '/mahjong/', '/mahjong/index.html'])

export default defineConfig({
  // Only dist/site may be published at the private origin. Four-player builds
  // keep their existing dist/mahjong directory and local server.
  build: { outDir: 'dist/site' },
  plugins: [
    react(),
    tailwindcss(),
    {
      name: 'mahjong-redirect-only',
      generateBundle() {
        this.emitFile({ type: 'asset', fileName: 'mahjong/index.html', source: tableLanding() })
      },
      configurePreviewServer(server) {
        server.middlewares.use((req, _res, next) => {
          if (legacy.has(req.url?.split('?')[0] ?? '')) req.url = '/mahjong/index.html'
          next()
        })
      },
      configureServer(server) {
        // Development also uses a different origin. Never send a local test
        // room to the public server or run the game inside the main app.
        server.middlewares.use((req, res, next) => {
          const url = new URL(req.url ?? '/', 'http://localhost')
          if (legacy.has(url.pathname)) {
            const dst = new URL('http://127.0.0.1:5174/mahjong/')
            const rooms = url.searchParams.getAll('room')
            if (rooms.length === 1 && /^[0-9]{6}$/.test(rooms[0])) dst.searchParams.set('room', rooms[0])
            res.writeHead(302, { Location: dst.href, 'Referrer-Policy': 'no-referrer' }).end()
          } else if (url.pathname.startsWith('/mahjong/')) {
            res.writeHead(404).end()
          } else next()
        })
      },
    },
  ],
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    // Stylesheets are stubbed out in tests unless included; `?raw` imports let tests read the source.
    css: { include: [/\.css\?raw$/] },
    experimental: {
      // The per-file jsdom hints suggest fixes that don't fit: pool 'vmThreads' has no crypto.subtle (vault tests fail),
      // and isolate: false would let module-level state (prefs cache, sound context, warn-once flags) leak between files.
      diagnostics: { environment: false, isolate: false },
    },
  },
})
