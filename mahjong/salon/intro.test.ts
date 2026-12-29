import { it,expect } from 'vitest'
import { allocation,breakIndex,deal,distribute } from '../game'
import { buildWall, fromBreak } from '../LiveWall'
import { seatAxis, stackTile, tableFrame } from './layout'
import { assemble,choreography, machineTime } from './intro'
import type { Pose } from './space'

it('四个视角从同一个缺口按四张一手取牌，庄家十四张，其余十三张',()=>{
  for(let dealer=0;dealer<4;dealer++)for(let sum=2;sum<=12;sum++){
    const dice:[number,number]=[Math.floor(sum/2),Math.ceil(sum/2)]
    const first=breakIndex(dealer,dice)
    const global=buildWall({dealer,dice,remaining:83},0)
    for(let you=0;you<4;you++){
      const wall=buildWall({dealer,dice,remaining:83},you)
      const seats=new Set<string>()
      for(let side=0;side<4;side++)for(let i=0;i<17;i++){
        expect(wall[side][i].layers).toBe(global[(side+you)%4][i].layers)
        const rank=fromBreak((side+you)%4,i,first)
        for(let j=0;j<2-wall[side][i].layers;j++){
          const {seat,spot}=allocation(rank+j,dealer,you)
          seats.add(seat+'-'+spot)
        }
      }
      expect(seats.size).toBe(53)
      expect(seats.has((dealer-you+4)%4+'-13')).toBe(true)
    }
  }
})

it('杠后补牌从尾端取，不破坏正摸牌口',()=>{
  const g={dealer:0,dice:[1,6] as [number,number],remaining:79}
  const a=buildWall(g,3).flat()
  const b=buildWall({...g,remaining:78},3,1).flat()
  expect(a.findIndex(p=>p.draw)).toBe(b.findIndex(p=>p.draw))
  expect(a.filter((p,i)=>p.layers!==b[i].layers)).toMatchObject([{tail:true}])
})

it('开局动画的136张逐一入位，对手牌没有额外身份',()=>{
 const v=tableFrame({width:1280,height:670},0,515)
 const game=deal('classic')
 for(let i=0;i<4;i++) for(let j=0;j<game.players[i].hand.length;j++) {
   const tile=stackTile(v,i,0,0)
   v.pieces.push({...tile,place:'hand',...seatAxis(v,i,(j-6)*v.unit,v.rimY),key:'hand-'+i+'-'+j,
     face:i===0?game.players[0].hand[j]:-1,back:i!==0})
 }
 const plan=choreography(v,{id:'unit',dealer:0,dice:[3,4],duration:8900,you:0})
 const frames:Pose[]=[]
 for(const t of [.37,.41,.59,.657,.7,.8,.93,1]){
   frames.length=0
   assemble(v,plan,t,x=>frames.push(x))
   expect(frames).toHaveLength(136)
   expect(new Set(frames.map(x=>x.key)).size).toBe(136)
   expect(frames.every(x=>x.seat===0 || x.face===-1)).toBe(true)
 }
 expect(frames.filter(x=>x.place==='hand')).toHaveLength(53)
 expect(machineTime(.48).lift).toBe(1)
 expect(machineTime(.62).rolling).toBe(1)
})
it('从物理开门处依次抓四张，最后各一张。保留私人理牌映射',()=>{
  const ordered=Array.from({length:136},(_,i)=>i)
  const hands=distribute(ordered,3)
  expect(hands[3]).toEqual([0,1,2,3,16,17,18,19,32,33,34,35,48])
  expect(hands[0]).toEqual([4,5,6,7,20,21,22,23,36,37,38,39,49])
  const g=deal('red')
  for(const seat of [0,1,2,3]){
    expect(g.arrival![seat].slice().sort((a,b)=>a-b)).toEqual(ordered.slice(0,13))
  }
})
