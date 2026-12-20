// Produce an isolated, self-contained simulation. No vault, credentials or online services.
import { build } from 'vite'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'

const id = resolve('whale-demo-entry.tsx')
const result = await build({
  configFile: false, publicDir: false, envFile: false, logLevel:'error',
  plugins: [{
    name:'local-inn',
    resolveId(source){ if(source==='inn-demo')return id },
    load(source){
      if(source!==id)return
      return `
        import React, {useRef,useState} from 'react'
        import { createRoot } from 'react-dom/client'
        import { WhaleGame } from './src/shiguang/whale/WhaleGame'
        const key='whale-inn-demo-1'
        function restore(){
          try { const log=JSON.parse(localStorage.getItem(key)||'[]');return Array.isArray(log)?log:[] }
          catch {return []}
        }
        function App(){
          const [log,setLog]=useState(restore)
          const entries=useRef(log)
          const [role,setRole]=useState('girl')
          const [menu,setMenu]=useState(false)
          const [saved,setSaved]=useState(true)
          if(menu)return <div className="demo-start">
            <h1>云鲸旅店</h1><p>单机试玩 · 可以切换两位店主，不连接正式存档。</p>
            <button onClick={()=>setMenu(false)}>继续经营</button>
            <button onClick={()=>{
              if(!window.confirm('只清空这份单机试玩记录，重新开店？'))return
              entries.current=[]; setLog([])
              try{localStorage.removeItem(key)}catch{}
              setMenu(false)
            }}>重新开店</button>
          </div>
          async function commit(who,move){
            const seq=entries.current.length+1
            const next=[...entries.current,{...move,seq,role:who,id:'local-'+seq}]
            entries.current=next
            setLog(next)
            try{localStorage.setItem(key,JSON.stringify(next));setSaved(true)}catch{setSaved(false)}
            return {ok:true}
          }
          return <WhaleGame log={log} role={role} setRole={setRole} commit={commit} busy={false} editable
            sync={saved?'本地试玩':'临时试玩'} retry={()=>setMenu(true)} home={()=>setMenu(true)}/>
        }
        createRoot(document.getElementById('root')).render(<App/>)
      `
    },
  }],
  build:{write:false,cssCodeSplit:false,rollupOptions:{input:'inn-demo',output:{format:'iife'}}},
})
const output=[result].flat().flatMap(chunk=>chunk.output)
const code=output.find(file=>file.type==='chunk'&&file.isEntry)?.code
const styles=output.find(file=>file.fileName.endsWith('.css'))?.source
if(!code || !styles || output.filter(file=>file.type==='chunk').length!==1) throw Error('unexpected demo assets')
const html=`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>云鲸旅店 · 单机试玩</title><style>
body{margin:0}button,input{border:none;background:none;padding:0}svg{display:block;max-width:100%}
.demo-start{height:100dvh;display:grid;place-content:center;text-align:center;background:linear-gradient(#94d7e8,#ffedc9);color:#18474b;padding:0 18px;box-sizing:border-box}
.demo-start button{font:16px sans-serif;background:#136964;color:white;border-radius:20px;margin:6px auto;padding:12px 32px;cursor:pointer}
${styles}</style><div id="root"></div><script>${code.replaceAll('</script','<\\/script')}</script></html>`
const dir='scripts/.cache/whale'
await mkdir(dir,{recursive:true})
await writeFile(dir+'/index.html',html)
console.log('Local demo',resolve(dir,'index.html'),html.length)
