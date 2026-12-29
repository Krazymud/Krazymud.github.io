import { createHash } from 'node:crypto'

import { tableOrigin } from '../shared/mahjong-links.ts'

// No app imports, storage access, referrer forwarding or user-controlled target.
// Keep the parsing in the emitted script so that static hosts can handle queries.
export function tableLanding(): string {
  const script = [
    "const url=new URL('" + tableOrigin + "/')",
    "const rooms=new URLSearchParams(location.search).getAll('room')",
    "if(rooms.length===1&&/^[0-9]{6}$/.test(rooms[0]))url.searchParams.set('room',rooms[0])",
    "document.querySelector('a').href=url.href",
    'location.replace(url.href)',
  ].join(';')
  const digest = createHash('sha256').update(script).digest('base64')
  return `<!doctype html>
<html lang="zh-CN"><head>
<meta charset="utf-8">
<meta name="referrer" content="no-referrer">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'sha256-${digest}'; base-uri 'none'; form-action 'none'">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>竹间雀馆 · 四人麻将</title>
</head><body>
<p>四人麻将已迁至独立站点。<a href="${tableOrigin}/" rel="noreferrer noopener">前往竹间雀馆</a></p>
<script>${script}</script>
</body></html>
`
}

// Fail closed if an old build step accidentally puts game code back in the
// private site's artifact. Validate the exact HTML, not just a marker string.
export function assertIsolatedSite(paths: string[], landing: string | null) {
  if (
    paths.some((p) => /^mahjong(?:\/|$)/i.test(p) && p !== 'mahjong/index.html') ||
    (landing !== null && landing !== tableLanding())
  ) {
    throw Error('主站发布目录包含四人麻将程序或未知跳转页，已停止发布')
  }
}
