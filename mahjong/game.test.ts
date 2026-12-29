import { describe, expect, it } from 'vitest'
import { actor, deal, lastHand, moves, nextDealer, play, roundName, wind, type Move, type Table } from './game'
import { counts, faces, modes } from './rules'
import { view } from './protocol'
import { suggest } from './strategy'

const filler = [0, 3, 7, 10, 14, 15, 18, 20, 22, 25, 27, 29, 32]
const wait = [0, 0, 0, 1, 2, 3, 3, 5, 6, 7, 8, 8, 8]
function create() {
  const t = deal('classic')
  t.players.forEach(p => { p.hand = [...filler] })
  t.players[0].hand.push(4)
  return t
}
function throwFive(t: Table) {
  return play(t, { kind: '打', index: 13 })
}

describe('四家裁决', () => {
  it.each(modes)('%s 下家不能吃顺子，旧请求无效，轮到下家正常摸牌', mode => {
    const t = create()
    t.mode = mode
    t.players[1].hand = [2,3,5,6,...filler.slice(4)]
    const next = throwFive(t)
    expect(next.offer).toBeNull()
    expect(next.players[0].river).toEqual([4])
    expect(next.players[1].hand).toHaveLength(14)
    expect(next.wall).toHaveLength(t.wall.length-1)
    expect(play(next, { kind:'吃', first:2 } as unknown as Move)).toBe(next)
  })

  it.each(modes)('%s 弃牌可完成大牌顺子并直接胡，不能吃下来继续打', mode => {
    const t = create()
    t.mode = mode
    t.players[1].hand = wait
    const next = throwFive(t)
    expect(moves(next)).toEqual([{ kind: '胡' }, { kind: '过' }])
    expect(play(next, { kind:'吃', first:3 } as unknown as Move)).toBe(next)
    expect(play(next,{kind:'胡'}).result?.winner).toBe(1)
  })

  it.each(modes)('%s 顺子鸡胡不能接炮或抢杠，已成副露的碰碰胡可以接炮', mode => {
    const t=create()
    t.mode=mode
    // 345m 456p 789s EEE SS
    t.players[1].hand=[2,3,12,13,14,24,25,26,27,27,27,28,28]
    const pass=throwFive(t)
    expect(pass.offer).toBeNull()
    expect(pass.players[0].river).toEqual([4])
    t.players[0].melds=[{kind:'碰',tiles:[4,4,4]}]
    t.players[0].hand.splice(0,3)
    expect(play(t,{kind:'补杠',tile:4}).offer).toBeNull()
    const big=create()
    big.mode=mode
    big.players[1].hand=[4,10,10,10,21,21,21,27,27,27]
    big.players[1].melds=[{kind:'碰',tiles:[8,8,8]}]
    const claim=throwFive(big)
    expect(moves(claim)).toContainEqual({kind:'胡'})
    expect(play(claim,{kind:'胡'}).result?.delta).toEqual([-2.5,2.5,0,0])
  })

  it('没有吃牌响应，胡优先碰，被拿走的牌不留在牌河', () => {
    const t = create()
    t.players[1].hand[0] = 2
    t.players[2].hand = [4, 4, 2, 3, ...filler.slice(4)]
    t.players[3].hand = [4, 9, 9, 10, 10, 12, 12, 14, 14, 18, 18, 20, 20]
    const b = throwFive(t)
    expect(actor(b)).toBe(2)
    expect(moves(b)).toEqual([{ kind: '碰' }, { kind: '过' }])
    const c = play(b, { kind: '碰' })
    expect(actor(c)).toBe(3)
    const win = play(c, { kind: '胡' })
    expect(win.result?.delta).toEqual([-4, 0, 0, 4])
    expect(win.players[0].river).toEqual([])
    const pong = play(c, { kind: '过' })
    expect(pong.players[2].melds[0]).toEqual({ kind: '碰', tiles: [4,4,4] })
    expect(pong.active).toBe(2)
    expect(pong.drawn).toBe(false)
    expect(pong.wall).toEqual(t.wall)
    expect(play(pong, { kind: '过' })).toBe(pong)
  })

  it('两家同时胡时截胡，优先下家；最后一张可胡，不能吃碰杠', () => {
    const t = create()
    t.players[1].hand = wait
    t.players[2].hand = [4, 4, ...filler.slice(2)]
    t.players[3].hand = [4, 9, 9, 10, 10, 12, 12, 14, 14, 18, 18, 20, 20]
    t.wall = []
    const a = throwFive(t)
    expect(moves(a)).toEqual([{ kind: '胡' }, { kind: '过' }])
    const b = play(a, { kind: '胡' })
    expect(b.result?.winner).toBe(1)
    expect(moves(b)).toEqual([])
    const later = play(a, { kind: '过' })
    expect(actor(later)).toBe(3)
    expect(play(later, { kind: '胡' }).result?.winner).toBe(3)
    const pass = play(later, { kind: '过' })
    expect(pass.result?.method).toBe('流局')
    expect(deal('classic', pass).dealer).toBe(pass.dealer)
  })

  it('补杠可以被抢，没人抢才修改碰牌并补摸', () => {
    const t = create()
    t.players[1].hand = wait
    t.players[0].melds.push({ kind: '碰', tiles: [4, 4, 4] })
    t.players[0].hand.splice(0, 3)
    const a = play(t, { kind: '补杠', tile: 4 })
    expect(a.offer?.rob).toBe(true)
    const win = play(a, { kind: '胡' })
    expect(win.result?.method).toBe('抢杠胡')
    expect(win.players[0].melds[0].kind).toBe('碰')
    expect(win.wall).toHaveLength(t.wall.length)
    const pass = play(a, { kind: '过' })
    expect(pass.players[0].melds[0].kind).toBe('补杠')
    expect(pass.wall).toHaveLength(t.wall.length - 1)
    expect(pass.players[0].hand).toHaveLength(11)
  })

  it('明杠与暗杠都从牌墙补摸，对手看不到暗杠牌面和其他人的操作', () => {
    const t = create()
    t.players[1].hand = [4,4,4,...filler.slice(3)]
    const open = play(throwFive(t), { kind: '明杠' })
    expect(open.active).toBe(1)
    expect(open.players[1].melds[0].tiles).toHaveLength(4)
    expect(open.players[1].hand).toHaveLength(11)
    expect(open.wall).toHaveLength(82)
    t.players[0].hand = [4,4,4,4,...filler.slice(3)]
    const concealed = play(t, { kind: '暗杠', tile: 4 })
    const other = view(concealed, 2)
    expect(other).not.toHaveProperty('wall')
    expect(other.players[0].hand.every(f => f < 0)).toBe(true)
    expect(other.players[0].melds[0].tiles).toEqual([-1,-1,-1,-1])
    expect(other.history.at(-1)?.tile).toBe(-1)
    expect(other.choices).toEqual([])
    expect(view(concealed, 0).players[0].melds[0].tiles).toEqual([4,4,4,4])
  })

  it('电脑不使用其他手牌和牌墙，非法动作不改变状态', () => {
    const t = create()
    const action = suggest(t)
    t.players[1].hand = wait
    t.wall = [28]
    expect(suggest(t)).toEqual(action)
    expect(play(t, { kind: '打', index: 14 })).toBe(t)
    expect(play(t, { kind: '胡' })).toBe(t)
  })
})

describe('同桌接庄', () => {
  function expectOpening(previous:Table, seat:number) {
    expect(nextDealer(previous)).toBe(seat)
    const next=deal(previous.mode,previous)
    expect(next).toMatchObject({ dealer:seat,active:seat,drawn:true,points:previous.points })
    expect(next.series?.id).toBe(previous.series?.id)
    expect(next.series?.number).toBe(previous.series!.number+1)
    expect(wind(next,seat)).toBe(0)
    expect(next.draws[0].seat).toBe(seat)
    expect(next.players.map(p=>p.hand.length)).toEqual([0,1,2,3].map(i=>i===seat?14:13))
    expect(view(next,seat).choices).toContainEqual({kind:'打',index:13})
    return next
  }

  it.each(modes)('%s 闲家自摸接庄，庄家再胡连庄，不看累计分也不额外加分',mode=>{
    const t=create()
    t.mode=mode
    t.dealer=2
    t.points=[-300,300,0,0]
    t.players[0].hand=[...wait,4]
    const first=play(t,{kind:'胡'})
    expect(first.result).toMatchObject({winner:0,method:'自摸'})
    const second=expectOpening(first,0)
    expect(roundName(second)).toBe('东二局')
    second.players[0].hand=[...wait,4]
    const repeat=play(second,{kind:'胡'})
    expect(repeat.result?.delta).toEqual(first.result?.delta)
    expectOpening(repeat,0)
  })

  it.each(modes)('%s 接炮和抢杠胡由胡牌者接庄，不给出牌者、补杠者或原庄下家',mode=>{
    for(const rob of [false,true]){
      const t=create()
      t.mode=mode
      t.dealer=1
      t.players[3].hand=[...wait]
      if(rob){
        t.players[0].melds.push({kind:'碰',tiles:[4,4,4]})
        t.players[0].hand.splice(0,3)
      }
      const offer=rob?play(t,{kind:'补杠',tile:4}):throwFive(t)
      const ended=play(offer,{kind:'胡'})
      expect(ended.result).toMatchObject({winner:3,method:rob?'抢杠胡':'点炮'})
      expect(ended.active).toBe(0)
      expectOpening(ended,3)
    }
  })

  it.each(modes)('%s 流局连庄且计入把数，满桌后清分重摇',mode=>{
    const t=create()
    t.mode=mode
    t.dealer=3
    t.points=[10,-10,0,0]
    t.wall=[]
    expect(nextDealer(t)).toBeNull()
    const draw=throwFive(t)
    expect(draw.result).toMatchObject({method:'流局',winner:null,delta:[0,0,0,0]})
    expect(draw.active).not.toBe(t.dealer)
    const second=expectOpening(draw,3)
    const final={...draw,series:{...second.series!,number:4}}
    expect(lastHand(final)).toBe(true)
    expect(nextDealer(final)).toBeNull()
    const fresh=deal(mode,final,undefined,4,{winner:2,rolls:[]})
    expect(fresh.series?.id).not.toBe(t.series!.id)
    expect(fresh.points).toEqual([0,0,0,0])
    expect(fresh.dealer).toBe(2)
    expect(roundName(fresh)).toBe('东一局')
  })
})

function deck(seed: number) {
  const tiles = faces.flatMap(f => [f, f, f, f])
  for (let i = 135; i > 0; i--) {
    seed = (seed * 16807) % 2147483647
    const j = seed % (i + 1)
    ;[tiles[i], tiles[j]] = [tiles[j], tiles[i]]
  }
  return tiles
}

it.each(modes)('%s 电脑打满四把，逐步检查庄家、牌数、手牌和总分', mode => {
  let t = deal(mode, undefined, deck(55))
  let dealer = 0
  for (let round = 0; round < 4; round++) {
    expect(t.series!.number).toBe(round+1)
    expect(t.dealer).toBe(dealer)
    let actions = 0
    while (!t.result && actions++ < 400) {
      t = play(t, suggest(t))
      const all = [...t.wall, ...t.players.flatMap(p => [...p.hand, ...p.river, ...p.melds.flatMap(m => m.tiles)])]
      expect(counts(all).every(c => c === 4)).toBe(true)
      if (!t.result) {
        for (const [i, p] of t.players.entries()) {
          const extra = i === t.active && (!t.offer || t.offer.rob)
          expect(p.hand.length + 3 * p.melds.length).toBe(extra ? 14 : 13)
        }
      }
    }
    expect(t.result).not.toBeNull()
    expect(t.points.reduce((a, b) => a + b)).toBe(0)
    dealer = t.result!.winner ?? dealer
    expect(nextDealer(t)).toBe(round===3 ? null : dealer)
    t = deal(mode, t, deck(1777 + round))
  }
  expect(t.dealer).toBe(0)
  expect(t.points).toEqual([0,0,0,0])
}, 15000)
