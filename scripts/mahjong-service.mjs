// Compile the one-room referee and its WebSocket runtime. The release directory
// is ignored by Git and never included in the public site's dist/.
import { build } from 'vite'
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'

const dir = resolve('scripts/.cache/mahjong/service')
const result = await build({
  configFile:false, publicDir:false, envFile:false, logLevel:'error',
  ssr:{noExternal:true},
  build:{ssr:resolve('server/mahjong/start.mjs'), target:'node24', write:false, minify:false,
    rollupOptions:{external:['bufferutil','utf-8-validate'], output:{format:'cjs'}}},
})
const chunks=[result].flat().flatMap(item=>item.output)
if(chunks.length!==1 || !chunks[0].isEntry || chunks[0].imports.includes('ws'))throw Error('Expected a self-contained service')
await mkdir(dir,{recursive:true})
await writeFile(resolve(dir,'mahjong.cjs'),chunks[0].code)
await writeFile(resolve(dir,'ws-LICENSE.txt'), await readFile(resolve('node_modules/ws/LICENSE')))
for (const name of ['Dockerfile', '.dockerignore']) {
  await copyFile(resolve('server/mahjong',name),resolve(dir,name))
}
await copyFile(resolve('docs/runbooks/mahjong-realtime.md'),resolve(dir,'mahjong-realtime.md'))
console.log('Built mahjong.cjs with ws, Node 24, bytes',Buffer.byteLength(chunks[0].code))
