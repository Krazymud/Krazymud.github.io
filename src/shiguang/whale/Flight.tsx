import { useEffect, useRef, useState } from 'react'
import { rewards } from './engine'
import { CloudWhale } from './WhaleScene'
import { Icon } from './Art'

type Item = {x:number;y:number;type:'storm'|'star'; taken:boolean}
const duration = 19000
export function course(day:number): Item[] {
  return Array.from({length:24},(_,i)=>{
    const y = 180+Math.sin(i*.77+day)*98+Math.cos(day+i*1.4)*31
    return { x:425+167*i, y, type:i%4===2?'storm':'star', taken:false }
  })
}
export function pass(item:Item, y:number, score:number) {
  const radius=item.type==='star'?46:41
  return Math.abs(item.y-y)>radius ? score : Math.max(0, score+(item.type==='star'?1:-2))
}

export function Flight({day,submit,disabled,chime}:{day:number;submit:(n:number)=>void;disabled:boolean;chime:(n:number)=>void}){
  const board = useRef<SVGSVGElement>(null)
  const [started,setStarted]=useState(false)
  const [paused,setPaused]=useState(false)
  const [finished,setFinished]=useState(false)
  const [score,setScore]=useState(0)
  const items=useRef(course(day))
  const t=useRef(0)
  const earned=useRef(0)
  const y=useRef(172)
  const target=useRef(172)
  const direction=useRef(0)
  const ring = useRef(chime)
  ring.current=chime
  useEffect(()=>{
    if(!started || paused || finished) return
    const svg=board.current!
    const nodes=Array.from(svg.querySelectorAll<SVGGElement>('[data-drop]'))
    const swimmer=svg.querySelector('[data-flyer]')!
    const progress=svg.querySelector('[data-progress]')!
    let frame=0, last=performance.now()
    const tick=(now:number)=>{
      const dt=Math.max(0,Math.min(now-last,64))
      last=now
      t.current+=dt
      if(direction.current)target.current=Math.min(330,Math.max(25,target.current+direction.current*dt*.39))
      y.current+=(target.current-y.current)*(1-Math.exp(-dt/94))
      const tilt=(target.current-y.current)*.14
      swimmer.setAttribute('transform','translate(116 '+y.current+') rotate('+tilt+')')
      const travel=t.current/duration
      progress.setAttribute('width',String(680*(1-Math.min(1,travel))))
      for(const [i,item] of items.current.entries()){
        const x=item.x-travel*4330
        const g=nodes[i]
        g.setAttribute('transform','translate('+x+' '+item.y+')')
        if(item.taken||x>127) continue
        item.taken=true
        const after=pass(item,y.current,earned.current)
        if(after!==earned.current){
          g.style.opacity='0'
          ring.current(after>earned.current?620+after*24:147)
          earned.current=after
          setScore(after)
        }
      }
      if(travel>=1) setFinished(true)
      else frame=requestAnimationFrame(tick)
    }
    const hide=()=>{if(document.hidden){direction.current=0;setPaused(true)}}
    function key(e:KeyboardEvent){
      if(e.key!=='ArrowUp' && e.key!=='ArrowDown')return
      e.preventDefault()
      direction.current=e.type==='keyup'?0:e.key==='ArrowUp'?-1:1
    }
    document.addEventListener('visibilitychange',hide)
    window.addEventListener('keydown',key)
    window.addEventListener('keyup',key)
    frame=requestAnimationFrame(tick)
    return ()=>{
      cancelAnimationFrame(frame)
      window.removeEventListener('keydown',key)
      window.removeEventListener('keyup',key)
      document.removeEventListener('visibilitychange',hide)
      direction.current=0
    }
  },[started,paused,finished])
  function steer(e:React.PointerEvent<SVGSVGElement>){
    const box=e.currentTarget.getBoundingClientRect()
    target.current=Math.max(24, Math.min(333,(e.clientY-box.top)*360/box.height))
  }
  const prize=rewards(score)
  return <div className="wi-flight" data-testid="whale-flight">
    <div className="wi-row"><b>云海采星</b><span className="wi-row"><Icon name="star"/>{score} / 18</span></div>
    <svg ref={board} viewBox="0 0 680 360" style={{touchAction:'none'}} aria-label="上下拖动，控制云鲸采星"
      onPointerDown={e=>{e.currentTarget.setPointerCapture?.(e.pointerId);steer(e)}}
      onPointerMove={e=>{if(e.buttons||e.pointerType==='touch')steer(e)}}>
      <defs><linearGradient id="wi-race" x1="0" y1="0" x2="0" y2="1"><stop stopColor="#28587a"/><stop offset=".8" stopColor="#79c7c3"/><stop offset="1" stopColor="#ffdd9b"/></linearGradient></defs>
      <path fill="url(#wi-race)" d="M0 0h680v360H0z"/>
      {Array.from({length:34},(_,i)=><circle key={i} cx={i*113%680} cy={i*i*7%350} r={i%4+1} fill="#fff6d4" opacity=".55"/>)}
      <circle cx="524" cy="80" r="38" fill="#ffefb6"/>
      <path fill="#fff2d89c" d="M0 360v-65q57-50 117 6 45-24 89 10 60-24 108 17 46-56 110-14 28-52 95-21 76-64 161 5v62Z"/>
      <rect x="0" y="0" width="680" height="7" fill="#ffda83" data-progress=""/>
      {items.current.map((item,i)=><g key={i} data-drop="" transform={`translate(${item.x} ${item.y})`}>
        {item.type==='star'?<><circle r="30" fill="#ffd45242"/><path d="M0-23 7-7 24-5 11 7 14 23 0 15-15 23-11 6-24-6-7-8Z" fill="#ffca58" stroke="#fff5bb" strokeWidth="4"/></> :
        <><path d="M-25 6Q-37-15-18-13Q-4-39 15-18Q38-14 27 7Z" fill="#483c62" stroke="#a594bb" strokeWidth="3"/>
          <path d="M1 -7 -9 10H0L-6 26 16 4H7L13-7Z" fill="#ffa26c"/></>}
      </g>)}
      <g data-flyer="" transform="translate(116 172)"><g transform="scale(.165) translate(-500 -362)"><CloudWhale compact/></g></g>
    </svg>
    {finished?<><p>拾得 {score} 枚星屑 · 金币 +{prize.gold} · 食材 +{prize.food} · 漂木 +{prize.wood}</p>
      <button className="wi-main" disabled={disabled} onClick={()=>submit(score)}>带回旅店</button></>:<>
      <p>在画面上滑动或按 ↑ ↓。接住金星，撞上雷云掉 2 枚。每人每航日可交一次收获。</p>
      <button className="wi-main" onClick={()=>started?setPaused(!paused):setStarted(true)}>{started?paused?'继续飞行':'暂停':'开始飞行 · 19 秒'}</button></>}
  </div>
}
