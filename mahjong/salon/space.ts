import type { PerspectiveCamera } from 'three'

export interface Point { x:number; y:number }
export const slotYaw=(side:number)=>side===3?-Math.PI/2:side*Math.PI/2
export const radians=Math.PI/180
// All objects are in the same right-handed space. X along the front edge,
// Y towards the opposite chair, Z up. World origin is on the felt.
export const tilt=32*radians
export const fov=24
const sine=Math.sin(tilt),cosine=Math.cos(tilt)
export const distance=(height:number)=>height/(2*Math.tan(fov*radians*.5))

export function alignCamera(camera:PerspectiveCamera,w:number,h:number) {
  camera.fov=fov
  camera.aspect=w/h
  camera.near=distance(h)*.09
  camera.far=distance(h)*5
  camera.position.set(0,-sine*distance(h),cosine*distance(h))
  camera.rotation.set(tilt,0,0)
  camera.updateProjectionMatrix()
  camera.updateMatrixWorld()
}
export interface Frame {width:number;height:number}
export function project({width:w,height:h}:Frame,x:number,y:number,z:number) {
  const d=distance(h)
  const k=d/(d+sine*y-cosine*z)
  return {x:w/2+x*k,y:h/2-(y*cosine+z*sine)*k,k}
}
// Inverse of the very same camera at a requested elevation. This is only
// for UI anchors, never to rescale world tiles individually to screen sizes.
export function unproject({width:w,height:h}:Frame,x:number,y:number,z=0) {
  const dy=h/2-y,d=distance(h)
  const k=(d-z/cosine)/(d-dy*sine/cosine)
  return {x:(x-w/2)*k,y:(dy*k-z*sine)/cosine,k}
}
// Support function of our 1 x 1.34 x .68 rounded box. Exact at all poses,
// including the intermediate edge during the player's final lay-down.
export function rest(pitch:number,roll=0){
  const a=Math.abs(Math.sin(pitch)),b=Math.abs(Math.cos(pitch))
  return .092+.578*a+b*(.408*Math.abs(Math.sin(roll))+.248*Math.abs(Math.cos(roll)))
}

// Convert layout rectangles back into local pixels on both simulated phone
// rotations. Width/height come from the untransformed box of the tile.
export function measure(root:HTMLElement) {
  const box=root.getBoundingClientRect()
  const angle=parseInt(getComputedStyle(root).getPropertyValue('--angle-screen'))||0
  return (element:Element):Point=>{
    const r=element.getBoundingClientRect()
    const x=r.left+r.width/2-box.left, y=r.top+r.height/2-box.top
    if (angle===90) return {x:y,y:box.width-x}
    if (angle===-90) return {x:box.height-y,y:x}
    return {x,y}
  }
}

export interface Pose extends Point {
  key:string
  face:number
  seat:number
  place:'wall'|'hand'|'river'|'set'
  size:number
  z:number
  yaw:number
  pitch:number
  roll:number
  back:boolean
  emphasis:number
  selected?:boolean
  drawn?:boolean
  top?:boolean
  tail?:boolean
}
export interface View extends Frame {
  cy:number;unit:number
  far:number;near:number;half:number;rail:number
  bankX:number;bankY:number;rimX:number;rimY:number
  pieces:Pose[]
}
export const clamp=(x:number)=>Math.min(1,Math.max(0,x))
export const ease=(x:number)=>{const t=clamp(x);return t*t*(3-2*t)}
export const lerp=(a:number,b:number,u:number)=>a+(b-a)*u
export const unwrap=(a:number,b:number)=>a+Math.atan2(Math.sin(b-a),Math.cos(b-a))
