import { memo } from 'react'
import { faces, tileName, type Tile } from './rules'

const ink = '#182f50', ruby = '#c12d24', jade = '#087051', ivory = '#fff5da'
const dotPositions = [
  [], [], [[36, 25], [36, 71]], [[16, 18], [36, 48], [56, 78]],
  [[18, 25], [54, 25], [18, 71], [54, 71]],
  [[15, 18], [57, 18], [36, 48], [15, 78], [57, 78]],
  [18, 48, 78].flatMap(y => [[19, y], [53, y]]),
  [[12, 14], [36, 23], [60, 32], [20, 54], [52, 54], [20, 80], [52, 80]],
  [12, 36, 60, 84].flatMap(y => [[20, y], [52, y]]),
  [18, 48, 78].flatMap(y => [[12, y], [36, y], [60, y]]),
]
const colors = [jade, ink, ruby]

function Circles({ n }: { n: number }) {
  if (n === 1) return <g transform="translate(36 48)">
    <circle r="33" fill={ink}/><circle r="30.5" fill="none" stroke="#f6d88b"/>
    <circle r="27.5" fill="none" stroke={ivory} strokeWidth="1.5"/>
    {Array.from({ length: 12 }, (_, i) => <path key={i} transform={'rotate(' + i * 30 + ')'}
      d="M0 -26Q-9 -21 0 -12Q9 -21 0 -26M0 -23Q4 -19 0 -15Q-4 -19 0 -23" fillRule="evenodd" fill={ivory}/>)}
    <circle r="13.5" fill={ivory}/><circle r="11" fill={ruby}/><circle r="6" stroke={ivory} fill="none" strokeWidth="1.6"/>
  </g>
  const palette = ['', '', '01', '102', '1100', '00211', '002222', '0002222', '11111111', '000222111'][n]
  return <>{dotPositions[n].map(([x,y], i) => <g transform={'translate(' + x + ' ' + y + ') scale(' + [0,0,2,1.5,1.6,1.35,1.4,1.1,1.13,1.09][n] + ')'} key={i}>
    <circle r="10" fill={colors[Number(palette[i])]}/><circle r="7.2" stroke={ivory} strokeWidth="1.2" fill="none"/>
    <circle r="3.8" fill={ivory}/><circle r="2.1" fill={colors[Number(palette[i])]}/>
  </g>)}</>
}

function Bamboo({ n }: { n: number }) {
  if (n === 1) return <g>
    <path fill={jade} d="M4 92Q18 54 31 39C44 28 29 13 47 10Q59 8 60 23L54 32Q62 58 38 67L14 82L24 67Z"/>
    <path fill={ink} d="M4 86L20 43L42 38Q46 57 4 86"/>
    <path fill={ruby} d="M46 12Q52 3 57 6L55 14ZM59 18L70 26L58 25ZM40 34Q29 21 8 33Q17 51 40 45Z"/>
    <path fill="none" stroke={ivory} strokeWidth="2" d="M13 32Q28 34 31 41M24 49L14 70M33 49L21 67"/>
    <path fill="none" stroke={ruby} strokeWidth="3" d="M36 65L40 80L32 86M46 60L50 76L59 81"/>
    <circle cx="52" cy="19" r="2.5" fill={ivory}/>
  </g>
  const positions = n === 3 ? [[36,23],[18,73],[54,73]]
    : n === 6 ? [24,72].flatMap(y => [[12,y],[36,y],[60,y]])
    : n === 7 ? [[36,15], ...[48,81].flatMap(y => [[12,y],[36,y],[60,y]])]
    : n === 8 ? [[12,25],[28,25],[44,25],[60,25],[12,71],[28,71],[44,71],[60,71]]
    : dotPositions[n]
  return <>{positions.map(([x, y], i) =>
    <g key={i} transform={'translate(' + x + ' ' + y + ') rotate(' + (n === 8 ? [16, -16, 16, -16, -16, 16, -16, 16][i] : 0) + ') scale(' + (n === 8 ? '.6 .88' : [5,7,9].includes(n) ? .78 : 1) + ')'}>
      <path fill={(n === 7 && !i || n === 5 && i === 2 || n === 9 && i % 3 === 1) ? ruby : jade}
        d="M-8 -20L0 -18L8 -20L8 -15L6 -12V-4L9 -1V2L6 4V12L8 15V20L0 18L-8 20V15L-6 12V4L-9 1V-2L-6 -5V-12L-8 -15Z"/>
      <path d="M-2 -13V-4M-2 4V13" stroke={ivory} strokeWidth="2"/>
    </g>)}</>
}

function Face({ f }: { f: Tile }) {
  const rank = f % 9 + 1
  const font = 'Kaiti SC,STKaiti,KaiTi,Songti SC,SimSun,serif'
  if (f < 9) return <g fontFamily={font} fontWeight="bold" textAnchor="middle">
    <text x="36" y="41" fontSize="49" fill={ink} transform="translate(-8 0) scale(1.22 1)">{'一二三四五六七八九'[f]}</text>
    <text x="36" y="89" fontSize="53" fill={ruby}>萬</text>
  </g>
  if (f < 18) return <Circles n={rank}/>
  if (f < 27) return <Bamboo n={rank}/>
  if (f === 33) return <g fill="none" stroke={ink}><rect x="9" y="9" width="54" height="78" rx="4" strokeWidth="6"/><rect x="15" y="15" width="42" height="66" rx="2" strokeWidth="1.6"/></g>
  if (f === 31) return <path fill={ruby} fillRule="evenodd"
    d="M29 6Q33 4 43 9L41 30L54 27L58 25L68 31L62 62L56 64L53 59L40 60L39 84Q37 97 32 89L30 61L18 63L16 68L10 65L5 29L15 33L30 31Q31 12 29 6ZM17 40L30 38L30 54L18 56ZM41 37L55 35L54 52L40 53Z"/>
  return <text x="36" y="73" textAnchor="middle" fontFamily={font} fontSize="68" fontWeight="bold"
    fill={f === 32 ? jade : ink}>{'東南西北中發'[f - 27]}</text>
}

export function TileLibrary({ back }: { back: string }) {
  return <svg className="library" aria-hidden="true" width="0" height="0"><defs>
    {faces.map(f => <symbol key={f} id={'tile' + f} viewBox="0 0 72 96"><Face f={f}/></symbol>)}
    <symbol id="back-jade" viewBox="0 0 72 96">
      <rect x="4" y="4" rx="6" width="64" height="88" fill="none" stroke="currentColor" strokeWidth="1.5"/>
      <path fill="none" stroke="currentColor" strokeWidth="2" d="M23 73Q22 44 49 23M27 54Q41 44 49 48"/>
      <path fill="currentColor" d="M38 36Q14 23 16 18Q32 16 38 36M36 38Q46 21 58 34Q53 39 36 38M28 49Q10 43 15 27Q26 29 28 49M37 49Q54 44 59 61Q46 62 37 49M34 51Q47 60 36 73Q30 64 34 51"/>
    </symbol>
    <symbol id="back-amber" viewBox="0 0 72 96">
      <g fill="none" stroke="currentColor" strokeWidth="2">
        <rect x="5" y="5" width="62" height="86" rx="7"/>
        <path d="M36 7V25M23 25H49M23 63H49M36 63V84M32 70V82M40 70V82"/>
        <ellipse cx="36" cy="44" rx="24" ry="19"/>
        <ellipse cx="36" cy="44" rx="14" ry="19"/>
      </g>
      <path fill="currentColor" d="M26 21H46V26H26ZM26 62H46V67H26ZM36 29L42 44L36 59L30 44Z"/>
    </symbol>
    <symbol id="back-plum" viewBox="0 0 72 96">
      <rect x="5" y="5" width="62" height="86" rx="7" strokeWidth="2" stroke="currentColor" fill="none"/>
      <path fill="none" stroke="currentColor" strokeWidth="2" d="M36 11L40 17L36 23L32 17ZM36 73L40 79L36 85L32 79Z"/>
      {[0,1,2,3,4].map(n=><path key={n} transform={'rotate('+n*72+' 36 48)'} d="M36 43C16 23 54 23 36 43" fill="currentColor"/>)}
      <circle cx="36" cy="48" r="3.5" fill="currentColor"/>
    </symbol>
    <symbol id="back" viewBox="0 0 72 96"><use href={'#back-'+back} width="72" height="96"/></symbol>
  </defs></svg>
}

export const Piece = memo(function Piece({ f, matched = false }: { f: Tile; matched?: boolean }) {
  return <span className={'piece' + (f < 0 ? ' back' : '') + (matched ? ' matched' : '')} data-face={f} role="img" aria-label={f < 0 ? '暗牌' : tileName(f)}>
    <svg aria-hidden="true"><use href={f < 0 ? '#back' : '#tile' + f}/></svg>
  </span>
})
