// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { advanceDraw, beginDraw, leaders, nextDrawEvent, revealMs, rollTimeout, throwFor, type RollPair } from '../mahjong/dealer.ts'
import { deal, lastHand, roundName, wind } from '../mahjong/game.ts'
import type { Session } from '../mahjong/protocol.ts'
import { seats } from '../mahjong/rules.ts'
import { RoomService } from './rooms.ts'

function roomWith(players:number, pair:RollPair) {
  const server = new RoomService(pair)
  const create=(cmd:object,now=0)=>{
    const result=server.request(cmd,now)
    if(!('session' in result)) throw Error('Missing seat')
    return result.session
  }
  const host=create({op:'create',mode:'big'})
  const keys:Session[]=[host]
  const call=(seat:number,now:number,op:string,args={})=>server.request({...keys[seat],op,...args},now).room!
  const poll=(seat:number,now:number)=>call(seat,now,'poll')
  for(let i=1;i<players;i++){
    keys.push(create({op:'join',code:host.code}))
    call(i,0,'ready',{ready:true})
  }
  const start=call(0,0,'start',{version:poll(0,0).version,leadIn:3650})
  const roll=(seat:number,now:number,round=1,extra={})=>call(seat,now,'roll',{id:start.draw!.id,round,...extra})
  return {keys,start,server,create,roll,poll,call}
}

describe('开桌定庄',()=>{
  it('并发投骰互不覆盖，前端不能自选点数、代人操作或刷结果',()=>{
    const order:number[]=[]
    const {start,roll,poll,call}=roomWith(4,i=>{order.push(i);return [i+1,4]})
    expect(start.table).toBeNull()
    expect(start.seconds).toBeNull()
    expect(start.opening).toBeUndefined()
    expect(start.draw?.rolls).toEqual([null,null,null,null])
    const first=roll(2,45,1,{seat:0,dice:[6,6],version:start.version})
    expect(first.draw?.rolls[2]).toMatchObject({dice:[3,4],automatic:false})
    expect(first.draw?.rolls[0]).toBeNull()
    expect(roll(2,120).version).toBe(first.version)
    expect(poll(2,125).draw?.rolls).toEqual(first.draw?.rolls)
    for(const seat of [1,0,3])roll(seat,130,1,{version:start.version})
    expect(order).toEqual([2,1,0,3])
    expect(poll(0,130+revealMs-1).table).toBeNull()
    const game=poll(3,130+revealMs)
    expect(game.opening).toEqual({duration:3650,left:3650})
    expect(game.seconds).toBe(45)
    expect(game.draw).toBeUndefined()
    expect(game.table).toMatchObject({dealer:3,turn:3,remaining:83,series:{number:1,firstDraw:{winner:3}}})
    expect(game.table!.players.map(p=>p.hand.length)).toEqual([13,13,13,14])
    expect(game.table!.players.slice(0,3).every(p=>p.hand.every(n=>n<0))).toBe(true)
    expect(poll(0,3000).table!.choices).toEqual([])
    expect(()=>roll(3,3040)).toThrow('已结束')
    expect(()=>call(0,3100,'play',{version:game.version,move:{kind:'打',index:0}})).toThrow('回合')
    expect(call(3,3101,'play',{version:game.version,move:{kind:'打',index:0}}).table!.history[0].seat).toBe(3)
  })

  it('仅最高点并列者进入下一轮，支持连续同点，旧轮消息失效',()=>{
    const {roll,poll}=roomWith(4,(i,r)=>r===1?[i<2?5:6,5]:r===2?[1,2]:[1,i])
    for(const seat of seats)roll(seat,50)
    expect(leaders(poll(1,55).draw!)).toEqual([2,3])
    const next=50+revealMs
    expect(poll(1,next).draw).toMatchObject({round:2,eligible:[2,3],tiedAt:11})
    expect(()=>roll(1,next,2)).toThrow('并列')
    expect(()=>roll(2,next,1)).toThrow('已结束')
    roll(2,next,2)
    roll(3,next,2)
    const third=next+revealMs
    expect(poll(0,third).draw).toMatchObject({round:3,eligible:[2,3],tiedAt:3})
    roll(3,third,3)
    roll(2,third,3)
    const result=poll(0,third+revealMs).table!
    expect(result.dealer).toBe(3)
    expect(result.series?.firstDraw?.rolls.map(r=>r.round)).toEqual([1,1,3,3])
    expect(result.series?.firstDraw?.previous?.map(r=>[r.seat,r.round,r.dice])).toEqual([
      [2,1,[6,5]],[3,1,[6,5]],[2,2,[1,2]],[3,2,[1,2]],
    ])
    expect(roundName(result)).toBe('东一局')
  })

  it('未摇玩家有独立等待时间，空座先摇，掉线后回桌保留原点数',()=>{
    const {start,roll,poll,server,keys}=roomWith(2,i=>[6-i,2])
    expect(server.untilChange(keys[0].code,0)).toBeLessThan(1800)
    roll(0,130)
    const soon=poll(0,1800)
    expect(soon.draw?.rolls.map(r=>r?.automatic??null)).toEqual([false,null,true,true])
    expect(poll(1,rollTimeout-1).draw?.rolls[1]).toBeNull()
    const done=poll(0,rollTimeout)
    expect(done.draw?.rolls[1]).toMatchObject({automatic:true,dice:[5,2]})
    expect(roll(1,rollTimeout+1).draw?.rolls).toEqual(done.draw?.rolls)
    expect(server.untilChange(keys[0].code,rollTimeout+1)).toBe(revealMs-1)
    expect(poll(0,rollTimeout+revealMs).table?.dealer).toBe(0)
    expect(start.draw?.rolls.every(r=>r===null)).toBe(true)
  })

  it('预备阶段锁座、锁局数、不发底牌，旁观和退出令牌不能投骰',()=>{
    const {keys,server,start,call,roll,create,poll}=roomWith(2,i=>[i+1,2])
    const code=keys[0].code
    expect(()=>server.request({op:'join',code},1)).toThrow('已经开局')
    const watcher=create({op:'join',code,allowWatch:true},3)
    const observation=server.request({...watcher,op:'poll'},4).room!
    expect(observation.watching?.publicTable).toBeNull()
    expect(observation.draw?.id).toEqual(start.draw?.id)
    expect(JSON.stringify(observation)).not.toMatch(/"hand"|"token"|"arrival"|"wall"/)
    expect(()=>server.request({...watcher,op:'roll',round:1,id:start.draw!.id},5)).toThrow('观战')
    for (const [op,seat,args] of [['length',0,{limit:8}],['profile',1,{avatar:4,name:'x'}],['ready',1,{ready:false}],
      ['start',0,{version:start.version}],['play',0,{version:start.version,move:{kind:'打',index:0}}]] as const) {
      expect(()=>call(seat,8,op,args)).toThrow()
    }
    call(0,30,'leave')
    expect(()=>roll(0,31)).toThrow('座位')
    expect(poll(1,40).owner).toBe(1)
    roll(1,46)
    expect(poll(1,1500).draw?.rolls[0]?.automatic).toBe(true)
    expect(poll(1,1500+revealMs).table?.dealer).toBe(3)
  })

  it('四个真人全程只打牌和过牌，摸尽后原庄继续先打，其他人风位不变',()=>{
    const {roll,call,poll}=roomWith(4,i=>[i===2?6:2,4])
    for(const seat of seats)roll(seat,1)
    let now=revealMs+1
    let room=poll(2,now)
    const first=room.table!
    expect(first.dealer).toBe(2)
    // Discard each draw, passing every claim, including legal wins.
    for(let step=0;!room.table!.result && step<400;step++) {
      const {turn,offer}=room.table!
      const move=offer ? {kind:'过'} : {kind:'打',index:13}
      room=call(turn,++now,'play',{version:room.version,move})
    }
    expect(room.table!.remaining).toBe(0)
    expect(room.table!.result).toMatchObject({method:'流局',winner:null,delta:[0,0,0,0]})
    expect(room.table!.history.at(-1)?.seat).not.toBe(first.dealer)
    for(const seat of [1,2,3])room=call(seat,++now,'ready',{ready:true})
    const next=call(0,++now,'next',{version:room.version})
    expect(next.draw).toBeUndefined()
    expect(next.table!.series).toMatchObject({id:first.series!.id,number:2,limit:4})
    for(const seat of seats){
      const t=poll(seat,++now).table!
      expect(t.dealer).toBe(first.dealer)
      expect(wind(t,seat)).toBe(wind(first,seat))
      expect(t.turn).toBe(first.dealer)
      expect(t.players[seat].hand.length).toBe(seat===first.dealer?14:13)
      expect(t.choices.some(m=>m.kind==='打')).toBe(seat===first.dealer)
      expect(t.points).toEqual(first.points)
    }
  })

  it('赢家接庄、流局连庄，打满四把后重新摇骰，旧桌请求失效',()=>{
    const {start,roll,call,poll}=roomWith(1,i=>[i===2?6:2,4])
    roll(0,1)
    let now=1600
    poll(0,now)
    let room=poll(0,now+=revealMs)
    const id=room.table!.series!.id
    let dealer=2
    for(let i=0;i<4;i++){
      expect(roundName(room.table!)).toBe('东'+'一二三四'[i]+'局')
      expect(room.table?.series?.id).toBe(id)
      expect(room.table).toMatchObject({dealer,active:dealer,turn:dealer})
      expect(room.table!.players[dealer].hand).toHaveLength(14)
      call(0,++now,'auto',{enabled:true})
      for(let j=0;j<230 && !room.table!.result;j++)room=poll(0,now+=4750)
      expect(room.table!.result).toBeTruthy()
      const scores=room.table!.points
      dealer=room.table!.result!.winner ?? dealer
      room=call(0,++now,'next',{version:room.version})
      if(i<3){
        expect(room.table?.points).toEqual(scores)
        expect(room.draw).toBeUndefined()
      }
    }
    expect(room.table).toBeNull()
    expect(room.draw!.id).not.toBe(start.draw!.id)
    expect(()=>roll(0,++now)).toThrow('已结束')
    call(0,++now,'roll',{id:room.draw!.id,round:1})
    poll(0,now+=1600)
    const fresh=poll(0,now+=revealMs).table!
    expect(fresh.series!.id).not.toBe(id)
    expect(fresh.points).toEqual([0,0,0,0])
    expect(roundName(fresh)).toBe('东一局')
  })

  it('单人练习等用户亲手摇，自由局连续流局保留首庄且局名递进到第十七把',()=>{
    const bots=[1,2,3]
    const toss:RollPair=i=>[6,6-i]
    const pending=advanceDraw(beginDraw(0),80000,bots,false,toss)
    if ('winner' in pending) throw Error('Unexpected automatic roll')
    expect(pending.rolls[0]).toBeNull()
    expect(nextDrawEvent(pending,bots,false)).toBe(Infinity)
    const rolled=throwFor(pending,0,90000,false,toss)
    const done=advanceDraw(rolled,90000+revealMs,bots,false,toss)
    if (!('winner' in done)) throw Error('Missing result')
    expect(done.winner).toBe(0)
    for (const seat of seats){
      let t=deal('red',undefined,undefined,0,{...done,winner:seat})
      for(let i=0;i<17;i++){
        expect(t.dealer).toBe(seat)
        expect(wind(t,t.dealer)).toBe(0)
        expect(roundName(t)).toBe(i<16?'东南西北'[Math.floor(i/4)]+'一二三四'[i%4]+'局':'第17局')
        expect(lastHand(t)).toBe(false)
        t.result={method:'流局',winner:null,win:null,delta:seats.map(()=>0)}
        t=deal('red',t,undefined,0)
      }
    }
  })
})
