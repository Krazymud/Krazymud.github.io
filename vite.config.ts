/// <reference types="vitest/config" />
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, type ViteDevServer } from 'vite'
import { createHandler, endpoint } from './mahjong-server/http.ts'

// Vite's SPA fallback would otherwise serve the main site at /mahjong.
function serveTable(server: Pick<ViteDevServer, 'middlewares'>) {
  const api = createHandler()
  server.middlewares.use((req, res, next) => {
    if (req.url?.split('?')[0] === endpoint) return api(req, res)
    if (req.url?.split('?')[0] === '/mahjong') {
      req.url = req.url.replace('/mahjong', '/mahjong/index.html')
    }
    next()
  })
}

export default defineConfig({
  plugins: [
    react(), tailwindcss(),
    { name: 'mahjong-entry', configureServer: serveTable, configurePreviewServer: serveTable },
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
