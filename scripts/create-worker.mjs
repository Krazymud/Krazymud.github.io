import { createHash } from 'node:crypto'
import { copyFile, readFile, readdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

export async function createWorker(dir) {
  const html = await readFile(join(dir, 'index.html'), 'utf8')
  const entries = await readdir(join(dir, 'assets'))
  const scenery = entries.filter(n=>/^mj-(?:scenes|cast-[\w-]+)-[\w-]+\.webp$/.test(n)).sort().map(n=>'/assets/'+n)
  const sounds = entries.filter(n => /^(?:riverside|lanterns|jade|bamboo|pong|kong|hu|mew|draw|drop)-[\w-]+\.mp3$/.test(n)).sort().map(n => '/assets/' + n)
  const assets = entries.filter(n => /^[\w.-]+\.(?:js|css)$/.test(n)).sort().map(n => '/assets/' + n)
  if (!assets.some(n => n.endsWith('.js') && html.includes(n))) throw new Error('Missing app entry script')
  // Frame images use stable URLs. A change to a base or patch must invalidate its cached pair.
  const frame = {}
  const names = (await readdir(join(dir, 'frame'))).filter(n => /^p\d+p?\.webp$/.test(n)).sort()
  if (!names.length) throw new Error('Missing Frame artwork')
  for (const file of names) {
    const stem = file.replace(/p?\.webp$/, '')
    if (!names.includes(stem + '.webp') || !names.includes(stem + 'p.webp')) throw new Error('Incomplete Frame artwork: ' + stem)
    const bytes = await readFile(join(dir, 'frame', file))
    frame['/frame/' + file] = 'sha256-' + createHash('sha256').update(bytes).digest('base64')
  }
  const worker = await readFile(new URL('./offline-worker.js', import.meta.url), 'utf8')
  const version = createHash('sha256').update(html + JSON.stringify(assets) + JSON.stringify(scenery) + JSON.stringify(sounds) + JSON.stringify(frame) + worker).digest('hex').slice(0, 16)
  const header = 'const shell=' + JSON.stringify({ html, assets, scenery, sounds, frame, version }) + '\n'
  await writeFile(join(dir, 'sw.js'), header + worker)
  await copyFile(join(dir, 'index.html'), join(dir, '404.html'))
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await createWorker('dist/site')
