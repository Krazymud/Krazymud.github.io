import { expect, it } from 'vitest'
import { analyze, publicCounts, waitingShape, winningTiles, withUnseen, type Shape } from './assistance'
import { deal } from './game'
import { view } from './protocol'
import { faces, score, type Mode } from './rules'

function tiles(spec: string) {
  return Array.from(spec.matchAll(/([1-9]+)([mpsz])/g)).flatMap(([, numbers, suit]) =>
    [...numbers].map(c => 'mpsz'.indexOf(suit) * 9 + Number(c) - 1))
}

const wait = (spec: string, mode: Mode) => winningTiles({hand: tiles(spec), melds: [], mode})

it('shows both ends of a run, respects self-draw only and excludes chicken hands at a big table', () => {
  const hand = '123m456p78s11122z'
  expect(wait(hand, 'classic')).toEqual([{tile:23,selfOnly:true}, {tile:26,selfOnly:true}])
  expect(wait(hand, 'big')).toEqual([])
  expect(wait(hand, 'red')).toContainEqual({tile:31,selfOnly:true})
  expect(wait('1122m3344p5566s1z', 'big')).toContainEqual({tile:27,selfOnly:false})
})

it('supports thirteen-sided orphans, exposed sets and red jokers without inventing a fifth tile', () => {
  expect(wait('19m19p19s1234567z', 'classic')).toHaveLength(13)
  const open: Shape = {
    hand: tiles('222p333s4445z'), mode:'big',
    melds: [{kind:'明杠',tiles:tiles('1111m')}],
  }
  expect(winningTiles(open)).toContainEqual({tile:31,selfOnly:false})
  expect(winningTiles(open).some(w=>w.tile===0)).toBe(false)
  expect(wait('1122m3344p5566s5z','red')).toContainEqual({tile:27,selfOnly:false})
})

it('includes the proposed discard and counts only visible copies, including the owner’s concealed kong', () => {
  const g = deal('classic')
  g.players[0].hand = tiles('123m456p78s11122z6s')
  g.players[1].river = tiles('66s9s')
  g.players[2].melds = [{kind:'暗杠',tiles:tiles('5555m')}]
  g.players[3].melds = [{kind:'碰',tiles:tiles('999s')}]
  const v = view(g,0)
  const counts = publicCounts(v,0)
  expect(counts[23]).toBe(3)
  expect(counts[4]).toBe(0)
  expect(counts[26]).toBe(4)
  expect(waitingShape(v,0,-1)).toBeNull()
  const shape = waitingShape(v,0,13)!
  expect(withUnseen(winningTiles(shape),counts)).toEqual([
    {tile:23,unseen:1,selfOnly:true}, {tile:26,unseen:0,selfOnly:true},
  ])
  expect(v.players[0].hand).toHaveLength(14)
  g.players[1].hand = tiles('123456789m1234p')
  g.players[2].melds = [{kind:'暗杠',tiles:tiles('8888p')}]
  g.wall.reverse()
  expect(publicCounts(view(g,0),0)).toEqual(counts)
  g.players[0].melds = [{kind:'暗杠',tiles:tiles('5555m')}]
  expect(publicCounts(view(g,0),0)[4]).toBe(4)
})

it('a proposed added kong is visible once before its final resolution', () => {
  const v = view(deal('classic'),0)
  v.players[0].hand = tiles('123m456p78s11122z')
  v.players[1].melds = [{kind:'碰',tiles:tiles('666s')}]
  v.active=1
  v.offer={rob:true,tile:23}
  expect(publicCounts(v,0)[23]).toBe(4)
  v.offer={rob:false,tile:23}
  v.players[1].river=[23]
  expect(publicCounts(v,0)[23]).toBe(4)
})

it('marks only discards with a live wait, including a single copy of an already held face', () => {
  const hand = tiles('123m456p78s11122z6s')
  const g = view(deal('classic'),0)
  g.players[0].hand=hand
  g.players[1].river=tiles('666s')
  const hints = () => analyze({ hand, melds:[], mode:'classic', seen:Array.from(publicCounts(g,0)) }).ready
  expect(hints()).toContain(23)
  g.players[1].river.push(...tiles('9999s'))
  expect(hints()).not.toContain(23)
})

it('matches the actual draw and claim decisions for all three modes, including overlapping decompositions', () => {
  for (const mode of ['classic','big','red'] as const) {
    for (const spec of ['123m456p78s11122z','1112345678999m','123789m129p7755z','2223334446668s']) {
      const hand = tiles(spec)
      const waits = wait(spec,mode)
      for (const f of faces) {
        const row = waits.find(w=>w.tile===f)
        expect(Boolean(row)).toBe(Boolean(score([...hand,f],[],mode,true)))
        expect(row?.selfOnly === false).toBe(Boolean(score([...hand,f],[],mode,false)))
      }
    }
  }
})
