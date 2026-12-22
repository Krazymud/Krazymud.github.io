import { animated, type Detail, type SymbolName } from './scenes'

const palettes=[
  ['#233650','#fff5d1','#ed674b','#ffbf50','#21837f'],
  ['#282626','#faf2db','#ba3727','#d89753','#48695f'],
  ['#e1faff','#113963','#238dc1','#55cee4','#7cd4ef'],
  ['#170d33','#fff4b3','#ff437a','#ffcf31','#36e5c1'],
  ['#61fcff','#261044','#fd289d','#ffe954','#b85aff'],
  ['#161225','#fff3b7','#bf254b','#f8b849','#1cb6a0'],
  ['#102f56','#fff1d2','#db452e','#ffa838','#1b91a8'],
  ['#493529','#fff4ce','#c15941','#f0b84b','#457558'],
  ['#141615','#fff5e9','#e43722','#ffc410','#1552ae'],
  ['#39231e','#ffebbc','#ad3927','#d3954e','#567974'],
  ['#241323','#fff7bb','#e83b21','#ffca45','#529484'],
]
function Glyph({type,alt,palette}:{type:SymbolName;alt:boolean;palette:string[]}) {
  const [ink,ice,coral,gold,teal]=palette
  const flip=alt?'scale(-1 1)':undefined
  const ring=<circle r="22" fill={ice}/>
  const eye=<path d={alt?'M-10 0Q0 11 10 0':'M-10 0Q0 -13 10 0Q0 13-10 0Z'} strokeWidth="4" fill={alt?'none':ice}/>
  switch(type){
case 'seal':return <><rect x="-19" y="-22" width="38" height="44" fill={coral}/><path stroke={ice} strokeWidth="5" fill="none" d={alt?'M-12-14H11V0H-10V14H12':'M0-16V16M-12-6H12M-12 8H12'}/></>
    case 'bamboo':return <g transform={flip}><path d="M-8-22V22" stroke={teal} strokeWidth="12"/><path d="M-16-10H0M-16 9H0M-5 6Q8-21 23-16Q14 2-5 6" fill={teal}/></g>
    case 'scroll':return <><path d="M-14-20H14V20H-14Z" fill={ice}/><path strokeWidth="5" d="M-20-20H20M-20 20H20"/><path stroke={coral} strokeWidth="6" d={alt?'M0-12V12':'M-9-7H9M-9 6H9'}/></>
    case 'torii':return <path d={'M-14 22V-15M14 22V-15M-23-18Q0-13 23-18'+(alt?'':'M-20-4H20')} stroke={coral} strokeWidth="7"/>
    case 'koi':return <g transform={flip}><path d="M-22-14L-9 0Q8-21 24 0Q8 21-9 0L-22 14Z" fill={coral}/><circle cx="11" r="4" fill={ice}/></g>
    case 'caliper':return <><path d="M-21 18V-12H24" fill="none" stroke={ice} strokeWidth="6"/><path d={alt?'M-5-20V17':'M17-20V17'} stroke={gold} strokeWidth="8"/></>
    case 'joystick':return <><path d="M-21 11H21V22H-21Z" fill={teal}/><g transform={flip}><path d="M0 11L-11-13" stroke={ice} strokeWidth="7"/><circle cx="-11" cy="-13" r="10" fill={coral}/></g></>
    case 'cassette':return <><rect x="-24" y="-16" width="48" height="32" fill={alt?ice:coral}/><path d="M-14 16L-9 8H9L14 16Z"/><circle cx="-11" cy="-4" r="5"/><circle cx="11" cy="-4" r="5"/></>
    case 'gramophone':case 'horn':return <g transform={flip}><path d="M-18 12Q2 10 3-7L-6-20H23L12-5Q9 17-18 19Z" fill={gold}/>{type==='gramophone'&&<path d="M-20 11H20V22H-20Z" fill={coral}/>}</g>
    case 'bonsai':return <g transform={flip}><path d="M0 14Q15-2-6-10" strokeWidth="6" fill="none"/><path d="M-15 11H15L10 22H-10Z" fill={coral}/><ellipse cx="-8" cy="-11" rx="16" ry="10" fill={teal}/><circle cx="14" r="8" fill={teal}/></g>
    case 'prism':return <><path d="M-22 18L0-21L22 18Z" fill={ice}/><path d={alt?'M-20 10L22-6':'M-20-6L22 10'} stroke={coral} strokeWidth="8"/></>
    case 'mask':return <><path d="M-22-19Q0-10 22-19Q21 17 0 22Q-21 17-22-19Z" fill={gold}/><path d={alt?'M-15 2L-5-6M5-6L15 2':'M-15-6L-5 2M5 2L15-6'} strokeWidth="6"/></>
    case 'chalice':return <><path d="M-21-20H21Q16 4 3 6V16L15 21H-15L-3 16V6Q-16 4-21-20Z" fill={gold}/><circle cy="-9" r="8" fill={alt?ice:coral}/></>
    case 'key':return <g transform={flip}><circle cy="-12" r="10" fill={gold}/><path stroke={gold} d="M0-5V21H15M0 10H10" strokeWidth="7"/></g>
    case 'fern':return <g transform={flip}><path d="M-13 21L10-22M-7 9L-17-8M-6 9L17 4M1-5L-5-20M2-5L19-13" stroke={teal} strokeWidth="6"/></g>
    case 'mushroom':case 'acorn':return <><ellipse cy="6" rx={type==='acorn'?14:8} ry="17" fill={gold}/><path d="M-22 0Q0-42 22 0Z" fill={alt?teal:coral}/><circle cy="-9" r="4" fill={ice}/></>
    case 'sword':return <g transform={flip}><path d="M-20 19L18-20L17-8L-14 21Z" fill={ice}/><path stroke={gold} strokeWidth="6" d="M-19-1L1 19"/></g>
    case 'vinyl':return <>{ring}<circle r="17"/><circle r="6" fill={coral}/><path transform={flip} stroke={gold} strokeWidth="5" d="M-18-22L-9 9"/></>
    case 'coffee':return <g transform={flip}><ellipse rx="16" ry="22" fill={ink}/><path d="M-9-16Q12-8 2 1T9 17" stroke={ice} fill="none" strokeWidth="5"/></g>
    case 'fan':return <><path d="M0 20L-24-9Q0-32 24-9Z" fill={coral}/><path transform={flip} d="M0 20L-22-9L-5-17Z" fill={ice}/></>
    case 'rune':return <path d={alt?'M-17-18L17 0L-17 18':'M17-18L-17 0L17 18'} strokeWidth="8" stroke={gold} fill="none"/>
    case 'pagoda':return <><path fill={ice} d="M-12 23V-9H12V23Z"/>{[12,0,...alt?[]:[-12]].map(y=><path key={y} transform={'translate(0 '+y+')'} fill={coral} d="M-23 0Q-9-2 0-12Q9-2 23 0Z"/>)}</>
    case 'umbrella':return <><path d="M0-20V17q0 11-10 2" fill="none" strokeWidth="4"/><path d="M-25 1Q0-38 25 1Z" fill={coral}/><path fill={ice} d={alt?'M-12 0L0-18 12 0Z':'M-21-2H21L15-9H-15Z'}/></>
    case 'compass':return <>{ring}<g transform={flip}><path fill={coral} d="M-13 14L-6-6 14-15 6 6Z"/><path d="M-13 14L-6-6 6 6Z"/></g></>
    case 'gear':return <><circle r="19" strokeWidth="11" strokeDasharray="8 7" fill={teal}/><circle r="15" fill={gold}/><circle r={alt?11:5} fill={ice}/></>
    case 'teapot':return <g transform={flip}><path d="M9-6Q34-12 14 10" strokeWidth="5" fill="none"/><path d="M-11 11L-24-10-11-3Q0-23 13-5Q21 6 10 17H-6Z" fill={teal}/><path d="M-10-11H11L0-20Z" fill={gold}/></g>
    case 'camera':return <><path d="M-23-12H-10L-6-19H9L12-12H23V17H-23Z" fill={teal}/><circle r="12" fill={ice}/><circle r={alt?9:4} fill={coral}/></>
    case 'record':return <>{ring}<circle r="18" fill={ink}/><circle r={alt?13:7} fill={gold}/><circle r="3"/></>
    case 'butterfly':return <>{[-1,1].map(n=><g key={n} transform={'scale('+n+' 1)'}><path fill={coral} d="M0 0C22-36 31-11 16 2Q25 21 5 17Z"/><circle cx="13" cy={alt?9:-7} r="5" fill={ice}/></g>)}<path d="M0 13V-10L-6-19M0-10L6-19" fill="none"/></>
    case 'vase':return <><path d="M-10-21H10Q4-10 14 0Q20 11 10 22H-10Q-20 11-14 0Q-4-10-10-21Z" fill={teal}/><path d={alt?'M-12 8H12':'M0-3V18'} stroke={ice} strokeWidth="7"/></>
    case 'hourglass':return <>{ring}<path fill={gold} d="M-16-19H16L-16 19H16Z"/><path d="M-10 0H10" transform={alt?'translate(0 13)':'translate(0 -13)'} strokeWidth="7"/></>
    case 'chess':return <><path d="M-18 22Q0 1-10-6H10Q0 1 18 22Z" fill={ice}/>{alt?<path d="M-13-21H13V-5H-13Z" fill={coral}/>:<circle cy="-13" r="10" fill={gold}/>}</>
    case 'crown':return <><path d="M-16 16L-24-14-9-5 0-21 9-5 24-14 16 16Z" fill={gold}/><circle cy="4" r={alt?4:9} fill={coral}/></>
    case 'feather':return <g transform={flip}><path d="M-13 13Q-21-19 19-23L13-7 7-5 11-2Q6 16-13 13Z" fill={teal}/><path d="M-21 23L9-13" strokeWidth="4"/></g>
    case 'arch':return <><path fill={ice} d="M-18 22V-4A18 18 0 0 1 18-4V22Z"/><path d={alt?'M0-19V22':'M-18 0H18M-18 11H18'} strokeWidth="5"/></>
    case 'cactus':return <g transform={flip}><path stroke={teal} strokeWidth="11" fill="none" d="M0 22V-21M0 8H-17V-8M0-1H15V-19"/></g>
    case 'sun':return alt?<path fill="#fff1b1" d="M9-23A25 25 0 1 0 22 12Q-10 13 9-23Z"/>:<circle r="22" fill="#ffdc7a" stroke="#fff0bd" strokeWidth="5"/>
    case 'cloud':return <g stroke={palette===palettes[10]?ice:ink}><path d="M-25 5Q-25-6-15-6C-12-24 7-23 10-11Q20-12 21-4Q32 0 24 6Z" fill="#fff7da" stroke="none"/>{alt&&<path d={palette===palettes[0]?'M-12 12l-3 7M0 12l-3 7M12 12l-3 7':'M-12 10l-4 12M0 10l-4 12M12 10l-4 12'} strokeWidth="5"/>}</g>
    case 'birds':return <path stroke={palette===palettes[10]?ice:ink} d={'M-24-6q9-5 14 6 4-11 14-9M4 8q7-3 11 5 3-9 11-8'+(alt?'M6-17q6-2 10 4 4-7 9-6':'')} strokeWidth="4" fill="none"/>
    case 'flag':return <><path d="M-18 24V-24" strokeWidth="4"/><path d={alt?'M-17-22 25-7-17 9Z':'M-17-22H23L12-6 23 9H-17Z'} fill={coral}/><circle cx="-7" cy="-7" r="4" fill={ice} stroke="none"/></>
    case 'balloon':return <><path d="M-10 6V21h20V6" fill="#d58646"/><path fill={coral} d="M-8 13C-35-10-14-25 0-25S35-9 8 13Z"/><path fill={ice} stroke="none" d={alt?'M-17-12h34v10h-34Z':'M-5-23Q-14-10-3 11H3Q13-10 5-23Z'}/></>
    case 'star':return <path fill={gold} d={alt?'M0-24 8-7 23 0 7 6 0 24-8 6-23 0-8-6Z':'M0-24 7-9 23-7 11 5 14 22 0 13-14 22-11 5-23-7-7-9Z'}/>
    case 'lighthouse':return <><path fill={ice} d="M-15 23-9-10H9L15 23Z"/><path fill={coral} d="M-14-13 0-24 14-13Z"/><path fill={gold} d="M-10-13H10V-5H-10Z"/><path d={alt?'M-10 1h20M-12 15h24':'M-12 8h24'} stroke={coral} strokeWidth="6"/></>
    case 'sail':return <><path fill={coral} d="M-24 11H24L14 22H-15Z"/><path d="M0 12V-24L-21 5H0Z" fill={ice}/>{!alt&&<path fill={gold} d="M6-14V6H21Z"/>}</>
    case 'gem':return <path fill={gold} d={alt?'M0-23 19 0 0 23-19 0Z':'M0-23 6-7 22 0 6 6 0 23-6 6-22 0-6-7Z'}/>
    case 'wheel':return <>{ring}<circle r="18" fill="#597c8c"/>{Array.from({length:alt?3:5},(_,i)=><path key={i} transform={'rotate('+i*(alt?60:36)+')'} stroke={ice} strokeWidth="3" d="M0-17V17"/>)}<circle r="5" fill={gold}/></>
    case 'flower':return <>{Array.from({length:alt?4:6},(_,i)=><ellipse key={i} transform={'rotate('+i*(alt?90:60)+')'} cy="-11" rx="8" ry="12" fill={coral}/>)}<circle r="8" fill={gold}/></>
    case 'leaf':return <g transform={flip}><path fill="#70ae69" d="M-14 12Q-18-13 21-19Q22 16-14 12Z"/><path d="M-23 22 9-6"/></g>
    case 'sign':return <><path d="M0 0V24" strokeWidth="6"/><g transform={flip}><path d="M-23-14H12L24-3 12 9H-23Z" fill={gold}/><path d="M-12-3H12M5-9l7 6-7 6" strokeWidth="3.6" fill="none"/></g></>
    case 'pot':return <><path d="M-16 0H16L11 22H-11Z" fill={coral}/><path d="M0 0Q-27 1-21-16Q-7-17 0 0Q3-19 20-17Q23 1 0 0Z" fill="#7cb775"/>{alt&&<ellipse cy="-13" rx="6" ry="12" fill={teal}/>}<path d="M-16 4H16" stroke={ice}/></>
    case 'window':return <><rect x="-21" y="-21" width="42" height="42" rx="4" fill="#ffe598"/><path d={alt?'M-20 0H20M0-20V20':'M-7-20V20M7-20V20'} strokeWidth="4"/></>
    case 'chimney':return <><path fill="#aa5342" d="M-10-2H10V23H-10ZM-14-3H14V5H-14Z"/>{!alt&&<path d="M1-8q-14-6 1-9q7-2 1-7" fill="none" stroke={ice} strokeWidth="6"/>}</>
    case 'cat':return <><path d="M-21-18-9-10Q0-14 10-10L22-19 20 8Q2 28-20 9Z" fill="#fcb565"/>
      <path d={alt?'M-14 1q4-7 8 0M5 1q4-7 9 0':'M-10-2v5M10-2v5'} strokeWidth="4" fill="none"/><path d="M-3 6h6L0 9Z" fill="#4a3545"/></>
    case 'lamp':return <><rect x="-10" y="-23" width="20" height="39" rx="2" fill={ink}/><rect x="-16" y="-18" width="32" height="30" rx="10" fill={coral}/><path stroke={gold} strokeWidth="4" d={alt?'M-6 16v8M6 16v8M-12-5h24':'M0 16v8M-12-5h24'}/></>
    case 'mug':return <g transform={flip}><path d="M8-8Q32-9 18 6L6 8Z" fill={ice}/><path d="M-20-13H10V16H-20Z" fill={ice}/><path d="M-16 1H6" stroke={teal} strokeWidth="6"/></g>
    case 'heart':return <path fill={coral} d={alt?'M0-18 18 0 0 20-18 0Z':'M0 20C-42-9-14-28 0-12C14-28 42-9 0 20Z'}/>
    case 'clock':return <>{ring}<path d={alt?'M0-15V0L-12 7':'M0-15V0L12 7'} strokeWidth="5" fill="none"/></>
    case 'letter':return <><path d="M-23-15H23V15H-23Z" fill={ice}/><path d="M-23-15 0 2 23-15" fill="none"/>{!alt&&<circle r="7" fill={coral}/>}</>
    case 'bread':return <><rect x="-24" y="-14" width="48" height="28" rx="14" fill="#f2a449"/><path d={'M-9-9l-4 9M2-9l-4 9'+(alt?'':'M13-9 9 0')} strokeWidth="4" stroke={ice}/></>
    case 'bowl':return <><path d="M-21-1H21Q18 23 0 20Q-18 23-21-1Z" fill="#fff1c3"/><path transform={flip} d="M2-2l10-22M10-2l10-22" strokeWidth="4"/><path stroke={coral} d="M-17 6H17" strokeWidth="5"/></>
    case 'fish':return <g transform={flip}><path d="M-12 0-24-12V12ZM-14 0Q4-27 24 0 4 27-14 0Z" fill="#ffab54"/><path d="M-1-11V11" stroke={ice} strokeWidth="6"/><circle cx="13" cy="-2" r="2"/></g>
    case 'bubble':return <g fill="#aceef23b" stroke="#ecfcf5" strokeWidth="3"><circle cx="-7" cy="8" r="12"/><circle cx="10" cy="-13" r="8"/>{alt&&<circle cx="-13" cy="-15" r="6"/>}</g>
    case 'shell':return <><path fill="#ffb9a2" d="M-6 19Q-35-8-16-14Q0-25 16-14Q35-8 6 19Z"/><path d={alt?'M0-14V13':'M-10-11-4 12M10-11 4 12'} stroke="#a04c54" strokeWidth="4"/></>
    case 'weed':return <g transform={flip}><path d="M-5 23Q-24 10-20-5L-3 7Q-9-16 2-24Q11-15 5-4L20-16Q28-5 6 9V23Z" fill="#77c997"/></g>
    case 'eye':return <g transform="scale(1.65)">{eye}<circle r="2.8" cy={alt?5:0} fill={ink}/></g>
    case 'bolt':return <>{ring}<path d={alt?'M-8-8 8 8M-8 8 8-8':'M-12 0H12'} strokeWidth="6"/></>
    case 'planet':return <><circle r="16" fill="#fc976e"/><ellipse rx="25" ry="7" transform={alt?'rotate(32)':'rotate(-32)'} fill="none" stroke={ice} strokeWidth="4"/></>
    case 'antenna':return <><path d="M0 24V-16" strokeWidth="5"/><circle cy="-17" r="6" fill={coral}/>{alt&&<><path d="M0 5 15-10" strokeWidth="5"/><circle cx="16" cy="-12" r="6" fill={gold}/></>}</>
    case 'rocket':return <g transform="rotate(35)"><path fill={coral} d="M-7 0-18 19 0 14 18 19 7 0Z"/><path d="M-10 14Q-15-16 0-25Q15-16 10 14Z" fill={ice}/><circle cy="-9" r="5" fill={teal}/>{alt&&<circle cy="5" r="5" fill={teal}/>}</g>
    case 'moon':return <>{ring}<g stroke="none" fill="#cab591"><circle cx="-8" cy="-7" r="7"/><circle cx="9" cy="-5" r="4"/>{alt&&<circle cx="5" cy="9" r="7"/>}</g></>
    case 'paw':return <g fill="#4b3043" stroke="#ffe3a0" strokeWidth="1.5"><ellipse cy="9" rx="13" ry="10"/><circle cx="-15" cy="-6" r="6.5"/><circle cy="-13" r="6"/>{!alt&&<circle cx="15" cy="-6" r="6.5"/>}</g>
    case 'book':return <g><path d="M-21-14H-7V20H-21Z" fill={teal}/><path d="M-7-20H6V20H-7Z" fill={coral}/>{!alt&&<path fill={gold} d="M6-10H20V20H6Z"/>}</g>
    case 'tree':return <><path d="M0 8V23" strokeWidth="6"/><path fill="#39846c" d={alt?'M0-24-14-4H-7L-21 15H21L7-4H14Z':'M0-24-12-11H-6L-16 2H-9L-21 15H21L9 2H16L6-11H12Z'}/></>
    case 'snow':return <g stroke="white" strokeWidth="4">{Array.from({length:alt?4:3},(_,i)=><path key={i} transform={'rotate('+i*(alt?45:60)+')'} d="M0-22V22M-5-17 0-12 5-17M-5 17 0 12 5 17" fill="none"/>)}</g>
    case 'present':return <><path d="M-20-14H20V19H-20Z" fill={coral}/><path d="M-23-16H23V-6H-23Z" fill={gold}/><path d={alt?'M-6-14V18M6-14V18':'M0-14V18'} strokeWidth="5" stroke={ice}/></>
    case 'hat':return <><path d="M-17 10Q-17-14 0-14Q17-14 17 10Z" fill={coral}/><rect x="-22" y="6" width="44" height="10" rx="4" fill={ice}/>{!alt&&<circle cy="-19" r="6" fill={ice}/>}</>
    case 'bell':return <><path d="M-17 11Q-14-15-4-13Q7-16 13 11Z" fill={gold}/><circle cx="-2" cy="15" r="4" fill={gold}/>{alt&&<circle cx="14" cy="-12" r="9" fill={gold}/>}</>
    case 'pane':return <><rect x="-22" y="-21" width="44" height="42" rx="7" fill="#ffe2a6"/>{!alt&&<g fill="#305774"><circle cy="-4" r="8"/><path d="M-14 18Q0-6 14 18Z"/></g>}</>
    case 'stripe':return <path d={alt?'M-20-9H20M-20 9H20':'M-20 0H20'} stroke={gold} strokeWidth="8"/>
    case 'tail':return <g fill="#a9ebe6" stroke="none"><circle cx="-11" cy="-6" r="7"/>{!alt&&<circle cx="6" cy="5" r="10"/>}</g>
    case 'lampPost':return <><path d="M0 24V-16H14" strokeWidth="4" fill="none"/><circle cx="14" cy="-9" r="8" fill={gold}/>{alt&&<circle cx="-11" cy="-9" r="8" fill={gold}/>}</>
    case 'anchor':return <><circle cy="-14" r="6" fill={gold}/><path d={'M0-8V18M-18 4Q0 31 18 4'+(alt?'':'M-13-4H13')} strokeWidth="5" fill="none" stroke={ice}/></>
    case 'chime':return <><path d="M0-25V9M-15-1Q-13-19 0-16Q13-19 15-1Z" fill={gold}/><path d={alt?'M0 0-8 22H8Z':'M-5 0H5V22H-5Z'} fill={coral}/></>
    case 'wave':return <path d={'M-22-8Q-9-16 0-8T22-8'+(alt?'':'M-22 9Q-9 1 0 9T22 9')} fill="none" stroke={palette===palettes[6]?gold:ice} strokeWidth={palette===palettes[0]?4:5}/>
  }
}

export function Feature({theme,spot,changed,dynamic,moving}:{theme:number;spot:Detail;changed:boolean;dynamic:boolean;moving:boolean}){
  const palette=palettes[theme],ink=palette[0]
  const motion=moving && animated.has(spot.type)
  return <g shapeRendering={theme===3?'crispEdges':undefined} transform={`translate(${spot.x} ${spot.y}) scale(${spot.radius/25})`}>
    <g className={motion?(dynamic?'df-orbit df-reverse':'df-orbit'):undefined} fill={ink} stroke={ink} strokeLinejoin="round" strokeLinecap="round" strokeWidth={theme===5?4:theme===2?2:2.5}>
      <Glyph palette={palette} type={spot.type} alt={changed&&!dynamic}/>
    </g>
  </g>
}
