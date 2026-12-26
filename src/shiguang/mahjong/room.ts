import { canDecideTie, createMatch, HANDS, matchWinner, newId, play, record, totals, type Match, type Move, type Step } from './engine'
import { other, type Seat, type Pair } from './rules'
import type { TableChannel } from '../../vault/tableChannel'

export type LocalMode = 'pass'|'practice'
export interface Summary {
  id: string
  points: Pair<number>
  winner?: Seat|null
  self: Pair<number>
  guns: Pair<number>
  best: Pair<number>
  big: Pair<number>
}
export interface Table {
  id: string
  seats: Pair<string|null>
  host: Seat
  state: 'invite'|'playing'|'closed'
  match: Match|null
  recent: string[]
  history: Summary[]
}
export type Request =
  | {type:'open'; host:Seat}
  | {type:'join'|'close'}
  | {type:'play'; move: Move}
export type Snapshot = { room:Table|null; tag:string|null }
export const empty:Snapshot={room:null,tag:null}

export function summarize(g:Match):Summary{
  const stats:Summary={id:g.id,points:totals(g),winner:matchWinner(g),self:[0,0],guns:[0,0],best:[0,0],big:[0,0]}
  for(const r of [...g.past,record(g)]){
    for(const w of r.wins){
      if(w.self)stats.self[w.seat]++
      else stats.guns[other(w.seat)]++
      stats.best[w.seat]=Math.max(stats.best[w.seat],w.points)
      if(w.points>=4)stats.big[w.seat]++
    }
  }
  return stats
}

// Store just the deal and accepted decisions. Replaying through play() on load
// validates turn order, melds, waits and scores instead of trusting a saved UI.
export function pack(g:Match){
  return {id:g.id,first:g.past[0]?.dealer??g.round.dealer,ready:g.round.ready,
    rounds:[...g.past,record(g)].map(({deck,steps})=>({deck,steps}))}
}

function valid(ok:unknown):asserts ok {
  if(!ok)throw Error('牌局记录无法识别，已保留原记录')
}
export function unpack(raw:unknown):Match{
  const x=raw as ReturnType<typeof pack>
  valid(x&&typeof x.id==='string'&&(x.first===0||x.first===1)&&Array.isArray(x.rounds)&&x.rounds.length<=HANDS+1&&x.rounds.length>0)
  let g=createMatch(x.first,x.rounds[0].deck,x.id)
  for(const [i,r] of x.rounds.entries()){
    valid(Array.isArray(r.deck)&&Array.isArray(r.steps)&&r.steps.length<=300)
    if(i){
      const advance:Move={type:i===HANDS?'decider':'next'}
      g=play(g,0,advance)
      g=play(g,1,advance,r.deck)
    }
    for(const {seat,move} of r.steps as Step[]){
      valid((seat===0||seat===1)&&move.type!=='next'&&move.type!=='decider')
      g=play(g,seat,move)
    }
  }
  valid(Array.isArray(x.ready)&&x.ready.length===2&&x.ready.every(v=>typeof v==='boolean')&&!(x.ready[0]&&x.ready[1]))
  if(x.ready[0]||x.ready[1]){
    const voter:Seat=x.ready[0]?0:1
    g=play(g,voter,{type:canDecideTie(g)?'decider':'next'})
  }
  return g
}

export function encode(t:Table){
  return {...t,v:1,match:t.match?pack(t.match):null}
}
export function decode(value:unknown):Table{
  const o=value as ReturnType<typeof encode>
  valid(o?.v===1&&typeof o.id==='string'&&['invite','playing','closed'].includes(o.state))
  valid((o.host===0||o.host===1)&&Array.isArray(o.seats)&&o.seats.length===2&&o.seats.every(a=>a===null||typeof a==='string'))
  valid(o.seats[o.host]&&Array.isArray(o.history)&&o.history.length<=12&&Array.isArray(o.recent))
  for(const item of o.history){
    valid(typeof item.id==='string')
    valid(item.winner==null||item.winner===0||item.winner===1)
    for(const list of [item.points,item.self,item.guns,item.best,item.big])valid(Array.isArray(list)&&list.length===2&&list.every(Number.isFinite))
  }
  const match=o.match?unpack(o.match):null
  if(o.state==='playing')valid(match&&match.id===o.id&&o.seats[0]&&o.seats[1]&&o.seats[0]!==o.seats[1])
  else valid(!match)
  const history=match?.round.phase==='done'
    ? o.history.map(item=>item.id===match.id?{...item,winner:matchWinner(match)}:item)
    : o.history
  return {id:o.id,seats:o.seats,host:o.host,state:o.state,match,recent:o.recent,history}
}
export function seatAt(room:Table,device:string):Seat|null{
  return room.seats[0]===device?0:room.seats[1]===device?1:null
}
export function complete(room:Table){return room.match?.round.phase==='done'}

export function apply(room:Table|null,device:string,request:Request,op=newId()):Table{
  if(!device)throw Error('请在此设备开启存储')
  if(request.type==='open'){
    if(room&&room.state!=='closed'&&!complete(room))throw Error('已有牌桌，请先回到原桌')
    const seats:Table['seats']=[null,null]
    seats[request.host]=device
    return {id:newId(),seats,host:request.host,state:'invite',match:null,recent:[op],history:room?.history??[]}
  }
  if(!room||room.state==='closed')throw Error('牌桌已收起')
  const who=seatAt(room,device)
  const next:Table={...room,recent:[...room.recent.slice(-7),op]}
  if(request.type==='join'){
    if(room.state!=='invite'||who!==null)throw Error('请在另一台设备上入座')
    const seats:Table['seats']=[...room.seats]
    seats[other(room.host)]=device
    return {...next,seats,state:'playing',match:createMatch(room.host,undefined,room.id)}
  }
  // Both partners can explicitly retire a stranded table after a device change.
  if(request.type==='close')return {...next,match:null,state:'closed'}
  if(request.type!=='play'||!room.match||who===null)throw Error('请在原设备上继续')
  const match=play(room.match,who,request.move)
  if(match.round.phase==='done'){
    const entry=summarize(match)
    next.history=[entry,...room.history.filter(item=>item.id!==match.id)].slice(0,12)
  }
  return {...next,match}
}

export async function readTable(io:TableChannel,last:Snapshot):Promise<Snapshot>{
  const {data,tag}=await io.read(last.tag)
  if(tag===last.tag)return last
  return {room:tag===null?null:decode(data),tag}
}

// A storage service may acknowledge both simultaneous writes. Only merge
// complementary votes for the same hand. Never infer a discard, call or win.
export function missingVote(before:Table|null,after:Table|null,device:string):Move|null{
  if(!before?.match||!after?.match||before.id!==after.id)return null
  const seat=seatAt(before,device)
  if(seat===null||seatAt(after,device)!==seat||before.match.past.length!==after.match.past.length)return null
  const a=before.match.round,b=after.match.round,op=other(seat)
  if(a.phase!==b.phase||before.match.revision!==after.match.revision)return null
  if(a.phase==='swap'&&a.swaps[seat]!==null&&a.swaps[op]===null&&b.swaps[seat]===null&&b.swaps[op]!==null){
    return {type:'swap',tiles:a.swaps[seat]}
  }
  if(a.phase==='result'&&a.ready[seat]&&!a.ready[op]&&!b.ready[seat]&&b.ready[op])return {type:'next'}
  if(canDecideTie(before.match)&&canDecideTie(after.match)&&a.ready[seat]&&!a.ready[op]&&!b.ready[seat]&&b.ready[op])return {type:'decider'}
  return null
}

function compatible(before:Table|null,latest:Table|null,req:Request){
  if(!latest||latest.id!==before?.id ||req.type!=='play')return false
  const m=latest.match,prev=before.match
  if(!m||!prev||m.past.length!==prev.past.length)return false
  return (req.move.type==='swap'&&m.round.phase==='swap')||(req.move.type==='next'&&m.round.phase==='result')||(req.move.type==='decider'&&canDecideTie(m))
}

// Only independent simultaneous decisions are re-applied. If a response was
// lost, the operation ID distinguishes an accepted move from a failed one.
export async function transact(io:TableChannel,base:Snapshot,device:string,req:Request):Promise<{snap:Snapshot;accepted:boolean}>{
  const id=newId()
  let snap=base
  for(let attempt=0;attempt<2;attempt++){
    const next=apply(snap.room,device,req,id)
    try{
      const tag=await io.write(encode(next),snap.tag)
      return {snap:{room:next,tag},accepted:true}
    }catch{
      snap=await readTable(io,snap)
      if(snap.room?.recent.includes(id))return {snap,accepted:true}
      if(!compatible(base.room,snap.room,req))break
    }
  }
  return {snap,accepted:false}
}
