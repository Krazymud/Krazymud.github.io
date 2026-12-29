import { defineConfig, mergeConfig, type ViteDevServer } from 'vite'
import table from './vite.mahjong.config.ts'
import { createHandler, endpoint } from './mahjong-server/http.ts'

// The game team's build config remains the source of its assets and chunks.
function rooms(server: Pick<ViteDevServer, 'middlewares'>) {
  const api = createHandler()
  server.middlewares.use((req, res, next) => {
    if (req.url?.split('?')[0] === endpoint) return api(req, res)
    next()
  })
}

export default mergeConfig(
  table,
  defineConfig({
    server: { host: '127.0.0.1', port: 5174, strictPort: true },
    plugins: [{ name: 'table-api', configureServer: rooms, configurePreviewServer: rooms }],
  }),
)
