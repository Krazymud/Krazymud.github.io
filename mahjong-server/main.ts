// Node 24. Serve only the built table, never the parent public or dist tree.
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { createHandler, endpoint } from './http.ts'

const types: Record<string, string> = {
  js: 'text/javascript', css: 'text/css', svg: 'image/svg+xml', webp: 'image/webp', html: 'text/html', mp3: 'audio/mpeg',
}
export function createTableServer() {
  const api = createHandler()
  return createServer(async (req, res) => {
    const path = req.url?.split('?')[0] || ''
    if (path === endpoint) return api(req, res)
    const isEntry = ['/mahjong', '/mahjong/', '/mahjong/index.html'].includes(path)
    const asset = /^\/mahjong\/assets\/([a-zA-Z0-9_-][a-zA-Z0-9_.-]*\.(js|css|svg|webp|mp3))$/.exec(path)
    if ((isEntry || asset) && (req.method === 'GET' || req.method === 'HEAD')) {
      const file = asset ? 'assets/' + asset[1] : 'index.html'
      try {
        const data = await readFile(new URL('../dist/mahjong/' + file, import.meta.url))
        res.setHeader('Content-Type', types[asset?.[2] ?? 'html'])
        res.setHeader('Cache-Control', asset ? 'public, max-age=31536000, immutable' : 'no-cache')
        res.end(data)
        return
      } catch {
        // No SPA fallback on a missing asset.
      }
    }
    res.writeHead(404).end()
  })
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const port = Number(process.env.PORT || 8787)
  const host = process.env.HOST || '127.0.0.1'
  createTableServer().listen(port, host, () => console.log(`Mahjong listening at http://${host}:${port}/mahjong`))
}
