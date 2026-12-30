import {afterEach,expect,it,vi} from 'vitest'
import {autoDetail,detailFor,is3D,loadPreferences} from './preferences'
import {FrameBudget,pixelRatio} from './renderBudget'
import {diePair} from './dice'

afterEach(()=>{
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  sessionStorage.removeItem('zhujian.mahjong.salon.v1')
})
it('新会话和没有有效画质记录的旧会话默认极致，保留其他设置',()=>{
  const key='zhujian.mahjong.salon.v1'
  sessionStorage.removeItem(key)
  expect(loadPreferences()).toMatchObject({quality:'ultra',pace:'auto'})
  sessionStorage.setItem(key,JSON.stringify({pace:'fast',camera:false}))
  expect(loadPreferences()).toMatchObject({quality:'ultra',pace:'fast',camera:false})
  sessionStorage.setItem(key,JSON.stringify({quality:'unknown'}))
  expect(loadPreferences().quality).toBe('ultra')
})

it('手选自动时，低内存保留平面牌桌，四核用轻量三维，触控设备不会被自动切到极致',()=>{
  expect(autoDetail(2,8,true)).toBeNull()
  expect(autoDetail(4,8,true)).toBe('balanced')
  expect(autoDetail(undefined,4,true)).toBe('balanced')
  expect(autoDetail(undefined,6,true)).toBe('hd')
  expect(autoDetail(8,12,true)).toBe('hd')
  expect(autoDetail(8,8,false)).toBe('ultra')
  expect(is3D('balanced')).toBe(true)
  expect(is3D('unavailable')).toBe(false)
})

it('画质偏好可直接切换，旧选项不丢失，手动档不被自动覆盖',()=>{
  vi.stubGlobal('navigator',{deviceMemory:2,hardwareConcurrency:4})
  vi.stubGlobal('matchMedia',()=>({matches:true}))
  for(const quality of ['auto','smooth','balanced','hd','ultra']){
    sessionStorage.setItem('zhujian.mahjong.salon.v1',JSON.stringify({quality,hand:'cat',pace:'fast',camera:false}))
    const p=loadPreferences()
    expect(p).toMatchObject({quality,hand:'cat',pace:'fast',camera:false})
    expect(detailFor(p.quality)).toBe(quality==='smooth'||quality==='auto'?null:quality)
  }
})

it('像素预算按面积封顶，旋屏等面积时一致，包间预览不占用整张极致画布',()=>{
  for(const [quality,cap] of [['balanced',950000],['hd',1750000],['ultra',3600000]] as const){
    const ratio=pixelRatio(quality,2400,1080,4)
    expect(ratio*ratio*2400*1080).toBeCloseTo(cap)
    expect(pixelRatio(quality,1080,2400,4)).toBe(ratio)
    expect(pixelRatio(quality,2400,1080,4,true)**2*2400*1080).toBeLessThan(960001)
  }
  expect(pixelRatio('balanced',844,390,3)).toBe(1.25)
  expect(pixelRatio('hd',844,390,3)).toBe(1.5)
  expect(pixelRatio('ultra',844,390,3)).toBe(2)
})

it('跳过暂停、重复提交和偶发尖峰，持续变慢才降采样，稳定后逐级恢复',()=>{
  const b=new FrameBudget()
  const frames=(n:number,ms:number)=>{for(let i=0;i<n;i++)b.sample(ms)}
  for(const ms of [0,-1,NaN,Infinity,280,5400])frames(30,ms)
  frames(28,16.6);frames(2,198)
  expect(b.scale).toBe(1)
  frames(30,36)
  expect(b.scale).toBe(.86)
  frames(300,56)
  expect(b.scale).toBe(.65)
  frames(119,16.67)
  expect(b.scale).toBe(.65)
  b.sample(16.67)
  expect(b.scale).toBe(.74)
  frames(240,16.67)
  expect(b.scale).toBe(1)
  frames(30,40)
  b.reset()
  expect(b.scale).toBe(1)
})

it('均衡档只减少骰子几何细分，抛掷轨迹和落定朝向逐帧一致',()=>{
  const canvas=document.createElement('canvas')
  vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockReturnValue({
    canvas,fillRect(){},beginPath(){},arc(){},fill(){},
  } as unknown as CanvasRenderingContext2D)
  const full=diePair(),lite=diePair(24)
  for(const pair of [full,lite])pair.set('test',[1,6])
  for(let i=0;i<41;i++){
    for(const pair of [full,lite])pair.place(i/40,2)
    for(const side of [0,1]){
      const a=full.group.children[side],b=lite.group.children[side]
      expect(a.position.equals(b.position)).toBe(true)
      expect(a.quaternion.equals(b.quaternion)).toBe(true)
    }
  }
  full.destroy();lite.destroy()
})
