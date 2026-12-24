// @vitest-environment node
import { afterEach, expect, it } from 'vitest'
import { WebSocket } from 'ws'
import { once } from 'node:events'
import { randomBytes, createHmac } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { newId, isTurn, choices } from '../../src/shiguang/mahjong/engine.ts'
import { decide } from '../../src/shiguang/mahjong/strategy.ts'
import { apply, encode, decode } from '../../src/shiguang/mahjong/room.ts'
import { command, createTable, diskStore, viewRoom } from './table.mjs'
import { createService } from './service.mjs'
import { runtime } from './runtime.mjs'

const key = randomBytes(32).toString('hex')
const origin = 'https://table.test'
const players = [newId(),newId()]
const cleanup = []
afterEach(async()=>{while(cleanup.length)await cleanup.pop()()})

function fixtureStore() {
  const folder=mkdtempSync(join(tmpdir(),'sg-mahjong-'))
  cleanup.push(()=>rmSync(folder,{recursive:true,force:true}))
  const file=join(folder,'table.bin')
  return {file,store:diskStore(file,key)}
}
function ticket(device,expire=60) {
  const exp=Math.floor(Date.now()/1000)+expire,nonce=newId()
  const mac=createHmac('sha256',Buffer.from(key,'hex')).update(['mj1',device,exp,nonce].join('.')).digest('hex')
  return [exp,nonce,mac].join('.')
}

it('binds loopback by default and requires a writable CFS mount for managed hosting', () => {
  const {file}=fixtureStore()
  const env={MAHJONG_TICKET_KEY:key, MAHJONG_DATA_KEY:randomBytes(32).toString('hex'), MAHJONG_ORIGINS:origin, MAHJONG_FILE:file}
  expect(runtime(env)).toMatchObject({host:'127.0.0.1',port:8787,file})
  const cloud={...env,MAHJONG_RUNTIME:'cloudbase'}
  const mount='152 21 0:65 / /data rw,relatime - nfs4 fixture:/table rw'
  expect(runtime(cloud,mount)).toMatchObject({host:'0.0.0.0',port:8080,file:'/data/mahjong.bin'})
  for(const invalid of ['',mount.replace('nfs4','tmpfs'),mount.replace('rw,','ro,'),mount.replace('/data','/data2')]){
    expect(()=>runtime(cloud,invalid)).toThrow('CFS')
  }
  expect(()=>runtime({...cloud,MAHJONG_ORIGINS:'http://localhost'},mount)).toThrow('HTTPS')
  expect(()=>runtime({...cloud,MAHJONG_DATA_KEY:key},mount)).toThrow('separate')
})

it('does not overwrite a newer encrypted table or another writer’s temporary file', () => {
  const {file,store}=fixtureStore()
  const first=createTable(store), stale=createTable(diskStore(file,key))
  const start=t=>t.commit(players[0],{op:newId(),base:t.snapshot(players[0]).tag,request:{type:'open',host:0}})
  expect(start(first)).toBe('ok')
  const original=readFileSync(file)
  expect(start(stale)).toBe('storage')
  expect(readFileSync(file)).toEqual(original)
  const restored=createTable(diskStore(file,key))
  expect(restored.snapshot(players[0]).room).toEqual(first.snapshot(players[0]).room)
  writeFileSync(file+'.next','unfinished')
  expect(()=>diskStore(file,key).read()).toThrow('interrupted')
  expect(restored.commit(players[1],{op:newId(),base:restored.snapshot(players[1]).tag,request:{type:'join'}})).toBe('storage')
  expect(readFileSync(file+'.next','utf8')).toBe('unfinished')
  expect(readFileSync(file)).toEqual(original)
})
async function serve(store) {
  const s=createService({origins:[origin],ticketKey:key,store})
  cleanup.push(()=>s.close())
  s.server.listen(0,'127.0.0.1')
  await once(s.server,'listening')
  return 'ws://127.0.0.1:'+s.server.address().port+'/mahjong'
}
async function open(url,device,token=ticket(device)){
  const ws=new WebSocket(url,{origin})
  await once(ws,'open')
  const reply=once(ws,'message')
  ws.send(JSON.stringify({type:'hello',device,ticket:token}))
  return {ws,init:JSON.parse((await reply)[0])}
}
async function rejectHello(url,device,token){
  const ws=new WebSocket(url,{origin})
  await once(ws,'open')
  const closed=once(ws,'close')
  ws.send(JSON.stringify({type:'hello',device,ticket:token}))
  expect((await closed)[0]).toBe(1008)
}
async function send(ws,base,request,peer,op=newId()) {
  const next=once(ws,'message')
  const remote=peer&&once(peer,'message')
  ws.send(JSON.stringify({type:'act',op,base,request}))
  const reply=JSON.parse((await next)[0])
  expect(reply.op).toBe(op)
  if(remote){
    const view=JSON.parse((await remote)[0])
    expect(view.tag).toBe(reply.tag)
    return [reply,view]
  }
  return reply
}

it('requires exact origins and a fresh, device-bound, authenticated ticket',async()=>{
  const url=await serve(fixtureStore().store)
  const [a,b]=players,t=ticket(a)
  const bad=new WebSocket(url,{origin:'https://other.test'})
  expect(String((await once(bad,'error'))[0])).toContain('403')
  await rejectHello(url,b,t)
  await rejectHello(url,a,ticket(a,-1))
  await rejectHello(url,a,'invalid')
  const {init}=await open(url,a,t)
  expect(init.room).toBeNull()
  await rejectHello(url,a,t)
})

it('pushes both views, serializes simultaneous votes and never replays stale actions',async()=>{
  const {file,store}=fixtureStore()
  const url=await serve(store)
  const a=await open(url,players[0]),b=await open(url,players[1])
  const [invite]=await send(a.ws,a.init.tag,{type:'open',host:0},b.ws)
  const [guest,host]=await send(b.ws,invite.tag,{type:'join'},a.ws)
  expect(host.room.seats).toEqual([players[0],'occupied'])
  expect(guest.room.seats).toEqual(['occupied',players[1]])
  const hand=host.room.match.round.players[0].hand
  expect(hand).toHaveLength(14)
  expect(guest.room.match.round.players[0].hand).toEqual(hand.map((_,i)=>-1-i))
  expect(host.room.match.deck.every(t=>t<0)).toBe(true)
  const plays=move=>({type:'play',move})
  const no=plays({type:'swap',tiles:[]})
  const [,seen]=await send(a.ws,host.tag,no,b.ws)
  expect(seen.room.match.steps).toEqual([{seat:0,move:{type:'swap'}}])
  const [ready]=await send(b.ws,guest.tag,no,a.ws)
  expect(ready.room.match.round.phase).toBe('discard')
  const drop=plays({type:'discard',tile:hand[0]})
  expect((await send(b.ws,ready.tag,drop)).result).toBe('illegal')
  expect((await send(a.ws,ready.tag,plays({type:'discard',tile:136}))).result).toBe('invalid')
  const id=newId()
  const [played]=await send(a.ws,ready.tag,drop,b.ws,id)
  expect((await send(a.ws,ready.tag,drop,null,id)).result).toBe('duplicate')
  expect((await send(a.ws,ready.tag,drop)).result).toBe('stale')
  const spectator=await open(url,newId())
  expect(spectator.init.room.match).toBeNull()
  expect(readFileSync(file).includes(Buffer.from(players[0]))).toBe(false)
  const restart=await serve(store)
  const restored=await open(restart,players[0])
  expect(restored.init.room).toEqual(played.room)
  expect(restored.init.tag).not.toBe(played.tag)
})

it('keeps the original state when persistence fails and refuses a corrupt or wrongly keyed save',()=>{
  const {file,store}=fixtureStore()
  const game=createTable({read:()=>null,save(){throw Error('disk full')}})
  const first=game.snapshot(players[0])
  expect(game.commit(players[0],{op:newId(),base:first.tag,request:{type:'open',host:0}})).toBe('storage')
  expect(game.snapshot(players[0])).toEqual(first)
  store.save(apply(null,players[0],{type:'open',host:0}))
  expect(()=>diskStore(file,randomBytes(32).toString('hex')).read()).toThrow()
  writeFileSync(file,'bad save')
  expect(()=>createTable(store)).toThrow()
  expect(command({type:'play',move:{type:'pong',tile:5,deck:[1]}})).toEqual({type:'play',move:{type:'pong'}})
  expect(command({type:'open',host:3})).toBeNull()
})

it('plays four hands with only seat-specific views and reveals the deal for replay only after settlement',()=>{
  let room=apply(apply(null,players[0],{type:'open',host:0}),players[1],{type:'join'})
  for(let step=0;step<1500 && room.match.round.phase!=='done';step++){
    const g=room.match,r=g.round,s=r.actor
    const projected=viewRoom(room,players[s]).match
    expect(isTurn(projected.round,s)).toBe(true)
    expect(choices(projected.round)).toEqual(choices(r))
    const view=projected.round
    if(r.phase==='result')expect(projected).toEqual(g)
    else{
      expect(view.wall.every(t=>t<0)).toBe(true)
      expect(projected.deck.filter(t=>t>=0)).toHaveLength(r.drawn!==null?1:0)
      if(!r.wins.some(w=>w.seat===1-s)){
        expect(view.players[1-s].hand.every(t=>t<0)).toBe(true)
        const concealed=view.players[1-s].melds.filter(m=>m.kind==='concealed').flatMap(m=>m.tiles)
        expect(concealed.every(t=>t<0)).toBe(true)
        expect(new Set(concealed).size).toBe(concealed.length)
      }
    }
    const move=decide(projected,s)
    room=apply(room,players[s],{type:'play',move})
  }
  expect(room.match.round.phase).toBe('done')
  expect(decode(encode(room))).toEqual(room)
  expect(viewRoom(room,newId()).match).toBeNull()
  expect(viewRoom(room,players[0]).match).toEqual(room.match)
})
