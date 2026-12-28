import { useState, type CSSProperties } from 'react'
import { Avatar, Icon } from './Art'
import { Piece } from './Tiles'
import { wind, type Move } from './game'
import type { RoomView } from './protocol'
import { red, seats, tileName, winds, type Meld } from './rules'
import { discard, visibleTiles } from './strategy'
import './board.css'

type GameView = NonNullable<RoomView['table']>
interface Props {
  room: RoomView
  busy: boolean
  act: (move: Move) => void
  next: () => void
  leave: () => void
}
const signed = (value: number) => (value > 0 ? '+' : '') + value

function Profile({ room, seat }: { room: RoomView; seat: number }) {
  const t = room.table!
  const member = room.members[seat]
  const position = wind(t, seat)
  return <div className={'profile' + (!t.result && t.turn === seat ? ' active' : '')}>
    <div className="portrait"><Avatar seat={seat}/><b className={position ? '' : 'dealer'}>{winds[position]}</b></div>
    <div className="profile-text">
      <strong>{seat === room.you ? '你' : member.name}</strong>
      <small><span className="role">{member.status === 'bot' ? '电脑 · ' : member.status === 'away' ? '托管 · ' : ''}</span>{signed(t.points[seat])} 分</small>
    </div>
  </div>
}

function Sets({ melds }: { melds: Meld[] }) {
  return <>{melds.map((m, i) => <div className="set" key={i} title={m.kind}>
    {m.tiles.map((f, j) => <Piece key={j} f={f}/>)}
  </div>)}</>
}

function Center({ t, you }: { t: GameView; you: number }) {
  return <div className="compass">
    <div className="dial">
      {seats.map(pos => {
        const seat = (pos + you) % 4
        return <span key={pos} className={'wind w' + pos + (seat === t.turn && !t.result ? ' lit' : '')}>{winds[wind(t, seat)]}</span>
      })}
      <div className="round"><b>东{'一二三四'[t.dealer]}局</b><span>余 <strong>{t.remaining}</strong> 张</span></div>
    </div>
  </div>
}

function MoveLabel({ move, multiple }: { move: Move; multiple: boolean }) {
  if (move.kind === '吃' && multiple) return <>吃 <span className="sequence">
    {[0,1,2].map(i => <Piece key={i} f={move.first + i}/>)}</span></>
  if ('tile' in move) return <>{move.kind} {tileName(move.tile)}</>
  return <>{move.kind}</>
}

function Hand({ room, busy, act }: Props) {
  const t = room.table!
  const { hand, melds } = t.players[room.you]
  const [picked, select] = useState(-1)
  const choices = t.choices.filter(m => m.kind !== '打')
  const canDiscard = t.choices.some(m => m.kind === '打')
  const multiple = choices.filter(m => m.kind === '吃').length > 1
  const last = t.history.at(-1)
  const highlight = t.offer?.tile ?? (last?.kind === '打' && canDiscard ? last.tile : undefined)
  function playTile(index: number) {
    if (canDiscard && !busy) act({ kind: '打', index })
  }
  function hint() {
    select(discard(hand, melds, visibleTiles(t, room.you), t.mode).index)
  }
  const status = t.result ? '本局结束' : t.offer && t.turn === room.you
    ? <><span className="actor-name">{room.members[t.active].name}</span>{t.offer.rob ? ' 补杠 ' : ' 打出 '}{tileName(t.offer.tile)}</>
    : canDiscard ? picked >= 0 ? '已选 ' + tileName(hand[picked]) : '轮到你出牌'
    : room.members[t.turn].name + (t.offer ? ' 正在回应' : ' 正在出牌')
  return <section className="dock">
    <div className="command-row">
      <Profile room={room} seat={room.you}/>
      <div className="prompt" role="status">
        {!canDiscard && !t.offer && last?.kind === '打' && <span className="previous">{room.members[last.seat].name} 打出 {tileName(last.tile)}</span>}
        {highlight !== undefined && <span className="last-tile"><Piece f={highlight}/></span>}
        <b>{status}</b>{!t.result && room.seconds !== null && t.turn === room.you && <span className="ticker">{room.seconds}s</span>}
      </div>
      <div className="options">
        {canDiscard && <button className="text-btn hint" disabled={busy} onClick={hint}><Icon name="tip"/>提示</button>}
        {!!choices.length && <div className="calls" role="group" aria-label="可选操作">
          {choices.map((m, i) => <button key={i} disabled={busy}
            className={m.kind === '过' ? 'secondary' : m.kind === '胡' ? 'win-btn' : 'primary'} onClick={() => act(m)}>
            <MoveLabel move={m} multiple={multiple}/>
          </button>)}
        </div>}
        {canDiscard && <button className="primary discard" disabled={picked < 0 || busy} onClick={() => playTile(picked)}>出牌</button>}
      </div>
    </div>
    <div className="hand" aria-label="我的手牌">
      <Sets melds={melds}/>
      {hand.map((f, i) => {
        const drawn = t.drawn && room.you === t.active && i === hand.length - 1
        const joker = room.mode === 'red' && f === red
        return <button key={i} className={'hand-tile' + (drawn ? ' drawn' : '') + (joker ? ' joker' : '')}
          aria-label={tileName(f) + (joker ? ' 百搭' : '') + (drawn ? ' 摸牌' : '')}
          aria-pressed={picked === i} disabled={!canDiscard || busy}
          onClick={() => picked === i ? playTile(i) : select(i)}>
          <Piece f={f}/>
        </button>
      })}
    </div>
  </section>
}

function Result({ room, next, busy, leave }: Props) {
  const t = room.table!
  const { winner, win, method, delta } = t.result!
  const last = t.dealer === 3
  const player = winner !== null ? t.players[winner] : null
  const label = (i: number) => i === room.you ? '你' : room.members[i].name
  return <div className="result-layer">
    <section className="panel result" role="dialog" aria-label="本局结算">
      <p className="eyebrow">东{'一二三四'[t.dealer]}局 · {last ? '全桌结算' : '本局结算'}</p>
      <h2>{winner === null ? '流局' : label(winner) + (method === '点炮' ? ' 接炮胡' : ' ' + method)}</h2>
      {player && win && <>
        <div className="winning-hand"><Sets melds={player.melds}/>
          {player.hand.map((f, i) => <Piece f={f} key={i}/>)}
        </div>
        <div className="parts">{win.parts.map(p => <span key={p.name}>{p.name} {p.value}</span>)}<strong>共 {win.points} 分</strong></div>
        {win.wild.length > 0 && <p>红中作 {win.wild.map(tileName).join('、')}</p>}
        {winner !== t.active && <p>{label(t.active)} {method === '点炮' ? '点炮' : '补杠被抢'}</p>}
      </>}
      <table><thead><tr><th>玩家</th><th>本局</th><th>累计</th></tr></thead>
        <tbody>{seats.slice().sort((a, b) => t.points[b] - t.points[a]).map(i => <tr key={i}>
          <td>{label(i)}</td><td className={delta[i] > 0 ? 'positive' : ''}>{signed(delta[i])}</td><td>{signed(t.points[i])}</td>
        </tr>)}</tbody>
      </table>
      <div className="actions">
        <button className="secondary" disabled={busy} onClick={leave}>离桌</button>
        {room.owner === room.you
          ? <button className="primary" disabled={busy} onClick={next}>{last ? '再来一桌' : '下一局'}<Icon name="arrow"/></button>
          : <b>等待房主开局</b>}
      </div>
    </section>
  </div>
}

export function Board(props: Props) {
  const { room } = props
  const t = room.table!
  const { you } = room
  const last = t.history.at(-1)
  return <main className="table">
    <section className="stage">
      <Center t={t} you={you}/>
      {seats.map(pos => {
        const seat = (pos + you) % 4
        const p = t.players[seat]
        const drawn = t.drawn && t.active === seat
        return <div className={'side side-' + pos} key={pos}>
          {pos !== 0 && <>
            <Profile room={room} seat={seat}/>
            <div className="rack" aria-label={room.members[seat].name + '的牌'}>
              <Sets melds={p.melds}/>
              {p.hand.map((f, i) => <span key={i} className={drawn && i === p.hand.length - 1 ? 'drawn' : ''}><Piece f={f}/></span>)}
            </div>
          </>}
          <div className="river-anchor">
            <div className="river" aria-label={winds[wind(t, seat)] + '家牌河'}
              style={{ '--rows': Math.max(3, Math.ceil(p.river.length / 6)),
                '--wide-rows': Math.max(2, Math.ceil(p.river.length / 9)) } as CSSProperties}>
              {p.river.map((tile, i) => <span key={i}
                className={last?.kind === '打' && last.seat === seat && i === p.river.length - 1 ? 'recent' : ''}>
                <Piece f={tile}/>
              </span>)}
            </div>
          </div>
        </div>
      })}
    </section>
    <Hand key={[t.dealer, t.history.length, t.turn].join('-')} {...props}/>
    {t.result && <Result {...props}/>}
  </main>
}
