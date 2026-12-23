import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { Postcard } from './Postcard'
import { scenes } from './scenes'
import { FREEZE, LIMIT, PENALTY, firstHit, locate, phaseTime, targets, type Plan, type Role, type Run, type Tap } from './rules'

export type Mark = { id: number; color?: string; number?: number }
export type Pulse = { tap:Tap; color:string; age:number }
type Point = {x:number;y:number}
type BoardProps = {
  plan:Plan; role:Role; marks:Mark[]; time?:number; zoom:boolean; side?:Role
  click?:(x:number,y:number,slop:number)=>void
  miss?:Tap
  pulses?:Pulse[]
}
const clamp=(x:number,max:number)=>Math.min(max,Math.max(0,x))
export function PairBoard({plan,role,marks,time,zoom,side,click,miss,pulses}:BoardProps) {
  const [pan,setPan]=useState({x:0,y:0})
  const [cursor,setCursor]=useState<Point|null>(null)
  const drag=useRef<{at:Point;start:Point;source:number;shift:boolean}|null>(null)
  const scene=scenes[plan.scene]
  const changes=targets(plan,side??role).join(',')
  const translate=(p:Point)=>setPan({x:clamp(p.x+50,100)-50,y:clamp(p.y+50,100)-50})
  useEffect(()=>{if(!zoom)setPan({x:0,y:0})},[zoom])
  const style={'--df-time':time===undefined?undefined:-time+'ms','--df-x':pan.x+'%','--df-y':pan.y+'%'} as CSSProperties
  return <div className={'df-pair'+(zoom?' zoom':'')} style={style} data-testid="frame-pair">
    {[0,1].map(n=><div className="df-card" key={n} data-side={n?'B':'A'}
      role="group" aria-label={n?'右图 B':'原图 A'} tabIndex={click?0:undefined}
      onPointerDown={e=>{
        if(!e.isPrimary||e.button!==0)return
        e.currentTarget.setPointerCapture(e.pointerId)
        drag.current={at:{x:e.clientX,y:e.clientY},start:pan,source:e.pointerId,shift:false}
        setCursor(null)
      }}
      onPointerMove={e=>{
        const d=drag.current
        if(!d||d.source!==e.pointerId)return
        const dx=e.clientX-d.at.x,dy=e.clientY-d.at.y
        if(Math.hypot(dx,dy)>9)d.shift=true
        if(d.shift&&zoom){
          const r=e.currentTarget.getBoundingClientRect()
          translate({x:d.start.x+100*dx/r.width,y:d.start.y+100*dy/r.height})
        }
      }}
      onPointerCancel={()=>{drag.current=null}}
      onPointerUp={e=>{
        const d=drag.current
        if(!d||d.source!==e.pointerId)return
        drag.current=null
        if(!click||d.shift||Math.hypot(e.clientX-d.at.x,e.clientY-d.at.y)>10)return
        const rect=e.currentTarget.firstElementChild!.getBoundingClientRect()
        click(Math.round(clamp((e.clientX-rect.left)*720/rect.width,720)),Math.round(clamp((e.clientY-rect.top)*480/rect.height,480)),14*720/rect.width)
      }}
      onKeyDown={e=>{
        if(!click || !['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Enter',' '].includes(e.key))return
        e.preventDefault()
        const pt=cursor??{x:360,y:240}
        const step=e.shiftKey?5:23
        if(e.key==='Enter'||e.key===' '){click(pt.x,pt.y,26);return}
        const x=clamp(pt.x+step*(Number(e.key==='ArrowRight')-Number(e.key==='ArrowLeft')),720)
        const y=clamp(pt.y+step*(Number(e.key==='ArrowDown')-Number(e.key==='ArrowUp')),480)
        setCursor({x,y})
        if(zoom)translate({x:100-x/3.6,y:100-y/2.4})
      }}>
      <div className="df-plane">
        <Postcard index={plan.scene} changes={n?changes:''} motion={plan.motion.join(',')}/>
        <svg className="df-ink" aria-hidden="true" viewBox="0 0 720 480">
          {marks.map(({id,color,number})=>{
            const spot=scene.spots[id]
            const r=spot.radius+7
            return <g key={id} transform={`translate(${spot.x} ${spot.y})`}>
              <circle r={r+1} stroke="white" strokeWidth="8" fill="none"/>
              <circle r={r} stroke={color??'#0f6c58'} strokeWidth="5" fill="none"/>
              {number!==undefined&&<><circle cx={r*.68} cy={-r*.69} r="14" fill={color??'#0f6c58'}/>
                <text x={r*.68} y={-r*.69+7} textAnchor="middle" fontSize="21" fontWeight="bold" fill="white">{number}</text></>}
            </g>
          })}
          {miss&&<path transform={`translate(${miss[2]} ${miss[3]})`} d="m-11-11 22 22m0-22-22 22" stroke="#db2747" strokeLinecap="round" strokeWidth="8"/>}
          {pulses?.map(({tap,color,age},i)=><g key={i} transform={`translate(${tap[2]} ${tap[3]})`} opacity={1-age}>
            <circle r={10+age*27} fill="none" stroke={color} strokeWidth="5"/>
            <circle r="12" fill={color} stroke="#fff" strokeWidth="3"/>
            {tap[1]<0&&<path stroke="white" strokeWidth="3" d="M-5-5 5 5M-5 5 5-5"/>}
          </g>)}
          {cursor&&<circle cx={cursor.x} cy={cursor.y} r="12" stroke="#fff" strokeWidth="4" fill="#14284788"/>}
        </svg>
      </div>
    </div>)}
  </div>
}

export type RoundProgress = { startedAt: number; taps: Tap[]; freeze?: number }

export function PlayRound({plan,role,finish,subtitle,beep,limit=LIMIT,initialStartedAt,initialTaps,initialFreeze,onProgress}:{
  plan:Plan; role:Role; finish:(run:Run)=>void
  subtitle:string; beep:(freq:number)=>void
  limit?:number
  initialStartedAt?:number
  initialTaps?:Tap[]
  initialFreeze?:number
  onProgress?:(progress:RoundProgress)=>void
}) {
  const container=useRef<HTMLElement>(null)
  const start=useRef<number>(initialStartedAt??Date.now())
  const [elapsed,setElapsed]=useState(()=>Math.round(clamp(Date.now()-start.current,limit)))
  const [zoom,setZoom]=useState(false)
  const [ask,setAsk]=useState(false)
  const [taps,setTaps]=useState<Tap[]>(()=>initialTaps?[...initialTaps]:[])
  const [freeze,setFreeze]=useState<number|undefined>(initialFreeze)
  const data=useRef<Run>({
    taps:initialTaps?[...initialTaps]:[],
    end:0,
    ...(initialFreeze!==undefined?{freeze:initialFreeze}:{}),
  })
  const finished=useRef(false)
  const latest=useRef({finish,onProgress})
  latest.current={finish,onProgress}
  const found=taps.filter(t=>t[1]>=0)
  const last=taps.at(-1)
  const locked=last?.[1]===-1 ? Math.max(0,last[0]+PENALTY-elapsed) : 0
  const still=freeze!==undefined && elapsed<freeze+FREEZE
  function now(){
    return Math.round(clamp(Date.now()-start.current,limit))
  }
  function persist(nextTaps:Tap[],nextFreeze:number|undefined){
    latest.current.onProgress?.({
      startedAt:start.current,
      taps:nextTaps,
      ...(nextFreeze!==undefined?{freeze:nextFreeze}:{}),
    })
  }
  function submit(end=now()){
    if(finished.current)return
    finished.current=true
    const finalRun:Run={
      taps:data.current.taps,
      end,
      ...(data.current.freeze!==undefined?{freeze:data.current.freeze}:{}),
    }
    latest.current.finish(finalRun)
  }
  useEffect(()=>{
    let animation=0
    let second=-1,penaltyStep=-1,wasFrozen=false
    persist(data.current.taps,data.current.freeze)
    function tick(){
      if(finished.current)return
      const t=now()
      if(t>=limit){submit(limit);return}
      const {freeze,taps}=data.current
      const recent=taps.at(-1)
      const penalty=recent?.[1]===-1?Math.max(0,recent[0]+PENALTY-t):0
      const frozen=freeze!==undefined&&t<freeze+FREEZE
      if(plan.motion.length&&(!frozen||!wasFrozen))container.current?.style.setProperty('--df-time',-phaseTime(t,freeze)+'ms')
      const nextSecond=Math.floor(t/1000),nextPenalty=Math.ceil(penalty/100)
      if(second!==nextSecond||penaltyStep!==nextPenalty||wasFrozen!==frozen){
        second=nextSecond
        penaltyStep=nextPenalty
        wasFrozen=frozen
        setElapsed(t)
      }
      animation=requestAnimationFrame(tick)
    }
    function resume(){
      cancelAnimationFrame(animation)
      tick()
    }
    const bgTimer=window.setInterval(()=>{
      if(!finished.current&&now()>=limit)submit(limit)
    },500)
    document.addEventListener('visibilitychange',resume)
    window.addEventListener('pageshow',resume)
    window.addEventListener('focus',resume)
    tick()
    return ()=>{
      cancelAnimationFrame(animation)
      window.clearInterval(bgTimer)
      document.removeEventListener('visibilitychange',resume)
      window.removeEventListener('pageshow',resume)
      window.removeEventListener('focus',resume)
    }
  },[plan.motion.length,limit])

  function hit(x:number,y:number,slop:number){
    if(finished.current||ask)return
    const at=now()
    if(at>=limit){submit(limit);return}
    const current=data.current
    const recent=current.taps.at(-1)
    if(recent?.[1]===-1&&at<recent[0]+PENALTY)return
    const id=locate(plan,role,x,y,slop)
    if(id>=0&&firstHit(current,id)!==undefined)return
    const updated:Tap[]=[...current.taps,[at,id,x,y]]
    data.current={...current,taps:updated}
    persist(updated,data.current.freeze)
    setTaps(updated);setElapsed(at)
    beep(id<0?140:580+found.length*77)
    if(updated.filter(t=>t[1]>=0).length===targets(plan,role).length)submit(at)
  }
  return <section ref={container} className="df-play" data-testid="frame-round">
    <div className="df-playtop">
      <div><small>{subtitle}</small><h2>{scenes[plan.scene].name}</h2></div>
      <b className={elapsed>=limit-10000?'df-late':''} data-testid="frame-seconds">{Math.ceil((limit-elapsed)/1000)}<small> 秒</small></b>
      <button type="button" className="df-small" onClick={()=>setAsk(true)}>交卷</button>
    </div>
    <div className="df-meter"><span style={{width:(1-elapsed/limit)*100+'%'}}/></div>
    <PairBoard plan={plan} role={role} click={hit} miss={locked?last:undefined} zoom={zoom}
      marks={found.map(t=>({id:t[1]}))}/>
    <div className="df-tools">
      <b data-testid="frame-found">{found.length} / {targets(plan,role).length}</b>
      <span role="status" className={locked?'df-late':''}>{locked?'误点 · '+(locked/1000).toFixed(1)+' 秒':
        still?'已定格 · 计时继续':zoom?'拖动双图':'点任一张图'}</span>
      {!!plan.motion.length&&<button disabled={freeze!==undefined} className="df-small" onClick={()=>{
        const t=now()
        if(t>=limit){submit(limit);return}
        data.current={...data.current,freeze:t}
        persist(data.current.taps,t)
        setFreeze(t)
      }}>{freeze===undefined?'定格 2 秒':'已用'}</button>}
      <button className="df-small" aria-pressed={zoom} onClick={()=>setZoom(!zoom)}>{zoom?'还原':'放大'}</button>
    </div>
    {ask&&<div className="df-scrim"><div className="df-slip" role="dialog" aria-label="提前交卷">
      <h2>提前交卷？</h2><p>已找到 {found.length} 处。比赛仍在计时，交卷后不能补点。</p>
      <div className="df-actions"><button className="df-small" onClick={()=>setAsk(false)}>继续找</button>
        <button className="df-primary" onClick={()=>submit()}>确认交卷</button></div>
    </div></div>}
  </section>
}
