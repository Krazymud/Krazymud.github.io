import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Avatar } from './Art'
import { Die } from './Ceremony'
import { canRoll, leaders, pipTotal, rollTimeout, tumblingMs, type DealerView, type DealerResult, type Roll } from './dealer'
import type { RoomView } from './protocol'
import type { TableSound } from './tableSound'
import type { useRoom } from './useRoom'
import type { ThrowImage, rollBowl } from './salon/rollBowl'
import './dealer.css'

type Props = {
  room: RoomView
  client: ReturnType<typeof useRoom>
  sound: TableSound
  motion: boolean
  physical: boolean
  vibrate: boolean
}

function Pair({roll}:{roll:Roll}) {
  return <span className="dealer-pair" aria-hidden="true">
    <Die face={roll.dice[0]}/><Die face={roll.dice[1]}/>
  </span>
}

export function DealerReceipt({result}:{result:DealerResult}) {
  const {winner,rolls,previous=[]}=result
  const finalRound=rolls[winner].round
  const first=Math.max(1,finalRound-8)
  const all=[...previous,...rolls.map((r,seat)=>({...r,seat}))]
  return <details className="draw-receipt">
    <summary>开桌摇骰 · {winner+1} 号位坐首庄</summary>
    {first>1 && <small>最近 9 轮</small>}
    {Array.from({length:finalRound-first+1},(_,index)=>{
      const round=first+index
      const attempts=all.filter(r=>r.round===round).sort((a,b)=>a.seat-b.seat)
      const top=Math.max(...attempts.map(pipTotal))
      return <div key={round} className="draw-round">
        <h4>第 {round} 轮 · {round===finalRound?'首庄已定':'最高 '+top+' 点并列，加摇'}</h4>
        {attempts.map(r=><div className="roll-line" key={r.seat}>
          <span>{r.seat+1} 号位</span>
          <Pair roll={r}/>
          <span>{r.dice[0]} + {r.dice[1]} = {pipTotal(r)} 点</span>
          {r.automatic && <small>代摇</small>}
          {pipTotal(r)===top && <b>{round===finalRound?'首庄':'并列'}</b>}
        </div>)}
      </div>
    })}
  </details>
}

function Bowl({image,physical}:{image:ThrowImage|null;physical:boolean}) {
  const canvas=useRef<HTMLCanvasElement>(null)
  const engine=useRef<ReturnType<typeof rollBowl>>(null)
  const latest=useRef(image)
  const fallback=useRef<()=>void>(()=>{})
  useLayoutEffect(()=>{
    latest.current=image
    try{engine.current?.show(image)}catch{fallback.current()}
  },[image])
  useEffect(()=>{
    const output=canvas.current
    if(!physical || !output)return
    let closed=false
    function clear(){
      closed=true
      output?.removeAttribute('data-live')
      engine.current?.dispose()
      engine.current=null
    }
    fallback.current=clear
    output.addEventListener('webglcontextlost',clear)
    void import('./salon/rollBowl').then(({rollBowl})=>{
      if(closed)return
      engine.current=rollBowl(output,clear)
      if(!engine.current)return
      engine.current.show(latest.current)
      output.setAttribute('data-live','')
    }).catch(clear)
    return ()=>{
      output.removeEventListener('webglcontextlost',clear)
      clear()
    }
  },[physical])
  return <span className="dealer-bowl" aria-hidden="true">
    {physical && <canvas className="dealer-canvas" ref={canvas}/>}
    <span className="dealer-plate">
      <span className="dealer-pair" key={image?.key ?? 'ready'}>
        <Die face={image?.dice[0]??1}/><Die face={image?.dice[1]??4}/>
      </span>
    </span>
  </span>
}

// The server sends elapsed time relative to the current round. Never rely
// on the phone's wall clock agreeing with another phone or the server.
function useDrawClock(draw:DealerView,animated:boolean){
  const zero=useMemo(()=>performance.now()-draw.elapsed,[draw])
  const [tick,refresh]=useState(0)
  const elapsed=performance.now()-zero
  useEffect(()=>{
    const transitions=animated?draw.rolls.flatMap(r=>r?.round===draw.round?[r.at+tumblingMs]:[]):[]
    if(draw.timed && elapsed<rollTimeout)transitions.push(Math.ceil((elapsed+1)/1000)*1000)
    const wait=Math.min(...transitions.filter(t=>t>elapsed))-elapsed
    if(!Number.isFinite(wait))return
    const timer=setTimeout(()=>refresh(t=>t+1),Math.max(0,zero+elapsed+wait+5-performance.now()))
    return ()=>clearTimeout(timer)
  },[draw,animated,zero,elapsed,tick])
  return {zero,elapsed}
}

// Keep the already drawn results panel alive through the room's
// first WebGL submission. Never copy a live game or delay its clock.
export function DealerScene({transition,...props}:Props & {transition:boolean}){
  const {room}=props
  const [saved,save]=useState<RoomView|null>(null)
  const inDraw=!!room.draw
  const canHold=transition && props.motion && props.physical && !room.watching &&
    !matchMedia('(prefers-reduced-motion: reduce)').matches
  useLayoutEffect(()=>{
    if(inDraw && canHold)save(room)
    else if(!canHold || !room.table || room.table.history.length || room.table.result)save(null)
  },[inDraw,canHold,room])
  const closing=!inDraw && !!saved && canHold && !!room.table && !room.table.history.length && !room.table.result
  useEffect(()=>{
    if(!closing)return
    const timer=window.setTimeout(()=>save(null),5200)
    return ()=>clearTimeout(timer)
  },[closing])
  if(!inDraw && !closing)return null
  return <DealerDraw {...props} room={inDraw?room:saved!} leaving={closing} finish={()=>save(null)}/>
}

function DealerDraw({room,client,motion,physical,vibrate,sound,leaving,finish}:Props & {leaving:boolean;finish:()=>void}) {
  const draw=room.draw!
  const {members,you}=room
  const [held,hold]=useState(false)
  const animated=motion && !matchMedia('(prefers-reduced-motion: reduce)').matches
  const {zero,elapsed}=useDrawClock(draw,animated)
  const spinning=(r:Roll & {at:number}|null)=>!!r && r.round===draw.round && animated && elapsed<r.at+tumblingMs
  const top=draw.rolls.some(spinning)?[]:leaders(draw)
  const tied=top.length>1
  const winner=top.length===1?top[0]:undefined
  const mine=canRoll(draw,you)
  const watching=!!room.watching
  const pending=draw.eligible.filter(i=>canRoll(draw,i))
  const left=Math.max(0,Math.ceil((rollTimeout-elapsed)/1000))
  const enabled=mine && !client.busy && !client.retrying && (!draw.timed || left>0)
  const out=!watching && !draw.eligible.includes(you)
  const latest=draw.eligible.filter(i=>draw.rolls[i]).sort((a,b)=>draw.rolls[b]!.at-draw.rolls[a]!.at)[0]
  const focus=watching || out ? winner??latest : you
  const roll=draw.rolls[focus]
  const key=draw.id+'.'+draw.round+'.'+focus
  const image=roll?{key,dice:roll.dice,start:zero+roll.at,animated}:null
  const sounded=useRef('')
  const declared=useRef('')
  useEffect(()=>{
    if (!roll || sounded.current===key || document.hidden)return
    sounded.current=key
    if(elapsed-roll.at>440)return
    if(focus===you){
      sound.rollForDealer()
      if(vibrate)navigator.vibrate?.(16)
    }
  },[roll,key,focus,you,elapsed,sound,vibrate])
  useEffect(()=>{
    if(!top.length || document.hidden)return
    const round=draw.id+'.'+draw.round
    if(declared.current===round)return
    declared.current=round
    sound.feedback(tied?'tap':'token')
  },[draw.id,draw.round,sound,tied,top.length])
  useEffect(()=>{if(!enabled)hold(false)},[enabled])
  const who=(seat:number)=>seat===you?'你':members[seat].name
  // Each seated player keeps looking at their own physical dice even if
  // another player wins. Keep the winner's score next to the winner's name.
  const caption=mine ? client.retrying?'正在重连':client.busy?'掷骰中…':held?'松手掷骰':draw.round===1?'摇骰子':'重新摇骰'
    : !roll ? watching?'观战中':'等待加摇'
    : spinning(roll)?'掷骰中…'
    : focus===you ? (roll.automatic?'已代摇 ':'你摇出 ')+pipTotal(roll)+' 点'
    : (focus+1)+' 号位 · '+pipTotal(roll)+' 点'
  const detail=winner!==undefined ? '即将掷骰开门、发牌'
    : tied?'仅并列玩家重新摇骰'
    : !pending.length?'等待骰子落定'
    : mine ? draw.timed ? left>0?left+' 秒后电脑代摇':'等待点数同步' : '点按掷骰，或按住再松手'
    : '还有 '+pending.length+' 家未摇'+(draw.timed?' · '+left+' 秒':'')
  const roundTitle=winner!==undefined?'首庄已定':tied?'同点加摇':draw.round>1?'定庄加摇':'摇骰定庄'
  const activeRound=draw.round===1?'两骰相加，最高点坐庄 · 同为最高点时加摇'
    :'第 '+draw.round+' 轮 · 上轮同为 '+draw.tiedAt+' 点的玩家重新摇骰'
  return <main className="dealer-screen" data-round={draw.round} data-animated={animated}
    inert={leaving} data-leaving={leaving}
    onAnimationEnd={e=>{if(leaving && e.animationName==='tea-curtain' && e.currentTarget===e.target)finish()}}
    data-finished={winner!==undefined} data-tied={tied}>
    <section className="dealer-mat" aria-label="开桌定庄">
      <header className="dealer-head">
        <h1>{roundTitle}</h1>
        <p role="status">{winner!==undefined?
          <strong>{draw.round>1?'第 '+draw.round+' 轮 · ':''}{who(winner)}以 {pipTotal(draw.rolls[winner]!)} 点坐首庄</strong>
          : tied ? top.length+' 家同为最高 '+pipTotal(draw.rolls[top[0]]!)+' 点' : activeRound}</p>
      </header>
      <section className="dealer-play" aria-label="四家点数">
        {members.map((member,i)=>{
          const r=draw.rolls[i],eligible=draw.eligible.includes(i)
          const rolling=spinning(r)
          const active=top.includes(i)
          const tag=member.status==='bot'?'电脑':member.status==='away'?'暂离':i===you?'你':'玩家'
          const score=r&&!rolling?pipTotal(r):undefined
          return <article key={i} className="dealer-player" data-seat={i} data-mine={i===you} data-active={active}
            data-out={!eligible} data-rolled={!!r} data-score={score}>
            <div className="draw-identity">
              <span className="draw-portrait"><Avatar seat={member.avatar ?? i}/></span>
              <span className="draw-name">
                <strong>{member.name}</strong>
                <small>{i+1} 号位 · {r?.automatic && member.status!=='bot'?'已代摇':tag}</small>
              </span>
              {active && <b className="dealer-seal">{tied?'平':'庄'}</b>}
            </div>
            <div className="draw-score">
              {score!==undefined && r ? <>
                <Pair roll={r}/><span className="draw-total" aria-label={r.dice.join(' 加 ')+'，共 '+score+' 点'}>
                  <b>{score}</b> 点
                </span>
              </> : <>
                <span className="awaiting-pair" data-moving={rolling} aria-hidden="true"><i/><i/></span>
                <span>{rolling?'掷骰中':i===you?'请摇骰':'待摇骰'}</span>
              </>}
              {!eligible && r && <small>第 {r.round} 轮</small>}
            </div>
          </article>
        })}
        <div className="dealer-center">
          <button type="button" className="dealer-trigger" disabled={!enabled} data-held={held}
            aria-label={mine?'摇骰子':caption} title={mine?'点按掷骰，或按住再松手':undefined}
            onContextMenu={e=>e.preventDefault()}
            onPointerDown={e=>{
              if(e.isPrimary && e.button===0 && enabled){
                e.currentTarget.setPointerCapture?.(e.pointerId)
                hold(true)
              }
            }}
            onPointerUp={()=>hold(false)} onLostPointerCapture={()=>hold(false)} onPointerCancel={()=>hold(false)}
            onKeyDown={e=>{if(e.key===' ')hold(true)}} onKeyUp={()=>hold(false)} onBlur={()=>hold(false)}
            onClick={()=>{
              hold(false)
              if(enabled)void client.send({op:'roll',id:draw.id,round:draw.round})
            }}>
            <Bowl image={image} physical={physical}/>
            <span className="draw-label">{caption}</span>
          </button>
          <div className="draw-note">
            <span className="draw-announcement" role="status">{caption}</span>{detail}
          </div>
        </div>
      </section>
      {watching ? <button className="secondary draw-queue" disabled={client.busy || client.retrying}
          onClick={()=>void client.send({op:'queue',ready:!room.watching!.position})}>
          {room.watching!.position?'候补第 '+room.watching!.position+' 位 · 取消候补':'申请入座'}</button>
        : <p className="dealer-length">{room.limit===0?'自由局 · 积分持续累计':'本桌 '+(room.limit??4)+' 把 · 打满结算'}<i/>赢家接庄，流局连庄</p>}
    </section>
  </main>
}
