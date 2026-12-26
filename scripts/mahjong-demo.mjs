// Single-file, offline practice and pass-and-play demo. No vault access.
import {build} from 'vite'
import {mkdir, writeFile} from 'node:fs/promises'
import {resolve} from 'node:path'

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
        import {demoCollection} from './src/shiguang/mahjong/demoCollection'
        const key='shiguang.mahjong.demo.v1'
        const io={
          collection:demoCollection(),
          async loadLocal(){return JSON.parse(localStorage.getItem(key)||'null')},
          async saveLocal(data){localStorage.setItem(key,JSON.stringify(data))},
        }
        createRoot(document.getElementById('root')).render(<MahjongGame io={io} preferred={0} network={false}/>)
      `
    }
  }],
  build:{
    write:false,
    cssCodeSplit:false,
    assetsInlineLimit:()=>true,
    rollupOptions:{
      input:'mahjong-demo',
      output:{format:'iife'},
    },
  },
})
const out=[buildResult].flat().flatMap(b=>b.output)
const code=out.find(f=>f.type==='chunk'&&f.isEntry)?.code
const css=out.find(f=>f.fileName.endsWith('.css'))?.source
if(!code||!css||out.filter(f=>f.type==='chunk').length!==1)throw Error('Unexpected demo assets')
const html=`<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>双人麻将 · 正宗场</title>
<style>body{margin:0;background:#0a3730}${css}</style></head>
<body><div id="root"></div><script>${code.replaceAll('</script','<\\/script')}</script></body></html>`
const dir='scripts/.cache/mahjong'
await mkdir(dir,{recursive:true})
await writeFile(dir+'/index.html',html)
console.log('Offline demo',resolve(dir,'index.html'),Buffer.byteLength(html))
console.log('离线试玩已包含声音。如果无法播放，可用 Chrome 或 Edge 打开试玩文件。')
