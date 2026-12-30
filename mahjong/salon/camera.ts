import {contactFraction} from '../actionScore'
import type {Action} from './moves'
import type {PerspectiveCamera} from 'three'
import {clamp,distance,ease,fov,lerp,radians,tilt,type Pose,type View} from './space'

function glide(value:number) {
  const t=clamp(value)
  return t*t*t*(10+t*(6*t-15))
}

// A continuous path in the same Z-up space as the wall and table. Move
// from the chair into the overhead camera, match the gameplay lens exactly,
// then take a brief macro shot above the dice. No screen-space layer motion.
export function teaCamera(camera:PerspectiveCamera,v:View,t:number,duration=8900) {
  // Keep the seated view through the handoff. If a short or late online
  // opening has less time, reduce the distance instead of whipping the lens.
  const roomTravel=glide((duration-1700)/5050)
  const rise=glide((t-.045)/.268)
  const seat=(1-rise)*roomTravel
  const push=glide((t-.343)/.12)*(1-glide((t-.549)/.096))*glide((duration-1600)/4340)
  const pitch=tilt+.776*seat-.103*push
  const pan=.066*seat
  const lens=fov+6.5*seat
  const span=1+.658*seat+.018*roomTravel*Math.sin(Math.PI*rise)
  const reach=v.height*span/(2*Math.tan(lens*radians/2))
  // Interpolate magnification geometrically for a steady apparent speed.
  const macro=clamp(9.8*v.unit/v.height)
  const d=reach*Math.pow(Math.max(.2,macro),push)
  const x=.042*v.height*seat
  const y=v.cy*(seat+push)
  const z=.343*v.height*seat+.89*v.unit*push
  camera.position.set(x+Math.sin(pan)*Math.sin(pitch)*d,
    y-Math.cos(pan)*Math.sin(pitch)*d,z+Math.cos(pitch)*d)
  camera.rotation.set(pitch,0,pan,'ZXY')
  if(camera.fov!==lens){
    camera.fov=lens
    camera.updateProjectionMatrix()
  }
  camera.updateMatrixWorld()
}

export function openingCamera(camera:PerspectiveCamera,v:View,t:number,room=false) {
  const enter=1-ease((t-.028)/.222)
  const close=ease((t-.343)/.09)*(1-ease((t-.551)/.087))
  const focus=close+enter
  const angle=tilt+enter*(room?.785:.44)-close*.137
  const d=distance(v.height)*(1+enter*.46)*lerp(1,Math.min(.8,Math.max(.21,10*v.unit/v.height)),close)
  const aimY=v.cy*focus,aimZ=v.unit*.84*close+(room?.266*v.height*enter:0)
  camera.position.set(0,aimY-Math.sin(angle)*d,aimZ+Math.cos(angle)*d)
  camera.rotation.set(angle,0,0)
  camera.updateMatrixWorld()
}
type KongKind='明杠'|'暗杠'|'补杠'
const kongImpulse:Record<KongKind,{amp:number;freq:number;decay:number;span:number}>={
  补杠:{amp:.062,freq:.088,decay:52,span:190},
  明杠:{amp:.115,freq:.078,decay:75,span:250},
  暗杠:{amp:.155,freq:.071,decay:86,span:290},
}

function landingOf(action:Action,v:View){
  let latest:Pose|undefined
  let latestAt=-Infinity
  for(const path of action.paths.values()){
    if(path.kind!=='expose')continue
    const at=path.delay+path.duration*contactFraction
    if(at>=latestAt){
      latestAt=at
      latest=path.to
    }
  }
  return latest?{x:latest.x,y:latest.y}:{x:0,y:v.cy}
}

// A camera move changes the whole optical system. Never scale the rail,
// dice or individual discards in isolation. Decisions keep a fixed view.
export function accent(camera:PerspectiveCamera,v:View,action:Action,elapsed:number) {
  const kind=action.score?.kind
  if(kind==='胡'){
    const win=Array.from(action.paths.values()).filter(p=>p.kind==='win')
    if(win.length){
      const p=win[Math.floor(win.length/2)].to
      const a=ease(elapsed/670)*(1-ease((elapsed-815)/326))
      const amount=(p.seat===0?.095:.205)*a
      const d=distance(v.height)/(1+amount),angle=tilt-.075*a
      const x=p.x*amount,y=p.y*amount,z=p.size*.35*amount
      camera.position.set(x,y-Math.sin(angle)*d,z+Math.cos(angle)*d)
      camera.rotation.set(angle,0,0)
    }
  }else if(kind==='明杠'||kind==='暗杠'||kind==='补杠'){
    const spec=kongImpulse[kind]
    const hitAt=action.impact
    const t=elapsed-hitAt
    if(hitAt>0 && t>0 && t<spec.span){
      const tail=1-ease((t-spec.span*.65)/(spec.span*.35))
      const impulse=Math.sin(t*spec.freq)*Math.exp(-t/spec.decay)*tail*v.unit*spec.amp
      const hit=landingOf(action,v)
      const nx=Math.max(-1,Math.min(1,hit.x/Math.max(v.half,v.unit)))
      const ny=Math.max(-1,Math.min(1,(hit.y-v.cy)/Math.max((v.far-v.near)*.5,v.unit)))
      camera.position.x+=impulse*nx*.42
      camera.position.y+=impulse*(.43+ny*.22)
      camera.position.z+=impulse
    }
  }
  camera.updateMatrixWorld()
}
