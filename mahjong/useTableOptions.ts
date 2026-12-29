import { useEffect, useRef, useState } from 'react'
import { airNames, type Ambience } from './salon/venues'
import { TableSound } from './tableSound'
import type { Mixer, Scene, SoundGroup } from './soundtrack'

const key='zhujian.mahjong.options.v1'
export const switches={
  assist:['实战辅助','选牌看听口、未见张数和同牌标记'],
  confirm:['防误触','再点同张取消，按「出牌」确认打出'],
  swipe:['上滑出牌','向牌桌中心上滑并松手直接打出。长按放大，左右拖动理牌'],
  vibrate:['触感反馈','选牌和理牌时轻震，需设备支持'],
  social:['好友互动','关闭后不显示互动，也不能发送表情和动作'],
  motion:['对局动效','摸打、亮牌和胡牌特效，尊重系统减弱动态设置'],
}
export const soundGroups={voice:'普通话报牌',effects:'牌桌音效',music:'场景配乐',nature:'溪水环境声'}
export const groups=Object.keys(soundGroups) as SoundGroup[]
export type Options=Record<keyof typeof switches,boolean>&Mixer
const initial={voice:95,effects:84,music:30,nature:25}

export function readOptions():Options {
  const values:Options={assist:true,confirm:true,swipe:false,vibrate:true,social:true,motion:true,
    voice:true,effects:true,music:typeof AudioContext!=='undefined',nature:false,levels:{...initial}}
  try{
    const saved=JSON.parse(sessionStorage.getItem(key)??'null')
    for (const name of Object.keys(values) as (keyof Options)[]){
      if(name!=='levels' && typeof saved?.[name]==='boolean') values[name]=saved[name]
    }
    if(saved?.voice===false && saved?.effects===false && saved.music===undefined)values.music=false
    for(const name of groups){
      const value=saved?.levels?.[name]
      if(Number.isFinite(value))values.levels[name]=Math.max(0,Math.min(100,Math.round(value)))
    }
  }catch { /* Session preferences are optional. */ }
  return values
}

export function useTableOptions(scene:Scene,chat:boolean,air:Ambience='water') {
  const [options,setOptions]=useState(readOptions)
  const [sound]=useState(()=>new TableSound())
  const unmuted=useRef<Options|null>(null)
  useEffect(()=>{sound.setScene(scene,air)},[scene,air,sound])
  useEffect(()=>{sound.conversation(chat)},[chat,sound])
  useEffect(()=>{
    function visibility(){ if(document.hidden)sound.silence();else sound.resume() }
    const pause=()=>sound.silence()
    document.addEventListener('visibilitychange',visibility)
    window.addEventListener('pagehide',pause)
    window.addEventListener('pageshow',visibility)
    return ()=>{
      document.removeEventListener('visibilitychange',visibility)
      window.removeEventListener('pagehide',pause)
      window.removeEventListener('pageshow',visibility)
      sound.destroy()
    }
  },[sound])

  function update(next:Options){
    sound.configure(next)
    sound.unlock(next)
    setOptions(next)
    try{sessionStorage.setItem(key,JSON.stringify(next))}catch{ /* In memory only. */ }
  }
  const muted=groups.every(k=>!options[k]||!options.levels[k])
  const toggle=(name:keyof typeof switches | SoundGroup)=>{
    const next={...options,[name]:!options[name]}
    if (name in soundGroups && !next.levels[name as SoundGroup]) {
      next.levels={...options.levels,[name]:initial[name as SoundGroup]}
    }
    update(next)
  }
  function setLevel(name:SoundGroup,level:number){
    update({...options,[name]:level>0,levels:{...options.levels,[name]:level}})
  }
  function toggleSound(){
    if (!muted) {
      unmuted.current=options
      update({...options,voice:false,effects:false,music:false,nature:false})
      return
    }
    const saved=unmuted.current
    unmuted.current=null
    update({...options,voice:saved?.voice??true,effects:saved?.effects??true,music:saved?.music??false,
      nature:saved?.nature??false,levels:saved?.levels??{...initial}})
  }
  return {labels:{...soundGroups,nature:airNames[air]},options,toggle,sound,muted,toggleSound,setLevel,unlock:()=>sound.unlock(options)}
}
