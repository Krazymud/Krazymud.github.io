import { createContext, useSyncExternalStore } from 'react'
import type { RoomView } from './protocol'
import type { Cue } from './events'
import duck from './art/cast/duck.webp'
import boss from './art/cast/boss.webp'
import shiba from './art/cast/shiba.webp'
import panda from './art/cast/panda.webp'
import puffer from './art/cast/puffer.webp'
import chili from './art/cast/chili.webp'
import dice from './art/cast/dice.webp'
import granny from './art/cast/granny.webp'

// Local animation data is keyed by the existing public portrait IDs. A room
// doesn't need to send an extra event, an image URL or an expression.
export const castIds = [4,5,6,7,9,23,32,36] as const
const strips = new Map<number,string>([[4,duck],[5,boss],[6,shiba],[7,panda],[9,puffer],[23,chili],[32,dice],[36,granny]])
export const portraitStrip = (id:number) => strips.get(id)
export type PortraitMood = 'idle'|'call'|'win'|'loss'

export function reaction(t:NonNullable<RoomView['table']>, seat:number, cue?:Cue|null): PortraitMood {
  if(t.result){
    const {winner,method}=t.result
    if(winner===seat)return 'win'
    if(winner!==null && method!=='自摸' && t.active===seat)return 'loss'
    return 'idle'
  }
  const action=cue?.action
  return action?.seat===seat && (action.kind==='碰'||action.kind.endsWith('杠'))?'call':'idle'
}

export const CastEnabled=createContext(false)
const reduced='(prefers-reduced-motion: reduce)'
function subscribe(update:()=>void) {
  const query=matchMedia(reduced)
  query.addEventListener('change',update)
  return ()=>query.removeEventListener('change',update)
}
export function useCastEnabled(motion:boolean) {
  const reduce=useSyncExternalStore(subscribe,()=>matchMedia(reduced).matches)
  return motion && !reduce
}
