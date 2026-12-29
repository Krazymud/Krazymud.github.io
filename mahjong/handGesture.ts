import { useEffect, useRef, useState, type PointerEvent, type MouseEvent } from 'react'
import type { Options } from './useTableOptions'

// Orders are cosmetic. All suggestions, wait analysis and commits use the
// original server indices, including duplicate tiles and a separate draw.
export function arrange(hand:number[], order:number[], drawn:boolean) {
  const available=hand.map((_,i)=>i)
  const tail=drawn?available.pop():undefined
  const sorted:number[]=[]
  for (const face of order) {
    const i=available.findIndex(index=>hand[index]===face)
    if (i>=0) sorted.push(...available.splice(i,1))
  }
  return sorted.concat(available,tail===undefined?[]:[tail])
}
export function logicalMove(dx:number,dy:number,angle:number) {
  if (angle===90) return { across:dy, up:dx }
  if (angle===-90) return { across:-dy, up:-dx }
  return { across:dx, up:-dy }
}

type Finger = {
  id:number; x:number; y:number; angle:number; i:number; slot:number; spacing:number
  moved:boolean; held:boolean; timer:number
}
export function useHandGesture(options:Options, count:number, choose:(i:number)=>void,
  swipe:(i:number)=>void, reorder:(from:number,to:number)=>void) {
  const press=useRef<Finger|null>(null)
  const skip=useRef(false)
  const [peek,show]=useState<{slot:number;index:number;held:boolean}|null>(null)
  function cancel() {
    if (press.current) clearTimeout(press.current.timer)
    press.current=null
    show(null)
  }
  useEffect(()=>{
    function lost() { skip.current=true;cancel() }
    window.addEventListener('blur',lost)
    document.addEventListener('visibilitychange',lost)
    return ()=>{
      if (press.current) clearTimeout(press.current.timer)
      window.removeEventListener('blur',lost)
      document.removeEventListener('visibilitychange',lost)
    }
  },[])
  function buzz() {
    if (options.vibrate && navigator.vibrate) navigator.vibrate(12)
  }
  function point(e:PointerEvent, p:Finger) {
    const {across,up}=logicalMove(e.clientX-p.x,e.clientY-p.y,p.angle)
    const target=Math.max(0,Math.min(count-1,p.slot+Math.round(across/p.spacing)))
    const discard=options.swipe && up>=Math.max(43,p.spacing*1.1) && Math.abs(across)<up*.55
    return {target,discard,travel:Math.hypot(across,up)}
  }
  const bind=(i:number,slot:number)=>({
    onContextMenu:(e:MouseEvent)=>e.preventDefault(),
    onPointerDown(e:PointerEvent<HTMLButtonElement>) {
      if (!e.isPrimary || e.button!==0) {cancel();skip.current=true;return}
      cancel()
      skip.current=false
      const target=e.currentTarget
      const device=target.closest('.device')
      const angle=device?parseFloat(getComputedStyle(device).getPropertyValue('--angle-screen')):0
      target.setPointerCapture?.(e.pointerId)
      const scale=parseFloat(getComputedStyle(target).getPropertyValue('--hand-zoom'))||1
      const p:Finger={id:e.pointerId,x:e.clientX,y:e.clientY,i,slot,angle,spacing:(target.offsetWidth+2)*scale,
        held:false,moved:false,timer:0}
      press.current=p
      p.timer=window.setTimeout(()=>{
        if (press.current!==p) return
        p.held=true
        show({slot,index:i,held:true})
        buzz()
      },350)
    },
    onPointerMove(e:PointerEvent) {
      const p=press.current
      if (!p || e.pointerId!==p.id) return
      const {target,discard,travel}=point(e,p)
      if (travel>12) {p.moved=true;clearTimeout(p.timer)}
      if (p.held) show({slot:target,index:p.i,held:true})
      else if (p.moved) show(discard?{slot,index:i,held:false}:null)
    },
    onPointerCancel() { skip.current=true;cancel() },
    onPointerUp(e:PointerEvent) {
      const p=press.current
      if (!p || p.id!==e.pointerId) return
      const {target,discard,travel}=point(e,p)
      cancel()
      skip.current=p.held || p.moved || travel>12
      if (p.held) {
        if (target!==p.slot) {reorder(p.slot,target);buzz()}
      } else if (discard) {buzz();swipe(p.i)}
    },
    onClick(e:MouseEvent) {
      if (skip.current && e.detail) {skip.current=false;return}
      buzz()
      choose(i)
    }
  })
  return {bind,peek}
}
