import { useCallback, useEffect, useRef, useState } from 'react'
import type { TableChannel } from '../../vault/tableChannel'
import { createMatch, isTurn, newId, play, type Match, type Move } from './engine'
import { decide } from './strategy'
import { complete, empty, missingVote, pack, readTable, seatAt, transact, unpack, type LocalMode, type Request, type Snapshot } from './room'
import { other, type Seat } from './rules'
import { connectTable } from './realtime'

type Local = {mode:LocalMode;game:Match}
type Page = 'lobby'|'local'|'live'

function deviceId(key:string){
  try{
    const prev=localStorage.getItem(key)
    if(prev&&/^[0-9a-f]{32}$/.test(prev))return prev
    const id=newId()
    localStorage.setItem(key,id)
    return id
  }catch{return ''}
}

export function useTable(io:TableChannel,network:boolean,preferred:Seat){
  const [originalDevice]=useState(()=>deviceId('shiguang.mahjong.device'))
  const [liveDevice]=useState(()=>io.realtime?deviceId('shiguang.mahjong.liveDevice'):'')
  const [legacy,setLegacy]=useState(false)
  const realtime=legacy?undefined:io.realtime
  const device=realtime?liveDevice:originalDevice
  const socket=useRef<ReturnType<typeof connectTable>|null>(null)
  const [page,setPage]=useState<Page>('lobby')
  const [local,setLocal]=useState<Local|null>(null)
  const [restored,setRestored]=useState(false)
  const [snapshot,setSnapshot]=useState(empty)
  const [busy,setBusy]=useState(false)
  const [status,setStatus]=useState<'loading'|'online'|'offline'>('loading')
  const [alert,report]=useState('')
  const [paused,pause]=useState(false)
  const [cover,shield]=useState(false)
  const [viewSeat,setViewSeat]=useState<Seat>(preferred)
  const version=useRef(0),sending=useRef(false),latest=useRef(empty)
  const room=snapshot.room
  const mySeat=room?seatAt(room,device):null
  const online=page==='live'
  const game=online?room?.match:page==='local'?local?.game:null
  const mode:LocalMode|'live'|undefined=online?'live' as const:local?.mode
  const seat=online?(mySeat??preferred):viewSeat
  const connected=network&&!!device

  useEffect(()=>{
    let active=true
    io.loadLocal().then(value=>{
      if(!value||!active)return
      const {mode,game}=value as {mode:LocalMode;game:unknown}
      if(mode==='pass'||mode==='practice')setLocal({mode,game:unpack(game)})
    }).catch(()=>{if(active)report('无法读取本机牌局，可重新开桌。')})
      .finally(()=>{if(active)setRestored(true)})
    return ()=>{active=false}
  },[io])

  const setSnap=useCallback((next:Snapshot)=>{
    latest.current=next
    setSnapshot(next)
    setStatus('online')
  },[])
  const refresh=useCallback(async()=>{
    if(sending.current||!connected)return
    if(realtime){socket.current?.refresh();return}
    if(!navigator.onLine){setStatus('offline');return}
    const before=++version.current
    try{
      const last=latest.current
      const next=await readTable(io,last)
      if(before!==version.current)return
      const vote=missingVote(last.room,next.room,device)
      if(vote){
        const merged=await transact(io,next,device,{type:'play',move:vote})
        if(before===version.current)setSnap(merged.snap)
      }else setSnap(next)
    }catch{if(before===version.current)setStatus('offline')}
  },[io,connected,setSnap,device,realtime])

  const usingNetwork=connected&&page!=='local'
  useEffect(()=>{
    if(!usingNetwork||!realtime)return
    const transport=connectTable(realtime,device,setSnap,setStatus)
    socket.current=transport
    return ()=>{socket.current=null;transport.close()}
  },[usingNetwork,realtime,device,setSnap])

  useEffect(()=>{
    if(page==='local'||!connected||realtime)return
    let live=true
    let timer=0
    async function poll(){
      window.clearTimeout(timer)
      if(!live||document.hidden)return
      await refresh()
      if(!live||document.hidden)return
      const t=latest.current.room
      const id=t&&seatAt(t,device)
      const waiting=t&&t.state!=='closed'&&!complete(t)&&(!t.match||id===null||!isTurn(t.match.round,id))
      timer=window.setTimeout(poll,!navigator.onLine?5000:waiting?(page==='live'?700:1900):page==='live'?2800:3800)
    }
    const hidden=()=>{if(document.hidden)setStatus('offline');void poll()}
    void poll()
    window.addEventListener('online',poll)
    window.addEventListener('offline',poll)
    document.addEventListener('visibilitychange',hidden)
    return ()=>{
      live=false
      version.current++
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange',hidden)
      window.removeEventListener('online',poll)
      window.removeEventListener('offline',poll)
    }
  },[page,refresh,connected,device,realtime])

  const home=useCallback(()=>{
    setPage('lobby')
    pause(false);shield(false);report('')
  },[])
  useEffect(()=>{
    if(online&&(!room||room.state==='closed'||mySeat===null)){
      home();report('对方已收桌。')
    }
  },[online,room,mySeat,home])

  const send=useCallback(async(req:Request)=>{
    if(sending.current||!connected||status!=='online'||(legacy&&req.type==='open'))return
    if(!navigator.onLine){setStatus('offline');return}
    sending.current=true
    version.current++
    setBusy(true);report('')
    try{
      // Bind a click to the state the player saw. A poll can complete between
      // pointer-down and commit; transact merges only exchange / next-hand votes.
      let accepted=false
      if(realtime){
        if(!socket.current)throw Error('正在重连')
        accepted=await socket.current.act(snapshot.tag,req)
      }else{
        const change=await transact(io,snapshot,device,req)
        setSnap(change.snap)
        accepted=change.accepted
      }
      if(!accepted){report('这一步未确认，已重读牌桌，请核对后再试。');return}
      if(req.type==='close')home()
      else if(req.type!=='play')setPage('live')
    }catch{
      if(!realtime)setStatus('offline')
      report('未收到确认。重连后会以已保存的牌局为准。')
    }finally{
      setBusy(false);sending.current=false
    }
  },[connected,device,io,setSnap,snapshot,status,legacy,realtime])

  const save=useCallback((mode:LocalMode,g:Match)=>{
    setLocal({mode,game:g})
    void io.saveLocal({mode,game:pack(g)}).catch(()=>report('此设备不能保存进度，离开前请留意。'))
  },[io])
  const enter=(mode:LocalMode,g:Match)=>{
    setPage('local');pause(false);report('')
    // A resumed practice hand belongs to the original human, even if the
    // site profile has since changed.
    setViewSeat(mode==='practice'?(g.past[0]?.dealer??g.round.dealer):g.round.actor)
    shield(mode==='pass'&&g.round.phase!=='done')
    save(mode,g)
  }

  const localMove=useCallback((g:Match,mode:LocalMode,s:Seat,move:Move)=>{
    let next=play(g,s,move)
    if(mode==='pass'){
      if(move.type==='next')next=play(next,other(s),move)
      if((move.type==='next'||s!==next.round.actor)&&!['done','result'].includes(next.round.phase)){
        shield(true);setViewSeat(next.round.actor)
      }
    }
    save(mode,next)
  },[save])

  useEffect(()=>{
    if(page!=='local'||!local||local.mode!=='practice'||paused)return
    const g=local.game
    const bot=other(viewSeat)
    if(!isTurn(g.round,bot)||isTurn(g.round,viewSeat))return
    const timer=window.setTimeout(()=>{
      localMove(g,'practice',bot,decide(g,bot))
    },g.round.phase==='swap'||g.round.phase==='result'?360:850)
    return ()=>window.clearTimeout(timer)
  },[page,local,viewSeat,localMove,paused])

  const act=(move:Move)=>{
    if(!game||busy||paused||cover||!isTurn(game.round,seat))return
    if(online){
      if(status==='online')void send({type:'play',move})
    }else if(local&&local.game===game)localMove(game,local.mode,seat,move)
  }
  return {page,mode,game,room,seat,mySeat,preferred,alert,busy,paused,pause,cover,shield,act,home,send,
    realtime:!!realtime,legacy,
    switchTable:io.realtime&&!io.realtime.localDemo?()=>{
      if(page!=='lobby'||sending.current)return
      version.current++
      latest.current=empty
      setSnapshot(empty);setStatus('loading');report('');setLegacy(!legacy)
    }:undefined,
    status:connected?status:'unavailable' as const,restored,local,refresh,
    newLocal:(mode:LocalMode)=>enter(mode,createMatch(mode==='practice'?preferred:0)),
    resumeLocal:()=>{if(local)enter(local.mode,local.game)},
    resume:()=>{report('');setPage('live')},
  }
}
export type TableModel=ReturnType<typeof useTable>
