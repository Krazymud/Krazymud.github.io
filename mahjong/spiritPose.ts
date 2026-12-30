import type { Pattern } from './patterns'
import type { Spirit } from './Ceremony'

// One normalized timeline for the actor, environmental effects and type.
// Short everyday wins take the same path with fewer strokes of the wings.
export function victoryMs(points:number, preview=false) {
  return preview ? 3100 : points>=13 ? 2350 : points>=5 ? 1810 : 1250
}
export const unit=(t:number)=>Math.min(1,Math.max(0,t))
export function ramp(t:number,a:number,b:number) {
  const u=unit((t-a)/(b-a))
  return u*u*(3-2*u)
}
export const lampAge=(t:number,index:number)=>t-(.176+index*.032)
export function lampCount(name:Pattern,t:number) {
  if(name!=='九莲宝灯')return 0
  let count=0
  while(count<9 && lampAge(t,count)>=0)count++
  return count
}
export function lettering(name:Pattern) {
  // The last lamp must be lit before the big gold characters arrive.
  return name==='九莲宝灯' ? .48 : .26
}

export interface SpiritPose {
  x:number; y:number; angle:number; scale:number
  wing:number; tail:number; flare:number; reveal:number
}

// Positions in a 1200 × 550 painting. Positive Y is down. All rotations
// are local to a joint; the score on the right stays optically stable.
export function spiritPose(kind:Spirit,progress:number,short=false):SpiritPose {
  const t=unit(progress)
  const reveal=ramp(t,.025,.19)
  const settle=ramp(t,.38,.69)
  const exit=ramp(t,.9,1)
  const flare=ramp(t,.13,.39)*(1-ramp(t,.42,.76))
  const air=Math.sin(2*Math.PI*t)
  if(kind==='dragon'){
    const breach=ramp(t,.02,.395)
    const neck=ramp(t,.32,.53)
    return {x:192+132*breach-34*settle+22*neck,y:542-290*breach+33*settle-14*exit,
      angle:-.34+.44*neck-.1*settle,scale:.69+.33*breach-.045*settle,
      wing:0,tail:Math.sin(t*Math.PI*2.6),flare,reveal}
  }
  if(kind==='phoenix'){
    const rise=ramp(t,.03,.445)
    const thrust=ramp(t,.035,.17)-ramp(t,.18,.305)
    const spread=ramp(t,.26,.47)
    const beat=short?0:ramp(t,.53,.74)-ramp(t,.74,.965)
    return {x:215+133*rise-19*settle,y:460-211*rise+34*settle-20*beat,
      angle:.21-.34*rise+.16*settle,scale:.48+.59*rise-.08*settle,
      wing:unit(.63-.57*thrust+.37*spread-.5*beat),tail:Math.sin(t*Math.PI*3.1-.75),
      flare,reveal}
  }
  const glide=1-(1-t)**4
  const lift=ramp(t,.18,.45)-ramp(t,.51,.81)
  const beat=short?0:ramp(t,.69,.95)
  return {x:-134+520*glide+59*exit,y:357-91*glide-26*lift+13*air-32*exit,
    angle:-.14+.18*glide-.07*lift,scale:.58+.42*glide,
    wing:unit(.8-.72*ramp(t,0,.2)+.92*lift+.64*beat),tail:air,flare,reveal}
}
