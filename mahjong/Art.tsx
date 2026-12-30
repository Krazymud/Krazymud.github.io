import { lazy, memo, Suspense, useContext, type CSSProperties } from 'react'
import { CastEnabled, portraitStrip, type PortraitMood } from './cast'
import sign from './art/sign-gold.webp'
import { isPortrait } from './protocol'

// Keep the original portrait visible if the effect chunk is late or unavailable.
const PortraitMotion=lazy(()=>import('./PortraitMotion')
  .then(m=>({default:m.PortraitMotion}))
  .catch(()=>({default:()=>null})))

const paths = {
  shuffle: 'M3 5h2c6 0 8 14 14 14h2m-4-4 4 4-4 4M3 19h2q2 0 4-3M15 8q2-3 4-3h2m-4-4 4 4-4 4',
  mic: 'M8 6a4 4 0 1 1 8 0v5a4 4 0 1 1-8 0ZM5 10v1a7 7 0 0 0 14 0v-1M12 18v4M9 22h6',
  smile: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM7 10q1.5-3 3 0M14 10q1.5-3 3 0M7.5 14q4.5 6 9 0',
  review: 'M4 10a9 9 0 1 1 1 7M3 4v6h6M12 7v6l4 2',
  scene: 'M5 3H19Q21 3 21 5V19Q21 21 19 21H5Q3 21 3 19V5Q3 3 5 3ZM3 16L9 10L14 15L17 12L21 16M17 7.5A1.5 1.5 0 1 1 14 7.5A1.5 1.5 0 1 1 17 7.5',
  share: 'M8 11L16 6M8 13L16 18M8 12A3 3 0 1 1 2 12A3 3 0 1 1 8 12M22 5A3 3 0 1 1 16 5A3 3 0 1 1 22 5M22 19A3 3 0 1 1 16 19A3 3 0 1 1 22 19',
  settings: 'M3 6H8M12 6H21M3 12H14M18 12H21M3 18H6M10 18H21M12 6a2 2 0 1 1-4 0a2 2 0 1 1 4 0M18 12a2 2 0 1 1-4 0a2 2 0 1 1 4 0M10 18a2 2 0 1 1-4 0a2 2 0 1 1 4 0',
  speaker: 'M3 9H7L12 5V19L7 15H3ZM16 8Q20 12 16 16M19 5Q25 12 19 19',
  screen: 'M4 5H20Q22 5 22 7V17Q22 19 20 19H4Q2 19 2 17V7Q2 5 4 5ZM18 11V13',
  book: 'M12 6Q7 3 2 5V19Q7 17 12 20Q17 17 22 19V5Q17 3 12 6V20',
  arrow: 'M4 12H20M14 6L20 12L14 18',
  exit: 'M14 5L7 12L14 19M7 12H21M3 4V20',
  copy: 'M9 8H19Q21 8 21 10V20Q21 22 19 22H9Q7 22 7 20V10Q7 8 9 8M3 16V4Q3 2 5 2H15',
  close: 'M5 5L19 19M5 19L19 5',
  check: 'M5 12L10 17L20 6',
  person: 'M16 7A4 4 0 1 1 8 7A4 4 0 0 1 16 7M4 21A8 7 0 0 1 20 21',
  list: 'M9 5H21M9 12H21M9 19H21M3 5H4M3 12H4M3 19H4',
  tip: 'M9 17C9 13 5 13 5 8A7 7 0 1 1 19 8C19 13 15 13 15 17ZM10 21H14',
  play: 'M7 4L20 12L7 20Z',
  plus: 'M4 12H20M12 4V20',
  invite: 'M13 7A4 4 0 1 1 5 7A4 4 0 1 1 13 7M2 21Q2 14 9 14Q16 14 16 21M19 7V15M15 11H23',
}
export function Icon({ name }: { name: keyof typeof paths }) {
  return <svg aria-hidden="true" className="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]}/></svg>
}

export const Scenery = memo(function Scenery({ src,motion }: { src:string;motion:boolean }) {
  return <div className="scenery" aria-hidden="true">
    <img className="land" key={src} src={src} alt="" fetchPriority="high"/>
    {motion && <div className="weather">
      {Array.from({length:19},(_,i)=><i key={i} style={{
        '--distance':(i*31+7)%99+'%', '--offset':(i*7%15)/-1.3+'s',
        '--period':(6+i%7*1.4)+'s', '--size':(i%4+2)+'px',
      } as CSSProperties}/>)}
    </div>}
  </div>
})

export function Hero() {
  return <section className="hero">
    <h1><img src={sign} width="1180" height="393" alt="竹间雀馆" fetchPriority="high"/></h1>
    <p><i/>{import.meta.env.VITE_MAHJONG_PRACTICE==='1'?'离线试玩':'好友联机'}<span/>电脑补位<i/></p>
  </section>
}

export function Avatar({ seat, mood='idle', preview=false, still=false }: {
  seat:number; mood?:PortraitMood; preview?:boolean; still?:boolean
}) {
  const enabled=useContext(CastEnabled)
  const id=isPortrait(seat)?seat:0
  const index=id-4
  const offset=(n:number)=>((n+.5)*101-50)/304*100+'%'
  const position=index>=0 && index<64 ? offset(index%4)+' '+offset(Math.floor(index/4)%4) : undefined
  const living=enabled && !still && !!portraitStrip(id)
  return <span className="avatar" data-portrait={id} aria-hidden="true" style={{backgroundPosition:position}}
    data-living={living || undefined} data-mood={living?mood:undefined}
    data-sheet={position?Math.floor(index/16):undefined}>
    {living && <Suspense fallback={null}><PortraitMotion key={id} id={id} mood={mood} preview={preview}/></Suspense>}
  </span>
}
