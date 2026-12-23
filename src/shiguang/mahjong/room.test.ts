// @vitest-environment node
import { expect, it } from 'vitest'
import type { TableChannel } from '../../vault/tableChannel'
import { apply, decode, empty, encode, missingVote, pack, readTable, seatAt, transact, unpack, type Snapshot } from './room'
import { createMatch, play, type Move } from './engine'

function cloud() {
  let revision=0
  let last:unknown=null
  let lost=false
  let fail=false
  const io:TableChannel={
    read:async()=>({data:structuredClone(last),tag:revision?String(revision):null}),
    write:async(data,tag)=>{
      if(fail||tag!==(revision?String(revision):null))throw Error('conflict')
      revision++
      last=structuredClone(data)
      if(lost){lost=false;throw Error('reply lost')}
      return String(revision)
    },
    loadLocal:async()=>null,
    saveLocal:async()=>{},
  }
  return {io,lose:()=>{lost=true},fail:()=>{fail=true}}
}
const hold:Move={type:'swap',tiles:[]}

async function invite(io:TableChannel){
  const first=await transact(io,empty,'a',{type:'open',host:0})
  return (await transact(io,first.snap,'b',{type:'join'})).snap
}

it('seats two different devices and makes duplicate invitations harmless',async()=>{
  const {io}=cloud()
  const [girl,boy]=await Promise.all([
    transact(io,empty,'a',{type:'open',host:0}),transact(io,empty,'b',{type:'open',host:1}),
  ])
  expect(girl.accepted).toBe(true)
  expect(boy.accepted).toBe(false)
  expect(girl.snap).toEqual(boy.snap)
  expect(()=>apply(girl.snap.room,'a',{type:'join'})).toThrow()
  const table=apply(girl.snap.room,'b',{type:'join'})
  expect(seatAt(table,'a')).toBe(0)
  expect(seatAt(table,'b')).toBe(1)
  expect(seatAt(table,'c')).toBeNull()
  expect(()=>apply(table,'c',{type:'play',move:hold})).toThrow()
  expect(()=>apply(table,'c',{type:'open',host:1})).toThrow()
  expect(apply(table,'a',{type:'close'}).match).toBeNull()
})

it('keeps simultaneous swaps, recovers a lost ACK and never replays a stale discard',async()=>{
  const net=cloud()
  const base=await invite(net.io)
  const cmd={type:'play' as const,move:hold}
  const [a,b]=await Promise.all([transact(net.io,base,'a',cmd),transact(net.io,base,'b',cmd)])
  expect(a.accepted&&b.accepted).toBe(true)
  const synced=await readTable(net.io,base)
  const game=synced.room!.match!
  expect(game.round.phase).toBe('discard')
  expect(game.steps).toHaveLength(2)
  const first={type:'play' as const,move:{type:'discard' as const,tile:game.round.players[0].hand[0]}}
  net.lose()
  const {accepted,snap}=await transact(net.io,synced,'a',first)
  expect(accepted).toBe(true)
  const duplicate=await transact(net.io,synced,'a',first)
  expect(duplicate.accepted).toBe(false)
  expect(duplicate.snap).toEqual(snap)
  expect(snap.room!.match!.round.players[0].river).toHaveLength(1)
  net.fail()
  const failed=await transact(net.io,snap,'b',{type:'close'})
  expect(failed.accepted).toBe(false)
  expect(failed.snap).toEqual(snap)
})

it('rejects corrupt, illegal, and wrong-version snapshots instead of starting another match',async()=>{
  const g=createMatch()
  expect(()=>unpack({...pack(g),rounds:[{deck:g.deck,steps:[{seat:0,move:{type:'hu'}}]}]})).toThrow()
  expect(()=>unpack({...pack(g),ready:[true,true]})).toThrow()
  const net=cloud()
  const start:Snapshot=await invite(net.io)
  const wire=encode(start.room!)
  expect(()=>decode({...wire,v:7})).toThrow()
  expect(()=>decode({...wire,seats:['a','a']})).toThrow()
  expect(()=>decode({...wire,id:'elsewhere'})).toThrow()
  const another=play(g,0,hold)
  expect(unpack(pack(another))).toEqual(another)
})

it('reconciles only the missing local vote if two concurrent writes were both acknowledged',async()=>{
  const {io}=cloud()
  const {room}=await invite(io)
  const left=apply(room,'a',{type:'play',move:hold})
  const right=apply(room,'b',{type:'play',move:hold})
  expect(missingVote(left,right,'a')).toEqual(hold)
  expect(missingVote(left,right,'b')).toBeNull()
  expect(missingVote(left,right,'c')).toBeNull()
  expect(missingVote(left,{...right,id:'different'},'a')).toBeNull()
  const merged=apply(right,'a',{type:'play',move:missingVote(left,right,'a')!})
  expect(merged.match?.round.phase).toBe('discard')
  expect(missingVote(merged,right,'a')).toBeNull()
  const ended={...merged,match:{...merged.match!,round:{...merged.match!.round,phase:'result' as const}}}
  const a=apply(ended,'a',{type:'play',move:{type:'next'}})
  const b=apply(ended,'b',{type:'play',move:{type:'next'}})
  expect(missingVote(a,b,'a')).toEqual({type:'next'})
  expect(missingVote(b,a,'b')).toEqual({type:'next'})
  expect(missingVote(a,b,'b')).toBeNull()
})
