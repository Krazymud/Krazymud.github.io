import { useState } from 'react'

export const qualityNames={auto:'自动',smooth:'流畅',balanced:'均衡',hd:'高清',ultra:'极致'}
export const paceNames={auto:'首局沉浸',immersive:'沉浸',normal:'标准',fast:'极速'}
export const handNames={
  none:'不显示',plain:'素手',sport:'劲腕',jade:'玉镯',silk:'古风长袖',suit:'正装',
  cat:'白猫爪',panda:'小熊猫爪',shiba:'柴犬爪',bamboo:'熊猫爪',robot:'机械手',
}
export type Quality=keyof typeof qualityNames
export type Detail=Exclude<Quality,'auto'|'smooth'>
export function is3D(status:Studio['status']):status is Detail {
  return status==='balanced'||status==='hd'||status==='ultra'
}
export type Hand=keyof typeof handNames
export type Pace=keyof typeof paceNames
export interface Preferences {
  quality:Quality
  pace:Pace
  hand:Hand
  camera:boolean
  natural:boolean
}
export const defaults:Preferences={quality:'ultra',pace:'auto',hand:'panda',camera:true,natural:false}
const storage='zhujian.mahjong.salon.v1'

export function loadPreferences() {
  const p={...defaults}
  try {
    const saved=JSON.parse(sessionStorage.getItem(storage)??'null')
    if (typeof saved?.quality==='string' && Object.hasOwn(qualityNames,saved.quality)) p.quality=saved.quality
    if (typeof saved?.pace==='string' && Object.hasOwn(paceNames,saved.pace)) p.pace=saved.pace
    if (typeof saved?.hand==='string' && Object.hasOwn(handNames,saved.hand)) p.hand=saved.hand
    if (typeof saved?.camera==='boolean') p.camera=saved.camera
    if (typeof saved?.natural==='boolean') p.natural=saved.natural
  } catch { /* Session storage can be disabled. */ }
  return p
}
export function useStudio() {
  const [config,setConfig]=useState(loadPreferences)
  const [status,setStatus]=useState<'off'|'loading'|'unavailable'|Detail>('off')
  function update(change:Partial<Preferences>){
    const next={...config,...change}
    setConfig(next)
    try{sessionStorage.setItem(storage,JSON.stringify(next))}catch{ /* in memory */ }
  }
  return {config,status,setStatus,update}
}
export type Studio=ReturnType<typeof useStudio>

export function autoDetail(memory:number|undefined,cores:number,touch:boolean):Detail|null{
  // These are coarse hints, not a GPU benchmark. Missing memory information
  // on Safari must not by itself force a flat table.
  if(memory && memory<=2)return null
  if(cores<=4 || (memory && memory<=4))return 'balanced'
  return !touch && cores>=8?'ultra':'hd'
}
export function detailFor(quality:Quality):Detail|null {
  if (quality==='smooth')return null
  if (quality!=='auto')return quality
  return autoDetail((navigator as Navigator & {deviceMemory?:number}).deviceMemory,
    navigator.hardwareConcurrency||4,matchMedia('(pointer:coarse)').matches)
}
