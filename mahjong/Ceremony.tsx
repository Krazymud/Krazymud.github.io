import { useEffect,useRef,type CSSProperties } from 'react'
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

type VictoryProps = {
  spirit:Spirit; name:Pattern; points:number; basePoints:number; winner:string; method:string
  leave:()=>void; preview?:boolean
}
export function Victory({spirit,name,points,basePoints,winner,method,leave,preview}:VictoryProps){
  const duration=preview?2700:basePoints>=13?2350:basePoints>=5?1810:1250
  const canvas=useRef<HTMLCanvasElement>(null)
  useEffect(()=>{
    const element=canvas.current
    if(!element || element.closest('[data-motion=off]') || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    return sparks(element,spirit,duration)
  },[spirit,duration])
  const end=useRef(leave)
  end.current=leave
  useEffect(()=>{
    const id=window.setTimeout(()=>end.current(),duration)
    return ()=>clearTimeout(id)
  },[duration])
  return <button className="victory-moment" type="button" data-figure={spirit} onClick={leave}
    style={{'--duration':duration+'ms'} as CSSProperties} aria-label={preview?'关闭试播':'跳过和牌演出'}>
    <span className="silk">
      <span className="ink-wave"/>
      <span className="gold-border"/>
      <span className="silk-legend">
        <small>{winner}　·　{method}</small>
        <strong>{name}</strong>
        <span className="tally"><i/>+{points} 分<i/></span>
      </span>
    </span>
    <canvas ref={canvas} aria-hidden="true"/>
    <span className="skip-moment">{preview?'试播 · 点击关闭':'点击跳过'}</span>
  </button>
}
