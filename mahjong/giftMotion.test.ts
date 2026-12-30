import {expect,it} from 'vitest'
import {arrival,card,giftPath} from './giftMotion'
import {expressions,gestures,phrases,type Reaction} from './protocol'

it('六种表情和四件礼物有独立图标，快捷语不会错读成图集编号',()=>{
  const list=Object.keys({...expressions,...gestures}) as Reaction[]
  const ids=list.map(k=>card(k)!).map(({src,slot})=>src+':'+slot)
  expect(new Set(ids).size).toBe(10)
  expect(Object.keys(phrases).map(k=>card(k as Reaction)).every(a=>!a)).toBe(true)
})

it('过桌弧线从真实起点飞到目标，越过中线时有抬升，抵达以后保持稳定',()=>{
  const a={x:32,y:290},b={x:663,y:102}
  expect(giftPath(a,b,0,40)).toEqual(a)
  expect(giftPath(a,b,.17,40).y).toBeLessThan(180)
  expect(giftPath(a,b,.4,40)).toEqual(b)
  expect(giftPath(a,b,1,40)).toEqual(b)
  expect(giftPath(b,a,.17,109).y).toBeGreaterThanOrEqual(109)
})

it('到达点给顶部菜单、手牌、两侧边缘留出空间，重复礼物按位置错开',()=>{
  for(const [w,h] of [[568,320],[844,390],[1280,720],[736,280]]){
    const r=Math.min(h*.144,w*.101,92)
    const bottom=h*.80
    for(const p of [{x:0,y:0},{x:w,y:h},{x:w*.49,y:h*.1},{x:0,y:h}]){
      const hit=arrival(p,w,h,40,bottom,r,0)
      expect(hit.x).toBeGreaterThanOrEqual(71)
      expect(hit.x).toBeLessThanOrEqual(w-71)
      expect(hit.y).toBeGreaterThanOrEqual(40+.88*r)
      expect(hit.y).toBeLessThanOrEqual(bottom-.84*r-18)
      expect(arrival(p,w,h,40,bottom,r,1).x).not.toBe(hit.x)
    }
  }
})
