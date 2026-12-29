import { expect, it } from 'vitest'
import { PerspectiveCamera, Vector3 } from 'three'
import { alignCamera, project, rest, unproject } from './space'
import { tableFrame, stackTile, riverSlot } from './layout'

it.each([[1366,710],[844,346],[568,282],[1024,690],[1920,1032]])('共同透视和几何接触 %ix%i',(width,height)=>{
  const frame={width,height}
  const t=tableFrame(frame,0,.71*height)
  const camera=new PerspectiveCamera()
  alignCamera(camera,width,height)
  for(const y of [t.far,t.cy,t.near]) for(const x of [-t.half,0,t.half]) for(const z of [0,.34*t.unit,1.36*t.unit]){
    const actual=new Vector3(x,y,z).project(camera)
    const at=project(frame,x,y,z)
    expect(at.x).toBeCloseTo((actual.x+1)*width/2,5)
    expect(at.y).toBeCloseTo((1-actual.y)*height/2,5)
    expect(unproject(frame,at.x,at.y,z).x).toBeCloseTo(x,5)
    expect(unproject(frame,at.x,at.y,z).y).toBeCloseTo(y,5)
  }
  const side=(y:number)=>project(frame,1,y,0).x-width/2
  expect(side(t.near)).toBeGreaterThan(side(t.far)*1.14)
  for(let dir=0;dir<4;dir++){
    const low=stackTile(t,dir,7,0)
    const high=stackTile(t,dir,7,1)
    expect(low.size).toBe(t.unit)
    expect(low.z-rest(low.pitch)*low.size).toBeCloseTo(0,6)
    expect(high.z-low.z-.68*low.size).toBeCloseTo(.002*t.unit)
    expect(low.x).toBe(high.x)
    expect(low.y).toBe(high.y)
  }
})
it('四家密集牌河的牌面在相机视线内，不被双层牌墙和转盘挡住',()=>{
  // For each corner, follow the ray through the heights occupied by the
  // other solids. This catches occlusion that a top-down test would miss.
  for(const [width,height,bottom] of [[568,282,211],[740,232,150],[844,347,253],
    [768,953,694],[1280,669,471],[1920,1032,761],[2560,970,756]]){
    const v=tableFrame({width,height},0,bottom)
    const unit=v.unit
    expect(v.bankX/unit-.67).toBeGreaterThan(8*1.018+.5)
    expect(v.bankY/unit-.67).toBeGreaterThan(8*1.018+.5)
    expect(v.rimX+unit*.8).toBeLessThan(v.half-v.rail)
    let clearance=Number.POSITIVE_INFINITY,hub=Number.POSITIVE_INFINITY
    const rectangles:number[][]=[]
    for(const n of [20,24,27]){
      rectangles.length=0
      for(let seat=0;seat<4;seat++)for(let i=0;i<n;i++){
        const {x,y,size}=riverSlot(v,seat,i,n)
        const w=size*(seat%2?.67:.5),h=size*(seat%2?.5:.67)
        if(n===20)expect(size).toBeCloseTo(unit)
        for(const [cx,cy,a,b] of rectangles){
          const gap=Math.max(Math.abs(cx-x)-a-w,Math.abs(cy-y)-b-h)
          clearance=Math.min(clearance,gap/unit)
        }
        rectangles.push([x,y,w,h])
        for(const px of [x-w,x+w])for(const py of [y-h,y+h]){
          const at=project(v,px,py,size*.68)
          const p=unproject(v,at.x,at.y,1.362*unit)
          const dial=unproject(v,at.x,at.y,.32*unit)
          const dx=(v.bankX-Math.abs(p.x))/unit-.67
          const dy=(v.bankY-Math.abs(p.y-v.cy))/unit-.67
          clearance=Math.min(clearance,dx,dy)
          hub=Math.min(hub,Math.hypot(dial.x,dial.y-v.cy)/unit)
        }
      }
    }
    expect(clearance, '投影最小间距 '+width).toBeGreaterThan(0)
    expect(hub).toBeGreaterThan(3.18)
  }
})
