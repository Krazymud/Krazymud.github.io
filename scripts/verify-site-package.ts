import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { assertIsolatedSite } from './mahjong-entry.ts'

async function list(root: string, at = ''): Promise<string[]> {
  const result: string[] = []
  for (const item of await readdir(join(root, at), { withFileTypes: true })) {
    const rel = at + item.name
    if (item.isDirectory()) result.push(...(await list(root, rel + '/')))
    else if (item.isFile()) result.push(rel)
    else throw Error('发布目录含链接或特殊文件')
  }
  return result
}

export async function verifyPackage(kind: 'site' | 'table') {
  const dir = kind === 'site' ? 'dist/site' : 'dist/mahjong'
  const paths = await list(dir)
  const text = (name: string) => readFile(join(dir, name), 'utf8')
  const entry = await text('index.html')
  if (kind === 'site') {
    assertIsolatedSite(paths, await text('mahjong/index.html'))
    const sw = await text('sw.js')
    if (sw.includes('/mahjong/assets/') || entry.includes('/mahjong/assets/')) throw Error('主站仍在加载四人麻将')
  } else {
    const entryScript = entry.match(/src="\/mahjong\/(assets\/[\w-]+\.js)"/)?.[1]
    if (!entryScript || !paths.includes(entryScript)) throw Error('缺少四人麻将入口脚本')
    for (const path of paths) {
      if (
        path !== 'index.html' &&
        !/^assets\/[\w.-]+\.(js|css|webp|png|svg|jpg|avif|woff2|mp3|ogg|wav|wasm|glb)$/.test(path)
      ) {
        throw Error('四人麻将目录包含非游戏文件')
      }
      if (
        /\.js$/.test(path) &&
        /midnight-garage|\/vault\/|unlock-panel|mj-api\.erinamae\.site|shiguang\.mahjong\./.test(await text(path))
      ) {
        throw Error('四人麻将脚本包含主站引用或旧接口')
      }
    }
    const source = await text(entryScript)
    if (!source.includes('/mahjong/api') || /\/\/[^\s"'`]+\/mahjong\/api/.test(source)) {
      throw Error('房间请求未使用独立站同源接口')
    }
  }
  console.log(kind, 'isolated package verified')
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const mode = process.argv[2]
  if (mode !== 'site' && mode !== 'table') throw Error('请选择 site 或 table')
  await verifyPackage(mode)
}
