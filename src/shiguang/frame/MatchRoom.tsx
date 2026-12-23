import { useEffect, useRef, useState } from 'react'
import type { FrameMove } from '../../vault/frameLog'
import { buildAutoSubmitRun, clearRoundCheckpoints, readCheckpoint, writeCheckpoint, type RoundCheckpoint } from './checkpoint'
import { useSceneAssets, type SceneAssetsStatus } from './photoAssets'
import { action, COUNTDOWN, both, legacyModes, limitFor, modes, names, nextRound, other, progress, ROUND_COUNT, scoringOf, type Match, type Phase, type Role, type Run } from './rules'
import { scenes, clues } from './scenes'
import { Postcard } from './Postcard'
import { PlayRound, type RoundProgress } from './Board'
import { Replay } from './Replay'

export const roundTitle=(round:number)=>round>=ROUND_COUNT?'加赛 · 第 '+(round-ROUND_COUNT+1)+' 场':'第 '+(round+1)+' / 3 轮'
export type Submit = (move:FrameMove)=>Promise<boolean>
type Props = {
  match:Match; role:Role; swap:()=>void; send:Submit; busy:boolean; online:boolean; couch:boolean
  back:()=>void; beep:(hz:number)=>void; rematch:()=>void
}

export function AssetGate({
  assets,
  sceneName,
  title,
  note,
  onBack,
}:{
  assets:SceneAssetsStatus
  sceneName:string
  title:string
  note:string
  onBack?:()=>void
}) {
  const failed=assets.status==='error'
  return <div className="df-slip" data-testid="frame-asset-gate">
    <div className="df-seal" aria-hidden>{failed?'!':'◌'}</div>
    <small>{sceneName}</small>
    <h2>{failed?'没能载入这组图片':title}</h2>
    <p role={failed?'alert':'status'} className={failed?'df-notice':undefined}>
      {failed?assets.error:'正在检查两张图片…'}
    </p>
    <p className="df-caption">{note}</p>
    <div className="df-actions">
      {failed&&<button type="button" className="df-primary" onClick={assets.retry}>原题重试</button>}
      {onBack&&<button type="button" className="df-small" onClick={onBack}>返回大厅</button>}
    </div>
  </div>
}

function Conceal({p,role,legacy,send,busy}:{p:Phase;role:Role;legacy:boolean;send:(id:number)=>void;busy:boolean}){
  const [chosen,pick]=useState(-1)
  const spots=scenes[p.plan.scene].spots
  const choices=p.plan.candidates[role]
  return <div className="df-conceal">
    <h2>给{names[other(role)]}藏一处破绽</h2>
    <p>{legacy?'选一个位置，预览变动。对方找到得 2 分，漏掉则你得 2 分。':'选一个位置，预览变动。加上六处公共目标，谁先找齐七处谁赢。'}</p>
    <div className="df-preview">
      <Postcard index={p.plan.scene} changes={chosen<0?'':String(chosen)}/>
      {choices.map((id,i)=><button key={id} aria-label={'位置 '+(i+1)} style={{left:spots[id].x/7.2+'%',top:spots[id].y/4.8+'%'}}
        className="df-pin" aria-pressed={id===chosen} onClick={()=>pick(id)}>{i+1}</button>)}
    </div>
    <div className="df-hidegrid">
      {choices.map((id,i)=><button key={id} className="df-small" aria-pressed={id===chosen}
        onClick={()=>pick(id)}>{i+1}　{spots[id].clue??clues[spots[id].type]}</button>)}
    </div>
    <button className="df-primary" disabled={busy||chosen<0} onClick={()=>send(chosen)}>藏好并准备</button>
  </div>
}

export function MatchRoom({match,role,swap,send,busy,online,couch,back,beep,rematch}:Props) {
  const status=progress(match)
  const round=nextRound(match,role)
  const peer=other(role)
  const key=round.round+'-'+round.attempt
  const legacy=scoringOf(match.id)==='points'
  const limit=limitFor(match.id)
  const modeInfo=(legacy?legacyModes:modes)[match.mode]
  const asyncMode=match.mode==='ghost'||couch
  const hide=match.mode==='hide'&&!round.plan.tie
  const waiting=!!round.runs[role]
  const selfReady=round.ready[role]!=null
  const theirReady=round.ready[peer]!=null
  const readyPair=round.ready.girl!=null&&round.ready.boy!=null
  const lastComplete=status.rounds.filter(both).at(-1)

  const [reviewed,review]=useState(-1)
  const [replay,setReplay]=useState(-1)
  const [now,setNow]=useState(Date.now)
  const [ask,setAsk]=useState(false)
  const [retry,setRetry]=useState<FrameMove|null>(null)
  const [hint,setHint]=useState('')
  const actionRef=useRef(false)
  const autoSentRef=useRef('')

  const [cpState,setCpState]=useState<{key:string;value:RoundCheckpoint|null}>(()=>({
    key,
    value:waiting||status.done||status.closed?null:readCheckpoint(match.id,role,round,limit),
  }))
  const cp=waiting||status.done||status.closed
    ? null
    : cpState.key===key
      ? cpState.value
      : readCheckpoint(match.id,role,round,limit)

  const needAssets=!status.done&&!status.closed&&!waiting
  const assets=useSceneAssets(round.plan.scene,needAssets)
  const sceneReady=assets.status==='ready'

  function saveCp(next:RoundCheckpoint){
    writeCheckpoint(next)
    setCpState({key,value:next})
  }
  function clearCp(){
    clearRoundCheckpoints(match.id,role,round.round)
    setCpState({key,value:null})
  }

  useEffect(()=>{
    if(waiting||status.done||status.closed){
      clearRoundCheckpoints(match.id,role,round.round)
      if(cpState.value!==null||cpState.key!==key)setCpState({key,value:null})
      setRetry(prev=>prev&&prev.round===round.round?null:prev)
      autoSentRef.current=''
      return
    }
    if(cpState.key!==key){
      setCpState({key,value:readCheckpoint(match.id,role,round,limit)})
      setRetry(null)
      autoSentRef.current=''
    }
  },[key,waiting,status.done,status.closed,match.id,role,round.round,round.attempt,round.plan.scene,limit])

  const sendMove=async(move:FrameMove)=>{
    if(actionRef.current)return
    actionRef.current=true
    if(move.type!=='finish')setRetry(null)
    setHint('')
    const ok=await send(move)
    actionRef.current=false
    if(!ok){
      setRetry(move)
      setHint('暂时未能记下这一步，请重试。')
      return
    }
    setRetry(null)
    if(move.type==='leave'){clearCp();back();return}
    if(move.type==='start'){
      const current=Date.now()
      setNow(current)
      saveCp({
        v:1,
        game:match.id,
        role,
        round:round.round,
        attempt:round.attempt,
        scene:round.plan.scene,
        limit,
        countdownAt:current+COUNTDOWN,
        taps:[],
        updatedAt:current,
      })
    }
    if(move.type==='ready'||move.type==='hide'){setNow(Date.now())}
    if(move.type==='abort'||move.type==='finish'){clearCp()}
  }
  async function publish(type:FrameMove['type'],value?:unknown) {
    await sendMove(action(match,round,type,value))
  }

  function finish(run:Run){
    const current=Date.now()
    autoSentRef.current=key
    saveCp({
      v:1,
      game:match.id,
      role,
      round:round.round,
      attempt:round.attempt,
      scene:round.plan.scene,
      limit,
      ...(cp?.countdownAt!==undefined?{countdownAt:cp.countdownAt}:{}),
      ...(cp?.startedAt!==undefined?{startedAt:cp.startedAt}:{}),
      taps:run.taps,
      ...(run.freeze!==undefined?{freeze:run.freeze}:{}),
      pendingRun:run,
      updatedAt:current,
    })
    void publish('finish',run)
  }
  const interrupt=()=>void publish('abort')

  function handleProgress(prog:RoundProgress){
    saveCp({
      v:1,
      game:match.id,
      role,
      round:round.round,
      attempt:round.attempt,
      scene:round.plan.scene,
      limit,
      startedAt:prog.startedAt,
      taps:prog.taps,
      ...(prog.freeze!==undefined?{freeze:prog.freeze}:{}),
      updatedAt:Date.now(),
    })
  }

  // Start local countdown once both players are ready AND scene photo assets are decoded.
  // Never overwrite an existing checkpoint so reloading never resets the timer.
  useEffect(()=>{
    if(asyncMode||!readyPair||waiting||status.done||status.closed||cp||!sceneReady)return
    const current=Date.now()
    setNow(current)
    saveCp({
      v:1,
      game:match.id,
      role,
      round:round.round,
      attempt:round.attempt,
      scene:round.plan.scene,
      limit,
      countdownAt:current+COUNTDOWN,
      taps:[],
      updatedAt:current,
    })
  },[asyncMode,readyPair,waiting,status.done,status.closed,!!cp,sceneReady,key,match.id,role,round.round,round.attempt,round.plan.scene,limit])

  const expiredRun:Run|null=!waiting&&!status.done&&!status.closed&&!retry&&cp
    ? cp.pendingRun
      ? cp.pendingRun
      : cp.startedAt!==undefined&&now-cp.startedAt>=limit
        ? buildAutoSubmitRun(cp,limit)
        : cp.startedAt===undefined&&cp.countdownAt!==undefined&&now>=cp.countdownAt+limit
          ? {taps:[],end:limit}
          : null
    : null

  // Advance countdown -> startedAt (preserving exact countdownAt) and monitor expiry while waiting on assets.
  useEffect(()=>{
    if(!cp||cp.pendingRun||waiting||status.done||status.closed)return
    if(cp.startedAt!==undefined&&sceneReady)return
    const tick=()=>{
      const current=Date.now()
      setNow(current)
      if(cp.startedAt===undefined&&cp.countdownAt!==undefined&&current>=cp.countdownAt&&current<cp.countdownAt+limit){
        saveCp({
          ...cp,
          startedAt:cp.countdownAt,
          updatedAt:current,
        })
        setAsk(false)
      }
    }
    tick()
    const id=window.setInterval(tick,cp.startedAt===undefined?100:500)
    document.addEventListener('visibilitychange',tick)
    window.addEventListener('pageshow',tick)
    return ()=>{
      window.clearInterval(id)
      document.removeEventListener('visibilitychange',tick)
      window.removeEventListener('pageshow',tick)
    }
  },[cp?.countdownAt,cp?.startedAt,!!cp?.pendingRun,sceneReady,waiting,status.done,status.closed,limit,key])

  // Auto-submit saved progress when expired in background/reload or when a pendingRun awaits submission.
  useEffect(()=>{
    if(!expiredRun||autoSentRef.current===key||actionRef.current)return
    autoSentRef.current=key
    if(cp&&!cp.pendingRun){
      saveCp({...cp,pendingRun:expiredRun,updatedAt:Date.now()})
    }
    void sendMove(action(match,round,'finish',expiredRun))
  },[!!expiredRun,key])

  const counting=!!cp&&cp.startedAt===undefined&&cp.countdownAt!==undefined&&!cp.pendingRun&&!waiting&&!status.done&&!status.closed
  const active=!!cp&&cp.startedAt!==undefined&&!cp.pendingRun&&!waiting&&!status.done&&!status.closed&&now-cp.startedAt<limit
  const handoff=couch&&(
    (hide&&selfReady&&!theirReady) ||
    (round.runs[role]&&!round.runs[peer]&&match.mode!=='ghost') ||
    (match.mode==='ghost'&&status.rounds.every(p=>p.runs[role])&&status.rounds.some(p=>!p.runs[peer]))
  )
  const alreadyInRound=!!cp||selfReady||!!round.started[role]
  const canReview=!!lastComplete&&lastComplete.round>reviewed&&round.round>lastComplete.round&&!alreadyInRound

  const menu=<div className="df-row df-roomnav"><button className="df-link" disabled={busy&&selfReady} onClick={()=>{
    if(selfReady&&!theirReady&&!round.runs[peer]&&!asyncMode&&!round.runs[role]&&!status.done&&!status.closed){
      void send(action(match,round,'abort')).then(ok=>{if(ok){clearCp();back()}})
    }else back()
  }}>← 对局大厅</button>
    {!status.done&&!status.closed&&<button className="df-link" onClick={()=>setAsk(true)}>结束本场</button>}</div>

  if(status.closed&&!status.done)return <div className="df-center"><h2>这场对局已结束</h2><button className="df-primary" onClick={back}>回到大厅</button></div>
  if(status.done){
    const result=status.total.girl===status.total.boy?'双方战平':status.total.girl>status.total.boy?'女生获胜':'男生获胜'
    const current=status.rounds[replay<0?status.rounds.length-1:replay]
    return <div className="df-results" data-testid="frame-final">
      {menu}
      <div className="df-row df-final"><div><small>{modes[match.mode].title} · {legacy?'最终比分':'最终胜局'}</small><h2>{result}</h2></div>
        <b><span className="df-girl">{status.total.girl}</span> ∶ <span className="df-boy">{status.total.boy}</span></b>
        <button className="df-primary" disabled={busy} onClick={rematch}>再战</button></div>
      <div className="df-actions df-rounds">{status.rounds.map(p=><button key={p.round} className="df-small"
        aria-pressed={current===p} onClick={()=>setReplay(p.round)}>{p.plan.tie?'加赛 '+(p.round-2):'第 '+(p.round+1)+' 轮'}</button>)}</div>
      <Replay key={current.round} p={current}/>
    </div>
  }
  if(retry)return <div className="df-center"><p>{hint}</p><button className="df-primary" disabled={busy} onClick={()=>void sendMove(retry)}>重新提交</button>
    <button className="df-link" onClick={back}>回到大厅</button></div>
  if(expiredRun||cp?.pendingRun)return <div className="df-center" data-testid="frame-submitting">
    <h2>正在提交本轮成绩</h2>
    <p role="status">本轮进度已保留。</p>
  </div>
  if(active){
    if(!sceneReady){
      const leftSec=Math.max(0,Math.ceil((limit-(now-cp!.startedAt!))/1000))
      return <div className="df-room" data-testid="frame-room">
        {menu}
        <AssetGate assets={assets} sceneName={scenes[round.plan.scene].name} title="正在恢复本轮画面"
          note={`已保留进度，比赛还剩 ${leftSec} 秒。图片载入后自动继续。`}
          onBack={back}/>
      </div>
    }
    return <PlayRound key={key} plan={round.plan} role={role} limit={limit}
      initialStartedAt={cp!.startedAt} initialTaps={cp!.taps} initialFreeze={cp!.freeze}
      onProgress={handleProgress} finish={finish} beep={beep}
      subtitle={modes[match.mode].title+' · '+roundTitle(round.round)}/>
  }
  if(counting){
    if(!sceneReady){
      return <div className="df-room" data-testid="frame-room">
        {menu}
        <AssetGate assets={assets} sceneName={scenes[round.plan.scene].name} title="正在恢复实景画面"
          note="倒计时仍在继续，图片载入后自动恢复。"
          onBack={back}/>
      </div>
    }
    return <div className="df-center df-count" data-testid="frame-countdown">
      <small>{roundTitle(round.round)} · {scenes[round.plan.scene].name}</small>
      <b>{Math.max(1,Math.ceil((cp!.countdownAt!-now)/1000))}</b>
      <p>{round.plan.tie?(legacy?'加赛只找一处，先找到的人拿下这一分。':'加赛只找一处，先找到的人获胜。'):(legacy?'准备好，看准再点。':'先找齐七处赢下本轮。')}</p>
    </div>
  }
  if(canReview && !ask) return <div className="df-results">
    <div className="df-row df-roomnav"><button className="df-link" onClick={back}>← 对局大厅</button>
      <button className="df-primary" onClick={()=>review(lastComplete.round)}>进入{round.plan.tie?'加赛':'下一轮'}</button></div>
    <Replay key={lastComplete.round} p={lastComplete}/>
  </div>
  if(!asyncMode&&readyPair&&!waiting&&!sceneReady){
    return <div className="df-room" data-testid="frame-room">
      {menu}
      <AssetGate assets={assets} sceneName={scenes[round.plan.scene].name} title="双方已就绪，加载画面中"
        note="图片就绪后再倒数，现在还没开始计时。"
        onBack={back}/>
    </div>
  }

  const recover=asyncMode&&!!round.started[role]&&!cp&&!waiting
  const ready=()=>{
    if(waiting||!sceneReady)return
    if(asyncMode)void publish('start')
    else if(!selfReady)void publish('ready')
  }
  return <div className="df-room" data-testid="frame-room">
    {menu}
    {ask?<div className="df-slip"><h2>确定结束这场比赛？</h2><p>搭档也将无法继续。要保留进度，请返回大厅。</p>
      <div className="df-actions"><button className="df-small" onClick={()=>setAsk(false)}>继续</button>
      <button disabled={busy} className="df-primary" onClick={()=>void publish('leave')}>结束双方对局</button></div>
    </div>:<>
    <div className="df-row df-caption">
      <span>{modes[match.mode].title}　{roundTitle(round.round)}{round.attempt>0?' · 重赛':''}</span>
      <span>{legacy?'':'胜局　'}她 {status.total.girl}　∶　他 {status.total.boy}</span>
    </div>
    {hide && !selfReady && !waiting?(
      sceneReady
        ? <Conceal p={round} role={role} legacy={legacy} send={id=>{if(sceneReady)void publish('hide',id)}} busy={busy}/>
        : <AssetGate assets={assets} sceneName={scenes[round.plan.scene].name} title="加载本轮实景画面"
            note="图片就绪后就能藏招，现在还没开始计时。"
            onBack={back}/>
    ):
    <div className="df-slip">
      <div className="df-seal" aria-hidden>✦</div>
      <small>{role==='girl'?'女生':'男生'}席 · {round.plan.tie?'一处决胜':scenes[round.plan.scene].name}</small>
      <h2>{handoff?'请把设备交给'+names[peer]:waiting?'成绩已封存':recover?'这轮已中断':
        !asyncMode&&selfReady?'已准备，等对方加入':theirReady?'对方已准备好':'准备好了吗？'}</h2>
      <p>{handoff?'下一位独立找不同，双方交卷前不会显示答案。':
        waiting?'双方都交卷后揭晓本轮。可先返回大厅，稍后从对局记录继续。':
        recover?'防止提前看题，本轮将以空卷计入。':
        round.plan.tie?(legacy?'总分相同，找一处决胜。最多加赛三轮。':'胜局相同，找一处决胜。最多加赛三轮。'):modeInfo.detail}</p>
      {!waiting&&!handoff&&!recover&&<p className="df-caption">{limit/1000} 秒 · 误点停 1.5 秒 · 后台继续计时</p>}
      {!waiting&&!handoff&&!recover&&assets.isPhoto&&!sceneReady&&<div className="df-assetbox" data-testid="frame-asset-gate">
        <p role={assets.status==='error'?'alert':'status'} className={assets.status==='error'?'df-notice':'df-caption'}>
          {assets.status==='error'?`${assets.error}。还没开始计时。`:'正在检查两张图片，载入后即可准备。'}
        </p>
        {assets.status==='error'&&<button type="button" className="df-small" onClick={assets.retry}>原题重试</button>}
      </div>}
      {!online&&!couch&&<p className="df-notice">暂未连上搭档，恢复连接后同步。</p>}
      {handoff?<button className="df-primary" onClick={swap}>交给{names[peer]}继续</button>
        :waiting?null:recover?<button className="df-primary" disabled={busy} onClick={()=>finish({taps:[],end:0})}>确认补交</button>
        :!asyncMode&&selfReady&&!readyPair?<button className="df-small" onClick={interrupt} disabled={busy}>取消准备</button>
        :<button className="df-primary" disabled={busy||(!online&&!asyncMode)||!sceneReady} onClick={ready}>{asyncMode?'开始这一轮':'准备开赛'}</button>}
      {!asyncMode&&!waiting&&<p className="df-caption">请对方选择另一身份，在「差一帧」里进入同一场。双方准备后一起开局。</p>}
    </div>}
    </>}
  </div>
}
