import type { Facility, Guest } from './world'

const palette = {
  fox:['#cf653c','#ffe0a6'],bear:['#aa7051','#ffdc99'],rabbit:['#f5dab1','#fff8dd'],
  cat:['#867492','#ffecbd'],moth:['#68a99b','#ffde8c'],otter:['#84624e','#f4d198'],
}
export function GuestFace({ guest }: { guest: Guest }) {
  const species=guest.species
  const [fur,cream]=palette[species]
  const long=species==='rabbit'
  const point=species==='fox'||species==='cat'
  return <svg className="wi-face" viewBox="0 0 80 80" aria-hidden>
    <circle cx="40" cy="40" r="39" fill={['#f8dfb5','#cde6db','#dfe3f5','#f4d5ca'][guest.id%4]} />
    <g stroke="#583a34" strokeWidth="2.1" strokeLinejoin="round" strokeLinecap="round">
      {[-1,1].map(d=><g key={d} transform={`translate(40 0) scale(${d} 1)`}>
        {point ? <><path d="M6 27 27 10 30 44Z" fill={fur}/><path d="M14 28 24 18 25 34" stroke="none" fill="#f4afa1"/></> :
          long ? <><ellipse cx="13" cy="22" rx="8" ry="19" fill={fur} transform="rotate(9 13 22)" /><ellipse cx="14" cy="20" rx="3" ry="12" stroke="none" fill="#dda188"/></> :
          species==='moth' ? <><path d="M5 24Q12 3 19 12" fill="none"/><path fill="#ffbe67" d="M20 31Q48 3 36 46L27 59 18 53Z"/></> :
          <circle cx="21" cy="27" r="9" fill={fur}/>}
      </g>)}
      <path fill={fur} d="M11 47Q11 22 40 21T69 47Q75 68 40 68T11 47Z"/>
      <path fill={cream} stroke="none" d="M12 45Q29 43 40 52Q55 43 68 45Q71 67 40 67T12 45Z"/>
      <path fill={['#5c9f92','#cd6551','#617fa2','#357777'][guest.id%4]} d="M21 63 Q40 73 59 63L64 69Q40 86 16 69Z"/>
      <path d="M34 54q3 4 6 0 3 4 6 0" fill="none" strokeWidth="1.4"/>
      <path fill="#583a34" d="M38 50h4l-2 2z"/>
      {[27,53].map(x=><g key={x}><ellipse cx={x} cy="43" rx="1.9" ry="3" fill="#443038"/><ellipse cx={x+(x===27?-5:5)} cy="51" rx="4.5" ry="2.8" fill="#ee8779" opacity=".72" stroke="none"/></g>)}
      {guest.id%3===0 ? <g transform="rotate(-13 40 22)"><path d="M20 23Q17 10 40 10T60 23Z" fill="#3f747d"/><path fill="#30546b" d="M20 23h41q-3 8-26 6Z"/><circle cx="43" cy="18" r="3" fill="#ffdb74" stroke="none"/></g> :
      guest.id%3===1 ? <path d="M24 23C15 22 16 8 27 12Q31 2 42 11Q57 8 52 21Z" fill="#fff9df"/> :
      <g fill="#ffc159" transform="rotate(-12 58 27)"><path d="M58 12l3 9 9 3-9 3-3 9-3-9-9-3 9-3z"/></g>}
    </g>
  </svg>
}

export const marks={
  coin:'M12 2a10 10 0 1 1 0 20 10 10 0 1 1 0-20M12 7l4 5-4 5-4-5Z',
  food:'M12 9C2 2 1 17 9 21l3-1 3 1c8-4 7-19-3-12ZM12 9Q13 1 20 3q-2 5-8 4M12 9 9 4',
  wood:'M7 11a5 5 0 1 0 5 5 5 5 0 0 0-5-5M4 12l10-8c5-3 11 5 6 9l-10 7M7 15a1 1 0 1 0 0 2 1 1 0 1 0 0-2M12 10l4-3',
  star:'m12 2 3 6.5 7 1-5 5 1.3 7L12 18l-6.3 3.5L7 14.5l-5-5 7-1Z',
  heart:'M12 21C5 16 2 12 2 8a5 5 0 0 1 10-1 5 5 0 0 1 10 1c0 4-3 8-10 13Z',
  door:'M5 21V4l10-2v19H5ZM15 5h4v16h-4M11 13h.1',
  guests:'M9 4a4 4 0 1 0 0 8 4 4 0 1 0 0-8ZM2 20v-1a7 6 0 0 1 14 0v1M16 5q6 3 0 7m2 2q4 1 4 6',
  build:'M3 21h18M5 21V10h14v11M2 10l10-8 10 8H2M10 21v-6h4v6',
  sail:'M2 18q5 3 10 0 5 3 10 0M12 3v13M12 3l-8 11h8m2-8 6 8h-6',
  whale:'M2 6q4-1 6 5 9-8 14 1c1 8-14 9-16 1Q1 13 2 9l3 1zM17 13h.2',
  journal:'M12 6q-4-3-10-2v15q6-1 10 2 4-3 10-2V4q-6-1-10 2v15',
  left:'M20 12H4M11 5l-7 7 7 7',right:'M4 12h16M13 5l7 7-7 7',
  lock:'M5 10h14v11H5zM8 10V7a4 4 0 1 1 8 0v3',
  music:'M9 17V5l11-2v12M9 17c0 4-7 5-7 1 0-3 5-4 7-1M20 15c0 4-7 5-7 1 0-3 5-4 7-1',
  mute:'M2 9h4l5-4v14l-5-4H2zM16 9l6 6M16 15l6-6',
  book:'M5 3h14v18H5zM9 3v18m3-12h4',
  cloud:'M7 18a5 5 0 1 1 0-10q6-10 11 2a4 4 0 1 1 0 8zM8 13h8',
  close:'M5 5l14 14M19 5 5 19',
  compass:'M12 2a10 10 0 1 1 0 20 10 10 0 1 1 0-20M16 7l-2 7-7 3 3-7Z',
  plus:'M12 5v14M5 12h14', tick:'M4 13l5 5L20 6',
}
export type Mark = keyof typeof marks
export function Icon({ name, size=18 }: { name: Mark; size?: number }) {
  return <svg width={size} height={size} aria-hidden className={'wi-icon wi-'+name} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round"><path d={marks[name]} /></svg>
}

// Each room is drawn in a 120 × 108 frame, with its floor at y=104.
export function Lodge({kind, upgraded=false}:{kind:Facility; upgraded?:boolean}) {
  const roof={cabin:'#bd5241',kitchen:'#ca693b',garden:'#559684',spa:'#28848a',scope:'#395a84',stage:'#9e5070'}[kind]
  const isGlass=kind==='garden'
  const isDome=kind==='scope'
  return <g stroke="#543f42" strokeWidth="2.3" strokeLinejoin="round" strokeLinecap="round">
    {kind==='kitchen' && <><path d="M83 32V6h16v35" fill="#bc6c4e"/><path fill="#ffd9a4" d="M80 6h22v6H80z"/>
      <g className="wi-smoke" fill="#fff" stroke="none"><circle cx="90" cy="-2" r="5"/><circle cx="96" cy="-11" r="8"/></g></>}
    <path d="M10 42 60 11l50 31v59H10z" fill={isGlass?'#b6ddbe':'#ffdeb0'}/>
    <path d="M14 47h92v7H14Z" fill="#d99056" stroke="none"/>
    {isDome ? <><path d="M6 46a54 40 0 0 1 108 0Z" fill={roof}/><path d="M22 46Q24 10 60 6Q85 9 88 46M60 7v39" fill="none" stroke="#e9bb62"/>
      <g transform="rotate(-31 60 28)"><path d="M46 22h50v13H46z" fill="#d59047"/><path d="M86 17h27v23H86z" fill="#edbe63"/><path d="M108 16h6v25h-6z" fill="#3f6777"/></g></> :
      <><path d="M1 44Q15 40 20 25L60 4l40 21q5 15 19 19l-4 5H5Z" fill={roof}/>
        <path d="M12 39h96M20 30h80M34 20h52" stroke="#ffe1a45e" fill="none"/>
        <path d="m4 44 111 0M40 28l20-17 20 17v17H40Z" fill="#ffdfa7"/>
        <path d="M34 30 60 8l26 22" strokeWidth="5" stroke="#723b3e" fill="none"/>
        <circle cx="60" cy="32" r="7" fill="#ffd368"/><path d="M60 25v14m-7-7h14" strokeWidth="1.8"/></>}
    <path d="M11 47v54m98-54v54m-67-52v52m36-52v52M14 93h93" stroke="#99593d" strokeWidth="5"/>
    <path d="M5 99h110v7H5Z" fill="#b5744b"/>
    {[27,93].map(x=><g key={x}><rect x={x-10} y="58" width="20" height="24" rx="3" fill="#ffb657"/>
      <path d={`M${x-7} 61h14v17h-14Z`} fill="#ffed9a" stroke="none" />
      <path d={`M${x} 58v24m-10-14h20m-22 15h24`} stroke="#8c523b"/>
      <path d={`M${x-9} 85h18l-2 7h-14Z`} fill={roof}/>
    </g>)}
    <path d="M48 99V71a12 12 0 0 1 24 0v28Z" fill="#82534a"/>
    <path d="M53 74v-4q7-13 14 0v4Z" fill="#ffdb87" stroke="none"/><circle cx="66" cy="86" r="2" fill="#ffca6b" stroke="none"/>
    {kind==='kitchen' && <g>{Array.from({length:7},(_,i)=><path key={i} fill={i%2?'#ffdd9c':roof} d={`M${8+i*15} 49h15l2 12q-9 9-15 0Z`}/>)}</g>}
    {kind==='stage' && <><path fill="#6b315b" d="M17 54h86v43H17z"/><path fill="#db6482" d="M17 54h40q-8 19-30 24l11 20H17ZM103 54H63q8 19 30 24L82 98h21Z"/>
      <path fill="#ffdf92" stroke="none" d="m60 58 4 10 11 1-9 7 3 11-9-6-9 6 3-11-9-7 11-1Z"/></>}
    {kind==='spa' && <><path d="M20 90q40-16 80 0l-6 14H26Z" fill="#ac6640"/><ellipse cx="60" cy="90" rx="40" ry="6" fill="#90e4d5"/>
      <path d="M45 82q-5-5 0-10t0-10m13 18q-5-5 0-10t0-10m13 23q-5-5 0-10t0-10" stroke="#fff1da" strokeWidth="4" fill="none"/></>}
    {isGlass && <g>{[16,40,70,100].map((x,i)=><g key={x} transform={`translate(${x} ${78+i%2*9})`}>
      <circle r="13" fill="#49845a"/><circle cy="-8" r="9" fill="#88b65f"/><circle cx="-5" cy="-7" r="4" fill="#ffab3b" stroke="none"/>
      <path d="M-10 8h20L7 18H-7Z" fill="#c36b44"/></g>)}</g>}
    {upgraded && <><path d="M15 44V9" strokeWidth="3"/><path fill="#ffbf37" d="M15 10h26l-7 7 7 7H15Z" />
      <path stroke="#ffc458" strokeWidth="3" d="M7 47h106M12 100h95"/></>}
  </g>
}
