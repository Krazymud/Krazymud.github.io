import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Icon } from './Art'
import { Piece } from './Tiles'
import { atStep, statistics, type Replay } from './replay'
import { breakdown, contributes, description } from './breakdown'
import { roundName, wind } from './game'
import { DealerReceipt } from './DealerDraw'
import { red, seats, tileName, titles, winds } from './rules'
import { values, type Pattern } from './patterns'
import { historyLimit, type useArchive } from './archive'
import { tables } from './honors'
import { MedalCase, TableReport, Trend } from './Reports'
import './review.css'
import './reports.css'

type Shelf = ReturnType<typeof useArchive>

export function HistoryPanel({shelf,open,current,review,back}:{
  shelf:Shelf;open:(record:Replay,pattern?:Pattern)=>void;current?:Replay
  review:{record:Replay;pattern?:Pattern}|null;back?:()=>void
}){
  if(review)return <Review key={review.record.id} record={review.record} initial={review.pattern} back={back}/>
  if(current){
    const rows=tables(shelf.records).find(group=>group.includes(current))
    if(rows)return <TableReport rows={rows} honors={shelf.honors} open={open}/>
  }
  return <RecordBook shelf={shelf} open={open}/>
}
const signed = (n:number) => n>0 ? '+'+n : String(n)
const position = (r:Replay,seat:number) => winds[wind(r,seat)]+'家'+(r.you===seat?'（你）':'')
const round = roundName
const label = (r:Replay) => r.result.winner===null ? '流局'
  : position(r,r.result.winner) + (r.result.method==='点炮'?'接炮胡':r.result.method)
const outcome = (r:Replay) => r.result.winner===null ? '流局'
  : r.you===r.result.winner ? (r.result.method==='点炮'?'接炮胡':r.result.method)
    : r.source===r.you ? (r.result.method==='抢杠胡'?'被抢杠':'点炮') : '未胡'

export function RecordBook({ shelf, open }: { shelf: Shelf; open:(record:Replay)=>void }) {
  const [mode, select]=useState('全部')
  const [confirm, ask]=useState(false)
  const [page,tab]=useState('牌谱')
  const shown=shelf.records.filter(r=>mode==='全部'||(mode==='练习')===r.practice)
  const stats=statistics(shown)
  return <section className="record-book">
    <div className="book-head">
    <div className="book-filter">
      {['全部','联机','练习'].map(f=><button key={f} aria-pressed={mode===f} onClick={()=>select(f)}>{f}</button>)}
    </div>
    <div className="book-filter">
      {['牌谱','整桌','成就'].map(f=><button key={f} aria-pressed={page===f} onClick={()=>tab(f)}>{f}</button>)}
    </div>
    </div>
    {page==='成就' ? <MedalCase honors={shelf.honors} mode={mode}/> : <>
    <div className="book-stats">
      {[['对局',stats.hands],['胡牌率',stats.hands?Math.round(stats.wins*100/stats.hands)+'%':'—'],
        ['胡牌',stats.wins],['自摸',stats.self],['点炮',stats.dealtIn],['流局',stats.draws],['净分',signed(stats.points)]]
        .map(([name,value])=><div key={name}><strong>{value}</strong><small>{name}</small></div>)}
    </div>
    <p className="book-help">{shelf.temporary?'浏览器未能保存牌谱，本次记录暂留在页面中。':'仅保留本机最近 '+historyLimit+' 局。牌谱只还原你的手牌、公开动作和结算时亮出的胡牌。'}</p>
    {!shown.length && <div className="empty-book">还没有{mode==='全部'?'':mode}牌谱，完成一局后会自动收录。</div>}
    {page==='整桌' ? tables(shown).map(rows=><TableReport key={rows[0].id} rows={rows} honors={shelf.honors} open={open}/>) : <>
    {shown.length>1 && <Trend rows={shown.slice().reverse()}/>}
    {shown.map(r=><button key={r.id} className="record-row" onClick={()=>open(r)}>
      <span className="book-wind">{winds[wind(r,r.you)]}</span>
      <span className="record-info"><b>{titles[r.mode]} · {round(r)}</b>
        <small>{r.practice?'练习':'联机'}　{new Date(r.started).toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false})}</small>
      </span>
      <span className="outcome">{outcome(r)}</span>
      <strong className={r.result.delta[r.you]>0?'positive':''}>{signed(r.result.delta[r.you])}</strong><Icon name="arrow"/>
    </button>)}
    </>}</>}
    {!!shelf.records.length && (confirm ? <div className="clear-records">
      <span>清空本机全部牌谱、统计和已解锁成就？</span>
      <button className="text-btn" onClick={()=>ask(false)}>取消</button>
      <button className="secondary" onClick={()=>{shelf.update('clear');ask(false)}}>确认清空</button>
    </div> : <button className="text-btn clear-link" onClick={()=>ask(true)}>清空本机记录</button>)}
  </section>
}

function Playback({ record:r }: {record: Replay}) {
  const [index, seek]=useState(0)
  const [playing, setPlaying]=useState(false)
  const [speed, setSpeed]=useState(1)
  const length=r.steps.length
  const f=useMemo(()=>atStep(r,index),[r,index])
  const lanes=useRef<HTMLDivElement>(null)
  useLayoutEffect(()=>{
    lanes.current?.querySelectorAll('.replay-river').forEach(el=>{el.scrollLeft=el.scrollWidth})
  },[index])
  useEffect(()=>{
    if (!playing) return
    if (index>=length) {setPlaying(false);return}
    const timer=setTimeout(()=>seek(index+1),950/speed)
    return ()=>clearTimeout(timer)
  },[index,playing,speed,length])
  function go(i: number) {
    setPlaying(false)
    seek(Math.max(0,Math.min(length,i)))
  }
  const step=f.step
  const info=!step?'起手配牌':index===length?label(r):position(r,step.seat)+' '+step.kind+
    (step.tile>=0?' '+tileName(step.tile):step.kind==='摸'?'牌':'')
  return <div className="playback">
    <div className="trace-info"><b>{info}</b><small>余 {f.remaining} 张</small><span>{index} / {length}</span></div>
    <div className="lanes" ref={lanes}>
      {seats.map(w=>{
        const i=(w+r.dealer)%4
        const current=step?.seat===i
        return <div key={w} className={'replay-lane'+(current?' current':'')}>
          <b>{winds[w]}{i===r.you && <span>你</span>}</b>
          <div className="replay-river">
            {f.melds[i].map((m,j)=><div key={j} className="replay-set" title={m.kind}>
              {m.tiles.map((v,k)=><Piece key={k} f={v}/>)}
            </div>)}
            {f.rivers[i].map((v,j)=><Piece key={'r'+j} f={v} matched={current && step?.kind==='打' && j===f.rivers[i].length-1}/>)}
          </div>
          <small>{f.rivers[i].length} 弃</small>
        </div>
      })}
    </div>
    <div className="replay-hand" aria-label="当时的手牌">
      {f.hand.map((v,i)=><Piece key={i} f={v} matched={i===f.hand.length-1 && step?.seat===r.you && (step.kind==='摸'||step.kind==='胡')}/>)}
    </div>
    <div className="scrub">
      <input type="range" min={0} max={length} value={index} aria-label="回放进度" onChange={e=>go(Number(e.target.value))}/>
      <div className="review-buttons">
        <button disabled={!index} onClick={()=>go(0)}>起手</button>
        <button disabled={!index} onClick={()=>go(index-1)}>上一步</button>
        <button className="primary" onClick={()=>{if (index===length) seek(0);setPlaying(!playing)}}>{playing?'暂停':index===length?'重播':'播放'}</button>
        <button disabled={index===length} onClick={()=>go(index+1)}>下一步</button>
        <button disabled={index===length} onClick={()=>go(length)}>终局</button>
        <button aria-label="切换倍速" onClick={()=>setSpeed(speed===4?1:speed*2)}>{speed}×</button>
      </div>
    </div>
  </div>
}

function Analysis({ record:r, start }: {record:Replay;start?:Pattern}) {
  const {win,winner,method,delta}=r.result
  const [selected, choose]=useState(start ?? win?.parts[0]?.name)
  const [asTiles, show]=useState(true)
  const groups=useMemo(()=>breakdown(r),[r])
  const item=win?.parts.find(p=>p.name===selected)
  return <section className="analysis">
    <div className="review-heading">
      <strong>{label(r)}</strong>
      {win && <span>{win.points} 分 × {method==='自摸'?3:1} = {delta[winner!]} 分</span>}
    </div>
    {win && selected && item ? <>
      <div className="review-hands">
        {groups.map((group,i)=><div className="hand-group" key={i}>
          <div>{group.tiles.map((t,j)=>
            <span key={j} className={'review-tile'+(t.winning?' finishing':'')+(contributes(selected,group,t)?' relevant':'')}>
              <Piece f={asTiles?t.face:t.original}/>
              {t.original===red && r.mode==='red' && <small>中</small>}
            </span>)}</div>
          <small>{group.kind}</small>
        </div>)}
      </div>
      {win.wild.length>0 && <button className="wild-tiles" onClick={()=>show(!asTiles)}>
        红中作 {win.wild.map(tileName).join('、')}　{asTiles?'看原牌':'看替牌'}
      </button>}
      <div className="score-parts">{win.parts.map(p=><button key={p.name} aria-pressed={p.name===selected} onClick={()=>choose(p.name)}>
        {p.name} +{p.value}
      </button>)}</div>
      <p className="pattern-note">{description[selected]} {item.value!==values[selected] && '本局特殊叠加，按 '+item.value+' 分计算。'}</p>
    </> : <p className="pattern-note">牌墙已经摸完，无人胡牌，四家本局均不计分。</p>}
    <div className="delta-row">{seats.map(i=><span key={i}>{position(r,i)}<b>{signed(delta[i])}</b></span>)}</div>
  </section>
}

export function Review({record, initial, back}: {record:Replay; initial?:Pattern;back?:()=>void}) {
  const [panel,select]=useState(initial?'番型拆解':'牌谱回放')
  return <section className="review">
    <div className="review-nav">
      {back&&<button className="text-btn" onClick={back}>‹ 战绩</button>}
      <small>{titles[record.mode]} · {round(record)}</small>
      <div className="book-filter">
        {['牌谱回放','番型拆解'].map(tab=><button key={tab} aria-pressed={panel===tab} onClick={()=>select(tab)}>{tab}</button>)}
      </div>
    </div>
    {panel==='牌谱回放'?<Playback record={record}/>:<Analysis record={record} start={initial}/>}
    {panel==='牌谱回放' && record.series?.firstDraw && <DealerReceipt result={record.series.firstDraw}/>}
  </section>
}
