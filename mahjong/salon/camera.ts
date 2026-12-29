import type {Action} from './moves'
import type {PerspectiveCamera} from 'three'
import {distance,ease,lerp,tilt,type View} from './space'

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
// A camera move changes the whole optical system. Never scale the rail,
// dice or individual discards in isolation. Decisions keep a fixed view.
export function accent(camera:PerspectiveCamera,v:View,action:Action,elapsed:number) {
  const paths=Array.from(action.paths.values())
  const win=paths.filter(p=>p.kind==='win')
  const kong=paths.filter(p=>p.kind==='expose').length>=3
  if(win.length){
    const p=win[Math.floor(win.length/2)].to
    const a=ease(elapsed/670)*(1-ease((elapsed-815)/326))
    const amount=(p.seat===0?.095:.205)*a
    const d=distance(v.height)/(1+amount),angle=tilt-.075*a
    const x=p.x*amount,y=p.y*amount,z=p.size*.35*amount
    camera.position.set(x,y-Math.sin(angle)*d,z+Math.cos(angle)*d)
    camera.rotation.set(angle,0,0)
  }else if(kong){
    const t=elapsed-action.impact
    if(t>0 && t<250) {
      const impulse=Math.sin(t*.078)*Math.exp(-t/75)*v.unit*.115
      camera.position.y+=impulse*.43
      camera.position.z+=impulse
    }
  }
  camera.updateMatrixWorld()
}
