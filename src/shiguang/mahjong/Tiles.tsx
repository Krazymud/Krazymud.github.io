import { memo, type CSSProperties, type ReactNode } from 'react'
import { allFaces, nameOf, rank, suit, type Face } from './rules'

const blue='#142f52', green='#006753', red='#ba3029', milk='#fff4d2', brass='#dbb670'
const repeat=(n:number,draw:(i:number)=>ReactNode)=>Array.from({length:n},(_,i)=><g key={i}>{draw(i)}</g>)

// Lettering is drawn with brush-shaped paths, so the faces are the same on
// narrow phones, offline installs and machines without a Chinese typeface.
const digits=[
  'M5 25 Q24 26 56 19 L67 24 Q64 28 50 27 Q30 28 12 33Z',
  'M17 13 L46 8 Q51 7 58 13 Q56 16 48 15 L21 19Z M6 34 Q29 34 57 29 L67 35 Q65 38 55 37 Q24 37 12 41Z',
  'M13 8 L50 3 L59 8 Q56 11 48 11 L19 15Z M19 21 L45 16 L53 20 L50 23 L24 27Z M5 35 Q24 35 58 29 L68 35 L63 38 Q43 36 12 42Z',
  'M6 7 L14 9 L58 4 L67 9 L61 41 L53 43 L53 38 L18 42 L16 45 L11 42Z M16 14 L18 36 L54 32 L57 10 L45 11 L44 23 L54 24 Q54 30 41 29 L37 25 L38 12 L32 12 Q32 28 18 33 Q25 24 24 13Z',
  'M12 7 L51 3 L60 7 L57 10 L36 12 L34 19 L48 16 L57 20 L51 33 L61 32 L68 38 L64 40 Q40 38 10 43 L4 37 L21 36 L24 26 L16 27 L11 22 L26 21 L28 12 L17 13Z M32 24 L29 35 L43 34 L46 23Z',
  'M29 2 Q45 4 41 14 Q34 15 29 2Z M5 18 Q35 17 58 12 L67 19 L61 21 Q40 19 11 25Z M24 24 L33 29 Q23 41 9 44 Q18 37 24 24Z M43 24 Q65 31 60 43 Q55 46 49 36Z',
  'M25 2 L37 5 L35 19 L57 10 L65 15 L63 18 L35 26 L35 35 Q43 38 55 34 L60 24 L64 39 Q59 46 35 43 Q26 42 27 31 L27 28 L11 35 L4 29 L27 22Z',
  'M19 14 L28 19 Q23 39 4 44 Q15 32 19 14Z M30 5 L43 3 Q46 22 69 36 L55 41 Q44 31 38 9 L32 10Z',
  'M29 1 L40 4 L37 15 L49 11 L58 15 L51 33 Q51 38 60 34 L64 24 L67 40 Q60 46 45 41 Q39 38 44 28 L47 18 L35 21 Q29 41 7 45 Q22 35 26 23 L12 28 L5 21 L28 17Z',
]
function Wan({n}:{n:number}){
  return <>
    <g transform="translate(3 3) scale(.91 .91)"><path fill={blue} fillRule="evenodd" d={digits[n-1]}/></g>
    <g fill={red} transform="translate(1 43) scale(.97 .96)">
      <path d="M5 7L24 6 22 0 30 2 31 6 42 5 43 0 51 2 49 5 61 3 67 7 47 10 44 14 40 14 41 10 31 11 31 15 27 16 25 11 10 14Z"/>
      <path fillRule="evenodd" d="M15 15L22 16 50 13 57 16 53 32 47 31 38 32 38 35 57 32 64 37 61 49 56 55 49 48 54 48 56 37 38 39 38 43 44 42 42 39Q53 41 50 48L45 45 23 50 17 46 23 40 26 41 25 44 32 43 32 39 16 41 14 52 8 54 8 37 15 37 32 35 32 32 23 33 18 34Z M23 19L32 19 32 22 23 23Z M38 18L49 17 48 20 38 21Z M23 26L32 25 32 28 23 29Z M38 24L48 23 47 27 38 28Z"/>
    </g>
  </>
}

function Dot({x,y,r,c}:{x:number;y:number;r:number;c:string}){
  return <g transform={'translate('+x+' '+y+') scale('+r/10+')'}>
    <circle r="10" fill={c}/><circle r="7.6" fill="none" stroke={milk} strokeWidth="1"/>
    <circle r="4.6" fill={milk}/><circle r="2.8" fill={c}/>
  </g>
}
function Coins({n}:{n:number}){
  if(n===1)return <g transform="translate(36 49)">
    <circle r="30" fill={green}/><circle r="27" fill="none" stroke={milk} strokeWidth="1.6"/>
    {repeat(12,i=><path d="M0 -25Q-10 -18 0 -12Q10 -18 0 -25ZM0 -22L1 -18 0 -15 -1 -18Z" fill={milk} fillRule="evenodd" transform={'rotate('+i*30+')'}/>)}
    <circle r="12" fill={milk}/><Dot x={0} y={0} r={10.5} c={red}/>
  </g>
  const dots:number[][]=n===2?[[36,25],[36,73]]:n===3?[[17,19],[36,49],[55,79]]:
    n===4?[[18,27],[54,27],[18,71],[54,71]]:
    n===5?[[17,19],[55,19],[36,49],[17,79],[55,79]]:
    n===7?[[14,14],[36,23],[58,32],[21,54],[51,54],[21,81],[51,81]]:
      (n===6?[18,49,80]:n===8?[14,37,61,84]:[19,49,79]).flatMap(y=>(n===9?[13,36,59]:[20,52]).map(x=>[x,y]))
  const palette=['','','gb','brg','bggb','bgrgb','ggrrrr','gggrrrr','bbbbbbbb','gggrrrbbb'][n]
  return <>{dots.map(([x,y],i)=><Dot key={i} x={x} y={y} r={[0,0,17,13,14,12.8,13.2,11,10.9,10.4][n]}
    c={palette[i]==='g'?green:palette[i]==='b'?blue:red}/>)}</>
}
function Bamboo({n}:{n:number}){
  if(n===1)return <>
    <path fill={green} d="M4 92Q3 67 24 50Q10 49 9 37Q20 27 36 44Q48 42 42 26Q36 10 49 10Q62 10 59 24Q52 22 54 33Q65 60 37 67L15 88L22 71Z"/>
    <path d="M49 14L43 4M52 13L53 3M55 14L61 6M33 65L37 78L28 82M44 61L49 74L56 77" stroke={red} fill="none" strokeWidth="3.5"/>
    <path fill={red} d="M58 15L70 28L55 23Z M10 39Q23 31 43 51Q30 64 11 58L23 52Z"/>
    <path d="M24 57L10 76M28 60L15 78M22 41Q33 42 41 51" fill="none" stroke={milk} strokeWidth="2.2"/>
    <path fill={blue} d="M15 60Q26 61 33 55L22 73L31 61L14 81Z"/>
    <circle cx="51" cy="18" r="4" fill={milk}/><circle cx="52" cy="18" r="2.6" fill={blue}/>
  </>
  const rows:number[][]=n===2?[[36,25],[36,73]]:n===3?[[36,24],[20,73],[52,73]]:
    n===4?[[20,25],[52,25],[20,73],[52,73]]:n===5?[[16,26],[56,26],[36,49],[16,72],[56,72]]:
    n===6?[23,75].flatMap(y=>[13,36,59].map(x=>[x,y])):
    n===7?[[36,17],...[49,80].flatMap(y=>[13,36,59].map(x=>[x,y]))]:
    n===8?[[12,26,-20],[26,26,20],[46,26,-20],[60,26,20],[12,72,20],[26,72,-20],[46,72,20],[60,72,-20]]:
    [17,49,81].flatMap(y=>[13,36,59].map(x=>[x,y]))
  return <>{rows.map(([x,y,angle=0],i)=><g key={i} transform={'translate('+x+' '+y+') rotate('+angle+') scale('+(n===8?.81:1)+' '+(n===9||n===7?.72:n===8?.88:1)+')'}
    fill={(n===7&&i===0)||(n===5&&i===2)||(n===9&&x===36)?red:n===6&&i%3===1||n===8&&[1,2,5,6].includes(i)?blue:green}>
    <path d="M-6 -18Q0 -20 6 -18L7 -14 5 -12 5 -3 7 -2 7 2 5 3 5 12 7 14 6 18Q0 20 -6 18L-7 14 -5 12 -5 3 -7 2 -7 -2 -5 -3 -5 -12 -7 -14Z"/>
    <path d="M-1 -13V-3M-1 3V13" stroke={milk} strokeWidth="2.2"/>
  </g>)}</>
}

function Honor({f}:{f:Face}){
  if(f===33)return <g fill="none" stroke={blue}><rect x="10" y="12" width="52" height="74" rx="4" strokeWidth="6"/>
    <rect x="16" y="18" width="40" height="62" rx="2" strokeWidth="1.8"/></g>
  if(f===31)return <path fill={red} fillRule="evenodd" d="M30 6L41 9 40 29 55 26 65 31 61 62 53 63 53 58 40 60 39 88 35 94 31 89 31 61 18 63 17 67 11 65 7 30 15 32 31 30Z M17 40L31 38 31 54 18 56Z M40 37L55 35 53 51 40 53Z"/>
  const char=['東','南','西','北','中','發'][f-27]
  return <text x="36" y="73" textAnchor="middle" fontSize="69" fontFamily="STKaiti,KaiTi,STSong,SimSun,Noto Serif CJK SC,serif"
    fontWeight="bold" fill={f===32?green:blue} stroke={f===32?green:blue} strokeWidth="1">{char}</text>
}

export function TileSymbols(){
  return <svg width="0" height="0" aria-hidden="true" className="mj-defs">
    <defs>
      {allFaces.map(f=><symbol id={'mj-t'+f} key={f} viewBox="0 0 72 98">
        {suit(f)===0?<Wan n={rank(f)}/>:suit(f)===1?<Coins n={rank(f)}/>:suit(f)===2?<Bamboo n={rank(f)}/>:<Honor f={f}/>}
      </symbol>)}
      <symbol id="mj-back" viewBox="0 0 72 98">
        <g stroke={brass} strokeWidth="1.5" fill="none">
          <rect x="5" y="5" width="62" height="88" rx="6"/>
          <path d="M20 9H52Q52 20 63 20V78Q52 78 52 89H20Q20 78 9 78V20Q20 20 20 9Z"/>
          <circle cx="36" cy="49" r="20"/>
          <g transform="translate(36 49)">{repeat(4,i=><path transform={'rotate('+i*90+')'} d="M0 -28L4 -24L0 -20L-4 -24Z M0 -16L9 -7V-3L0 6L-9 -3V-7Z"/>)}</g>
          <path d="M29 15H43M29 83H43"/>
        </g>
      </symbol>
    </defs>
  </svg>
}

export const Piece=memo(function Piece({f,small=false,style}:{f:Face|null;small?:boolean;style?:CSSProperties}){
  const icon=f===null?'#mj-back':'#mj-t'+f
  return <span className={'mj-piece'+(small?' mj-flat':'')+(f===null?' is-back':'')} style={style} aria-hidden="true">
    {!small&&<><span className="mj-edge"/><span className="mj-side"/><span className="mj-side right"/>
      <span className="mj-reverse"><svg><use href="#mj-back"/></svg></span></>}
    <span className="mj-cap"><svg><use href={icon}/></svg></span>
  </span>
})

export function Sample({faces}:{faces:Face[]}){
  return <span className="mj-sample" role="img" aria-label={faces.map(nameOf).join('、')}>
    {faces.map((f,i)=><Piece key={i} f={f} small/>)}
  </span>
}
