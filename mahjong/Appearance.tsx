import { useContext, useEffect, useRef, useState } from 'react'
import { Icon } from './Art'
import { venues,type Background,type Venue } from './salon/venues'
import { StudioControls } from './salon/StudioControls'
import { RoomVisit } from './salon/RoomVisit'
import type { Studio } from './salon/preferences'
import { VictoryPreview, spiritFor } from './Ceremony'
import { prepareSpirit } from './spiritArt'
import { CastEnabled } from './cast'
import type { TableSound } from './tableSound'
import { isPortrait } from './protocol'
import { PortraitShelf, portraitChoice } from './PortraitShelf'
import bamboo from './art/bamboo.webp'
import lantern from './art/lantern.webp'
import snow from './art/snow.webp'
import host from './art/river-host.webp'
import festival from './art/lantern-host.webp'
import winter from './art/snow-host.webp'
import previews from './art/room-previews.json'
import sheet from './art/room-previews.webp'

export const scenes = {
  bamboo: { label: '竹溪晚照', image: bamboo, home:host, preview:'river-host', back: 'jade' },
  lantern: { label: '桂月灯市', image: lantern, home:festival, preview:'lantern-host', back: 'amber' },
  snow: { label: '雪庭听梅', image: snow, home:winter, preview:'snow-host', back: 'plum' },
} as const
const backs = { jade:'青竹', amber:'宫灯', plum:'梅雪' }
const surfaces = {ivory:'暖玉',porcelain:'白瓷',bold:'大字'}
export const flourishes = {automatic:'随番型',dragon:'苍龙',phoenix:'金凤',crane:'云鹤'}
export type Finish = keyof typeof flourishes
const storageKey = 'zhujian.mahjong.style.v1'
interface Style {
  venue:Background
  surface:keyof typeof surfaces; finish:Finish
  scene: keyof typeof scenes; back: keyof typeof backs; avatar?: number }

function readStyle(): Style {
  try {
    const saved = JSON.parse(sessionStorage.getItem(storageKey) ?? 'null')
    if (saved && Object.hasOwn(scenes,saved.scene) && Object.hasOwn(backs,saved.back)) {
      return {
        venue:Object.hasOwn(venues,saved.venue)?saved.venue:'illustrated',
        surface:Object.hasOwn(surfaces,saved.surface)?saved.surface:'ivory',
        finish:Object.hasOwn(flourishes,saved.finish)?saved.finish:'automatic',
        scene: saved.scene, back: saved.back, avatar: isPortrait(saved.avatar) ? saved.avatar : undefined }
    }
  } catch { /* Optional preference. */ }
  return { scene:'bamboo',venue:'tea',back:'jade',surface:'ivory',finish:'automatic' }
}

export function useAppearance() {
  const [style, set] = useState(readStyle)
  const chosen=useRef(style.avatar!==undefined)
  useEffect(()=>{
    if(chosen.current) return
    let alive=true
    void portraitChoice().then(avatar=>{
      if(alive && !chosen.current && isPortrait(avatar)) set(old=>({...old,avatar}))
    }).catch(()=>{})
    return ()=>{alive=false}
  },[])
  function update(change: Partial<Style>) {
    if ('avatar' in change) {
      chosen.current=true
      void portraitChoice(change).catch(()=>{})
    }
    const next = { ...style, ...change }
    set(next)
    try { sessionStorage.setItem(storageKey, JSON.stringify(next)) } catch { /* Current page only. */ }
  }
  return { style, update }
}

export type Appearance = ReturnType<typeof useAppearance>

function RoomPreview({image}:{image:string}) {
  const i=previews.indexOf(image),rows=Math.ceil(previews.length/4)
  return <i className="room-thumb" aria-hidden="true"><i style={{
    backgroundImage:'url('+sheet+')',backgroundSize:'400% '+rows*100+'%',
    backgroundPosition:(i%4)*100/3+'% '+Math.floor(i/4)*100/(rows-1)+'%',
  }}/></i>
}

export function Gallery({ appearance,sound,studio }: { appearance: Appearance;sound:TableSound;studio:Studio }) {
  const {style,update}=appearance
  const [preview,setPreview]=useState(false)
  const [visit,showRoom]=useState(false)
  function selectRoom(venue:Venue){
    const scene=venues[venue].scene
    update({venue,scene,back:scenes[scene].back})
    showRoom(false)
  }
  const animated=useContext(CastEnabled)
  useEffect(()=>{
    if(!animated)return
    sound.prepareSpirits()
    void prepareSpirit(spiritFor('九莲宝灯',style.finish))
  },[style.finish,animated,sound])
  return <>
    {visit && <RoomVisit first={style.venue==='illustrated'?'tea':style.venue} select={selectRoom}
      close={()=>showRoom(false)} studio={studio} surface={style.surface}
      back={id=>id===style.venue?style.back:scenes[venues[id].scene].back}/>}
    <div className="gallery" inert={visit}>
    <h3 className="room-title">实景包间<button type="button" className="text-btn" onClick={()=>showRoom(true)}><Icon name="scene"/>预览包间</button></h3>
    <div className="venues">{(Object.keys(venues) as Venue[]).map(id=>
      <button type="button" key={id} aria-pressed={style.venue===id} onClick={()=>selectRoom(id)}>
        <RoomPreview image={'venues/'+id}/><span>{venues[id].title}</span>
        {style.venue===id && <Icon name="check"/>}
      </button>)}
    </div>
    <h3>原画场景</h3>
    <div className="scenes">
      {(Object.keys(scenes) as (keyof typeof scenes)[]).map(id=>
        <button key={id} aria-pressed={style.venue==='illustrated' && style.scene===id} onClick={()=>update({venue:'illustrated',scene:id,back:scenes[id].back})}>
          <RoomPreview image={scenes[id].preview}/><span>{scenes[id].label}</span>
          {style.venue==='illustrated' && style.scene===id && <Icon name="check"/>}
        </button>)}
    </div>
    <StudioControls studio={studio}/>
    <h3>牌背</h3>
    <div className="backs">
      {(Object.keys(backs) as (keyof typeof backs)[]).map(id=>
        <button key={id} aria-pressed={style.back===id} onClick={()=>update({back:id})}>
          <span data-back={id} className="piece back"><svg aria-hidden="true"><use href={'#back-'+id}/></svg></span>
          {backs[id]}
        </button>)}
    </div>
    <h3>牌面</h3>
    <div className="backs face-choice">
      {(Object.keys(surfaces) as (keyof typeof surfaces)[]).map(id=>
        <button key={id} data-surface={id} aria-pressed={style.surface===id} onClick={()=>update({surface:id})}>
          <span className="piece"><svg aria-hidden="true"><use href="#tile4"/></svg></span>{surfaces[id]}
        </button>)}
    </div>
    <div className="gallery-title"><h3>和牌演出</h3>
      <button type="button" className="text-btn" onClick={()=>{setPreview(true);sound.play({effect:4})}}><Icon name="play"/>试播</button>
    </div>
    <div className="finish-choice">
      {(Object.keys(flourishes) as Finish[]).map(id=>
        <button key={id} data-figure={id} aria-pressed={style.finish===id} onClick={()=>update({finish:id})}>
          <i/>{flourishes[id]}
        </button>)}
    </div>
    {preview && <VictoryPreview finish={style.finish} sound={sound} leave={()=>setPreview(false)}/>}
  </div></>
}

export function PortraitPicker({ appearance, close }: { appearance: Appearance; close: () => void }) {
  return <PortraitShelf current={appearance.style.avatar}
    pick={avatar=>{appearance.update({avatar});close()}}
    reset={()=>{appearance.update({avatar:undefined});close()}}/>
}
