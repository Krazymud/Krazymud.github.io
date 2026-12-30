import { useContext,useEffect, useLayoutEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react'
import { card, giftMs, presentGift } from './giftMotion'
import { CastEnabled } from './cast'
import { panFor,type TableSound } from './tableSound'
import { Avatar, Icon } from './Art'
import { expressions, gestures, phrases, type Reaction, type RoomView, type Signal } from './protocol'
import { wind } from './game'
import { winds } from './rules'

const labels = { ...expressions, ...gestures, ...phrases }
const kinds = [...Object.keys(expressions), ...Object.keys(gestures)] as Reaction[]

function Stamp({kind}:{kind:Reaction}) {
  const art=card(kind)
  if(!art)return <Icon name="speaker"/>
  return <i className="stamp" aria-hidden="true" style={{
    backgroundImage:'url("'+art.src+'")',backgroundPosition:(art.slot%3)*50+'% '+Math.floor(art.slot/3)*100+'%',
  }}/>
}

type Target = number | null | undefined
interface Props {
  room: RoomView
  target: Target
  setTarget: Dispatch<SetStateAction<Target>>
  send: (kind:Reaction, to:number|null)=>void
  enabled: boolean
  sound:TableSound
  readAloud: boolean
  muted: number[]
}

type Delivered=Signal & {lane:number}
function Floating({signal:s, room, finish}:{signal:Delivered;room:RoomView;finish:(id:number)=>void}) {
  const ref=useRef<HTMLDivElement>(null),canvas=useRef<HTMLCanvasElement>(null)
  const animated=useContext(CastEnabled)
  useLayoutEffect(()=>presentGift(ref.current!,canvas.current!,s.from,s.to,s.kind,animated,s.lane),[s,animated])
  useEffect(()=>{
    const timer=setTimeout(()=>finish(s.id),giftMs)
    return ()=>clearTimeout(timer)
  },[s.id,finish])
  const who=(i:number)=>room.you===i?'你':winds[wind(room.table!,i)]+'家'
  return <div className="floating-signal" ref={ref} data-signal={s.kind} role="status">
    <Stamp kind={s.kind}/>
    <canvas width="360" height="360" ref={canvas} aria-hidden="true"/>
    <span>{who(s.from)}{s.to!==null?' → '+who(s.to):''} · {labels[s.kind]}</span>
  </div>
}

export function Social({room,target,setTarget,send,enabled,muted,readAloud,sound}:Props) {
  const moving=useContext(CastEnabled)
  useEffect(()=>{if(enabled)return sound.prepareGifts()},[enabled,sound])
  const [active,show]=useState<Delivered[]>([])
  const panel=useRef<HTMLDivElement>(null)
  const last=useRef(room.signals?.at(-1)?.id ?? 0)
  const returning=useRef(false)
  const finish=useRef((id:number)=>show(current=>current.filter(s=>s.id!==id))).current
  useEffect(()=>{
    function clear() { returning.current=true; show([]); setTarget(undefined);window.speechSynthesis?.cancel() }
    document.addEventListener('visibilitychange',clear)
    return ()=>{document.removeEventListener('visibilitychange',clear);window.speechSynthesis?.cancel()}
  },[setTarget])
  useEffect(()=>{
    const fresh=(room.signals??[]).filter(s=>s.id>last.current)
    if (fresh.length) last.current=fresh.at(-1)!.id
    if (enabled && !returning.current && !document.hidden && fresh.length) {
      show(current=>{
        const next=current.slice()
        for(const signal of fresh){
          if(next.length===4)next.shift()
          const occupied=next.filter(s=>(s.to??s.from)===(signal.to??signal.from))
          const lane=[0,1,2,3].find(i=>!occupied.some(s=>s.lane===i))??0
          next.push({...signal,lane})
        }
        return next
      })
      const gift=fresh.findLast(s=>Object.hasOwn(gestures,s.kind) && !muted.includes(s.from))
      if(gift)sound.gesture(gift.kind,panFor(gift.to??gift.from,room.you),moving)
      const phrase=fresh.findLast(s=>Object.hasOwn(phrases,s.kind) && !muted.includes(s.from))
      if (phrase && readAloud && window.speechSynthesis && window.SpeechSynthesisUtterance) {
        const speak = new SpeechSynthesisUtterance(labels[phrase.kind])
        speak.lang='zh-CN'
        speechSynthesis.cancel()
        speechSynthesis.speak(speak)
      }
    }
    returning.current=false
    if (!enabled) { show([]);setTarget(undefined) }
    if (!enabled || !readAloud) window.speechSynthesis?.cancel()
  },[room,enabled,setTarget,readAloud,muted,sound,moving])
  useEffect(()=>{
    if (target===undefined) return
    function outside(e:PointerEvent) {
      const el=e.target as Element
      if (!panel.current?.contains(el) && !el.closest('.social-toggle,.friend-portrait')) setTarget(undefined)
    }
    function escape(e:KeyboardEvent) { if(e.key==='Escape')setTarget(undefined) }
    document.addEventListener('pointerdown',outside)
    document.addEventListener('keydown',escape)
    return ()=>{
      document.removeEventListener('pointerdown',outside)
      document.removeEventListener('keydown',escape)
    }
  },[target,setTarget])
  const list=room.members.map((m,i)=>({...m,i})).filter(m=>m.i!==room.you && m.status==='online')
  const invalid=target!=null && !list.some(m=>m.i===target)
  return <>
    {target!==undefined && <div ref={panel} role="dialog" aria-label="好友互动" className="social-box">
      <div className="social-top"><b>好友互动</b><button aria-label="关闭互动" onClick={()=>setTarget(undefined)}><Icon name="close"/></button></div>
      <div className="recipients">
        <button aria-pressed={target===null} onClick={()=>setTarget(null)}>全桌</button>
        {list.map(m=><button key={m.i} aria-pressed={target===m.i} onClick={()=>setTarget(m.i)} aria-label={'发给'+m.name}>
          <Avatar seat={m.avatar}/><span>{m.name}</span></button>)}
      </div>
      {invalid || !list.length ? <p>这位好友暂时不在线。</p> :
        <div className="signal-grid">{kinds.map(kind=><button key={kind} onClick={()=>{
          setTarget(undefined)
          send(kind,target)
        }}><Stamp kind={kind}/><span>{labels[kind]}</span></button>)}</div>}
    </div>}
    {enabled && active.map(s=><Floating key={s.id} room={room} signal={s} finish={finish}/>)}
  </>
}
