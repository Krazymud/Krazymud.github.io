import { useLayoutEffect, useRef, type RefObject } from 'react'
import { logicalMove } from './handGesture'
import type { RoomView } from './protocol'
import type { Flash } from './useCues'

type Point = {x:number;y:number}
type Origin = {hand:string;turn:number;point:Point}
const rotations=[0,-90,180,90]
const centre=(rect:DOMRect)=>({x:rect.left+rect.width/2,y:rect.top+rect.height/2})

// Viewport coordinates include CSS rotation on a portrait-locked phone.
// Work in logical table pixels so the flight terminates on the actual tile.
function point(root:HTMLElement,el:HTMLElement|null):Point|undefined {
  if (!el || !el.offsetWidth) return
  const field=root.getBoundingClientRect()
  const from=centre(field), to=centre(el.getBoundingClientRect())
  const angle=parseInt(getComputedStyle(root).getPropertyValue('--angle-screen'))||0
  const {across,up}=logicalMove(to.x-from.x,to.y-from.y,angle)
  return {x:root.clientWidth/2+across,y:root.clientHeight/2-up}
}

export function useFlights(field:RefObject<HTMLElement|null>,room:RoomView,flash:Flash|null,motion:boolean) {
  const hand=room.table!.handId
  const remaining=room.table!.remaining
  const turn=room.table!.history.length
  const chosen=useRef<Origin|undefined>(undefined)
  const positions=useRef<{stock?:Point;recent?:Point}>({})
  const past=useRef(positions.current)
  useLayoutEffect(()=>{
    const root=field.current
    if (!root || !motion) return
    past.current=positions.current
    positions.current={
      stock:point(root,root.querySelector('.live-wall [data-next]')),
      recent:point(root,root.querySelector('.recent .piece')),
    }
  },[hand,turn,remaining,motion,field])

  useLayoutEffect(()=>{
    const root=field.current
    const layer=root?.querySelector<HTMLElement>('.tile-flights')
    if (!root || !layer || !motion || !flash || flash.id!==[hand,turn,remaining].join('-') ||
      !root.animate || document.hidden ||
      matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const cancel:(()=>void)[]=[]
    const find=(selector:string)=>root.querySelector<HTMLElement>(selector)
    function fly(target:HTMLElement|null,origin:Point|undefined,startAngle:number,endAngle:number,duration:number,delay=0) {
      if (!root || !layer || !target || !origin) return
      const dest=point(root,target)
      if(!dest) return
      const ghost=target.cloneNode(true) as HTMLElement
      ghost.classList.remove('matched')
      ghost.style.width=target.offsetWidth+'px'
      layer.appendChild(ghost)
      const dx=dest.x-origin.x,dy=dest.y-origin.y
      const lift=Math.min(65,Math.hypot(dx,dy)*.2)
      const place=(p:number,height:number,scale:number,tilt:number)=>{
        const x=origin.x+p*dx, y=origin.y+p*dy-height*lift
        const angle=startAngle+p*(endAngle-startAngle)
        return 'translate3d('+x+'px,'+y+'px,0) translate(-50%,-50%) perspective(450px) rotateZ('+angle+'deg) rotateX('+tilt+'deg) scale('+scale+')'
      }
      const anim=ghost.animate([
        {transform:place(0,0,1.1,28),opacity:.62,easing:'cubic-bezier(.21,.62,.38,.93)'},
        {transform:place(.54,1,1.35,12),opacity:1,offset:.44,easing:'cubic-bezier(.44,0,.76,.54)'},
        {transform:place(1,0,.96,0),offset:.82},
        {transform:place(1,.07,1.02,0),offset:.9},
        {transform:place(1,0,1,0)}
      ],{duration,delay,fill:'forwards'})
      target.style.visibility='hidden'
      const reveal=()=>{target.style.removeProperty('visibility');ghost.remove()}
      anim.onfinish=reveal
      cancel.push(()=>{anim.onfinish=null;anim.cancel();reveal()})
    }
    const action=flash.action
    const local=(seat:number)=>(seat-room.you+4)%4
    if(action?.kind==='打') {
      const i=local(action.seat)
      const pending=chosen.current
      const source=(!i && pending?.hand===hand && pending.turn===turn-1)?pending.point
        :point(root,find(i?'.side-'+i+' .rack':'.hand'))
      fly(find('.side-'+i+' .recent .piece'),source,rotations[i]+(i===1?12:-9),rotations[i],238)
      chosen.current=undefined
    } else if(action && (action.kind==='碰' || action.kind==='明杠') && flash.from!==undefined){
      const i=local(action.seat)
      const source=past.current.recent??point(root,find('.side-'+local(flash.from)+' .rack'))
      fly(find((i?'.side-'+i+' .rack':'.hand')+' .set:last-of-type .piece:last-child'),source,
        rotations[local(flash.from)],rotations[i],262)
    }
    if(flash.draw!==undefined) {
      const i=local(flash.draw)
      const from=past.current.stock??point(root,find('.compass'))
      fly(find((i?'.side-'+i+' .rack':'.hand')+' .drawn .piece'),from,
        rotations[i]-18,rotations[i],242,action?128:0)
    }
    function clear(){cancel.splice(0).forEach(stop=>stop())}
    window.addEventListener('resize',clear)
    return ()=>{window.removeEventListener('resize',clear);clear()}
  },[flash,field,motion,room.you,hand,turn,remaining])

  return (index:number)=>{
    const root=field.current
    if(!root || !motion)return
    const source=point(root,root.querySelector('.hand-tile[data-index="'+index+'"]'))
    if (source) chosen.current={point:source,hand,turn}
  }
}
