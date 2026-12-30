import { expect, it } from 'vitest'
import { castIds, portraitStrip, reaction } from './cast'
import { portraits } from './PortraitShelf'
import { deal } from './game'
import { view } from './protocol'

it('只给既有八个编号装配各自的动作图集，四个默认座位与原头像库保持兼容',()=>{
  expect(castIds.map(i=>portraits[i])).toEqual([
    '熬夜鸭','豚总','柴不服','笑到打滚','一碰就炸','辣翻天','骰子大王','卷王奶奶',
  ])
  expect(portraits.flatMap((_,i)=>portraitStrip(i)?[i]:[])).toEqual(castIds)
  expect(new Set(castIds.map(portraitStrip)).size).toBe(8)
  expect(portraitStrip(-1)).toBeUndefined()
})

it('只对确认碰杠的座位作出反应，打牌与等待抢杠胡期间不提前播放',()=>{
  const t=view(deal('classic'),0)
  t.offer={tile:9,rob:true}
  expect(reaction(t,1)).toBe('idle')
  for(const kind of ['打','碰','明杠','补杠','暗杠'] as const){
    const cue={action:{kind,seat:1,tile:kind==='暗杠'?-1:9}}
    expect([0,1,2,3].map(i=>reaction(t,i,cue))).toEqual(['idle',kind==='打'?'idle':'call','idle','idle'])
  }
})

it('点炮和被抢杠只影响出牌者，自摸不算其他三家放炮，流局全部归位',()=>{
  const t=view(deal('red'),2)
  const moods=()=>[0,1,2,3].map(i=>reaction(t,i))
  t.active=3
  for(const method of ['点炮','抢杠胡'] as const){
    t.result={method,winner:2,delta:[0,0,5,-5],win:null}
    expect(moods()).toEqual(['idle','idle','win','loss'])
  }
  t.result={method:'自摸',winner:3,delta:[-2,-2,-2,6],win:null}
  expect(moods()).toEqual(['idle','idle','idle','win'])
  t.result={method:'流局',winner:null,delta:[0,0,0,0],win:null}
  expect(moods()).toEqual(['idle','idle','idle','idle'])
})
