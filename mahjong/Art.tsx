import { memo } from 'react'
import { Piece } from './Tiles'

const paths = {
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

function ridge(y: number, seed: number) {
  const points = []
  for (let x = 0; x <= 1600; x += 2) {
    const k = x + seed
    const h = y + 52 * Math.sin(k * .013) + 33 * Math.sin(k * .025) + 14 * Math.sin(k * .076)
      + 5 * Math.sin(k * .11) + 3 * Math.cos(k * .42) + 2 * Math.sin(k * 12.9)
    points.push(x + ',' + Math.round(h))
  }
  return 'M0 1000L' + points.join(' ') + 'V1000Z'
}

export const Scenery = memo(function Scenery() {
  return <div className="scenery" aria-hidden="true">
    <svg className="land" viewBox="0 0 1600 1000" preserveAspectRatio="none">
      <defs>
        <linearGradient id="mist" x2="0" y2="1">
          <stop stopColor="#92b9a0" stopOpacity=".22"/><stop offset=".8" stopColor="#bde0ad" stopOpacity="0"/>
        </linearGradient>
        <linearGradient id="near" x2="0" y2="1">
          <stop stopColor="#012921" stopOpacity=".3"/><stop offset="1" stopColor="#031916" stopOpacity=".9"/>
        </linearGradient>
      </defs>
      <path d={ridge(580,32)} fill="url(#mist)"/>
      <path d={ridge(675,981)} fill="url(#mist)"/>
      <path d={ridge(751,502)} fill="url(#near)"/>
      <path d={ridge(890,411)} fill="url(#near)"/>
    </svg>
    <svg className="library" width="0" height="0"><defs>
      <path id="blade" d="M0 0Q24 -21 96 -14Q62 -9 46 -3Q17 8 0 0"/>
      <g id="spray">
        {[[-1,0,61,.95], [0,0,25,1.2], [0,0,-14,1], [29,7,71,.98], [37,6,13,.96], [50,9,41,1.2], [67,9,1,.86]].map(([x,y,r,s],i) =>
          <use key={i} href="#blade" transform={'translate(' + x + ' ' + y + ')rotate(' + r + ')scale(' + s + ')'}/>)}
      </g>
      <symbol id="bough" viewBox="0 0 500 530">
        <path d="M-20 4Q142 35 322 239L314 239Q149 54 -20 18M68 32Q217 39 321 138Q196 46 68 38M104 60Q149 128 155 249L150 249Q144 133 96 60M18 9Q56 120 36 364L28 358Q45 120 4 9"/>
        <use href="#spray" transform="translate(110 46)rotate(-6)scale(1.3)"/>
        <use href="#spray" transform="translate(184 121)rotate(34)scale(1.35)"/>
        <use href="#spray" transform="translate(273 108)rotate(7)scale(1.3)"/>
        <use href="#spray" transform="translate(301 219)rotate(27)scale(1.08)"/>
        <use href="#spray" transform="translate(135 143)rotate(55)scale(1.24)"/>
        <use href="#spray" transform="translate(152 231)rotate(75)scale(1.1)"/>
        <use href="#spray" transform="translate(38 320)rotate(60)scale(1.4)"/>
        <use href="#spray" transform="translate(34 115)rotate(72)scale(1.3)"/>
      </symbol>
    </defs></svg>
    {['nw','ne','se','sw'].map(side => <svg className={'branch ' + side} key={side} viewBox="0 0 500 530"><use href="#bough"/></svg>)}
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
  const coat = ['#f0c58a', '#7c8587', '#da8544', '#f5eacc'][seat]
  const bg = ['#c99155','#638e8b','#bc7260','#729586'][seat]
  return <svg viewBox="0 0 80 80" className="avatar" aria-hidden="true">
    <circle cx="40" cy="40" r="40" fill={bg}/>
    <path fill={coat} d="M11 46Q10 23 15 11Q18 9 32 21Q39 18 48 21Q62 9 65 11Q70 22 69 45Q74 66 40 67Q6 66 11 46"/>
    <path fill="#c37a67" d="M16 30L18 17L27 24ZM53 24L62 17L64 30Z"/>
    <path fill="#fff5df" d="M12 48Q25 52 35 39L40 32L45 39Q56 53 68 48Q67 67 40 67Q11 65 12 48"/>
    <path fill="#573c30" opacity=".55" d="M32 22L30 33L26 24ZM37 20L41 33L45 20ZM49 22L51 33L55 24Z"/>
    <g fill="#27312c"><ellipse cx="27" cy="41" rx="3" ry="4"/><ellipse cx="53" cy="41" rx="3" ry="4"/></g>
    <path fill="#c67969" d="M36 47Q40 45 44 47L40 51Z"/>
    <path fill="none" stroke="#503728" strokeWidth="1.7" d="M33 51Q35 56 40 51Q45 56 47 51M19 50L6 48M18 54L7 56M61 50L74 48M62 54L73 56"/>
    <path fill={['#175748','#284460','#49604c','#90433a'][seat]} d="M12 71L21 60Q40 69 59 60L68 71Q40 90 12 71"/>
    <circle cx="40" cy="68" r="4" fill="#ffd285"/>
  </svg>
}
