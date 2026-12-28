import { useCallback, useEffect, useRef, useState } from 'react'
import { Avatar } from './Art'
import { Call, type VoiceLink } from './voice'
import { phrases, type RoomView, type Reaction } from './protocol'

export function useVoice(link:VoiceLink,active:boolean,compact:boolean) {
  const line=useRef<Call|null>(null)
  const [joined,setJoined]=useState(false)
  const [busy,setBusy]=useState(false)
  const [mic,setMic]=useState(false)
  const [error,setError]=useState('')
  const [muted,setMuted]=useState<number[]>([])
  const [speaking,talking]=useState<number[]>([])
  useEffect(()=>{ line.current?.bandwidth(compact) },[joined,compact])
  const disconnect=useCallback((reason='')=>{
    line.current?.close()
    line.current=null
    setBusy(false)
    setError(reason)
    setJoined(false)
    setMic(false)
    talking([])
  },[])
  useEffect(()=>{
    if (!active) return
    function away() { if(line.current) disconnect('页面已离开，语音已关闭。') }
    function hidden(){ if(document.hidden) away() }
    window.addEventListener('pagehide',away)
    window.addEventListener('offline',away)
    document.addEventListener('visibilitychange',hidden)
    return ()=>{
      window.removeEventListener('pagehide',away)
      window.removeEventListener('offline',away)
      document.removeEventListener('visibilitychange',hidden)
      disconnect()
      setMuted([])
    }
  },[active,link,disconnect])
  async function join(){
    if (!active || line.current) return
    if (!window.isSecureContext) { setError('请通过 HTTPS 访问后加入语音。');return }
    if (!window.AudioContext) { setError('此浏览器不支持实时语音，仍可在牌桌发送快捷语音。');return }
    setBusy(true)
    setError('')
    let call:Call | undefined
    try {
      call=new Call(link,disconnect,talking)
      line.current=call
      muted.forEach(i=>call!.mute(i,true))
      await call.start()
      if (call===line.current) setJoined(true)
    } catch {
      if (!call || line.current===call) disconnect('语音暂不可用，请稍后重试。')
    } finally { if (line.current===call) setBusy(false) }
  }
  async function toggle(){
    const call=line.current
    if (!call || busy) return
    setError('')
    if (mic) {call.silence();setMic(false);return}
    setBusy(true)
    try {
      await call.speak()
      if (line.current===call) setMic(true)
    } catch {
      if (line.current===call) setError('未能开启麦克风，请检查权限。仍可收听好友。')
    } finally { if(line.current===call) setBusy(false) }
  }
  function mute(i:number) {
    const blocked=muted.includes(i)
    line.current?.mute(i,!blocked)
    setMuted(blocked?muted.filter(n=>n!==i):[...muted,i])
  }
  return {mic,busy,join,joined,error,disconnect,toggle,muted,mute,speaking}
}

export function VoicePanel({room,voice,send,close,enabled}:{
  room:RoomView; voice:ReturnType<typeof useVoice>;send:(kind:Reaction,to:null)=>void;close:()=>void;enabled:boolean
}) {
  return <div className="voice-panel">
    <div className="voice-toolbar">
      {!voice.joined ? <button className="primary" disabled={voice.busy} onClick={voice.join}>
        {voice.busy?'连接中…':'加入语音 · 只听'}</button> : <>
        <button className="primary" disabled={voice.busy} onClick={voice.toggle}>
          {voice.busy?'等待权限…':voice.mic?'关闭麦克风':'开启麦克风'}</button>
        <button className="secondary" onClick={()=>voice.disconnect()}>退出语音</button>
      </>}
    </div>
    <p>仅入座玩家可加入。声音经房间服务实时转发，不保存录音。离桌、断网或切到后台自动退出。</p>
    {voice.error && <p role="status">{voice.error}</p>}
    <div className="voice-list">
      {room.members.map((m,i)=>m.status==='online' && <div key={i} data-speaking={voice.speaking.includes(i)}>
        <Avatar seat={m.avatar}/>
        <div><b>{m.name}{i===room.you?' · 你':''}</b>
          <small>{i===room.you ? voice.mic?'已开麦':voice.joined?'只听':'未加入'
            :voice.muted.includes(i)?'已屏蔽声音':voice.speaking.includes(i)?'正在说话':m.voice==='speaker'?'已开麦':m.voice?'只听':'未加入'}</small>
        </div>
        {i!==room.you && <button className="secondary" aria-pressed={voice.muted.includes(i)} onClick={()=>voice.mute(i)}>
          {voice.muted.includes(i)?'取消静音':'单独静音'}</button>}
      </div>)}
    </div>
    {room.table && enabled && <>
      <h3>快捷语音</h3><p>无需开麦。用接收设备的中文语音朗读，不支持时显示文字。</p>
      <div className="quick-talk">{(Object.keys(phrases) as (keyof typeof phrases)[]).map(key=>
        <button className="secondary" key={key} onClick={()=>{send(key,null);close()}}>{phrases[key]}</button>)}</div>
    </>}
  </div>
}
