import { it, expect } from 'vitest'
import { Quaternion, Vector3 } from 'three'
import throws from './throws.json'
import { ThrowTrack, faceUp } from './dice'

it('每种点数组合都由整段相同的刚体翻滚轨迹准确落定',()=>{
 const pos=new Vector3(),q=new Quaternion()
 for (let k=0;k<throws.paths.length;k++) for(let a=1;a<=6;a++) for(let b=1;b<=6;b++){
   const values:[number,number]=[a,b]
   const track=new ThrowTrack(k,values)
   for(const i of [0,1]){
     track.sample(1,i,pos,q)
     expect(faceUp(q)).toBe(values[i])
     expect(pos.z).toBeCloseTo(.5,2)
     expect(Math.hypot(pos.x,pos.y)).toBeLessThan(throws.radius)
     const last=q.clone()
     track.sample(.995,i,pos,q)
     expect(last.angleTo(q)).toBeLessThan(.05)
   }
 }
})
it('骰子留在透明罩内，会翻面、落地且不会穿过另一颗骰子的中心',()=>{
 const a=new Vector3(), b=new Vector3(),q=new Quaternion()
 for (let i=0;i<throws.paths.length;i++){
   const track=new ThrowTrack(i,[1,4])
   const faces=new Set<number>()
   for(let j=0;j<=120;j++){
     track.sample(j/120,0,a,q)
     faces.add(faceUp(q))
     track.sample(j/120,1,b,q)
     expect(Math.hypot(a.x,a.y)).toBeLessThan(1.87)
     expect(a.z).toBeGreaterThan(.455)
     expect(a.z).toBeLessThan(2.18)
     expect(a.distanceTo(b)).toBeGreaterThan(.92)
   }
   expect(faces.size).toBeGreaterThanOrEqual(3)
 }
})
