// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { RoomService } from './rooms.ts'

function setup() {
  const service = new RoomService()
  const created = service.request({ op: 'create', mode: 'red', name: '甲' }, 0)
  if (!('session' in created)) throw Error('No host')
  const host = created.session
  const joined = service.request({ op: 'join', code: host.code, name: '乙' }, 10)
  if (!('session' in joined)) throw Error('No guest')
  const guest = joined.session
  const version = joined.room.version
  const start = () => service.request({ op: 'start', ...host, version }, 100).room!
  return { service, host, guest, version, start }
}

describe('好友桌', () => {
  it('只能由房主开局，开局后锁座，凭座位令牌恢复，房间号不能恢复手牌', () => {
    const { service, host, guest, version, start } = setup()
    expect(() => service.request({ ...guest, op: 'start', version }, 80)).toThrow('房主')
    const first = start()
    expect(first.members.map(m => m.status)).toEqual(['online','online','bot','bot'])
    expect(first.table!.players[0].hand.every(t => t >= 0)).toBe(true)
    expect(first.table!.players.slice(1).every(p => p.hand.every(t => t === -1))).toBe(true)
    expect(JSON.stringify(first)).not.toContain(guest.token)
    expect(() => service.request({ code: host.code, op: 'poll' }, 120)).toThrow('座位已失效')
    expect(() => service.request({ op: 'join', code: host.code }, 130)).toThrow('已经开局')
    expect(service.request({ ...host, op: 'poll' }, 140).room!.table).toEqual(first.table)
    const peer = service.request({ ...guest, op: 'poll' }, 150).room!
    expect(peer.table!.choices).toEqual([])
    expect(peer.table!.players[0].hand.every(t => t === -1)).toBe(true)
    expect(peer.table!.players[1].hand.every(t => t >= 0)).toBe(true)
  })

  it('拒绝越权、非法和重复出牌，退出后令牌立即失效', () => {
    const { service, host, guest, start } = setup()
    const { version } = start()
    const command = { op: 'play', version, move: { kind: '打', index: 0 } }
    expect(() => service.request({ ...guest, ...command }, 150)).toThrow('你的回合')
    expect(() => service.request({ ...host, ...command, move: { kind: '打', index: -1 } }, 152)).toThrow('不能这样打')
    const first = service.request({ ...host, ...command }, 155).room!
    expect(first.version).toBe(version + 1)
    expect(() => service.request({ ...host, ...command }, 156)).toThrow('已有变化')
    expect(service.request({ ...guest, op: 'poll' }, 158).room!.table!.history).toHaveLength(1)
    service.request({ ...host, op: 'leave' }, 160)
    const current = service.request({ ...guest, op: 'poll' }, 165).room!
    expect(current.owner).toBe(1)
    expect(current.members[0].status).toBe('bot')
    expect(() => service.request({ ...host, op: 'poll' }, 170)).toThrow('座位已失效')
    service.request({ ...guest, op: 'leave' }, 180)
    expect(() => service.request({ ...guest, op: 'poll' }, 190)).toThrow('房间不存在')
  })

  it('断线暂时托管，同一时刻重复轮询不多走一步，原座位能接管', () => {
    const { service, host, guest, start } = setup()
    const first = start()
    const away = service.request({ ...guest, op: 'poll' }, 21000).room!
    expect(away.members[0].status).toBe('away')
    expect(away.owner).toBe(1)
    expect(away.version).toBe(first.version + 2)
    const second = service.request({ ...guest, op: 'poll' }, 21000).room!
    expect(second.version).toBe(away.version)
    const back = service.request({ ...host, op: 'poll' }, 21001).room!
    expect(back.you).toBe(0)
    expect(back.members[0].status).toBe('online')
  })

  it('一桌最多四人，一小时无人访问即过期', () => {
    const { service, host } = setup()
    const join = { op: 'join', code: host.code }
    service.request(join, 80)
    service.request(join, 90)
    expect(() => service.request(join, 100)).toThrow('四个座位')
    expect(() => service.request({ op: 'poll', ...host }, 3600100)).toThrow('房间不存在')
  })
})
