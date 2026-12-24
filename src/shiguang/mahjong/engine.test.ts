// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { choices, createMatch, isTurn, play, publicWaits, record, replay, shuffled, totals, type Match, type Move } from './engine'
import { face, other, terminals, type Seat } from './rules'
import { pack, unpack } from './room'
import { decide } from './strategy'
import { cueBetween, cueSamples } from './tableAudio'

// The remaining tiles are deterministic. Duplicates here are faces, not IDs.
function dealt(dealer:number[],guest:number[],draws:number[]=[],tail:number[]=[]){
  const supply=Array.from({length:136},(_,i)=>i)
  const take=(f:number)=>{
    const i=supply.findIndex(t=>face(t)===f)
    if(i<0)throw Error('fifth copy')
    return supply.splice(i,1)[0]
  }
  const first=Array.from({length:27},(_,i)=>take((i%2?guest:dealer)[i>>1]))
  const start=draws.map(take),end=tail.map(take)
  return [...first,...start,...supply,...end.reverse()]
}
const guard=[0,1,2,3,4,5,6,7,8,8,8,11,12,13]
const chase=[7,9,9,12,13,13,14,15,15,16,16,17,21]
const no:Move={type:'swap',tiles:[]}
const hu:Move={type:'hu'}
const move=(g:Match,m:Move)=>play(g,g.round.actor,m)
const begin=(deck:number[])=>move(move(createMatch(0,deck),no),no)
function drop(g:Match,f:number){
  const tile=g.round.players[g.round.actor].hand.find(t=>face(t)===f)
  if(tile==null)throw Error('missing')
  return move(g,{type:'discard',tile})
}
function checkTiles(g:Match){
  const r=g.round
  const all=[...r.wall,...r.wins.map(w=>w.tile)]
  r.players.forEach((p,i)=>{
    const extra=(r.phase==='swap'&&r.dealer===i)||(r.phase==='discard'&&r.actor===i)||(r.phase==='rob'&&r.actor!==i)
    expect(p.hand.length+p.melds.length*3).toBe(13+Number(extra))
    all.push(...p.hand,...p.melds.flatMap(m=>m.tiles),...p.river.filter(x=>!x.taken).map(x=>x.tile))
  })
  if(all.length!==136||new Set(all).size!==136)throw Error('A tile was lost or duplicated')
}
function counter(){
  const g=begin(dealt(guard,chase,[10,13,17]))
  const claimed=move(drop(g,13),{type:'pong'})
  expect(claimed.round.wall).toHaveLength(109)
  const first=move(drop(claimed,21),hu)
  expect(first.round.phase).toBe('chase')
  expect(first.round.wins[0].points).toBe(3)
  expect(publicWaits(first.round,0).map(w=>w.face)).toEqual([10,13])
  return move(first,{type:'chase'})
}
describe('双人麻将 · 正宗场',()=>{
  it('deals the complete wall, requires valid simultaneous choices and never exchanges a single vote',()=>{
    const deck=shuffled()
    expect(deck).toHaveLength(136)
    expect(new Set(deck).size).toBe(136)
    const g=createMatch(0,dealt(guard,chase))
    const p=g.round.players[0].hand
    expect(()=>play(g,0,{type:'swap',tiles:[p[0],p[0],p[0]]})).toThrow()
    expect(()=>play(g,0,{type:'swap',tiles:[p[0],p[1],p.at(-1)!]})).toThrow()
    const a=play(g,0,{type:'swap',tiles:p.slice(0,3)})
    expect(a.round.players).toEqual(g.round.players)
    expect(()=>play(a,0,no)).toThrow()
    const b=play(a,1,no)
    expect(b.round.players).toEqual(g.round.players)
    expect(b.round.swaps).toEqual([[],[]])
    expect(b.round.actor).toBe(0)
    expect(()=>play(b,1,{type:'discard',tile:b.round.players[1].hand[0]})).toThrow()
    expect(()=>play(b,0,{type:'discard',tile:b.round.players[1].hand[0]})).toThrow()
    expect(()=>move(b,{type:'pong'})).toThrow()
    expect(()=>move(b,{type:'kong',face:0})).toThrow()
    expect(()=>move(b,{type:'chow'} as unknown as Move)).toThrow()
    checkTiles(b)
  })
  it('can switch three honor tiles without leaking or creating copies',()=>{
    const g=createMatch(0,dealt([...terminals,31],chase))
    const a=g.round.players[0].hand.filter(t=>face(t)>=27).slice(0,3)
    const b=g.round.players[1].hand.filter(t=>face(t)<18&&face(t)>=9).slice(0,3)
    const done=play(play(g,1,{type:'swap',tiles:b}),0,{type:'swap',tiles:a})
    expect(done.round.players[0].hand).toEqual(expect.arrayContaining(b))
    expect(done.round.players[1].hand).toEqual(expect.arrayContaining(a))
    expect(g.round.players[0].hand).toEqual(expect.arrayContaining(a))
    checkTiles(done)
  })
  it('robs a supplemental kong before charging or drawing it, retaining the first win',()=>{
    const g=counter()
    expect(g.used).toEqual([false,true])
    expect(g.round.chaseTurns).toBe(0)
    const rob=move(g,{type:'kong',face:13})
    expect(rob.round.phase).toBe('rob')
    expect(cueBetween(g,rob)).toBeNull()
    expect(choices(rob.round).hu?.points).toBe(2)
    checkTiles(rob)
    const won=move(rob,hu)
    expect(cueBetween(rob,won)).toMatchObject({seat:0,call:'抢杠胡'})
    expect(cueBetween(won,won)).toBeNull()
    expect(cueBetween(null,won)).toBeNull()
    expect(won.round.wall).toHaveLength(g.round.wall.length)
    expect(won.round.players[1].melds[0].kind).toBe('pong')
    expect(won.round.wins[1].source).toBe('抢杠')
    expect(won.round.points).toEqual([5,0])
    checkTiles(won)
    const passed=move(rob,{type:'pass'})
    expect(cueBetween(rob,passed)).toEqual({seat:1,call:'杠',added:true})
    expect(passed.round.players[1].melds[0].kind).toBe('added')
    expect(passed.round.points).toEqual([3,1])
    expect(passed.round.drawn).toBe(g.round.wall.at(-1))
    expect(passed.round.chaseTurns).toBe(0)
    checkTiles(passed)
  })
  it('leaves the last five in the rack to make a three-sided pure wait with a root',()=>{
    const r=drop(counter(),7)
    expect(publicWaits(r.round,1).map(w=>w.face)).toEqual([11,14,17])
    const end=move(drop(r,17),hu)
    expect(end.round.finish).toBe('追胡成功')
    expect(end.round.points).toEqual([3,8])
    expect(end.round.wins[1].patterns).toEqual(['清一色','带根'])
    expect(()=>move(end,hu)).toThrow()
    expect(replay(record(end)).at(-1)?.points).toEqual(end.round.points)
    expect(unpack(pack(end))).toEqual(end)
    checkTiles(end)
  })
  it('charges exactly one kong, replaces from the tail, and can win on the replacement',()=>{
    const before=begin(dealt([31,31,31,31,0,1,2,3,4,5,6,7,8,32],chase,[],[32]))
    const g=move(before,{type:'kong',face:31})
    expect(cueBetween(before,g)).toEqual({seat:0,call:'杠'})
    expect(cueBetween(g,move(g,hu))).toMatchObject({seat:0,call:'自摸'})
    expect(g.round.points).toEqual([2,0])
    expect(g.round.afterKong).toBe(true)
    expect(g.round.drawn).toBe(before.round.wall.at(-1))
    expect(choices(g.round).hu?.patterns).toContain('杠上花')
    checkTiles(g)
    const h=drop(begin(dealt(guard,[...chase.slice(0,-1),13])),13)
    const k=move(h,{type:'kong',face:13})
    expect(k.round.points).toEqual([0,1])
    expect(k.round.players[1].melds[0].tiles).toHaveLength(4)
    expect(k.round.drawn).toBe(h.round.wall.at(-1))
    checkTiles(k)
  })
  it('lets the sixth final discard win but never grants a seventh turn',()=>{
    const r=drop(counter(),7)
    r.round.chaseTurns=11
    const reply=drop(r,17)
    expect(reply.round.phase).toBe('reply')
    expect(choices(reply.round)).toMatchObject({pong:false,kongs:[]})
    expect(move(reply,hu).round.finish).toBe('追胡成功')
    const done=move(reply,{type:'pass'})
    expect(done.round.finish).toBe('六巡已尽')
    checkTiles(done)
  })
  it('finishes a long wall with all calls declined, does not draw a non-existent tile',()=>{
    let g=begin(dealt(guard,chase))
    while(g.round.phase!=='result'){
      const r=g.round
      g=move(g,r.phase==='reply'?{type:'pass'}:{type:'discard',tile:r.players[r.actor].hand.at(-1)!})
      checkTiles(g)
    }
    expect(g.round.wall).toEqual([])
    expect(g.round.finish).toBe('流局')
  })
  it('alternates dealers and reproduces all four scores, including already spent tokens',()=>{
    let g=createMatch(1)
    for(let i=0;i<1500&&g.round.phase!=='done';i++){
      const s:Seat=g.round.actor
      expect(isTurn(g.round,s)).toBe(true)
      g=play(g,s,decide(g,s))
      checkTiles(g)
    }
    expect(g.round.phase).toBe('done')
    const rows=[...g.past,record(g)]
    expect(rows.map(r=>r.dealer)).toEqual([1,0,1,0])
    for(const row of rows)expect(replay(row).at(-1)?.points).toEqual(row.points)
    const recovered=unpack(pack(g))
    expect(totals(recovered)).toEqual(totals(g))
    expect(recovered.used).toEqual(g.used)
    expect(rows.filter(r=>r.steps.some(s=>s.move.type==='chase'))).toHaveLength(g.used.filter(Boolean).length)
    expect(other(g.round.actor)).toBe(g.round.dealer)
  })
})

it('uses the caller’s voice and separate effect, avoids extra chatter on small wins',()=>{
  const first=begin(dealt(guard,chase))
  const offered=drop(first,13)
  const pong=move(offered,{type:'pong'})
  expect(cueBetween(offered,pong)).toEqual({seat:1,call:'碰'})
  const preview=cueSamples({seat:1,call:'碰'},true)
  expect(preview.map(s=>s.name)).toEqual(['bamboo','pong'])
  expect(cueSamples({seat:0,call:'胡了'},true).map(s=>s.name)).toEqual(['jade','hu','mew'])
  expect(cueSamples({seat:0,call:'自摸',big:true},true).map(s=>s.name)).toEqual(['jade','hu','mew'])
  expect(cueSamples({seat:0,call:'胡了',big:true},true)[0].slot).toBe(5)
  expect(cueSamples({seat:0,call:'自摸',big:true},true)[0].slot).toBe(6)
  expect(cueSamples({seat:1,call:'抢杠胡',big:true},true)[0].slot).toBe(4)
  expect(cueSamples({seat:1,call:'杠',added:true},true)[0].slot).toBe(7)
})
