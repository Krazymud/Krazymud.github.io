import { Component, useEffect, useMemo, useRef, useState } from 'react'
import type { FrameEvent, FrameMove } from '../../vault/frameLog'
import { PlayRound } from './Board'
import { clearRoundCheckpoints, pruneCheckpoints } from './checkpoint'
import { AssetGate, MatchRoom } from './MatchRoom'
import { useSceneAssets } from './photoAssets'
import { action, listGames, modes, names, nextRound, other, planFor, progress, type Mode, type Phase, type Role, type Run } from './rules'
import { styles, scenes } from './scenes'
import { Postcard } from './Postcard'
import { Replay } from './Replay'
import './frame.css'

interface Props {
  log:FrameEvent[]
  role:Role
  setRole:(role:Role)=>void
  commit:(role:Role,move:FrameMove)=>Promise<{ok:boolean}>
  canWrite:boolean
  synced:boolean
  couch?:boolean
  poll?:()=>Promise<void>
  retry?:()=>void
  home:()=>void
  lock?:()=>void
}
export function freshId() {
  if(typeof crypto.randomUUID==='function') return crypto.randomUUID()
  const hex=Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('')
  return [hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join('-')
}
function useNotes() {
  const [sound,enable]=useState(false)
  const context=useRef<AudioContext|null>(null)
  useEffect(()=>()=>{void context.current?.close()},[])
  function beep(note:number, force=false){
    if((!sound&&!force)||typeof AudioContext==='undefined')return
    try {
      const c=context.current??=new AudioContext()
      if(c.state==='suspended') void c.resume().catch(()=>{})
      const tone=c.createOscillator(), gain=c.createGain()
      tone.frequency.value=note
      gain.gain.setValueAtTime(.06,c.currentTime)
      gain.gain.exponentialRampToValueAtTime(.0001,c.currentTime+.22)
      tone.connect(gain).connect(c.destination);tone.start();tone.stop(c.currentTime+.22)
    } catch { /* optional feedback */ }
  }
  return {sound,beep,toggle:()=>{if(!sound)beep(660,true);enable(!sound)}}
}
const dial=['◎','◷','✦','◌']
const teasers=[32,37,35,36]
function practicePlan(mode:Mode,scene:number):Phase {
  return {round:0,attempt:0,ready:{},started:{},runs:{},scoring:'race',plan:planFor(freshId(),mode==='motion'?'motion':'blind',0,0,scene)}
}

function SoloRound({phase,role,finish,beep,back}:{
  phase:Phase; role:Role; finish:(run:Run)=>void; beep:(hz:number)=>void; back:()=>void
}){
  const assets=useSceneAssets(phase.plan.scene)
  if(assets.status!=='ready'){
    return <div className="df-room">
      <AssetGate assets={assets} sceneName={'单人练习 · '+scenes[phase.plan.scene].name}
        title="准备练习" note="图片就绪后才开始计时。" onBack={back}/>
    </div>
  }
  return <PlayRound plan={phase.plan} role={role} finish={finish} beep={beep} subtitle="单人练习 · 找七处不同"/>
}

class GameBoundary extends Component<Props> {
  state={failed:false}
  static getDerivedStateFromError(){return {failed:true}}
  render(){
    return this.state.failed?<div className="df-center" role="alert"><p>画面加载异常，未提交的点击可能丢失。</p>
      <button className="df-primary" onClick={()=>this.setState({failed:false})}>返回对局大厅</button>
      <button onClick={this.props.home}>返回拾光</button></div>:<Game {...this.props}/>
  }
}
export { GameBoundary as FrameGame }

function Game({log,role,setRole,commit,canWrite,synced,couch=false,poll,retry,home,lock}:Props) {
  const [mode,setMode]=useState<Mode>('blind')
  const [selected,select]=useState('')
  const [solo,practice]=useState<Phase|null>(null)
  const [filter,setFilter]=useState(0)
  const [stage,setStage]=useState(32)
  const [help,guide]=useState(false)
  const [chooseRole,choose]=useState(false)
  const [sending,save]=useState(false)
  const [error,report]=useState('')
  const [leaving,leave]=useState(false)
  const sendingNow=useRef(false)
  const notes=useNotes()
  const matches=useMemo(()=>listGames(log),[log])
  useEffect(()=>{pruneCheckpoints(matches)},[matches])
  const match=matches.find(g=>g.id===selected)
  const games=matches.filter(m=>!m.events.some(e=>e.type==='leave')||progress(m).done)
  const records=games.map(progress).filter(result=>result.done)
  const wins=records.filter(r=>r.total.girl>r.total.boy).length
  const ties=records.filter(r=>r.total.girl===r.total.boy).length
  const busy=!canWrite||sending
  const room=!!match&&!progress(match).done&&!progress(match).closed
  const pull=useRef(poll)
  pull.current=poll
  useEffect(()=>{
    if(couch||solo||!pull.current||match&&!room)return
    let live=true
    const tick=()=>{if(live&&!document.hidden&&navigator.onLine)void pull.current?.().catch(()=>{})}
    tick()
    const timer=window.setInterval(tick,room?1800:5000)
    return ()=>{live=false;window.clearInterval(timer)}
  },[room,selected,couch,!!solo])
  const scroll=useRef<HTMLDivElement>(null)
  useEffect(()=>{
    if(scroll.current)scroll.current.scrollTop=0
    leave(false)
  },[selected,role,!!solo,!!solo?.runs[role],match?.events.length])

  async function send(move:FrameMove) {
    if(sendingNow.current)return false
    sendingNow.current=true
    save(true);report('')
    try {
      const result=await commit(role,move)
      if(!result.ok)throw Error()
      return true
    }catch{
      report('这一步没有记下，请检查连接或重新解锁。')
      return false
    }finally{sendingNow.current=false;save(false)}
  }
  async function create(next:Mode){
    // Version marker 9 selects the expanded deck without changing the encrypted log schema.
    const raw=freshId()
    const id=raw.slice(0,14)+'9'+raw.slice(15)
    if(await send({game:id,type:'invite',round:0,data:next}))select(id)
  }
  function back(){practice(null);select('');leave(false);report('')}
  async function exitRoom(){
    if(match&&room){
      const p=nextRound(match,role)
      if(!p.runs[role]){
        const peer=other(role)
        const live=!couch&&match.mode!=='ghost'
        if(live && p.ready[role]!=null && p.ready[peer]==null && !p.runs[peer]){
          if(!await send(action(match,p,'abort')))return
          clearRoundCheckpoints(match.id,role,p.round)
        }
      }
    }
    back()
  }
  function startSolo(){notes.beep(450);practice(practicePlan(mode,stage))}
  function finishSolo(run:Run){practice(prev=>prev?{...prev,runs:{[role]:run}}:null)}
  const active=!!solo&&!solo.runs[role]||!!match&&room
  return <div className="df-game" data-testid="frame-game" ref={scroll}>
    <div className="df-bar">
      <button className="df-topbtn" aria-label={match||solo?'返回对局大厅':'返回拾光'} onClick={()=>{
        if(active)leave(true)
        else if(match||solo)back()
        else home()
      }}>←</button>
      <strong>差一帧</strong>
      <small className="df-wordmark">FRAME / 02</small>
      <div className="df-spacer"/>
      {couch?<small>本机试玩</small>:<button type="button" className="df-link" disabled={sending} onClick={retry}>
        {sending?'记录中':synced?'已同步':'重试同步'}</button>}
      {!active&&<button className="df-topbtn" aria-label="玩法说明" onClick={()=>guide(true)}>?</button>}
      <button className="df-topbtn" aria-label={notes.sound?'关闭音效':'开启音效'} onClick={notes.toggle} aria-pressed={notes.sound}>♫</button>
      {lock&&<button aria-label="锁上" className="df-link" onClick={lock}>锁上</button>}
    </div>
    {error && <p className="df-error" role="alert">{error}</p>}
    {solo ? (solo.runs[role]?<div className="df-results">
        <div className="df-row df-roomnav"><button className="df-link" onClick={back}>← 对局大厅</button>
          <span>练习 · 用时 {(solo.runs[role]!.end/1000).toFixed(1)} 秒</span>
          <button className="df-primary" onClick={startSolo}>换题</button></div>
        <Replay p={solo} practice={role}/>
      </div>:<SoloRound phase={solo} role={role} finish={finishSolo} beep={notes.beep} back={back}/>)
      : match?<MatchRoom key={match.id+role} role={role} swap={()=>setRole(other(role))} match={match} busy={busy}
        send={send} online={synced} couch={couch} back={back} beep={notes.beep} rematch={()=>void create(match.mode)}/>
      : <div className="df-lobby">
        <section className="df-poster">
          <div className="df-print"><Postcard index={teasers[Object.keys(modes).indexOf(mode)]}/>
            <span className="df-lens" aria-hidden="true"/></div>
          <div className="df-intro"><small>双人找不同　·　{couch?'同机轮流':'两台设备'}</small>
            <h1>差一帧<span>。</span></h1>
            <p>七处破绽，谁先看见？</p>
          </div>
        </section>
        <div className="df-columns">
          <section>
            <div className="df-row df-heading"><h2>挑一种玩法</h2>
              <button className="df-small" aria-label="选择对局身份" onClick={()=>choose(true)}>{role==='girl'?'女生':'男生'}席 ⇄</button></div>
            <div className="df-modes">{(Object.keys(modes) as Mode[]).map((k,i)=>
              <button key={k} aria-label={modes[k].title} aria-pressed={mode===k} onClick={()=>{setMode(k);notes.beep(470+i*70)}}>
                <i aria-hidden>{dial[i]}</i><b>{modes[k].title}</b><small>{modes[k].line}</small>
              </button>)}</div>
            <p className="df-detail">{modes[mode].detail}</p>
            <div className="df-start">
              <button type="button" className="df-primary df-launch" disabled={busy} onClick={()=>void create(mode)}>
                {couch?'同机双人':mode==='ghost'?'创建幽灵挑战':'发起双人赛'}<span aria-hidden>　→</span></button>
              <button className="df-small" onClick={startSolo}>先练一局</button>
            </div>
            {couch&&<p className="df-caption">两位玩家轮流接手同一设备，网站版支持两端对战。</p>}
          </section>
          <section>
            <div className="df-row df-heading"><h2>对局记录</h2><small>最近 12 场</small></div>
            {records.length>0&&<div className="df-rivalry"><b>她赢 {wins} 场</b><span>平局 {ties}</span><b>他赢 {records.length-wins-ties} 场</b></div>}
            <div className="df-games">
              {!games.length&&<div className="df-empty"><span>⌁</span><p>{couch?'把设备交给对方，轮流找不同。':'发起一场，搭档从另一台设备选另一身份，在这里加入。'}</p></div>}
              {games.map(g=>{
                const {done,total}=progress(g)
                const p=nextRound(g,role)
                const wait=p.runs[role]&&!done
                return <button key={g.id} className="df-row df-record" onClick={()=>select(g.id)}>
                  <span><b>{modes[g.mode].title}</b>
                  <small>{names[g.host]}发起 · {new Date(g.at).toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false})}</small></span>
                  <strong>{done?'她 '+total.girl+' ∶ '+total.boy+' 他':wait?'等待搭档':g.host!==role&&!g.events.some(e=>e.role===role)?'接受挑战':'继续对局'} ›</strong>
                </button>
              })}
            </div>
          </section>
        </div>
        <section>
          <div className="df-row df-heading"><h2>单人练习</h2>
            <button className="df-small" onClick={startSolo}>练习{mode==='motion'?'动态':'静态'}题 →</button></div>
          <div className="df-filters">{['全部',...styles.slice(9),...styles.slice(0,9)].map(label=>{
            const n=styles.indexOf(label)+1
            const matches=scenes.filter(scene=>!n||scene.style.id===n-1)
            return <button className="df-small" key={label} aria-pressed={filter===n} onClick={()=>{
              setFilter(n)
              if(!matches.includes(scenes[stage]))setStage(scenes.indexOf(matches[0]))
            }}>{label} ({matches.length})</button>
          })}</div>
          <div className="df-scenes">{[...scenes.map((scene,i)=>({scene,i})).slice(32),...scenes.map((scene,i)=>({scene,i})).slice(26,32),...scenes.map((scene,i)=>({scene,i})).slice(0,26)].map(({scene,i})=>(!filter||scene.style.id===filter-1)&&<button key={i} onClick={()=>setStage(i)} aria-pressed={stage===i}>
            <Postcard index={i}/><span>{scene.name}</span></button>)}</div>
        </section>
      </div>}
    {(help||chooseRole||leaving)&&<div className="df-scrim">
      <section className="df-slip" role="dialog" aria-label={help?'玩法说明':chooseRole?'选择身份':'暂时离开'}>
        {help?<><h2>怎么玩</h2><p>三轮比赛，每轮 60 秒。从两幅画里找出七处不同，点任意一张都算。放大后可以同步拖动两幅图。也可以用方向键移动光标，按回车确认。</p>
          <p>先找齐七处赢一局。都没找齐时比数量，数量相同看最后命中时间。用时相差不超过 0.2 秒算平局，双方都没找到也算平局。误点锁住 1.5 秒。三轮胜局多者赢，平手则每轮加赛一处，最多三轮。</p>
          <p>{couch?'轮流玩时，请轮到自己再看屏幕。':'同场双人赛需要双方准备，看到双方就绪后各自倒数 3 秒。切到后台继续计时，到时自动交卷。'}</p>
          <button className="df-primary" onClick={()=>guide(false)}>知道了</button></>:
          chooseRole?<><h2>这台设备由谁来玩？</h2><p>{couch?'随时可以在大厅切换席位。':'请与搭档选择不同身份。切换后也会改变拾光里的当前身份。'}</p>
            <div className="df-actions">{(['girl','boy'] as Role[]).map(r=><button key={r} className="df-small"
              onClick={()=>{setRole(r);choose(false)}}>我是{r==='girl'?'女生':'男生'}</button>)}</div></>:
          <><h2>先回大厅？</h2><p>{solo?'离开后将结束本次练习。':'开赛后计时不会暂停。在这台设备上重进可继续作答，超时后按已有进度交卷。'}</p>
            <div className="df-actions"><button className="df-small" onClick={()=>leave(false)}>继续比赛</button>
              <button className="df-primary" disabled={sending} onClick={()=>void exitRoom()}>返回大厅</button></div></>}
      </section>
    </div>}
  </div>
}
