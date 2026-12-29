import { QRCodeSVG } from 'qrcode.react'
import { roomLink } from '../shared/mahjong-links'
import { lengths, roundName } from './game'
import type { RoomView } from './protocol'
import type { useRoom } from './useRoom'
import { titles, winds } from './rules'
import { Piece } from './Tiles'

type Props = { room: RoomView; client: ReturnType<typeof useRoom> }
const lengthName = {4:'4 把',8:'8 把',16:'16 把',0:'自由局'} as const

export function RoomDetails({room,client}: Props) {
  const host = room.you===room.owner
  return <div className="room-info">
    <div className="room-code">
      <QRCodeSVG value={roomLink(room.code, location.origin)} size={148} level="M" marginSize={3}
        fgColor="#103e36" title="扫码加入房间"/>
      <strong>{room.code}</strong>
    </div>
    <div>
      <small>{titles[room.mode]} · 房主 {room.members[room.owner].name}</small>
      <h3>{room.table ? roundName(room.table)+' · ' : ''}{lengthName[room.limit ?? 4]}</h3>
      {host && !room.table && !room.draw && <div className="length-choice">{lengths.map(limit=>
        <button key={limit} className="secondary" disabled={client.busy || client.retrying}
          aria-pressed={room.limit===limit} onClick={()=>{if(limit!==room.limit) void client.send({op:'length',limit})}}>
          {lengthName[limit]}</button>)}</div>}
      <p>{!room.table && !room.draw && host ? '更改局数后，好友需要重新准备。' : '好友扫码即可加入，已开局可先观战。'}</p>
      <p>开桌摇骰定首庄，赢家接庄，流局连庄。{room.limit===0?'自由局持续累计，不设分数上限。':'打满 '+(room.limit??4)+' 把结算，流局计一把。'}</p>
      <small>观战 {room.watchers ?? 0} 人　候补 {room.queue?.join('、') || '暂无'}</small>
    </div>
  </div>
}

export function Spectator({room,client}:Props) {
  const {publicTable:t,position}=room.watching!
  return <main className="waiting spectator"><section className="panel">
    <div className="spectate-head">
      <h2>观战 · {t ? roundName(t) : '等待开局'}</h2>
      {t && <span>{room.paused?'已暂停':t.result?'本局结束':'余 '+t.remaining+' 张'}</span>}
    </div>
    <div className="public-rivers">{room.members.map((m,i)=>{
      const p=t?.players[i]
      return <div key={i} data-active={t?.turn===i && !t.result}>
        <strong>{t?winds[(i-t.dealer+4)%4]:(i+1)+' 号位'}　{m.name} {m.status==='bot' && '· 电脑'}</strong>
        <small>{t?.points[i] ?? 0} 分</small>
        <div>{p?.melds.map((set,k)=><b key={k}>{set.tiles.map((f,j)=><Piece key={j} f={f}/>)}</b>)}
          {p?.river.map((f,j)=><Piece key={j} f={f}/>)}</div>
      </div>
    })}</div>
    <div className="queue-action">
      <div><b>{position ? '候补第 '+position+' 位' : '仅显示公开牌'}</b>
        <small>下局有空位将按顺序入座，沿用该座位的本桌积分。</small></div>
      <button className="primary" disabled={client.busy || client.retrying}
        onClick={()=>client.send({op:'queue',ready:!position})}>{position?'取消候补':'申请入座'}</button>
    </div>
  </section></main>
}
