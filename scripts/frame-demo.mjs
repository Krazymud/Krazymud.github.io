// Build a single offline HTML file with only the original art, rules and a pass-and-play adapter.
import { build } from 'vite'
import { readFileSync } from 'node:fs'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'

const id=resolve('frame-demo-entry.tsx')
const result=await build({
  configFile:false,publicDir:false,envFile:false,logLevel:'error',
  plugins:[{
    name:'frame-demo',
    resolveId(name){if(name==='frame-demo')return id},
    load(name){
      if(name!==id)return
      return `
        import React,{useState,useRef} from 'react'
        import {createRoot} from 'react-dom/client'
        import {FrameGame,freshId} from './src/shiguang/frame/FrameGame'
        import {mergeFrameLog} from './src/vault/frameLog'
        const saveKey='frame-local-v1'
        function load(){
          try {const value=JSON.parse(localStorage.getItem(saveKey)||'[]');return Array.isArray(value)?mergeFrameLog(value):[]}
          catch{return []}
        }
        function Demo(){
          const [log,update]=useState(load)
          const ref=useRef(log)
          const [role,choose]=useState('girl')
          const [intro,menu]=useState(false)
          async function commit(who,move){
            const e={...move,id:freshId(),role:who,at:Date.now()}
            const next=mergeFrameLog(ref.current,[e])
            try{localStorage.setItem(saveKey,JSON.stringify(next))}catch{}
            ref.current=next
            update(next)
            return {ok:true}
          }
          if(intro)return <main className="demo-menu"><h1>找不同</h1>
            <p>同机试玩 · 两位玩家轮流操作，也可以独自练习。浏览器允许时保留最近 12 场本机对局，不连接正式网站。</p>
            <button onClick={()=>menu(false)}>进入大厅</button>
            <button onClick={()=>{
              if(!window.confirm('仅清空本机试玩对局？'))return
              ref.current=[];update([]);try{localStorage.removeItem(saveKey)}catch{};menu(false)
            }}>清空试玩记录</button>
          </main>
          return <FrameGame couch log={log} role={role} setRole={choose} canWrite synced commit={commit} home={()=>menu(true)}/>
        }
        createRoot(document.getElementById('root')).render(<Demo/>)
      `
    },
  }],
  build:{write:false,cssCodeSplit:false,rollupOptions:{input:'frame-demo',output:{format:'iife'}}},
})
const out=[result].flat().flatMap(chunk=>chunk.output)
const code=out.find(f=>f.type==='chunk'&&f.isEntry)?.code
const styles=out.find(f=>f.fileName.endsWith('.css'))?.source
if(!code||!styles||out.filter(f=>f.type==='chunk').length!==1)throw Error('Unexpected demo assets')
// file:// demos don't have the site's service worker or a /frame/ directory.
const offlineCode=code.replace(/\/frame\/p\d+p?\.webp/g,path=>
  'data:image/webp;base64,'+readFileSync('public'+path).toString('base64'))
const html=`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>找不同 · 同机试玩</title><style>
body{margin:0}button,input{padding:0;border:none;background:none}button{cursor:pointer}
.demo-menu{box-sizing:border-box;height:100dvh;padding:22px;background:#f6eddc;display:grid;place-content:center;gap:12px;text-align:center;color:#233848;font:16px/1.6 system-ui}.demo-menu p{max-width:24em}.demo-menu button{border-radius:16px;padding:13px 20px;background:#243949;color:#fff8da;font-size:16px}
${styles}</style><div id="root"></div><script>${offlineCode.replaceAll('</script','<\\/script')}</script></html>`
const dir='scripts/.cache/frame'
await mkdir(dir,{recursive:true})
await writeFile(dir+'/index.html',html)
console.log('Isolated demo',resolve(dir,'index.html'),html.length)
