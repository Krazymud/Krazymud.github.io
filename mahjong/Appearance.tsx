import { useState } from 'react'
import { Avatar, Icon } from './Art'
import bamboo from './art/bamboo.webp'
import lantern from './art/lantern.webp'
import snow from './art/snow.webp'

export const scenes = {
  bamboo: { label: '竹溪晚照', image: bamboo, back: 'jade' },
  lantern: { label: '桂月灯市', image: lantern, back: 'amber' },
  snow: { label: '雪庭听梅', image: snow, back: 'plum' },
} as const
const backs = { jade:'青竹', amber:'宫灯', plum:'梅雪' }
export const cats = ['松风', '阿竹', '小满', '白露']
const storageKey = 'zhujian.mahjong.style.v1'
interface Style { scene: keyof typeof scenes; back: keyof typeof backs; avatar?: number }

function readStyle(): Style {
  try {
    const saved = JSON.parse(sessionStorage.getItem(storageKey) ?? 'null')
    if (saved && Object.hasOwn(scenes,saved.scene) && Object.hasOwn(backs,saved.back)) {
      return { scene: saved.scene, back: saved.back, avatar: [0,1,2,3].includes(saved.avatar) ? saved.avatar : undefined }
    }
  } catch { /* Optional preference. */ }
  return { scene:'bamboo',back:'jade' }
}

export function useAppearance() {
  const [style, set] = useState(readStyle)
  function update(change: Partial<Style>) {
    const next = { ...style, ...change }
    set(next)
    try { sessionStorage.setItem(storageKey, JSON.stringify(next)) } catch { /* Current page only. */ }
  }
  return { style, update }
}

export type Appearance = ReturnType<typeof useAppearance>

export function Gallery({ appearance }: { appearance: Appearance }) {
  const {style,update}=appearance
  return <div className="gallery">
    <h3>场景</h3>
    <div className="scenes">
      {(Object.keys(scenes) as (keyof typeof scenes)[]).map(id=>
        <button key={id} aria-pressed={style.scene===id} onClick={()=>update({scene:id,back:scenes[id].back})}>
          <img src={scenes[id].image} alt=""/><span>{scenes[id].label}</span>
          {style.scene===id && <Icon name="check"/>}
        </button>)}
    </div>
    <h3>牌背</h3>
    <div className="backs">
      {(Object.keys(backs) as (keyof typeof backs)[]).map(id=>
        <button key={id} aria-pressed={style.back===id} onClick={()=>update({back:id})}>
          <span data-back={id} className="piece back"><svg aria-hidden="true"><use href={'#back-'+id}/></svg></span>
          {backs[id]}
        </button>)}
    </div>
  </div>
}

export function PortraitPicker({ appearance, close }: { appearance: Appearance; close: () => void }) {
  return <div className="cat-picker">
    {cats.map((name,i)=><button key={name} aria-pressed={appearance.style.avatar===i}
      onClick={()=>{appearance.update({avatar:i});close()}}>
      <Avatar seat={i}/>{name}</button>)}
    <button className="text-btn" aria-pressed={appearance.style.avatar===undefined}
      onClick={()=>{appearance.update({avatar:undefined});close()}}>按座位分配</button>
  </div>
}
