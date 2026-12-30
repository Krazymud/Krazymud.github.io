import { useContext, useLayoutEffect, useRef, type CSSProperties } from 'react'
import { CastEnabled } from './cast'
import { lettering, victoryMs } from './spiritPose'
import { prepareSpirit } from './spiritArt'
import type { TableSound } from './tableSound'
import type { Finish } from './Appearance'
import { sparks } from './sparks'
import { Piece } from './Tiles'
import type { Pattern } from './patterns'

const pips=['','5','19','159','1379','13579','134679']
export function Die({face}:{face:number}) {
  return <span className="round-die" data-face={face} data-red={face===1 || face===4}>
    {Array.from({length:9},(_,i)=><i key={i} data-pip={pips[face].includes(String(i+1))}/>)}
  </span>
}

export function Opening({dice}:{dice:[number,number]}) {
  return <div className="opening" aria-hidden="true">
    {[0,1,2,3].map(side=><div className="wall-stack" key={side} style={{'--side':side} as CSSProperties}>
      {Array.from({length:17},(_,i)=><Piece key={i} f={-1}/>)}
    </div>)}
    <div className="dice"><Die face={dice[0]}/><Die face={dice[1]}/></div>
  </div>
}

export type Spirit = 'dragon'|'phoenix'|'crane'

export function spiritFor(name:Pattern,finish:Finish): Spirit {
  if (finish!=='automatic')return finish
  if (['十三幺','大三元','九莲宝灯','十八罗汉','大七星','小三元','混幺九'].includes(name)) return 'phoenix'
  if (['龙七对','双龙七','三龙七','绿一色','清一色','大四喜','碰碰胡'].includes(name))return 'dragon'
  return 'crane'
}

const samples={dragon:'大四喜',phoenix:'九莲宝灯',crane:'七小对'} as const
type PreviewProps={finish:Finish;sound:TableSound;leave:()=>void}
export function VictoryPreview({finish,sound,leave}:PreviewProps) {
  const spirit=spiritFor('九莲宝灯',finish)
  const basePoints=spirit==='crane'?4:24
  return <Victory spirit={spirit} name={samples[spirit]} winner="掌柜" method="自摸"
    points={basePoints*3} basePoints={basePoints} sound={sound} leave={leave} preview/>
}

type VictoryProps = {
  spirit:Spirit; name:Pattern; points:number; basePoints:number; winner:string; method:string
  sound:TableSound; leave:()=>void; preview?:boolean
}
export function Victory({spirit,name,points,basePoints,winner,method,sound,leave,preview}:VictoryProps){
  const duration=victoryMs(basePoints,preview)
  const canvas=useRef<HTMLCanvasElement>(null)
  const end=useRef(leave)
  end.current=leave
  const animated=useContext(CastEnabled)
  useLayoutEffect(()=>{
    const element=canvas.current!
    const root=element.closest('button')!
    const start=performance.now()
    let stopped=false
    let clean:undefined|(()=>void),silence:undefined|(()=>void)
    function finish(){
      if(!stopped)end.current()
    }
    function hide(){if(document.hidden)finish()}
    const timeout=window.setTimeout(finish,duration)
    let fallback:number|undefined
    document.addEventListener('visibilitychange',hide)
    if(animated && !document.hidden){
      root.dataset.paint='loading'
      fallback=window.setTimeout(()=>{root.dataset.paint='still'},Math.min(400,duration*.22))
      void prepareSpirit(spirit).then(art=>{
        if(stopped || document.hidden || root.dataset.paint==='still')return
        clearTimeout(fallback)
        if(art)clean=sparks(element,art,spirit,name,start,duration)
        root.dataset.paint=clean?'live':'still'
      })
      // A strict-mode cleanup before the microtask must not play twice.
      queueMicrotask(()=>{if(!stopped)silence=sound.playSpirit(spirit,duration)})
    }else root.dataset.paint='still'
    return ()=>{
      stopped=true
      clearTimeout(timeout);clearTimeout(fallback)
      document.removeEventListener('visibilitychange',hide)
      clean?.();silence?.()
    }
  },[animated,duration,spirit,name,sound])
  const stamp=lettering(name)*duration
  return <button className="victory-moment" type="button" data-figure={spirit} onClick={leave}
    data-lotus={name==='九莲宝灯'} data-tier={basePoints>=13?'grand':basePoints>=5?'high':'base'}
    style={{'--duration':duration+'ms','--stamp-at':stamp+'ms'} as CSSProperties}
    aria-label={preview?'关闭试播':'跳过和牌演出'}>
    <span className="silk">
      <span className="ink-wave"/>
      <canvas ref={canvas} aria-hidden="true"/>
      <span className="gold-border"/>
      <span className="silk-legend">
        <small><span>{winner}</span><b>{method}</b></small>
        <strong>{[...name].map((char,i)=><span key={i} style={{'--i':i} as CSSProperties}>{char}</span>)}</strong>
        <span className="tally"><i/>+{points} 分<i/></span>
      </span>
    </span>
    <span className="skip-moment">{preview?'试播 · 点击关闭':'点击跳过'}</span>
  </button>
}
