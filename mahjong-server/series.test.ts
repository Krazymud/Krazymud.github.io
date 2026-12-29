import { expect, it } from 'vitest'
import { once } from 'node:events'
import type { AddressInfo } from 'node:net'
import { deal, lastHand, roundName } from '../mahjong/game.ts'
import type { Session, RoomView } from '../mahjong/protocol.ts'
import { createTableServer } from './main.ts'
import { seatedFixture } from './fixture.ts'

function setup() {
  const service = seatedFixture()
  let now = 50
  const send=(fields:object)=>service.request(fields,now++)
  const create=(fields:object)=>{
    const res=send(fields)
    if (!('session' in res)) throw Error('missing seat')
    return res.session
  }
  const host=create({op:'create',mode:'classic'})
  const join=()=>create({op:'join',code:host.code,allowWatch:true})
  const call=(user:Session,op:string,fields={})=>send({...user,op,...fields}).room!
  const poll=(user:Session)=>call(user,'poll')
  const guest=join()
  call(guest,'ready',{ready:true})
  const start=(version:number)=>service.open([host,guest],now++,version)
  return {host,guest,call,poll,join,start,advance:(ms:number)=>{now+=ms}}
}

it('跨圈累分，自由局不断桌，指定局数后清零',()=>{
  for (const limit of [4,8,16,0] as const) {
    let t = deal('big',undefined,undefined,limit)
    const first=t.series!.id
    for (let i=1;i<=(limit||19);i++) {
      expect(t.points[0]).toBe(i-1)
      expect(lastHand(t)).toBe(i===limit)
      expect(t.series).toMatchObject({id:first,number:i})
      if (i===5) expect(roundName(t)).toBe('南一局')
      if (i===17) expect(roundName(t)).toBe('第17局')
      t.points[0]++
      t.result={method:'流局',winner:null,win:null,delta:[0,0,0,0]}
      t=deal('big',t,undefined,limit)
    }
    if (limit) {
      expect(t.series!.id).not.toBe(first)
      expect(t.points[0]).toBe(0)
    }
  }
})

it('房主改局数需重新准备，暂停冻结时钟且无法绕过',()=>{
  const {host,guest,call,poll,start:open,advance}=setup()
  expect(()=>call(guest,'length',{limit:8})).toThrow()
  expect(()=>call(host,'length',{limit:7})).toThrow()
  const cfg=call(host,'length',{limit:8})
  expect(cfg.members[1].ready).toBe(false)
  const ready=call(guest,'ready',{ready:true})
  const start=open(ready.version)
  expect(start.table!.series!.limit).toBe(8)
  advance(5000)
  expect(()=>call(guest,'pause',{version:start.version,paused:true})).toThrow()
  const pause=call(host,'pause',{version:start.version,paused:true})
  advance(65_000)
  const frozen=poll(host)
  expect(frozen.seconds).toBe(pause.seconds)
  expect(frozen.table!.choices).toEqual([])
  expect(()=>call(host,'play',{version:frozen.version,move:{kind:'打',index:0}})).toThrow()
  const back=call(host,'pause',{version:frozen.version,paused:false})
  expect(back.seconds).toBe(pause.seconds)
  expect(back.table!.choices.length).toBeGreaterThan(0)
  call(host,'pause',{version:back.version,paused:true})
  advance(120_010)
  expect(poll(host).paused).toBe(false)
})

it('观战屏蔽暗牌，按申请顺序入座，不能继承上位玩家的牌谱',()=>{
  const {host,guest,call,poll,join,start,advance}=setup()
  const game=start(poll(host).version)
  const a=join(), b=join()
  const pub=poll(a).watching!.publicTable!
  expect(pub.choices).toEqual([])
  expect(pub.players.every(p=>p.hand.every(f=>f===-1))).toBe(true)
  for(const op of ['ready','play','pause','profile','react','auto']) expect(()=>call(a,op)).toThrow()
  call(b,'queue',{ready:true})
  expect(call(a,'queue',{ready:true}).watching!.position).toBe(2)
  expect(poll(host).version).toBe(game.version)
  call(host,'auto',{enabled:true})
  call(guest,'auto',{enabled:true})
  for(let i=0;i<300 && !poll(host).table!.result;i++) {
    advance(1100)
    poll(guest);poll(a);poll(b)
  }
  expect(poll(guest).completed).toHaveLength(1)
  expect(poll(a).completed).toBeUndefined()
  expect(()=>call(host,'next',{version:poll(host).version})).toThrow('准备')
  call(guest,'leave')
  call(host,'next',{version:poll(host).version})
  const newcomer=poll(b)
  expect(newcomer.you).toBe(1)
  expect(newcomer.completed).toBeUndefined()
  expect(newcomer.table!.players[1].hand.every(f=>f>=0)).toBe(true)
  expect(poll(a).you).toBe(2)
})

it('无变化仅发心跳，入座立即唤醒等待中的房主',async()=>{
  const server=createTableServer()
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  try {
    const url='http://127.0.0.1:'+(server.address() as AddressInfo).port+'/mahjong/api'
    const post=async(body:object)=>(await fetch(url,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)})).json() as Promise<{session:Session;room:RoomView;tag:string;unchanged?:boolean}>
    const host=await post({op:'create',mode:'classic'})
    const cmd={...host.session,op:'poll'}
    const {tag}=await post(cmd)
    const start=Date.now()
    const beat=await post({...cmd,since:tag})
    expect(beat.unchanged).toBe(true)
    expect(beat.room).toBeUndefined()
    expect(Date.now()-start).toBeGreaterThan(4500)
    const update=post({...cmd,since:tag})
    await new Promise(done=>setTimeout(done,120))
    await post({op:'join',code:host.session.code})
    expect((await update).room.members[1].status).toBe('online')
    expect(Date.now()-start).toBeLessThan(7500)
  } finally { server.closeAllConnections();server.close() }
},12000)
