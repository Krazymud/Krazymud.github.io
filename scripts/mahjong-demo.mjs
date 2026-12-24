// Default is an offline single-file HTML (with inline audio and graceful silent
// fallback when a browser lacks Web Audio / data: MP3 support). --live opens two
// isolated loopback origins backed by an ephemeral referee and same-origin Range
// audio URLs. Neither build accesses the vault.
import {build} from 'vite'
import {mkdir, writeFile} from 'node:fs/promises'
import {resolve} from 'node:path'

const live=process.argv.includes('--live')
const entry=resolve('mahjong-demo.tsx')
const buildResult=await build({
  configFile:false,base:'/',publicDir:false,envFile:false,logLevel:'error',
  plugins:[{
    name:'mahjong-demo',
    resolveId(id){ if(id==='mahjong-demo')return entry },
    load(id){
      if(id!==entry)return
      return `
        import React from 'react'
        import {createRoot} from 'react-dom/client'
        import {MahjongGame} from './src/shiguang/mahjong/MahjongGame'
        const key='shiguang.mahjong.demo.v1'
        const io={
          async loadLocal(){return JSON.parse(localStorage.getItem(key)||'null')},
          async saveLocal(data){localStorage.setItem(key,JSON.stringify(data))},
        }
        ${live?`
        io.realtime={
          localDemo:true,
          url:window.demoUrl,
          async ticket(device){
            const response=await fetch('/ticket',{method:'POST',body:device})
            if(!response.ok)throw Error('本机牌桌已关闭')
            return response.text()
          },
        }`:''}
        createRoot(document.getElementById('root')).render(<MahjongGame io={io} preferred={${live?'window.demoSeat':'0'}} network={${live}}/>)
      `
    }
  }],
  build:{
    write:false,
    cssCodeSplit:false,
    assetsInlineLimit:live?0:4_000_000,
    rollupOptions:{
      input:'mahjong-demo',
      output:{
        format:'iife',
        assetFileNames:'assets/[name]-[hash][extname]',
      },
    },
  },
})
const out=[buildResult].flat().flatMap(b=>b.output)
const code=out.find(f=>f.type==='chunk'&&f.isEntry)?.code
const css=out.find(f=>f.fileName.endsWith('.css'))?.source
if(!code||!css||out.filter(f=>f.type==='chunk').length!==1)throw Error('Unexpected demo assets')
const audioAssets=new Map(
  out.filter(f=>f.type==='asset'&&f.fileName.endsWith('.mp3'))
    .map(f=>['/'+f.fileName,Buffer.from(f.source)]),
)
if(live&&audioAssets.size===0)throw Error('Expected same-origin MP3 assets for live demo')
const html=`<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>双人麻将 · 正宗场</title>
<style>body{margin:0;background:#0a3730}${css}</style></head>
<body><div id="root"></div><script>${code.replaceAll('</script','<\\/script')}</script></body></html>`
if(live){
  const {serveDemo}=await import('./mahjong-local.mjs')
  await serveDemo(html,audioAssets)
}else{
  const dir='scripts/.cache/mahjong'
  await mkdir(dir,{recursive:true})
  await writeFile(dir+'/index.html',html)
  console.log('Offline demo',resolve(dir,'index.html'),Buffer.byteLength(html))
  console.log('离线试玩已包含声音。如果无法播放，可用 Chrome 或 Edge 打开，或运行 npm run mahjong:demo。')
}
