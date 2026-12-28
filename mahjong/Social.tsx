import { useEffect, useRef, useState, type CSSProperties, type Dispatch, type SetStateAction } from 'react'
import { Avatar, Icon } from './Art'
import { expressions, gestures, phrases, type Reaction, type RoomView, type Signal } from './protocol'
import { wind } from './game'
import { winds } from './rules'

const labels = { ...expressions, ...gestures, ...phrases }
const kinds = [...Object.keys(expressions), ...Object.keys(gestures)] as Reaction[]

function Stamp({kind}:{kind:Reaction}) {
  if (Object.hasOwn(phrases,kind)) return <Icon name="speaker"/>
  if (Object.hasOwn(expressions,kind)) {
    const happy = kind==='smile'||kind==='bravo'
    return <svg className="stamp" viewBox="0 0 68 68" aria-hidden="true">
      <path d="M10 29Q6 16 10 8Q13 5 25 16Q33 13 43 16Q56 5 59 8Q62 15 58 29Q68 57 34 59Q0 58 10 29Z" fill="#f9ba66" stroke="#63391d" strokeWidth="2"/>
      <path d="M13 15L21 20L14 24ZM54 15L47 20L54 24Z" fill="#c46953"/>
      <path d="M17 44Q20 38 27 41L34 37L41 41Q50 39 52 47Q46 58 34 58Q21 56 17 44" fill="#ffefd2"/>
      <g stroke="#572c21" strokeWidth="3.1" fill="none" strokeLinecap="round">
        {happy?<path d="M17 35Q22 25 27 35M41 35Q46 25 51 35"/>:kind==='sigh'?
          <path d="M17 33Q22 40 27 33M41 33Q46 40 51 33"/>:
          <path d="M22 30V36M46 30V36"/>}
        {kind==='wow'?<circle cx="34" cy="46" r="5" fill="#cc5d4b"/>:
          kind==='sigh'?<path d="M28 49Q34 44 40 49"/>:<path d="M25 44Q30 50 34 44Q39 50 43 44"/>}
      </g>
      <path d="M30 39H38L34 43Z" fill="#a85535"/>
      <path d="M27 16L30 24L33 15M36 15L39 24L42 16" fill="#b3673f"/>
      {kind==='sigh'&&<path d="M16 38Q6 52 16 53Q26 53 16 38" fill="#70d4f4"/>}
      {kind==='think'&&<path d="M46 14C41 1 70 0 58 14L53 19M52 23V26" stroke="#ffdf78" strokeWidth="4" strokeLinecap="round" fill="none"/>}
      {['bravo','luck','wow'].includes(kind)&&<path d="M8 20L11 27L18 30L11 33L8 40L5 33L0 30L5 27ZM52 1L56 9L65 12L56 15L52 24L49 15L40 12L49 9Z" fill="#ffdf6c" stroke="#b77528"/>}
      {kind==='luck'&&<circle cx="47" cy="52" r="10" fill="#f5b342" stroke="#ffe6a4" strokeWidth="3"/>}
    </svg>
  }
  return <svg className="stamp" viewBox="0 0 68 68" aria-hidden="true">
    {kind==='tea'&&<>
      <path d="M27 21C15 11 29 12 25 4M40 21Q34 16 39 12L40 5" fill="none" stroke="#fff1cc" strokeWidth="3" strokeLinecap="round"/>
      <ellipse cx="34" cy="55" rx="29" ry="6" fill="#8ecab3" stroke="#f6e2aa" strokeWidth="2"/>
      <path d="M10 28Q13 59 34 56Q55 58 58 28" fill="#bee3cd" stroke="#f4e2ae" strokeWidth="2"/>
      <ellipse cx="34" cy="28" rx="24" ry="7" fill="#b87329" stroke="#fff3d7" strokeWidth="4"/>
      <path d="M28 29Q35 19 43 25Q38 31 28 29M30 50Q27 37 44 39Q40 50 30 50" fill="#37836b"/>
    </>}
    {kind==='flower'&&<g transform="translate(34 34)">
      {[0,72,144,216,288].map(a=><path key={a} d="M0 0C-28 -21 -7 -35 0 -26C8 -36 27 -20 0 0" transform={'rotate('+a+')'} fill="#ffaeab" stroke="#ffdee0" strokeWidth="2"/>)}
      <circle r="9" fill="#f5ae35" stroke="#fff5ad" strokeWidth="3"/>
    </g>}
    {kind==='clap'&&[0,1].map(i=><g key={i} transform={i?'translate(68,0) scale(-1,1)':''}>
      <path d="M3 51C8 41 3 25 14 22Q22 16 26 25L31 43Q32 54 20 60Z" fill={i?'#f3e8c8':'#ffbd65'} stroke="#fff2bc" strokeWidth="2"/>
      <ellipse cx="18" cy="42" rx="7" ry="6" fill="#d98075"/>
      {[11,17,23].map(x=><circle key={x} cx={x} cy="31" r="2.7" fill="#d98075"/>)}
      <path d="M26 15L20 4M29 17L32 7" stroke="#ffdf7e" strokeWidth="3" strokeLinecap="round"/>
    </g>)}
    {kind==='cheer'&&<>
      <path d="M7 60L19 20L48 49Z" fill="#f59659" stroke="#fff0af" strokeWidth="2"/>
      <path d="M13 42L25 55M16 31L38 52" stroke="#ffe8a5" strokeWidth="6"/>
      <path d="M27 23Q25 12 31 4M36 30Q37 14 55 12M43 39Q57 29 63 38" fill="none" stroke="#ffe095" strokeWidth="3.5"/>
      <path d="M49 16L53 23L62 26L53 29L49 36L46 29L38 26L46 23Z" fill="#ff8794"/>
    </>}
  </svg>
}

type Target = number | null | undefined
interface Props {
  room: RoomView
  target: Target
  setTarget: Dispatch<SetStateAction<Target>>
  send: (kind:Reaction, to:number|null)=>void
  enabled: boolean
  readAloud: boolean
  muted: number[]
}

function travel(seat:number, you:number) {
  return [[12,75],[88,45],[32,23],[12,45]][(seat-you+4)%4]
}

function Floating({signal:s, room, finish}:{signal:Signal;room:RoomView;finish:(id:number)=>void}) {
  useEffect(()=>{
    const timer=setTimeout(()=>finish(s.id),2300)
    return ()=>clearTimeout(timer)
  },[s.id,finish])
  const [sx,sy]=travel(s.from,room.you)
  const [x,y]=s.to===null?[sx,sy]:travel(s.to,room.you)
  const who=(i:number)=>room.you===i?'你':winds[wind(room.table!,i)]+'家'
  return <div className="floating-signal" data-signal={s.kind} role="status"
    style={{'--sx':sx+'%','--sy':sy+'%','--x':x+'%','--y':y+'%'} as CSSProperties}>
    <Stamp kind={s.kind}/>
    <span>{who(s.from)}{s.to!==null?' → '+who(s.to):''} · {labels[s.kind]}</span>
  </div>
}

export function Social({room,target,setTarget,send,enabled,muted,readAloud}:Props) {
  const [active,show]=useState<Signal[]>([])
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
      show(current=>[...current,...fresh].slice(-4))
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
  },[room,enabled,setTarget,readAloud,muted])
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
