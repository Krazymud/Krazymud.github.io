import { useEffect, useRef, useState } from 'react'
import type { FrameMove } from '../../vault/frameLog'
import { action, both, modes, names, nextRound, other, progress, ROUND_COUNT, type Match, type Phase, type Role, type Run } from './rules'
import { scenes, clues } from './scenes'
import { Postcard } from './Postcard'
import { PlayRound } from './Board'
import { Replay } from './Replay'

export const roundTitle=(round:number)=>round>=ROUND_COUNT?'加赛 · 第 '+(round-ROUND_COUNT+1)+' 场':'第 '+(round+1)+' / 3 轮'
export type Submit = (move:FrameMove)=>Promise<boolean>
type Props = {
  match:Match; role:Role; swap:()=>void; send:Submit; busy:boolean; online:boolean; couch:boolean
  back:()=>void; beep:(hz:number)=>void; rematch:()=>void
}

function Conceal({p,role,send,busy}:{p:Phase;role:Role;send:(id:number)=>void;busy:boolean}){
  const [chosen,pick]=useState(-1)
  const spots=scenes[p.plan.scene].spots
  const choices=p.plan.candidates[role]
  return <div className="df-conceal">
    <h2>给{names[other(role)]}藏一处破绽</h2>
    <p>选一个位置，预览变动。对方找到得 2 分，没找到则你得 2 分。</p>
    <div className="df-preview">
      <Postcard index={p.plan.scene} changes={chosen<0?'':String(chosen)}/>
      {choices.map((id,i)=><button key={id} aria-label={'位置 '+(i+1)} style={{left:spots[id].x/7.2+'%',top:spots[id].y/4.8+'%'}}
        className="df-pin" aria-pressed={id===chosen} onClick={()=>pick(id)}>{i+1}</button>)}
    </div>
    <div className="df-hidegrid">
      {choices.map((id,i)=><button key={id} className="df-small" aria-pressed={id===chosen}
        onClick={()=>pick(id)}>{i+1}　{clues[spots[id].type]}</button>)}
    </div>
    <button className="df-primary" disabled={busy||chosen<0} onClick={()=>send(chosen)}>藏好并准备</button>
  </div>
}

export function MatchRoom({match,role,swap,send,busy,online,couch,back,beep,rematch}:Props) {
  const status=progress(match)
  const round=nextRound(match,role)
  const peer=other(role)
  const key=round.round+'-'+round.attempt
  const asyncMode=match.mode==='ghost'||couch
  const hide=match.mode==='hide'&&!round.plan.tie
  const [armed,arm]=useState('')
  const [reviewed,review]=useState(-1)
  const [replay,setReplay]=useState(-1)
  const [now,setNow]=useState(Date.now)
  const [ask,setAsk]=useState(false)
  const [retry,setRetry]=useState<FrameMove|null>(null)
  const lastComplete=status.rounds.filter(both).at(-1)
  const remaining=round.at-now
  const [playing,setPlaying]=useState('')
  const [localStart,setLocalStart]=useState(0)
  const [hint,setHint]=useState('')
  const actionRef=useRef(false)
  const active=playing===key && !round.runs[role] && !status.closed
  const finish=(run:Run)=>void publish('finish',run)
  const interrupt=()=>void publish('abort')
  const sendMove=async(move:FrameMove)=>{
    if(actionRef.current)return
    actionRef.current=true
    setRetry(null)
    setHint('')
    const ok=await send(move)
    actionRef.current=false
    if(!ok){
      setRetry(move)
      setHint('暂时未能记下这一步，请重试。')
      return
    }
    if(move.type==='leave'){back();return}
    if(move.type==='start'){
      const current=Date.now()
      setNow(current);setLocalStart(current+2500);arm(key)
    }
    if(move.type==='ready'||move.type==='hide'){setNow(Date.now());arm(key)}
    if(move.type==='abort'||move.type==='finish'){setPlaying('');arm('');setLocalStart(0)}
  }
  async function publish(type:FrameMove['type'],value?:unknown) {
    await sendMove(action(match,round,type,value))
  }

  const deadline=asyncMode?localStart:round.at
  useEffect(()=>{
    if(!deadline||armed!==key||active||round.runs[role]||status.closed)return
    const tick=()=>{
      const current=Date.now()
      setNow(current)
      if(current>=deadline && !document.hidden && (asyncMode||online) && current-deadline<3500){
        setPlaying(key)
        setAsk(false)
      }
    }
    tick()
    const id=window.setInterval(tick,100)
    return ()=>window.clearInterval(id)
  },[deadline,armed,key,active,role,!!round.runs[role],status.closed,asyncMode,online])
  useEffect(()=>{
    if(asyncMode||!round.at||armed===key||active)return
    const id=window.setInterval(()=>setNow(Date.now()),500)
    return ()=>window.clearInterval(id)
  },[asyncMode,round.at,armed,key,active])
  const selfReady=round.ready[role]!=null
  const theirReady=round.ready[peer]!=null
  const elapsed=deadline&&now-deadline>=3500
  const counting=deadline>0&&armed===key&&!active&&!elapsed
  const handoff=couch&&(
    (hide&&selfReady&&!theirReady) ||
    (round.runs[role]&&!round.runs[peer]&&match.mode!=='ghost') ||
    (match.mode==='ghost'&&status.rounds.every(p=>p.runs[role])&&status.rounds.some(p=>!p.runs[peer]))
  )
  const canReview=lastComplete&&lastComplete.round>reviewed&&round.round>lastComplete.round
  if(active && !retry)return <PlayRound key={key} plan={round.plan} role={role} finish={finish} interrupt={interrupt}
    asyncMode={asyncMode} beep={beep} subtitle={modes[match.mode].title+' · '+roundTitle(round.round)}/>
  const menu=<div className="df-row df-roomnav"><button className="df-link" disabled={busy&&selfReady} onClick={()=>{
    if(selfReady&&!asyncMode&&!round.runs[role]&&!status.done&&!status.closed){
      void send(action(match,round,'abort')).then(ok=>{if(ok)back()})
    }else back()
  }}>← 对局大厅</button>
    {!status.done&&!status.closed&&<button className="df-link" onClick={()=>setAsk(true)}>结束本场</button>}</div>

  if(status.closed&&!status.done)return <div className="df-center"><h2>这场对局已结束</h2><button className="df-primary" onClick={back}>回到大厅</button></div>
  if(status.done){
    const result=status.total.girl===status.total.boy?'双方战平':status.total.girl>status.total.boy?'女生获胜':'男生获胜'
    const current=status.rounds[replay<0?status.rounds.length-1:replay]
    return <div className="df-results" data-testid="frame-final">
      {menu}
      <div className="df-row df-final"><div><small>{modes[match.mode].title} · 最终比分</small><h2>{result}</h2></div>
        <b><span className="df-girl">{status.total.girl}</span> ∶ <span className="df-boy">{status.total.boy}</span></b>
        <button className="df-primary" disabled={busy} onClick={rematch}>再战</button></div>
      <div className="df-actions df-rounds">{status.rounds.map(p=><button key={p.round} className="df-small"
        aria-pressed={current===p} onClick={()=>setReplay(p.round)}>{p.plan.tie?'加赛 '+(p.round-2):'第 '+(p.round+1)+' 轮'}</button>)}</div>
      <Replay key={current.round} p={current}/>
    </div>
  }
  if(retry)return <div className="df-center"><p>{hint}</p><button className="df-primary" disabled={busy} onClick={()=>void sendMove(retry)}>重新提交</button>
    <button className="df-link" onClick={back}>回到大厅</button></div>
  if(counting)return <div className="df-center df-count" data-testid="frame-countdown">
    <small>{roundTitle(round.round)} · {scenes[round.plan.scene].name}</small>
    <b>{Math.max(1,Math.ceil((deadline-now)/1000))}</b>
    <p>{round.plan.tie?'加赛只找一处，先找到的人拿下这一分。':'准备好，看准再点。'}</p>
  </div>
  if(canReview && !ask) return <div className="df-results">
    <div className="df-row df-roomnav"><button className="df-link" onClick={back}>← 对局大厅</button>
      <button className="df-primary" onClick={()=>review(lastComplete.round)}>进入{round.plan.tie?'加赛':'下一轮'}</button></div>
    <Replay key={lastComplete.round} p={lastComplete}/>
  </div>
  const waiting=!!round.runs[role]
  const recover=asyncMode?!!round.started[role]&&armed!==key : !!round.at && (elapsed||remaining<0&&armed!==key)
  const ready=()=>{
    if(waiting)return
    if(asyncMode)void publish('start')
    else if(selfReady){arm(key);setNow(Date.now())}
    else void publish('ready')
  }
  return <div className="df-room" data-testid="frame-room">
    {menu}
    {ask?<div className="df-slip"><h2>确定结束这场比赛？</h2><p>搭档也将无法继续。要保留进度，请返回大厅。</p>
      <div className="df-actions"><button className="df-small" onClick={()=>setAsk(false)}>继续</button>
      <button disabled={busy} className="df-primary" onClick={()=>void publish('leave')}>结束双方对局</button></div>
    </div>:<>
    <div className="df-row df-caption">
      <span>{modes[match.mode].title}　{roundTitle(round.round)}{round.attempt>0?' · 重赛':''}</span>
      <span>她 {status.total.girl}　∶　他 {status.total.boy}</span>
    </div>
    {hide && !selfReady && !waiting?<Conceal p={round} role={role} send={id=>void publish('hide',id)} busy={busy}/>:
    <div className="df-slip">
      <div className="df-seal" aria-hidden>✦</div>
      <small>{role==='girl'?'女生':'男生'}席 · {round.plan.tie?'一处决胜':scenes[round.plan.scene].name}</small>
      <h2>{handoff?'请把设备交给'+names[peer]:waiting?'成绩已封存':recover?'这轮已中断':
        !asyncMode&&selfReady?'已准备，等对方加入':theirReady?'对方已准备好':'准备好了吗？'}</h2>
      <p>{handoff?'下一位独立找不同，双方交卷前不会显示答案。':
        waiting?'双方都交卷后揭晓本轮。可先返回大厅，稍后从对局记录继续。':
        recover?(asyncMode?'防止提前看题，本轮将以空卷计入。':'双方重新准备，换一份新题。'):
        round.plan.tie?'总分相同，找一处决胜。最多加赛三轮。':modes[match.mode].detail}</p>
      {!waiting&&!handoff&&!recover&&<p className="df-caption">45 秒 · 误点停 1.5 秒 · {asyncMode?'切到后台会自动交卷':'切到后台会换题重赛'}</p>}
      {!online&&!couch&&<p className="df-notice">暂未连上搭档，恢复连接后同步。</p>}
      {handoff?<button className="df-primary" onClick={swap}>交给{names[peer]}继续</button>
        :waiting?null:recover?<button className="df-primary" disabled={busy} onClick={()=>asyncMode?finish({taps:[],end:0}):interrupt()}>{asyncMode?'确认补交':'换题重赛'}</button>
        :!asyncMode&&selfReady&&armed===key?<button className="df-small" onClick={interrupt} disabled={busy}>取消准备</button>
        :<button className="df-primary" disabled={busy||(!online&&!asyncMode)} onClick={ready}>{asyncMode?'开始这一轮':selfReady?'继续等待':'准备开赛'}</button>}
      {!asyncMode&&!waiting&&<p className="df-caption">请对方选择另一身份，在「差一帧」里进入同一场。双方准备后一起开局。</p>}
    </div>}
    </>}
  </div>
}
