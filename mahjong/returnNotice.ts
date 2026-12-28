import { wind } from './game'
import { tileName, winds } from './rules'
import type { RoomView } from './protocol'

export interface Progress { code: string; count: number; discards: number }
export function progress(room: RoomView): Progress {
  return { code: room.code, count: room.automatic?.count ?? 0, discards: room.automatic?.discards ?? 0 }
}

// The resume marker contains counts only, never a hand or an opponent's moves.
export function returnNotice(room: RoomView, previous: Progress | null, returning: boolean) {
  if (!room.table || !room.automatic) return ''
  const stats = room.automatic
  const before = previous?.code === room.code ? previous : null
  const missed = stats.count - (before?.count ?? 0)
  const manual = room.members[room.you].auto
  if (!returning && (!missed || manual)) return ''
  const seat = winds[wind(room.table, room.you)]
  const title = returning ? '已回到' + seat + '家' : seat + '家'
  if (manual) return title + ' · 正在托管'
  if (missed <= 0) return title + ' · 已同步'
  const n = stats.discards - (before?.discards ?? 0)
  const recent = stats.recent.filter(item => item.id > (before?.count ?? 0))
  const tiles = recent.flatMap(item => item.tile === undefined ? [] : [tileName(item.tile)]).slice(-3)
  const detail = n > 0
    ? '电脑代打 ' + n + ' 张' + (tiles.length ? '　' + (n > tiles.length ? '…' : '') + tiles.join('、') : '')
    : '电脑代操作 ' + missed + ' 次' + (recent.length ? '　' + recent.at(-1)!.kind : '')
  return title + ' · ' + detail
}
