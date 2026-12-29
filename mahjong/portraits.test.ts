import {describe,expect,it,vi} from 'vitest'
import {IDBFactory} from 'fake-indexeddb'
import {isPortrait,portraitCount} from './protocol'
import {portraits,portraitChoice} from './PortraitShelf'
import {RoomService} from '../mahjong-server/rooms'

describe('本地头像库和联机名片',()=>{
  it('每款头像都有独立名字和合法编号，原有四款固定',()=>{
    expect(portraits).toHaveLength(portraitCount)
    expect(new Set(portraits).size).toBe(portraitCount)
    expect(portraits.slice(0,4)).toEqual(['松风','阿竹','小满','白露'])
    expect(portraits.every((_,i)=>isPortrait(i))).toBe(true)
    expect([null,-1,1.1,'7',portraitCount,{},Number.NaN].some(isPortrait)).toBe(false)
  })
  it('非座位号的头像可创建、更换、加入和断线恢复，客户端不能注入任意图像或地址',()=>{
    const api=new RoomService()
    const host=api.request({op:'create',mode:'classic',name:'甲',avatar:70},0)
    if(!('session' in host)) throw Error('host failed')
    const friend=api.request({op:'join',code:host.session.code,name:'乙',avatar:45},1)
    if(!('session' in friend)) throw Error('seat failed')
    const request={...host.session,op:'profile',avatar:29,name:'猫'}
    for(const avatar of [-1,71,37.5,'6',null,{}]) expect(()=>api.request({...request,avatar},5)).toThrow()
    expect(api.request({...friend.session,op:'poll'},10).room!.members.map(m=>m.avatar)).toEqual([70,45,0,1])
    api.request(request,20)
    expect(api.request({...friend.session,op:'poll'},30).room!.members[0].avatar).toBe(29)
    expect(api.request({...host.session,op:'poll'},20100).room!.members[0].avatar).toBe(29)
  })
  it('记住选择，支持恢复自动分配',async()=>{
    vi.stubGlobal('indexedDB',new IDBFactory())
    try {
      expect(await portraitChoice()).toBeUndefined()
      await portraitChoice({avatar:65})
      expect(await portraitChoice()).toBe(65)
      await portraitChoice({avatar:undefined})
      expect(await portraitChoice()).toBeUndefined()
    }finally{vi.unstubAllGlobals()}
  })
})
