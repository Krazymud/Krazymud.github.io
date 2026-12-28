import { useState } from 'react'
import { Modal } from './Modal'
import { Piece } from './Tiles'
import { Icon } from './Art'
import { hintReason, withUnseen, type Wait } from './assistance'
import { tileName, type Mode, type Tile } from './rules'

interface Props {
  waits: Wait[] | null
  seen: Uint8Array
  hand: Tile[]
  suggested: boolean
  picked: number
  mode: Mode
}

export function WaitStrip({ waits, seen, hand, picked, mode, suggested }: Props) {
  const [details, expand] = useState(false)
  if (!waits) return <div className="reading reason" role="status">正在计算听牌…</div>
  const all = withUnseen(waits, seen)
  if (!all.length) {
    if (!suggested) return null
    return <div className="reading reason" role="status"><Icon name="tip"/>{hintReason(hand, hand[picked], mode, seen)}</div>
  }

  const live = all.filter(w => w.unseen)
  const total = live.reduce((sum, w) => sum + w.unseen, 0)
  const summary = total ? live.length + ' 种 · 未见 ' + total + ' 张' : '听口已全部见齐'
  const title = picked >= 0 ? '打出' + tileName(hand[picked]) + '后' : '当前听牌'
  const ways = live.every(w => w.selfOnly) ? '仅自摸' : live.every(w => !w.selfOnly) ? '可接炮' : '部分可接炮'
  return <>
    <div className="reading">
      <button type="button" className="listen" aria-label={title + '，' + summary + '，查看听牌详情'} onClick={() => expand(true)}>
        <strong>{!total ? '无活张' : picked >= 0 ? '打后听' : '听牌'}</strong>
        <span className="short-waits">{live.slice(0,4).map(w =>
          <span key={w.tile}><Piece f={w.tile}/><small>×{w.unseen}</small></span>)}
          {live.length > 4 && <small>+{live.length - 4}</small>}
        </span>
        <span>{summary}</span>{total > 0 && <em>{ways}</em>}<Icon name="arrow"/>
      </button>
    </div>
    {details && <Modal title={title + ' · ' + summary} close={() => expand(false)}>
      <p className="wait-note">未见张数已扣除自己的手牌、牌河和可见副露。其他玩家的暗牌也算未见，牌墙里未必还有这些牌。</p>
      <div className="wait-grid">{[...live, ...all.filter(w => !w.unseen)].map(w =>
        <div key={w.tile} className={w.unseen ? 'wait' : 'wait exhausted'}>
          <Piece f={w.tile}/>
          <span><b>{tileName(w.tile)} ×{w.unseen}</b>
            <small>{!w.unseen ? '已见齐' : w.selfOnly ? '仅自摸' : '自摸或接炮'}</small></span>
        </div>)}
      </div>
    </Modal>}
  </>
}
