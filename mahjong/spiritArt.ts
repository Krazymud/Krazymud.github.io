import type { Spirit } from './Ceremony'
import dragon from './art/spirits/dragon.webp'
import phoenix from './art/spirits/phoenix.webp'
import crane from './art/spirits/crane.webp'
import sea from './art/spirits/dragon-sky.webp'
import flame from './art/spirits/phoenix-sky.webp'
import lake from './art/spirits/crane-sky.webp'

const urls={dragon:[dragon,sea],phoenix:[phoenix,flame],crane:[crane,lake]}
export type SpiritArt={sheet:HTMLImageElement;sky:HTMLImageElement}
const pending=new Map<Spirit,Promise<SpiritArt|null>>()

// Decode on selection or as soon as the winning hand is known.
export function prepareSpirit(kind:Spirit) {
  const cached=pending.get(kind)
  if(cached)return cached
  const promise=Promise.all(urls[kind].map(async src=>{
    const img=new Image()
    img.src=src
    await img.decode()
    return img
  })).then(([sheet,sky])=>({sheet,sky})).catch(()=>{
    if(pending.get(kind)===promise)pending.delete(kind)
    return null
  })
  // No two themes play in the same overlay. A running animation keeps
  // its own references until it finishes or is skipped.
  pending.clear()
  pending.set(kind,promise)
  return promise
}

// On a normal connection give the automatic selector a head start after
// the opening. Warm the HTTP cache one image at a time, without holding
// three decoded atlases in memory. Never compete with the lobby or deal.
export function warmAutomatic() {
  const net=(navigator as Navigator & {connection?:{saveData?:boolean;effectiveType?:string}}).connection
  if(net?.saveData || net?.effectiveType?.includes('2g'))return
  let active=true
  const timeout=window.setTimeout(async()=>{
    for(const kind of ['crane','dragon','phoenix'] as const) {
      if(pending.has(kind))continue
      for(const url of urls[kind]) {
        if(!active || document.hidden)return
        if(url.startsWith('data:'))continue
        const file=new Image()
        file.fetchPriority='low'
        await new Promise<void>(done=>{
          file.onload=file.onerror=()=>done()
          file.src=url
        })
      }
    }
  },3000)
  return ()=>{active=false;clearTimeout(timeout)}
}
