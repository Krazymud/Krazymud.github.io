import { expect, it } from 'vitest'
import { deal, play } from './game'
import { nextCue, sourceOf } from './events'
import { view } from './protocol'

it('does not replay snapshots or announce a draw as a discard', () => {
  const initial = view(deal('classic'),0)
  expect(nextCue(initial, structuredClone(initial))).toBeNull()
  const next = { ...initial, remaining: initial.remaining-1, active: 2, drawn: true }
  expect(nextCue(initial,next)).toEqual({ draw:2 })
  expect(nextCue(next,initial)).toBeNull()
  expect(nextCue(initial,{ ...next, dealer:1 })).toBeNull()
})

it('coalesces multiple updates and identifies the discard source for chow and pung', () => {
  for (const kind of ['吃','碰','明杠'] as const) {
    const table = view(deal('classic'),0)
    const after = structuredClone(table)
    after.history.push({seat:1,kind:'打',tile:7},{seat:2,kind,tile:7})
    expect(sourceOf(after.history,1)).toBe(1)
    expect(nextCue(table,after)).toMatchObject({ action:{kind,seat:2}, from:1, call: {吃:34,碰:35,明杠:36}[kind] })
  }
})

it('never speaks a concealed kong face and only announces a confirmed upgrade', () => {
  const initial = deal('classic')
  initial.players[0].hand = [4,4,4,4,5,7,9,16,17,19,25,26,27,31]
  const concealed = play(initial,{kind:'暗杠',tile:4})
  expect(nextCue(view(initial,1),view(concealed,1))).toMatchObject({call:41, action:{tile:-1},draw:0})
  const v = view(initial,1)
  const rob = { ...v, offer: {tile:4,rob:true} }
  expect(nextCue(v,rob)).toBeNull()
  const won = structuredClone(v)
  won.history.push({seat:1,kind:'胡',tile:4})
  won.result={method:'抢杠胡', winner:1,win:null,delta:[-3,3,0,0]}
  expect(nextCue(rob,won)).toMatchObject({call:39,from:0,action:{kind:'胡'}})
  expect(nextCue(won,won)).toBeNull()
})

it('selects the right voice slot on every discard, self-draw and exhaustive draw', () => {
  const v=view(deal('red'),0)
  for(let tile=0;tile<34;tile++){
    const a=structuredClone(v)
    a.history.push({seat:2,kind:'打',tile})
    expect(nextCue(v,a)).toMatchObject({call:tile,effect:1})
  }
  const won=structuredClone(v)
  won.history.push({seat:0,kind:'胡',tile:2})
  won.result={method:'自摸',winner:0,win:null,delta:[3,-1,-1,-1]}
  expect(nextCue(v,won)).toMatchObject({call:38,effect:4})
  won.result.method='流局'
  expect(nextCue(v,won)).toEqual({call:40,effect:0})
})
