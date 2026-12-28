import { it, expect } from 'vitest'
import { arrange, logicalMove } from './handGesture'

it('手动理牌始终保留服务器下标，碰牌后剔除旧副本，反向竖屏取反',()=>{
  expect(arrange([1,1,2,4,2],[2,4,1,2],true)).toEqual([2,3,0,1,4])
  expect(arrange([1,2,6],[2,4,1,2],false)).toEqual([1,0,2])
  expect(logicalMove(32,5,90)).toEqual({up:32,across:5})
  expect(logicalMove(-32,5,-90)).toEqual({up:32,across:-5})
  expect(logicalMove(5,-32,0)).toEqual({up:32,across:5})
})
