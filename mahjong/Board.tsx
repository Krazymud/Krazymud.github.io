import { useContext, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import type { Finish } from './Appearance'
import callInk from './art/brush-calls.webp'
import { prepareSpirit, warmAutomatic } from './spiritArt'
import { LiveWall, supplements } from './LiveWall'
import { revealMs } from './actionScore'
import type { Release } from './salon/moves'
import { useIntro } from './salon/useIntro'
import { StudioCanvas } from './salon/StudioCanvas'
import { is3D,type Studio } from './salon/preferences'
import type { Style3D } from './salon/stage'
import { useFlights } from './flights'
import { arrange, useHandGesture } from './handGesture'
import { Opening, Victory, spiritFor } from './Ceremony'
import { Avatar, Icon } from './Art'
import { CastEnabled, reaction } from './cast'
import { Piece } from './Tiles'
import { lastHand, nextDealer, roundName, wind, type Move } from './game'
import type { RoomView } from './protocol'
import { red, seats, tileName, winds, type Meld } from './rules'
import { discard, visibleTiles } from './strategy'
import { publicCounts, waitingShape } from './assistance'
import { useWaits } from './useWaits'
import { WaitStrip } from './WaitStrip'
import { useCues, type Flash } from './useCues'
import type { TableSound } from './tableSound'
import type { Options } from './useTableOptions'
import type { Pattern } from './patterns'
import './board.css'

type GameView = NonNullable<RoomView['table']>
interface Props {
  finish: Finish
  present:(id:string)=>void
  studio:Studio
  style3d:Style3D
  room: RoomView
  busy: boolean
  act: (move: Move) => void
  next: () => void
  ready: () => void
  resume: () => void
  report?: () => void
  leave: () => void
  takeBack: () => void
  options: Options
  sound: TableSound
  review?: (pattern?: Pattern) => void
  interact?: (seat:number) => void
}
const signed = (value: number) => (value > 0 ? '+' : '') + value

function Profile({ room, seat, interact, flash }: { room: RoomView; seat: number; interact?: (seat:number)=>void; flash:Flash|null }) {
  const t = room.table!
  const member = room.members[seat]
  const position = wind(t, seat)
  const portrait=<Avatar seat={member.avatar ?? seat} mood={reaction(t,seat,flash)}/>
  const managed = member.auto || member.status === 'away'
  return <div data-player={seat} className={'profile' + (!t.result && t.turn === seat ? ' active' : '')}>
    <div className="portrait">
      {interact && member.status==='online' ? <button className="friend-portrait" aria-label={'与'+member.name+'互动'} onClick={()=>interact(seat)}>
        {portrait}
      </button> : portrait}
      <b className={position ? '' : 'dealer'}>{winds[position]}</b>
      {managed && <span className="auto-badge" aria-label="电脑托管中">托</span>}
    </div>
    <div className="profile-text">
      <strong>{seat === room.you ? '你' : member.name}</strong>
      <small><span className="role">{member.status === 'bot' ? '电脑 · ' : managed ? '托管 · ' : ''}</span>{signed(t.points[seat])} 分</small>
    </div>
  </div>
}

function Sets({ melds, mark }: { melds: Meld[]; mark?: number }) {
  return <>{melds.map((m, i) => <div className="set" key={i} data-meld={i} title={m.kind}>
    {m.tiles.map((f, j) => <Piece key={j} f={f} matched={f === mark && f >= 0}/>)}
  </div>)}</>
}

function Center({ t, you,seconds }: { t: GameView; you: number;seconds:number|null }) {
  const side=(t.turn-you+4)%4
  const angle=seconds===null?360:Math.min(360,360*seconds/(t.offer?15:45))
  return <div className="compass" data-urgent={seconds!==null && seconds<=5}
    style={{'--turn-angle':-90*side+'deg','--countdown':angle+'deg'} as CSSProperties}>
    <div className="turn-segment" aria-hidden="true"><i/></div>
    <div className="dial">
      {seats.map(pos => {
        const seat = (pos + you) % 4
        return <span key={pos} className={'wind w' + pos + (seat === t.turn && !t.result ? ' lit' : '')}>{winds[wind(t, seat)]}</span>
      })}
      <div className="round"><b>{roundName(t)}</b><span>余 <strong>{t.remaining}</strong> 张</span></div>
    </div>
  </div>
}

function MoveLabel({ move }: { move: Move }) {
  if ('tile' in move) return <>{move.kind} {tileName(move.tile)}</>
  return <>{move.kind}</>
}

type HandProps = Props & {
  order: number[]
  sort: (order:number[])=>void
  picked: number
  select: (index: number) => void
  mark?: number
  flash: Flash | null
}

function Hand({ room, busy, act, options, picked, select, mark, flash, takeBack, order, sort, sound }: HandProps) {
  const t = room.table!
  const managed = room.members[room.you].auto && !t.result
  const { hand, melds } = t.players[room.you]
  const [suggested, setSuggested] = useState(false)
  const [warning, warn] = useState('')
  const separated = t.drawn && room.you===t.active
  const indices = arrange(hand,order,separated)
  const choices = t.choices.filter(m => m.kind !== '打')
  const canDiscard = t.choices.some(m => m.kind === '打')
  const last = t.history.at(-1)
  const highlight = t.offer?.tile ?? (canDiscard && picked >= 0 ? hand[picked] : undefined)
  const seen = publicCounts(t, room.you)
  const assist = options.assist && (canDiscard || !choices.length) && t.remaining > 0
  const shape = assist ? waitingShape(t, room.you, picked) : null
  const ready = useWaits(assist && canDiscard && !choices.some(move => move.kind === '胡')
    ? { hand, melds, mode: t.mode, seen: Array.from(seen) } : null)?.ready ?? []
  const analysis = useWaits(shape)
  useEffect(() => {
    if (!warning) return
    const timer = setTimeout(() => warn(''), 3200)
    return () => clearTimeout(timer)
  }, [warning])

  function commit(move: Move) {
    if (busy) return
    if (options.confirm && move.kind !== '胡' && choices.some(m => m.kind === '胡')) {
      const key = JSON.stringify(move)
      if (warning !== key) { warn(key); return }
    }
    warn('')
    act(move)
  }

  function choose(index: number) {
    if (!canDiscard || busy) return
    if (picked === index && !options.confirm) return commit({ kind: '打', index })
    warn('')
    setSuggested(false)
    if (picked!==index) sound.feedback('tap')
    select(picked === index ? -1 : index)
  }
  function hint() {
    setSuggested(true)
    warn('')
    select(discard(hand, melds, visibleTiles(t, room.you), t.mode).index)
  }
  const {bind,peek}=useHandGesture(options,hand.length,choose,i=>{
    if (canDiscard) { select(i);commit({kind:'打',index:i}) }
  },(from,to)=>{
    const arranged=indices.map(i=>hand[i])
    const last=arranged.length-(separated?2:1)
    if (from>last) return
    arranged.splice(Math.min(to,last),0,...arranged.splice(from,1))
    sort(arranged.slice(0,last+1))
    sound.feedback('move')
  })
  const status = t.result ? '本局结束' : managed ? '电脑托管中' : t.offer && t.turn === room.you
    ? <><span className="actor-name">{room.members[t.active].name}</span>{t.offer.rob ? ' 补杠 ' : ' 打出 '}{tileName(t.offer.tile)}</>
    : canDiscard ? picked >= 0 ? '已选 ' + tileName(hand[picked]) : '轮到你出牌'
    : room.members[t.turn].name + (t.offer ? ' 正在回应' : ' 正在出牌')
  return <section className="dock">
    {shape && <WaitStrip waits={analysis?.waits ?? null} seen={seen} picked={picked} hand={hand} mode={room.mode}
      suggested={suggested && !room.code && picked >= 0 && !choices.length}/>}
    <div className="command-row">
      <Profile room={room} seat={room.you} flash={flash}/>
      <div className="prompt" role="status">
        {!canDiscard && !t.offer && last?.kind === '打' && <span className="previous">{room.members[last.seat].name} 打出 {tileName(last.tile)}</span>}
        {highlight !== undefined && <span className="last-tile"><Piece f={highlight}/></span>}
        <b>{warning ? '再按一次放弃胡牌' : status}</b>
        {!warning && mark !== undefined && canDiscard && <span className="unseen">未见 {Math.max(0,4 - seen[mark])} 张</span>}
        {!t.result && room.seconds !== null && t.turn === room.you && <span className="ticker">{room.seconds}s</span>}
      </div>
      <div className="options">
        {managed && <button className="primary discard" disabled={busy} onClick={takeBack}>接管</button>}
        {canDiscard && options.assist && <button className="text-btn hint" disabled={busy} onClick={hint}><Icon name="tip"/>提示</button>}
        {!!choices.length && <div className="calls" role="group" aria-label="可选操作">
          {choices.map((m, i) => <button key={i} disabled={busy}
            data-confirm={warning === JSON.stringify(m)}
            className={m.kind === '过' ? 'secondary' : m.kind === '胡' ? 'win-btn' : 'primary'} onClick={() => commit(m)}>
            <MoveLabel move={m}/>
          </button>)}
        </div>}
        {canDiscard && <button className="primary discard" disabled={picked < 0 || busy}
          data-confirm={warning === JSON.stringify({ kind: '打', index: picked })}
          onClick={() => commit({ kind: '打', index: picked })}>出牌</button>}
      </div>
    </div>
    <div className="hand" aria-label="我的手牌">
      <Sets melds={melds} mark={mark}/>
      {indices.map((i,slot) => {
        const f=hand[i]
        const drawn = t.drawn && room.you === t.active && i === hand.length - 1
        const joker = room.mode === 'red' && f === red
        return <button key={i} className={'hand-tile' + (drawn ? ' drawn' : '') + (joker ? ' joker' : '')}
          data-drawing={drawn && flash?.draw === room.you} data-index={i}
          aria-label={tileName(f) + (joker ? ' 百搭' : '') + (drawn ? ' 摸牌' : '')}
          aria-description={ready.includes(f) ? '打出后可听牌' : undefined}
          aria-pressed={picked === i} disabled={!!t.result || busy || room.paused}
          data-drop={peek?.slot===slot} style={{'--slot':slot} as CSSProperties}
          {...bind(i,slot)}>
          <Piece f={f} matched={mark === f && picked !== i}/>
          {peek?.slot===slot && <span className="tile-peek" aria-hidden="true">
            <Piece f={hand[peek.index]}/><small>{peek.held || !canDiscard ? tileName(hand[peek.index]) : '松开打出'}</small>
          </span>}
          {picked < 0 && ready.includes(f) && <span className="ready-mark" aria-hidden="true">听</span>}
        </button>
      })}
    </div>
  </section>
}

function Result({ room, sound, next, busy, leave, review, ready, report, finish, fresh }: Props & {fresh:boolean}) {
  const [dismissed,dismiss]=useState(false)
  // The accessible board has no physical reveal delay. Its committed win
  // cue may arrive one layout pass after the result first mounted.
  const [showIntro,show]=useState(fresh)
  useLayoutEffect(()=>{if(fresh)show(true)},[fresh])
  const t = room.table!
  const { winner, win, method, delta } = t.result!
  const last = lastHand(t)
  const successor = nextDealer(t)
  const pending=room.members.filter((m,i)=>i!==room.owner && m.status==='online' && !m.ready).length
  const player = winner !== null ? t.players[winner] : null
  const label = (i: number) => i === room.you ? '你' : room.members[i].name
  const name=win?.parts[0].name
  const figure=name?spiritFor(name,finish):'crane'
  const moment=!!(showIntro && !dismissed && name && winner!==null)
  return <div className="result-layer" data-figure={figure} data-draw={!win}>
    {moment && winner!==null && name && <Victory spirit={figure} name={name} winner={label(winner)} method={method==='点炮'?'接炮胡':method}
      points={delta[winner]} basePoints={win.points} sound={sound} leave={()=>dismiss(true)}/>}
    <section className="panel result" role="dialog" aria-label="本局结算" inert={moment}>
      {win && <span className="win-seal" aria-hidden="true">胡</span>}
      <p className="eyebrow">{roundName(t)} · {last ? '全桌结算' : '本局结算'}{t.series && (t.series.limit===0?' · 自由局':' · '+t.series.number+'/'+t.series.limit+' 把')}
        {!!room.queue?.length && ' · 候补 '+room.queue.length+' 人'}
        {pending>0 && ' · 待 '+pending+' 人准备'}
        {report && <button className="open-report" onClick={report}>本桌战报 ›</button>}</p>
      <h2 className="win-heading">
        <span>{winner===null?'流局':label(winner)+(method==='点炮'?' 接炮胡':' '+method)}</span>
        {winner!==null && <strong>{signed(delta[winner])}</strong>}
      </h2>
      {player && win && <>
        <div className="winning-hand"><Sets melds={player.melds}/>
          {player.hand.map((f, i) => <Piece f={f} key={i}/>)}
        </div>
        <div className="parts">{win.parts.map(p => <button key={p.name} disabled={!review}
          onClick={()=>review?.(p.name)} aria-label={'拆解'+p.name}>{p.name} {p.value}</button>)}<strong>共 {win.points} 分</strong></div>
        {win.wild.length > 0 && <p>红中作 {win.wild.map(tileName).join('、')}</p>}
        {winner !== t.active && <p>{label(t.active)} {method === '点炮' ? '点炮' : '补杠被抢'}</p>}
      </>}
      <table><thead><tr><th>玩家</th><th>本局</th><th>累计</th></tr></thead>
        <tbody>{seats.slice().sort((a, b) => t.points[b] - t.points[a]).map(i => <tr key={i} data-seat={i} data-winner={i===winner}>
          <td><span className="result-player">
            <Avatar seat={room.members[i].avatar} mood={reaction(t,i)}/><span className="result-name">{label(i)}</span>
            {i===successor && <small className="next-dealer" title="下一把的庄家">{i===t.dealer?'连庄':'接庄'}</small>}
          </span></td>
          <td className={delta[i] > 0 ? 'positive' : ''}>{signed(delta[i])}</td><td>{signed(t.points[i])}</td>
        </tr>)}</tbody>
      </table>
      <div className="actions">
        <button className="secondary" disabled={busy} onClick={leave}>离桌</button>
        {review && <button className="secondary open-review" onClick={()=>review()}>本局复盘</button>}
        {room.owner === room.you
          ? <button className="primary" disabled={busy || pending>0} onClick={next}>{last ? '再来一桌' : '下一局'}<Icon name="arrow"/></button>
          : <button className="primary" disabled={busy} onClick={ready}>{room.members[room.you].ready?'取消准备':'准备下一局'}</button>}
      </div>
    </section>
  </div>
}

export function Board(props: Props) {
  const { room, options, sound } = props
  const t = room.table!
  const { you } = room
  const [custom,arrangeHand]=useState<{id:string;tiles:number[]}>()
  const order=custom?.id===t.handId?custom.tiles:[]
  const intro=useIntro(room,props.studio,options.motion,props.present)
  const live=is3D(props.studio.status)
  const {flash,present} = useCues(room, sound, options.motion,intro.handled,live)
  const field=useRef<HTMLElement>(null)
  const animated=useContext(CastEnabled)
  const primary=t.result?.win?.parts[0]?.name
  const theme=primary?spiritFor(primary,props.finish):props.finish
  useEffect(()=>{
    if(!options.motion || matchMedia('(prefers-reduced-motion: reduce)').matches)return
    const img=new Image()
    img.fetchPriority='low'
    img.src=callInk
    void img.decode().catch(()=>{})
    if(animated)sound.prepareSpirits()
  },[animated,options.motion,sound])
  const inProgress=t.history.length>0 && !t.result
  useEffect(()=>{
    if(!animated)return
    if(theme!=='automatic')void prepareSpirit(theme)
    else if(inProgress)return warmAutomatic()
  },[animated,theme,inProgress])
  const release=useRef<Release|undefined>(undefined)
  const end=useRef(t.result)
  const [revealing,showTiles]=useState(false)
  const method=t.result?.method
  useLayoutEffect(()=>{
    const animate=!!t.result && !end.current && t.result.winner!==null && live && options.motion &&
      !document.hidden && !matchMedia('(prefers-reduced-motion: reduce)').matches
    end.current=t.result
    showTiles(animate)
    if (!animate)return
    const timer=window.setTimeout(()=>showTiles(false),revealMs)
    return ()=>clearTimeout(timer)
  },[t.handId,method,live,options.motion])
  const remember=useFlights(field,room,flash,options.motion && !live)
  // A reader can keep the details open as the three opponents play.
  const turnKey = t.turn === you || t.result
    ? [t.handId,t.dealer,t.history.length,t.turn,t.remaining].join('-') : t.dealer + '-waiting'
  const [selection, setSelection] = useState({ turnKey, index: -1 })
  const picked = selection.turnKey === turnKey ? selection.index : -1
  const mark = options.assist && !t.result && t.turn === you
    ? t.offer?.tile ?? t.players[you].hand[picked] : undefined
  const last = t.history.at(-1)
  const action = flash?.action
  return <main className="table" ref={field} data-pushing={revealing} data-intro={!!intro.start} data-opening={!t.history.length && !t.result && !intro.handled}
    data-turn={(t.turn-you+4)%4} data-decision={!!t.choices.length}>
    {options.motion && !intro.handled && !t.history.length && !t.result && t.dice && <Opening key={t.handId} dice={t.dice}/>}
    <div className="table-frame" aria-hidden="true">
      {['tl','tr','bl','br'].map(corner => <svg key={corner} className={corner} viewBox="0 0 110 90">
        <path d="M6 86V33H23V13H42V5H105M12 74V41H31V21H57V11H89M32 44H43V33H32ZM51 27Q74 32 79 20M24 50Q30 65 19 71"/>
        <path fill="currentColor" stroke="none" d="M16 12l7 -6 -7 -5 -6 5Zm46 28q13 -9 25 -3 -13 5 -25 3M32 53q4 14 0 20 -9 -10 0 -20"/>
      </svg>)}
    </div>
    <StudioCanvas present={present} release={release.current} motion={options.motion} intro={intro} sound={sound} field={field} room={room} studio={props.studio} style3d={props.style3d} picked={picked} order={order}/>
    <section className="stage">
      <LiveWall tail={supplements(t.history)} remaining={t.remaining} dice={t.dice} dealer={t.dealer} you={you}/>
      <Center t={t} you={you} seconds={room.seconds}/>
      {seats.map(pos => {
        const seat = (pos + you) % 4
        const p = t.players[seat]
        const drawn = t.drawn && t.active === seat
        const claimant = action && action.kind !== '打' && action.seat === seat
        return <div className={'side side-' + pos} key={pos} data-claim={claimant}>
          {pos !== 0 && <>
            <Profile room={room} seat={seat} interact={props.interact} flash={flash}/>
            <div className="rack" aria-label={room.members[seat].name + '的牌'}>
              <Sets melds={p.melds} mark={mark}/>
              {p.hand.map((f, i) => <span key={i} data-drawing={flash?.draw === seat && drawn && i === p.hand.length - 1}
                className={drawn && i === p.hand.length - 1 ? 'drawn' : ''}><Piece f={f}/></span>)}
            </div>
          </>}
          <div className="river-anchor">
            <div className="river" aria-label={winds[wind(t, seat)] + '家牌河'}
              style={{ '--rows': Math.max(2, Math.ceil(p.river.length / 6)),
                '--wide-rows': Math.max(2, Math.ceil(p.river.length / 9)) } as CSSProperties}>
              {p.river.map((tile, i) => <span key={i}
                data-dropping={action?.kind === '打' && action.seat === seat && i === p.river.length - 1}
                className={last?.kind === '打' && last.seat === seat && i === p.river.length - 1 ? 'recent' : ''}>
                <Piece f={tile} matched={mark === tile}/>
              </span>)}
            </div>
          </div>
        </div>
      })}
      {flash && action && !t.result && <div key={flash.id} role="status" data-side={(action.seat-you+4)%4}
        data-kind={action.kind} style={{'--impact':flash.score.impact+'ms'} as CSSProperties}
        className={'cue' + (action.kind === '打' ? ' thrown' : ' claimed')}>
        <span className="cue-from">{flash.from !== undefined && winds[wind(t, flash.from)] + ' → '}{winds[wind(t, action.seat)]}家</span>
        {action.kind.endsWith('杠') && <i aria-hidden="true" className="claim-type">{action.kind[0]}</i>}
        <strong data-call={action.kind}>{action.kind}</strong>
        {action.tile >= 0 && <Piece f={action.tile}/>}
      </div>}
    </section>
    {!!order.length && !t.result && <button className="reset-sort" onClick={()=>arrangeHand(undefined)}>自动理牌</button>}
    <Hand key={t.handId+'-'+turnKey} {...props} picked={picked} mark={mark} flash={flash}
      order={order} sort={tiles=>arrangeHand({id:t.handId,tiles})}
      act={move=>{
        if(move.kind==='打'){
          release.current={key:'hand-0-'+move.index,turn:t.history.length,id:t.handId}
          remember(move.index)
        }
        props.act(move)
      }}
      select={index => setSelection({ turnKey, index })}/>
    {last?.kind==='打' && <i className="studio-last" aria-hidden="true"/>}
    <div className="tile-flights" aria-hidden="true"/>
    {t.result && !revealing && <Result key={t.handId} {...props} fresh={!!(action?.kind==='胡' && flash?.id.startsWith(t.handId+'-') && options.motion && !matchMedia('(prefers-reduced-motion: reduce)').matches)}/>}
    {room.paused && <section className="pause-screen"><div className="panel">
      <h2>牌局暂停中</h2><p>已暂停计时，最多休息两分钟。</p>
      {room.you===room.owner && <button className="primary" disabled={props.busy} onClick={props.resume}>继续对局</button>}
    </div></section>}
  </main>
}
