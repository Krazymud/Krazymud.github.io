import { expect, it, vi } from 'vitest'
import { IDBFactory } from 'fake-indexeddb'
import { deal, play, type Table } from './game'
import { modes, seats, faces, score } from './rules'
import { suggest } from './strategy'
import { view } from './protocol'
import { atStep, recordHand, statistics } from './replay'
import { archive, historyLimit } from './archive'
import { earned, collect, tables, type Honors } from './honors'
import { breakdown, contributes } from './breakdown'

function deck(seed: number) {
  const tiles = faces.flatMap(tile=>[tile,tile,tile,tile])
  for(let i=tiles.length-1;i>0;i--) {
    seed=seed*16807%2147483647
    const j=seed%(i+1)
    ;[tiles[i],tiles[j]]=[tiles[j],tiles[i]]
  }
  return tiles
}

it.each(modes)('%s 每个座位回放只含自己的起手及摸牌，逐步还原牌局',mode=>{
  let game=deal(mode,undefined,deck(1417))
  for (let n=0;n<4;n++){
    const frames: Table[]=[game]
    while(!game.result && frames.length<400){
      game=play(game,suggest(game))
      frames.push(game)
    }
    expect(game.result).toBeTruthy()
    for(const seat of seats){
      const record=recordHand(game,seat,false)
      expect(record.initial).toEqual(game.initial[seat])
      expect(record.steps.filter(s=>s.kind==='摸').every(s=>s.seat===seat ? s.tile>=0 : s.tile===-1)).toBe(true)
      expect(record.steps.filter(s=>s.kind==='暗杠' && s.seat!==seat).every(s=>s.tile===-1)).toBe(true)
      expect(atStep(record,0).hand).toEqual(game.initial[seat])
      for(const t of frames){
        const count=t.history.length+t.draws.length+Number(t.result?.method==='流局')
        const frame=atStep(record,count)
        const publicView=view(t,seat)
        expect(frame.hand).toEqual(t.players[seat].hand)
        expect(frame.rivers).toEqual(t.players.map(p=>p.river))
        expect(frame.remaining).toBe(t.wall.length)
        expect(frame.melds[seat]).toEqual(t.players[seat].melds)
        if(!t.result)expect(frame.melds).toEqual(publicView.players.map(p=>p.melds))
      }
      const groups=breakdown(record)
      if(record.winning){
        const all=[...record.winning.hand,...record.winning.melds.flatMap(m=>m.tiles)].sort()
        expect(groups.flatMap(g=>g.tiles.map(t=>t.original)).sort()).toEqual(all)
        expect(groups.flatMap(g=>g.tiles).filter(t=>t.winning)).toHaveLength(1)
      }
    }
    game=deal(mode,game,deck(199+n))
  }
},20000)

it('活局无法生成牌谱，明细不会出现在实时快照里',()=>{
  const t=deal('red')
  expect(()=>recordHand(t,1,false)).toThrow('未结算')
  const v=view(t,1)
  for (const key of ['initial','draws','wall','steps','winning']) expect(v).not.toHaveProperty(key)
})

function won() {
  const t=deal('red')
  t.players[0].hand=[0,0,0,1,2,3,4,5,6,7,8,8,8,31]
  return recordHand(play(t,{kind:'胡'}),0,true)
}

it('同桌连胜需连续记录，离桌不误并，徽章跨40局保留且清空时移除',async()=>{
  vi.stubGlobal('indexedDB',new IDBFactory())
  try {
    const base=won()
    const rows=Array.from({length:4},(_,i)=>({...base,id:'win'+i,series:{...base.series!,number:i+1},started:30+i}))
    const other={...won(),started:2}
    expect(tables([...rows,other])).toHaveLength(2)
    expect(earned(collect({},rows.slice(1)),'名列榜首','练习')).toBeUndefined()
    expect(earned(collect({},[rows[0],rows[2],rows[3]]),'三连捷','练习')).toBeUndefined()
    let h:Honors={}
    await archive(rows,v=>h=v)
    expect(earned(h,'三连捷','练习')).toBe(32)
    expect(earned(h,'名列榜首','练习')).toBe(33)
    expect(earned(h,'九莲宝灯','联机')).toBeUndefined()
    await archive(Array.from({length:43},(_,i)=>({...won(),id:'loss'+i,you:1,started:i+99})))
    const rest=await archive([],v=>h=v)
    expect(rest.every(r=>r.you===1)).toBe(true)
    expect(earned(h,'九莲宝灯','练习')).toBe(30)
    await archive('clear',v=>h=v)
    expect(h).toEqual({})
  } finally { vi.unstubAllGlobals() }
})

it('九莲宝灯按红中实际替牌拆分，切换展示保留原牌，七对与特殊叠加正常',()=>{
  const record=won()
  expect(record.result.win?.points).toBe(24)
  const marked=breakdown(record).flatMap(g=>g.tiles).find(t=>t.original===31)
  expect(marked?.face).toBe(record.result.win?.wild[0])
  expect(marked?.winning).toBe(true)
  const t=deal('big')
  t.players[0].hand=[27,27,27,27,28,28,28,28,29,29,29,29,30,30]
  const replay=recordHand(play(t,{kind:'胡'}),0,false)
  const groups=breakdown(replay)
  expect(groups.filter(g=>g.kind==='四张')).toHaveLength(3)
  expect(groups.flatMap(g=>g.tiles.filter(tile=>contributes('三龙七',g,tile)))).toHaveLength(12)
  expect(replay.result.win?.parts.map(x=>x.name)).toContain('小四喜')
})

it('暗杠保留四张，抢杠时从原碰牌者手中扣一张，不升级为杠',()=>{
  const r=won()
  r.initial=[5,5,5,5,9,9,9,10,11,12,13,14,15]
  r.steps=[{seat:0,kind:'摸',tile:16},{seat:0,kind:'暗杠',tile:5},{seat:0,kind:'摸',tile:9},
    {seat:0,kind:'打',tile:16},{seat:1,kind:'打',tile:2},{seat:2,kind:'碰',tile:2},
    {seat:2,kind:'打',tile:3},{seat:0,kind:'打',tile:10},{seat:1,kind:'暗杠',tile:-1}]
  expect(atStep(r,3).melds[0][0].tiles).toEqual([5,5,5,5])
  expect(atStep(r,9).melds[1][0].tiles).toEqual([-1,-1,-1,-1])
  expect(atStep(r,6).rivers[1]).toEqual([])
  r.steps=[{seat:1,kind:'打',tile:9},{seat:0,kind:'碰',tile:9},{seat:0,kind:'打',tile:10},
    {seat:0,kind:'摸',tile:11},{seat:1,kind:'胡',tile:9}]
  r.result.method='抢杠胡'
  r.source=0
  expect(atStep(r,5).melds[0][0]).toEqual({kind:'碰',tiles:[9,9,9]})
  expect(atStep(r,5).hand).not.toContain(9)
  r.steps[4]={seat:0,kind:'补杠',tile:9}
  expect(atStep(r,5).melds[0][0]).toEqual({kind:'补杠',tiles:[9,9,9,9]})
})

it('流局展示无赢家，四家和牌率和点炮分数按各自视角统计',()=>{
  const g=deal('classic')
  g.wall=[]
  g.players[0].hand[13]=27
  for (const p of g.players.slice(1)) p.hand=[0,1,4,7,10,11,12,15,18,21,24,28,33]
  const drawn=recordHand(play(g,{kind:'打',index:13}),0,false)
  expect(drawn.result.winner).toBeNull()
  expect(drawn.steps.at(-1)?.kind).toBe('流局')
  expect(breakdown(drawn)).toEqual([])
  const discard=won()
  discard.source=0
  discard.result={method:'点炮',winner:2,delta:[-4,0,4,0],win:score([0,0,1,1,2,2,9,9,10,10,11,11,27,27],[],'classic',false)}
  expect(statistics([drawn,discard,won()])).toEqual({hands:3,wins:1,self:1,dealtIn:1,draws:1,points:68})
})

it('本机归档跨刷新去重，保留最近40局，清空后不再读回',async()=>{
  vi.stubGlobal('indexedDB',new IDBFactory())
  try{
    const r=won()
    const records=Array.from({length:45},(_,i)=>({...r,id:'round'+i,started:i}))
    await Promise.all([archive(records.slice(0,22)),archive(records.slice(22))])
    await archive([records[44]])
    const recent=await archive()
    expect(recent).toHaveLength(historyLimit)
    expect(recent[0].started).toBe(44)
    expect(recent.at(-1)?.started).toBe(5)
    expect(JSON.stringify(recent)).not.toMatch(/"token"|"code"|"wall"|"members"/)
    await archive('clear')
    expect(await archive()).toEqual([])
  } finally {vi.unstubAllGlobals()}
})
