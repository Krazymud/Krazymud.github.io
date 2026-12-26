import { useEffect, useState } from 'react'

export const scenes = [
  { id:'river', name:'江南雨夜', back:'jade', hours:'19:00 – 23:00' },
  { id:'tea', name:'午后茶馆', back:'bamboo', hours:'06:00 – 17:00' },
  { id:'snow', name:'雪夜围炉', back:'amber', hours:'23:00 – 06:00' },
  { id:'roof', name:'霓虹天台', back:'porcelain', hours:'17:00 – 19:00' },
] as const

export const backs = [
  { id:'jade', name:'翡翠', motif:'莲纹' },
  { id:'bamboo', name:'竹青', motif:'竹叶' },
  { id:'amber', name:'琥珀', motif:'梅花' },
  { id:'porcelain', name:'青瓷', motif:'云水' },
] as const

export type Scene = typeof scenes[number]['id']
export type TileBack = typeof backs[number]['id']
export type ReadingTime = 'normal' | 'long' | 'manual'
const readingKey='shiguang.mahjong.reading.v1'
export type DramaMode = 'full' | 'highlight' | 'off'
export type Appearance = { scene:Scene|'auto'; back:TileBack|'match'; motion:boolean }
export const styleKey='shiguang.mahjong.appearance.v1'
export const dramaKey='shiguang.mahjong.drama.v1'
export const initialStyle:Appearance={scene:'auto',back:'match',motion:true}

export function byHour(hour:number):Scene{
  if(hour<6||hour>=23)return 'snow'
  if(hour<17)return 'tea'
  if(hour<19)return 'roof'
  return 'river'
}

function readStyle():Appearance {
  try {
    const saved=JSON.parse(localStorage.getItem(styleKey)??'null')
    return {
      scene:scenes.some(s=>s.id===saved?.scene)?saved.scene:'auto',
      back:backs.some(b=>b.id===saved?.back)?saved.back:'match',
      motion:saved?.motion!==false,
    }
  } catch { return initialStyle }
}

function readDrama():DramaMode {
  try {
    const saved=localStorage.getItem(dramaKey)
    if(saved==='full'||saved==='highlight'||saved==='off')return saved
  } catch { /* Optional in private mode. */ }
  return 'full'
}

export function useTableStyle(){
  const [preferences,setPreferences]=useState(readStyle)
  const [drama,setDramaState]=useState<DramaMode>(readDrama)
  const [readingTime,setReading]=useState<ReadingTime>(()=>{
    try{
      const value=localStorage.getItem(readingKey)
      if(value==='long'||value==='manual')return value
    }catch{ /* Local preference is optional. */ }
    return 'normal'
  })
  const setReadingTime=(value:ReadingTime)=>{
    setReading(value)
    try{localStorage.setItem(readingKey,value)}catch{ /* In-memory preference. */ }
  }
  const [hour,setHour]=useState(()=>new Date().getHours())
  useEffect(()=>{
    if(preferences.scene!=='auto')return
    const refresh=()=>setHour(new Date().getHours())
    refresh()
    const timer=window.setInterval(refresh,30000)
    document.addEventListener('visibilitychange',refresh)
    return ()=>{
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange',refresh)
    }
  },[preferences.scene])
  const sceneId=preferences.scene==='auto'?byHour(hour):preferences.scene
  const scene=scenes.find(s=>s.id===sceneId)!
  const back=preferences.back==='match'?scene.back:preferences.back
  function update(patch:Partial<Appearance>){
    const next={...preferences,...patch}
    setPreferences(next)
    try{localStorage.setItem(styleKey,JSON.stringify(next))}catch{/* Still works for this visit. */}
  }
  function setDrama(next:DramaMode){
    setDramaState(next)
    try{localStorage.setItem(dramaKey,next)}catch{/* Still works for this visit. */}
  }
  return {preferences,scene,back,update,drama,setDrama,readingTime,setReadingTime}
}
export type TableStyle=ReturnType<typeof useTableStyle>
