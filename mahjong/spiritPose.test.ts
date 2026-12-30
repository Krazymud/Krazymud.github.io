import {expect,it} from 'vitest'
import {lampAge,lampCount,lettering,spiritPose,victoryMs} from './spiritPose'
import {winGlint,type Path} from './salon/moves'

it('按番数控制总时长，不用自摸收入决定演出档位',()=>{
  expect([1,2.5,4,5,10,13,24].map(n=>victoryMs(n))).toEqual([1250,1250,1250,1810,1810,2350,2350])
  expect(victoryMs(1,true)).toBe(3100)
})

it('九莲宝灯才逐盏点灯，文字落下前九盏灯已亮齐',()=>{
  expect(lampCount('九莲宝灯',0)).toBe(0)
  for(let i=0;i<9;i++){
    const t=.176+i*.032
    expect(lampCount('九莲宝灯',t-.001)).toBe(i)
    expect(lampCount('九莲宝灯',t+.001)).toBe(i+1)
  }
  expect(lampAge(lettering('九莲宝灯'),8)).toBeGreaterThan(.045)
  expect(lampCount('九莲宝灯',1)).toBe(9)
  expect(lampCount('大三元',1)).toBe(0)
})

it('三套角色的长短动作都按进度连续插值，出场后停在画卷左侧',()=>{
  for(const spirit of ['crane','phoenix','dragon'] as const)for(const short of [true,false]){
    let previous=spiritPose(spirit,0,short)
    expect(previous.reveal).toBe(0)
    for(let i=1;i<=200;i++){
      const pose=spiritPose(spirit,i/200,short)
      expect(Object.values(pose).every(Number.isFinite)).toBe(true)
      expect(Math.hypot(pose.x-previous.x,pose.y-previous.y)).toBeLessThan(12)
      expect(pose.wing).toBeGreaterThanOrEqual(0)
      expect(pose.wing).toBeLessThanOrEqual(1)
      if(i>80){
        expect(pose.reveal).toBe(1)
        expect(pose.x).toBeGreaterThan(230)
        expect(pose.x).toBeLessThan(460)
      }
      previous=pose
    }
  }
})

it('金光只跟随获胜手牌落地，推倒收尾前熄灭',()=>{
  const path={delay:222,duration:465,kind:'win'} as Path
  expect(winGlint(path,680)).toBe(0)
  expect(winGlint(path,790)).toBe(1)
  expect(winGlint(path,1130)).toBe(0)
  expect(winGlint({...path,kind:'cast'},790)).toBe(0)
})
