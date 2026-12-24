import type { TableChannel } from '../../vault/tableChannel'
import { newId } from './engine'
import type { Request, Snapshot } from './room'

type Config = NonNullable<TableChannel['realtime']>
type Status = 'loading'|'offline'|'online'
type Pending = {op:string; resolve:(accepted:boolean)=>void; reject:()=>void; timer:number}

export function websocketUrl(url:string){
  const u=new URL(url)
  const local=['localhost','127.0.0.1','[::1]'].includes(u.hostname)
  if((u.protocol!=='wss:'&&!(local&&u.protocol==='ws:'))||u.username||u.password||u.search||u.hash||u.pathname!=='/mahjong')
    throw Error('牌桌地址无效')
  return u.href
}

// A command belongs to the exact state that was on screen. On a disconnect
// reload the authoritative view instead of guessing whether a click arrived.
export function connectTable(config:Config,device:string,receive:(s:Snapshot)=>void,status:(s:Status)=>void){
  let stopped=false, run=0, failures=0, retry=0, timeout=0, beat=0, lastHeard=0
  let ws:WebSocket|null=null, pending:Pending|null=null, ready=false
  function reset(){
    run++
    ready=false
    window.clearTimeout(timeout)
    window.clearTimeout(retry)
    window.clearInterval(beat)
    if(pending){window.clearTimeout(pending.timer);pending.reject();pending=null}
    const prev=ws
    ws=null
    if(prev)prev.close()
  }
  function retryLater(){
    reset()
    if(stopped)return
    status('offline')
    if(navigator.onLine&&!document.hidden){
      const delay=Math.min(30000,1100*2**Math.min(5,failures++))
      retry=window.setTimeout(start,delay+Math.random()*400)
    }
  }
  async function start(){
    if(stopped)return
    reset()
    if(!navigator.onLine||document.hidden){status('offline');return}
    const seq=run
    status('loading')
    try{
      const url=websocketUrl(config.url)
      const ticket=await config.ticket(device)
      if(run!==seq)return
      const socket=new WebSocket(url)
      ws=socket
      timeout=window.setTimeout(retryLater,9000)
      socket.onopen=()=>{
        if(run!==seq)return
        socket.send(JSON.stringify({type:'hello',device,ticket}))
      }
      socket.onclose=()=>{if(run===seq)retryLater()}
      socket.onerror=()=>{if(run===seq)retryLater()}
      socket.onmessage=event=>{
        if(run!==seq)return
        try{
          const data=JSON.parse(event.data)
          lastHeard=Date.now()
          if(data.type==='pong')return
          if(data.type!=='table'||typeof data.tag!=='string'||!Object.hasOwn(data,'room'))throw Error()
          if(!ready){
            ready=true
            failures=0
            window.clearTimeout(timeout)
            beat=window.setInterval(()=>{
              if(Date.now()-lastHeard>26000||socket.readyState!==WebSocket.OPEN)return retryLater()
              socket.send('{"type":"ping"}')
            },12000)
          }
          receive({room:data.room,tag:data.tag})
          if(pending&&pending.op===data.op){
            window.clearTimeout(pending.timer)
            pending.resolve(data.result==='ok'||data.result==='duplicate')
            pending=null
          }
        }catch{retryLater()}
      }
    }catch{if(seq===run)retryLater()}
  }
  function refresh(){
    if(ready&&ws?.readyState===WebSocket.OPEN)ws.send('{"type":"refresh"}')
    else void start()
  }
  window.addEventListener('online',start)
  window.addEventListener('offline',retryLater)
  document.addEventListener('visibilitychange',start)
  void start()
  return {
    refresh,
    act(base:string|null,request:Request){
      return new Promise<boolean>((resolve,reject)=>{
        if(!ready||!base||ws?.readyState!==WebSocket.OPEN||pending){reject();return}
        const op=newId()
        pending={op,resolve,reject,timer:window.setTimeout(retryLater,9000)}
        ws.send(JSON.stringify({type:'act',op,base,request}))
      })
    },
    close(){
      stopped=true
      window.removeEventListener('online',start)
      window.removeEventListener('offline',retryLater)
      document.removeEventListener('visibilitychange',start)
      reset()
    },
  }
}
