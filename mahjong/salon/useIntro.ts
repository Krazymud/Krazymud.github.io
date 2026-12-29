import { useCallback, useEffect, useMemo, useState } from 'react'
import type { RoomView } from '../protocol'
import { detailFor, type Preferences, type Studio } from './preferences'

const key='zhujian.mahjong.intro.v2'
export function leadTime(config:Preferences,motion:boolean,first:boolean){
  if(!motion || matchMedia('(prefers-reduced-motion: reduce)').matches)return 0
  if(!detailFor(config.quality))return 1050
  switch(config.pace) {
    case 'fast':return 1050
    case 'normal':return 3650
    case 'immersive':return 8900
    default:return first?8900:3650
  }
}
export function useIntro(room:RoomView,studio:Studio,motion:boolean,present:(id:string)=>void){
  const t=room.table!
  const id=t.handId
  const [finished,finish]=useState('')
  const [beat,setBeat]=useState(0)
  const start=useMemo(()=>{
    try{ if(sessionStorage.getItem(key)===id)return null }catch{ /* Unavailable storage */ }
    if(t.result || t.history.length || !t.dice || document.hidden)return null
    if(!detailFor(studio.config.quality) || (room.code && !room.opening))return null
    const duration=leadTime(studio.config,motion,(t.series?.number??1)===1)
    if(!duration)return null
    const time=performance.now()
    const age=room.opening?Math.max(0,room.opening.duration-room.opening.left):0
    if(room.opening && age>1800)return null
    return {began:time-age,duration:Math.min(duration,room.opening?.duration??duration)}
  },[id])
  const skip=useCallback(()=>finish(id),[id])
  const showing=!!start && !t.history.length && !t.result && !room.paused && motion &&
    finished!==id && studio.status!=='unavailable' && studio.config.quality!=='smooth'
  useEffect(()=>{
    if(!showing) {
      present(id)
      try{sessionStorage.setItem(key,id)}catch{ /* Optional marker. */ }
      return
    }
    setBeat(0)
    const abort=()=>{if(document.hidden)skip()}
    const timer=setTimeout(skip,start.duration+(room.code?800:5400))
    document.addEventListener('visibilitychange',abort)
    return ()=>{clearTimeout(timer);document.removeEventListener('visibilitychange',abort)}
  },[showing,present,start,id,skip,room.code])
  return {start:showing?start:null,handled:!!start,skip,beat,setBeat}
}
export type Intro=ReturnType<typeof useIntro>
