// Standalone local practice build. No origin, room identity, service worker,
// microphone or network resources. This is never part of public/dist.
import {build} from 'vite'
import {mkdir,writeFile} from 'node:fs/promises'
import {extname,resolve} from 'node:path'

const bundle=await build({
  configFile:resolve('vite.mahjong.config.ts'),mode:'production',
  logLevel:'error',
  define:{'import.meta.env.VITE_MAHJONG_PRACTICE':JSON.stringify('1'),'import.meta.env.VITE_MAHJONG_API_URL':JSON.stringify('')},
  build:{write:false,cssCodeSplit:false,assetsInlineLimit:0,rolldownOptions:{output:{codeSplitting:false}}},
})
const files=[bundle].flat().flatMap(item=>item.output)
const script=files.find(file=>file.type==='chunk'&&file.isEntry)
const css=files.find(file=>file.fileName.endsWith('.css'))
if(!script||!css) throw Error('Missing table assets')
const mime={'.js':'text/javascript','.svg':'image/svg+xml','.webp':'image/webp','.mp3':'audio/mpeg'}
const assets=new Map()
for (const file of files) {
  if(file===script||file===css||file.fileName==='index.html')continue
  const kind=mime[extname(file.fileName)]
  if(!kind) throw Error('Unexpected asset type')
  const raw=file.type==='asset'?file.source:file.code
  assets.set('/mahjong/'+file.fileName,'data:'+kind+';base64,'+Buffer.from(raw).toString('base64'))
}
const embed=src=>src.replace(/\/mahjong\/assets\/[\w.-]+/g,url=>{
  const data=assets.get(url)
  if(!data) throw Error('Missing resource: '+url)
  return data
})
const markup=`<!doctype html>
<html lang="zh-CN"><head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"/>
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data: blob:; script-src 'unsafe-inline' data: blob:; style-src 'unsafe-inline'; worker-src data: blob:; connect-src data: blob:; media-src data: blob:"/>
<title>竹间雀馆 · 离线试玩</title>
<style>${embed(css.source)}</style>
</head><body style="margin:0;background:#071c24"><div id="root"></div>
<script type="module">${embed(script.code).replace(/<\/script/gi,'<\\/script')}</script></body></html>`
const dir=resolve('scripts/.cache/mahjong-showcase')
await mkdir(dir,{recursive:true})
const file=resolve(dir,'竹间雀馆.html')
await writeFile(file,markup)
console.log('Practice build:',file,Buffer.byteLength(markup),'bytes')
