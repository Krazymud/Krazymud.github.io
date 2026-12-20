import { createHash } from 'node:crypto'
import { copyFile, readFile, readdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

export async function createWorker(dir) {
  const html = await readFile(join(dir, 'index.html'), 'utf8')
  const assets = (await readdir(join(dir, 'assets'))).filter(n => /^[\w.-]+\.(?:js|css)$/.test(n)).sort().map(n => '/assets/' + n)
  if (!assets.some(n => n.endsWith('.js') && html.includes(n))) throw new Error('Missing app entry script')
  const worker = await readFile(new URL('./offline-worker.js', import.meta.url), 'utf8')
  const version = createHash('sha256').update(html + JSON.stringify(assets) + worker).digest('hex').slice(0, 16)
  const header = 'const shell=' + JSON.stringify({ html, assets, version }) + '\n'
  await writeFile(join(dir, 'sw.js'), header + worker)
  await copyFile(join(dir, 'index.html'), join(dir, '404.html'))
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await createWorker('dist')
