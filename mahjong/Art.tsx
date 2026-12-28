import { memo } from 'react'
import { Piece } from './Tiles'

const paths = {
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

export const Scenery = memo(function Scenery({ src }: { src: string }) {
  return <div className="scenery" aria-hidden="true">
    <img className="land" key={src} src={src} alt="" fetchPriority="high"/>
    <svg className="library" width="0" height="0"><defs>
      <path id="blade" d="M0 0Q24 -21 96 -14Q62 -9 46 -3Q17 8 0 0"/>
    </defs></svg>
    <svg className="grain" width="100%" height="100%">
      <filter id="noise"><feTurbulence baseFrequency=".76" numOctaves="3" stitchTiles="stitch"/></filter>
      <rect width="100%" height="100%" filter="url(#noise)"/>
    </svg>
  </div>
})

export function Hero() {
  return <section className="hero">
    <div className="hero-title">
      <h1>四人麻将</h1>
      <p>好友联机 <i/> 电脑补位</p>
    </div>
    <div className="still-life" aria-hidden="true">
      <div className="ring"/>
      <svg className="accents" viewBox="0 0 520 340">
        <g fill="#c5b275" opacity=".78">
          <use href="#blade" transform="translate(55 126)rotate(46)scale(.55)"/>
          <use href="#blade" transform="translate(391 59)rotate(-19)scale(.42)"/>
          <use href="#blade" transform="translate(376 304)rotate(25)scale(.89)"/>
          <use href="#blade" transform="translate(370 305)rotate(-14)scale(.54)"/>
          <use href="#blade" transform="translate(24 292)rotate(-7)scale(.62)"/>
        </g>
      </svg>
      <div className="hero-stack">
        <Piece f={9}/><Piece f={31}/><Piece f={32}/>
      </div>
      <div className="die"><i/><i/><i/><i/></div>
    </div>
  </section>
}

export function Avatar({ seat }: { seat: number }) {
  return <span className="avatar" data-portrait={seat} aria-hidden="true"/>
}
