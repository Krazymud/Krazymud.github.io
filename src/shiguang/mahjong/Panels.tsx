import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { Icon } from './Art'
import { HandView } from './Board'
import { canDecideTie, matchWinner, pointsLeader, publicWaits, record, replay, totals, type Match, type RecordHand, type Round, type Step } from './engine'
import { face, nameOf, other, tileName, type Pair, type Seat } from './rules'
import { summarize, type Summary } from './room'
import { Piece, Sample } from './Tiles'
import { ScoreLedger } from './Scoring'
import { deriveSettlementDrama } from './tableDrama'
import { SettlementPortrait } from './DramaStage'
import type { DramaMode } from './tableStyle'

type CssVars=CSSProperties&Record<string,string|number>

const seats=[0,1] as const
type Names=Pair<string>
export function Popup({title,children,close}:{title:string;children:ReactNode;close:()=>void}){
  const dialog=useRef<HTMLDialogElement>(null)
  useEffect(()=>{
    const el=dialog.current!
    el.showModal()
    return ()=>el.close()
  },[])
  return <dialog ref={dialog} className="mj-dialog" aria-label={title} onCancel={close}
    onClick={e=>{if(e.target===dialog.current)close()}}>
    <div className="mj-sheet">
      <header><h2>{title}</h2><button className="mj-ico" onClick={close} aria-label="关闭"><Icon name="close"/></button></header>
      <div className="mj-sheet-body">{children}</div>
    </div>
  </dialog>
}

export function Rivers({r,names,seat}:{r:Round;names:Names;seat?:Seat}){
  return <>
    {seat!==undefined&&r.phase!=='swap'&&r.swaps[seat]?.length===3&&
      <div className="mj-exchanges">{[seat,other(seat)].map(s=><section key={s}>
        <h3>{s===seat?'我换出的牌':'我收到的牌'}</h3>
        <Sample faces={r.swaps[s]!.map(face)}/>
      </section>)}</div>}
    {seats.map(s=><section key={s} className="mj-pool">
    <h3>{names[s]} · {r.players[s].river.length} 张</h3>
    {!r.players[s].river.length?<p>还没有出牌</p>:<div>{r.players[s].river.map(({tile,taken})=>
      <span key={tile} title={tileName(tile)} aria-label={tileName(tile)+(taken?'已取走':'')} className={taken?'taken':''}>
        <Piece small f={face(tile)}/></span>)}</div>}
    </section>)}
    <p>按出牌顺序排列，淡色表示已被碰、杠或胡走。</p></>
}

function stepName(step:Step|undefined,names:Names){
  if(!step)return '起手配牌'
  const m=step.move
  const act=m.type==='swap'?m.tiles.length?'选换 '+m.tiles.map(tileName).join('、'):'保留原手':
    m.type==='discard'?'打 '+tileName(m.tile):m.type==='kong'?'杠 '+nameOf(m.face):
    ({pong:'碰',pass:'过',hu:'胡',chase:'用签追胡',settle:'收桌',next:'下一局',decider:'加赛决胜'})[m.type]
  return names[step.seat]+' · '+act
}

function Review({hand,names}:{hand:RecordHand;names:Names}){
  const frames=useMemo(()=>replay(hand),[hand])
  const last=frames.length-1
  const [at,go]=useState(last)
  const [auto,run]=useState(false)
  useEffect(()=>{
    if(!auto)return
    if(at===last){run(false);return}
    const timer=window.setTimeout(()=>go(at+1),950)
    return ()=>window.clearTimeout(timer)
  },[at,last,auto])
  const show=(n:number)=>{go(n);run(false)}
  const r=frames[at]
  return <div className="mj-review">
    <div className="mj-row-between"><span>{stepName(hand.steps[at-1],names)}</span><b>{at} / {last}</b></div>
    {seats.map(i=><div key={i}>
      <h3>{names[i]}　{r.points[i]} 分</h3>
      <HandView round={r} side={i}/>
    </div>)}
    <input aria-label="复盘进度" type="range" value={at} min={0} max={last} onChange={e=>show(Number(e.target.value))}/>
    <div className="mj-line-buttons">
      <button className="mj-btn" disabled={!at} onClick={()=>show(at-1)}>上一步</button>
      <button className="mj-btn gold" onClick={()=>{if(at===last)go(0);run(!auto)}}>{auto?'暂停':'自动回放'}</button>
      <button className="mj-btn" disabled={at===last} onClick={()=>show(at+1)}>下一步</button>
    </div>
    <ScoreLedger round={r} names={names}/>
    <Rivers r={r} names={names}/>
  </div>
}
export function Records({hands,names}:{hands:RecordHand[];names:Names}){
  const [index,pick]=useState(hands.length-1)
  return <><div className="mj-tabs">{hands.map((h,i)=>
    <button key={i} aria-pressed={i===index} onClick={()=>pick(i)}>{h.suddenDeath?'决胜局':'第'+(i+1)+'局'}</button>)}</div>
    <Review key={index} hand={hands[index]} names={names}/></>
}

export function History({items,names}:{items:Summary[];names:Names}){
  if(!items.length)return <p>打完四局后，这里会保留最近 12 场双人对战战报。</p>
  const leader=(row:Summary)=>row.winner===undefined?pointsLeader(row.points):row.winner
  const wins=seats.map(s=>items.filter(x=>leader(x)===s).length)
  return <div className="mj-history">
    <h3>近 {items.length} 场 · {names[0]} {wins[0]} 胜，{names[1]} {wins[1]} 胜</h3>
    {items.map((s,i)=><div key={s.id}>
      <div className="mj-row-between"><strong>{i===0?'最近一场':'第 '+(items.length-i)+' 场'}</strong>
        <b>{s.points[0]} ∶ {s.points[1]}</b></div>
      {s.winner!=null&&s.winner!==pointsLeader(s.points)&&<p>决胜局 · {names[s.winner]}先胡获胜</p>}
      {seats.map(p=><p key={p}>{names[p]}　自摸 {s.self[p]}　点炮 {s.guns[p]}　大牌 {s.big[p]}　最高 {s.best[p]} 分</p>)}
    </div>)}
    <p>点炮含被抢杠，大牌按一次胡牌至少 4 分计。</p>
  </div>
}

export function Settlement({game,names,seat,ready,home,review,busy,rematch,decider,scale=1,dramaMode='full',newPatterns,capturedMomentId,onSaveMoment,onOpenCollection}:{
  game:Match;names:Names;seat:Seat;ready:()=>void;home:()=>void;review:()=>void;busy:boolean;rematch:()=>void;decider?:()=>void;scale?:number;dramaMode?:DramaMode;
  newPatterns?:string[];capturedMomentId?:string|null;onSaveMoment?:()=>void;onOpenCollection?:(tab:'moments'|'patterns',cardId?:string|null)=>void
}){
  const r=game.round, done=r.phase==='done'
  const points=totals(game)
  const tieBreak=canDecideTie(game)
  const winner=matchWinner(game)
  const who=winner===null?'平分秋色':names[winner]+'获胜'
  const stats=summarize(game)
  const log=[...game.past,record(game)]
  const epilogue=useMemo(()=>deriveSettlementDrama(game,seat,names,dramaMode),[game,seat,names,dramaMode])
  // The guard may change waits. Pair the first winning tile with the hand
  // that scored it, not a later hand from the chase.
  const first=useMemo(()=>r.chaseTurns===null?null:replay(record(game)).find(row=>row.phase==='chase'),[game,r.chaseTurns])
  const wait=r.ready[seat]
  const lastWin=r.wins.at(-1)??null
  const hasWin=lastWin!==null
  const settleKey=`${game.id}:${log.length}:${game.revision}`
  const [skippedKey,setSkippedKey]=useState<string|null>(null)
  const [animating,setAnimating]=useState(scale>0)
  const effectiveScale=skippedKey===settleKey?0:scale
  const animate=effectiveScale>0
  const drawWaits=useMemo(()=>hasWin?null:seats.map(i=>publicWaits(r,i)),[hasWin,r])
  useEffect(()=>{
    if(effectiveScale<=0){
      setAnimating(false)
      return
    }
    setAnimating(true)
    const duration=Math.round((hasWin?1280:920)*effectiveScale)
    const id=window.setTimeout(()=>setAnimating(false),duration)
    return ()=>window.clearTimeout(id)
  },[settleKey,effectiveScale,hasWin])
  const skipAnimation=()=>{
    setSkippedKey(settleKey)
    setAnimating(false)
  }
  const winSeats=new Set(r.wins.map(w=>w.seat))
  return <section className={'mj-end'+(animate?' mj-end-animated':' mj-end-static')+(r.suddenDeath?' is-decider':'')} data-testid="mj-end"
    data-settle-kind={hasWin?'win':'draw'}
    data-sudden-death={r.suddenDeath?'true':undefined}
    style={{'--motion-scale':effectiveScale} as CssVars}>
    <div className="mj-settle">
      <div className="mj-settle-body" role="region" tabIndex={0} aria-label="本局得分明细">
        <div className="mj-settle-top">
          <div className="mj-kicker">{r.suddenDeath?'平 分 决 胜 局':done?'四 局 终 场':'第 '+log.length+' 局 · '+r.finish}</div>
          {animating&&<button type="button" className="mj-skip-settle" onClick={skipAnimation}>跳过动画</button>}
        </div>
        <h2>{done?who:lastWin?.patterns[0]??'流局'}</h2>
        {epilogue&&<SettlementPortrait actor={epilogue.actor} pose={epilogue.pose} speaker={epilogue.speaker} line={epilogue.line}/>}
        {hasWin?<div className="mj-pattern-ribbon" data-testid="mj-patterns" aria-label="本局胡牌牌型">
          {r.suddenDeath&&<span className="mj-pattern-chip decider" style={{'--step-i':0} as CssVars}>一锤定音</span>}
          <span className="mj-pattern-chip accent" style={{'--step-i':r.suddenDeath?1:0} as CssVars}>{names[lastWin.seat]} · {lastWin.source}</span>
          {lastWin.patterns.map((name,i)=><span key={name} className="mj-pattern-chip" style={{'--step-i':i+(r.suddenDeath?2:1)} as CssVars}>{name}</span>)}
          <span className="mj-pattern-chip gold" style={{'--step-i':lastWin.patterns.length+(r.suddenDeath?2:1)} as CssVars}>+{lastWin.points} 分</span>
        </div>:<div className="mj-pattern-ribbon draw" data-testid="mj-draw-reveal">
          <span className="mj-pattern-chip" style={{'--step-i':0} as CssVars}>{r.suddenDeath?'决胜亮牌':'流局亮牌'}</span>
          <span className="mj-pattern-chip quiet" style={{'--step-i':1} as CssVars}>{r.payments.length?'杠分照常计入':'双方 0 分'}</span>
        </div>}
        {hasWin&&(capturedMomentId||onSaveMoment||(newPatterns&&newPatterns.length>0))&&<div className="mj-settle-unlock" data-testid="mj-settle-unlock">
          <div className="mj-settle-unlock-copy">
            {capturedMomentId&&<strong>✦ 已定格名场面 CG</strong>}
            {newPatterns&&newPatterns.length>0&&<span>新点亮番型：{newPatterns.join('、')}</span>}
            {!capturedMomentId&&!(newPatterns&&newPatterns.length>0)&&<span>将这一局胡牌定格到名场面 CG 相册</span>}
          </div>
          <div className="mj-settle-unlock-actions">
            {capturedMomentId&&onOpenCollection?<button type="button" className="is-saved" onClick={()=>onOpenCollection('moments',capturedMomentId)}>查看 CG</button>:
              onSaveMoment?<button type="button" onClick={onSaveMoment}>☆ 收藏此局名场面</button>:null}
            {newPatterns&&newPatterns.length>0&&onOpenCollection&&<button type="button" onClick={()=>onOpenCollection('patterns')}>番型图鉴</button>}
          </div>
        </div>}
        {tieBreak&&decider&&<p className="mj-tie-note" data-testid="mj-tie-note">
          {wait?'已发起决胜加赛，等待对方确认。':r.ready[other(seat)]?`${names[other(seat)]}邀你加赛决胜局（重发牌、不追胡，先胡者胜）`:'四局总分相同，可选择加赛一局决胜局（重发牌、不追胡，先胡者胜）。'}
        </p>}
        {r.suddenDeath&&lastWin&&<p className="mj-tie-note">决胜局由先胡者获胜，杠分保留在总分中。</p>}
        <div className="mj-scores">{seats.map(i=><div key={i} className={(i===winner?'leader ':'')+(animate&&r.points[i]>0?'mj-score-bump':'')}>
          <span>{names[i]} · 总分</span><strong>{points[i]}</strong><small>本局 +{r.points[i]}</small></div>)}</div>
        {r.payments.length?<ScoreLedger round={r} names={names} animate={animate}/>:<p>没人胡，也没人开杠，这一局双方都得 0 分。</p>}
        {seats.map(i=>{
          const handRound=first&&r.wins[0].seat===i&&r.wins[1]?.seat!==i?first:r
          const reveal=animate?(winSeats.has(i)?'win':'draw'):'static'
          const waitList=drawWaits?.[i]??[]
          return <section key={i} className={'mj-hand-readout'+(winSeats.has(i)?' is-winner':'')}>
            <div className="mj-hand-owner">
              <strong>{names[i]}</strong>
              {!hasWin&&<small className="mj-draw-tag">{waitList.length?'听 '+waitList.slice(0,3).map(w=>nameOf(w.face)).join('、')+(waitList.length>3?'…':''):'未听牌'}</small>}
            </div>
            <HandView round={handRound} side={i} reveal={reveal} scale={effectiveScale}/>
          </section>
        })}
        {done&&<><h3>{log.length>4?'五局战报（含决胜局）':'四局战报'}</h3><div className={'mj-rounds'+(log.length>4?' five':'')}>
          {log.map((row,i)=><span key={i}>{row.suddenDeath?'决胜局':'第'+(i+1)+'局'}<b>{row.points[0]} ∶ {row.points[1]}</b></span>)}</div>
          <p>自摸 {stats.self.join(' ∶ ')}　点炮 {stats.guns.join(' ∶ ')}　大牌 {stats.big.join(' ∶ ')}</p></>}
      </div>
      <div className="mj-line-buttons">
        <button className="mj-btn quiet" onClick={home}>回大厅</button>
        <button className="mj-btn jade" onClick={review}>双视角复盘</button>
        {tieBreak&&decider&&<button className="mj-btn red" disabled={busy||wait} onClick={decider}>
          {wait?'等对方确认':r.ready[other(seat)]?'接受决胜加赛':'加赛决胜局'}</button>}
        {done?<button className={'mj-btn '+(tieBreak&&decider?'quiet':'gold')} disabled={busy} onClick={rematch}>再来一场</button>:
          <button className="mj-btn gold" disabled={busy||wait} onClick={ready}>{wait?'等对方准备':'准备下一局'}</button>}
      </div>
    </div>
  </section>
}
