import { useId } from 'react'
import { slots, type Inn } from './engine'
import { buildings, ports } from './world'
import { Lodge } from './Art'

const ripples = Array.from({ length: 36 }, (_,i)=>[i*97%850+15, i*i*37%421+22, i%4])
function Island({x,y,k=1,port}:{x:number;y:number;k?:number;port:number}) {
  return <g transform={`translate(${x} ${y}) scale(${k})`}>
    <path d="M-77 0h154L51 28 28 32 9 72-11 59-20 39-38 35Z" fill="#697585"/>
    <path d="M-77 0H8L-11 53l-18-24-19-7Z" fill="#858a89"/>
    <path d="M-78 0q13-15 30-9l23-15L0-15l19-8q25 2 58 23Z" fill="#51928b"/>
    {port===0 && <>
      <path d="M-20-11v-49h22v49M-24-62l15-13L6-62Z" fill="#fff3c4"/>
      <path d="M-26-62l17-23 17 23ZM-21-44H3v9h-24Z" fill="#cc7856"/>
      <rect x="-13" y="-59" width="9" height="10" fill="#536776"/>
      <path d="M22 -11v-15h22v15M-51-8v-17h20v17" fill="#f2c993"/>
      <path d="M17-26l16-11 16 11ZM-55-25l14-13 15 13Z" fill="#a15d4e"/>
      <g transform="translate(-9 -45)">
        <g className="wi-mill" fill="#fff8cb">
          {[0,90,180,270].map(a=><path key={a} transform={'rotate('+a+')'} d="M0 0V-37L10-33 4-8Z"/>)}
          <circle r="4" fill="#764839"/>
        </g>
      </g>
    </>}
    {port===1 && [-40,-12,22,42].map((n,i)=><g key={n} transform={'translate('+n+' '+(-24-i%3*12)+')'}>
      <path d="M-2 0V22" stroke="#79523d" strokeWidth="6"/>
      <circle r="23" fill={i%2?'#518055':'#6fa254'}/>
      <circle cx="-8" cy="-9" r="5" fill="#fecc4f"/><circle cx="11" cy="2" r="6" fill="#f89131"/>
      <circle cx="-7" cy="7" r="4" fill="#fed974"/>
    </g>)}
    {port===2 && <><Pine x={-34} y={-4}/><Pine x={0} y={-6} k={1.34}/><Pine x={41} y={-6} k={.81}/>
      <g className="wi-glints">{ripples.slice(0,18).map(([cx,cy])=><circle key={cx} cx={cx%130-65} cy={-cy%82-10} r="3" fill="#fff596"/>)}</g></>}
    {port===3 && <><path d="m-68-6 39-62 24 33 26-70 51 99Z" fill="#6582a3"/>
      <path d="m-29-68 15 21-10-3-7 9-4-10-10 8ZM21-105 40-68l-12-5-7 10-6-13L4-61Z" fill="#f5fafb"/>
      <path d="m-74-5 28-9 18 4 33-9 67 16-26 7Z" fill="#ecf9fd"/></>}
    {port===4 && <><path d="m-61-7 17-37 21 24 7-81 26 63 35-26 8 58Z" fill="#483c63"/>
      <path d="m-13-80 10 30-13 8 19 24" stroke="#ffe99c" strokeWidth="5" fill="none"/></>}
    {port===5 && <><path d="M-51-8v-51h16v49m61 0v-72h16v76m-10-76h20l-7-9H22Z" fill="#938bb3"/>
      <circle cx="-7" cy="-64" r="26" stroke="#f7cf83" strokeDasharray="14 3" strokeWidth="5" fill="none"/>
      <path d="M-7-86l5 17 16 5-16 6-5 16-5-16-16-6 16-5Z" fill="#ffecb7"/></>}
    {port===6 && [-38,-19,0,19,38].map(x=><g key={x} transform={`translate(${x} -8)`}>
      <rect width="18" height={86-Math.abs(x)} x="-9" y={Math.abs(x)-86} fill="#ffd6a4"/>
      <path d="M-13 0 0-28 13 0Z" transform={`translate(0 ${Math.abs(x)-86})`} fill="#ba6847"/>
      <path d="M-4 -25h8v12h-8Z" fill="#8b6651"/></g>)}
    <path d="M-41-4q7 53 2 96l2-4q10-60 6-92" fill="#dcfff9" opacity=".85"/>
  </g>
}
export function CloudWhale({ compact=false }: { compact?: boolean }) {
  const prefix=useId().replace(/[^\w]/g,'')
  const url=(name:string)=>'url(#'+prefix+name+')'
  return <>
    <defs>
      <linearGradient id={prefix+'sea'} x1=".4" y1="0" x2=".54" y2="1">
        <stop stopColor="#76cfd1"/><stop offset=".4" stopColor="#328da4"/><stop offset=".8" stopColor="#28647f"/><stop offset="1" stopColor="#194464"/>
      </linearGradient>
      <linearGradient id={prefix+'belly'} x1="0" y1="0" x2=".2" y2="1">
        <stop stopColor="#faedc1"/><stop offset="1" stopColor="#c5d4bd"/>
      </linearGradient>
    </defs>
    <g stroke="#244d61" strokeWidth="4" strokeLinejoin="round">
      <g className="wi-tail">
        <path fill={url('sea')} d="M331 346C224 349 201 284 177 238Q148 175 70 178Q60 244 123 273Q71 268 35 298C88 353 149 304 162 301Q203 386 327 386Z"/>
        <path fill="#9adbd0" stroke="none" d="M75 184Q153 191 183 269L164 253Q143 197 75 184M48 297Q99 270 132 283Z"/>
        <path d="M101 217q15 21 47 38m-76 51 53-17" fill="none" stroke="#386983" strokeWidth="3"/>
      </g>
      <path fill="#194660" d="M630 447Q721 497 750 470Q711 425 689 409Z"/>
      <path fill={url('sea')} d="M192 316Q255 375 363 307C432 258 542 274 632 285C760 284 841 329 832 388C827 441 732 471 629 475Q480 489 346 408Q278 379 223 363Z"/>
      <path fill="none" stroke="#4594a5" strokeWidth="14" d="M188 318Q217 349 271 356"/>
      <path fill={url('belly')} d="M311 387C475 459 561 385 684 416Q757 436 831 389C816 457 717 475 626 476Q479 493 311 387Z" />
      <path fill="none" stroke="#93b9b3" strokeWidth="2.4" d="M414 422Q549 497 758 444M465 415Q596 470 784 433M536 410Q657 450 810 417M458 449Q551 483 687 471"/>
      <path fill="none" stroke="#143a4a" strokeWidth="5" strokeLinecap="round" d="M721 419q60 7 107-31"/>
      <path d="M723 297Q789 303 819 344Q790 322 730 314Z" stroke="none" fill="#beebe0" opacity=".7"/>
      <path fill="none" stroke="#ecbc61" strokeWidth="3" d="M385 316Q410 406 508 366Q588 419 650 311"/>
      <path d="M509 349l7 15 14 4-14 4-7 15-5-15-15-4 15-4Z" fill="#ffe096" strokeWidth="2"/>
      <g className="wi-fin">
        <path fill={url('sea')} d="M570 407Q539 392 497 423C464 453 424 483 367 486Q432 543 528 478Q584 437 570 407Z"/>
        <path fill="#b5dfcf" stroke="none" d="M381 489Q452 514 531 455Q456 525 381 489"/>
      </g>
      <g className="wi-eye" stroke="none">
        <ellipse cx="730" cy="365" rx="14" ry="17" fill="#122944"/>
        <circle cx="735" cy="358" r="5" fill="#fff9dc"/><circle cx="726" cy="371" r="2" fill="#92dbde"/>
      </g>
      <path d="M715 338q10-9 22-5" strokeLinecap="round" fill="none"/>
      <ellipse cx="695" cy="385" rx="22" ry="9" fill="#f69684" opacity=".76" stroke="none"/>
      <g fill="#caeee1" opacity=".87" stroke="none">
        {[[137,234,4],[116,215,8],[123,297,3],[165,271,5],[244,350,5],[284,359,4],[328,349,8],[346,356,4],[371,340,5],[414,362,6],[480,331,4],[562,345,7],[582,350,4],[540,332,3],[657,338,5],[670,347,8],[682,336,3],[701,321,6],[762,351,4],[776,346,6],[805,364,4]].map(([x,y,r])=><circle key={x} cx={x} cy={y} r={r}/>)}
        <path d="m329 320 2 9 10 3-10 3-2 8-3-8-9-3 9-3Zm267 9 3 9 9 3-9 3-3 9-3-9-9-3 9-3Z"/>
      </g>
    </g>
    {!compact && <g fill="none" stroke="#fffde8" strokeWidth="5" strokeLinecap="round" className="wi-spout">
      <path d="M753 299q-9-60-35-49M755 299q4-75 41-70M755 299q18-41 50-35"/>
      <circle cx="802" cy="239" r="3"/><circle cx="740" cy="231" r="2"/>
    </g>}
  </>
}

function Pine({x,y,k=1}:{x:number;y:number;k?:number}) {
  return <g transform={`translate(${x} ${y}) scale(${k})`}>
    <rect x="-4" y="-22" width="8" height="24" fill="#735542"/>
    <path d="M0-85l-18 37h9l-16 23h8l-13 15H30L17-25h8L9-48h9Z" fill="#246569"/>
    <path d="M0-85l-18 37h9l-16 23h8l-13 15H0Z" fill="#52977d"/>
  </g>
}

export function WhaleScene({s, slot, building, select, flying, pet}:{
  s: Inn; slot: number; building: boolean; select:(i:number)=>void; flying:boolean; pet:()=>void
}) {
  const port=ports[s.port]
  const dark=s.port>=4
  return <svg className={'wi-scene'+(flying?' wi-flying':'')} viewBox="0 0 900 545" aria-label={'飞行中的'+s.name+'与旅店'} role="group">
    <defs>
      <radialGradient id="wi-glow"><stop stopColor="#fff6c8"/><stop offset="1" stopColor="#fff7ab" stopOpacity="0"/></radialGradient>
      <linearGradient id="wi-cloud" x1="0" y1="0" x2=".1" y2="1"><stop stopColor="#fffce8"/><stop offset="1" stopColor="#f9cdab"/></linearGradient>
      <path id="wi-puff" d="M0 59q11-24 42-22Q48 7 82 22Q113-30 157 18Q205-3 216 30Q244 17 263 46Q286 39 307 62q-134 14-307-3"/>
    </defs>
    <circle cx="705" cy="110" r="142" fill="url(#wi-glow)" opacity=".62"/>
    <circle cx="705" cy="110" r="57" fill="#ffefae"/>
    {dark && <circle cx="684" cy="95" r="50" fill={port.sky[1]}/>}
    {s.port===6 && <path d="M0 33Q295 254 535 92T930 61" fill="none" stroke="#79ffba" strokeWidth="42" opacity=".22"/>}
    <g fill="#fff9da">{ripples.map(([x,y,i])=><circle key={x} cx={x} cy={y} r={dark?i+1:i*.58}/>)}</g>
    <g className="wi-drift" opacity={dark?.22:.8} fill="url(#wi-cloud)">
      <use href="#wi-puff" transform="translate(12 96) scale(.83)"/>
      <use href="#wi-puff" transform="translate(626 139) scale(.68)"/>
      <use href="#wi-puff" transform="translate(220 200) scale(.72)"/>
    </g>
    <g opacity=".89"><Island x={145} y={144} k={.76} port={s.port}/><Island x={848} y={252} k={.64} port={(s.port+1)%7}/><Island x={211} y={433} k={.45} port={(s.port+2)%7}/></g>
    <g fill="url(#wi-cloud)" opacity={dark?.18:.55}>
      <use href="#wi-puff" transform="translate(-108 363) scale(1.66)" />
      <use href="#wi-puff" transform="translate(613 359) scale(1.45)" />
    </g>
    <g stroke={dark?'#ffe9ac':'#346678'} strokeWidth="3" strokeLinecap="round" fill="none">
      <path d="M204 46q10-3 15 6 6-12 16-12M260 95q8-3 11 3 5-10 14-10m480-15q7-3 11 4 6-10 14-9"/>
    </g>
    <g className="wi-float">
      <CloudWhale/>
      {s.relics.length===7 && <path d="m708 301-16-43 24 17 12-30 13 31 24-19-14 44Z" fill="#ffd56e" stroke="#ab642d" strokeWidth="4"/>}
      <g onClick={pet} className="wi-touch"><ellipse cx="724" cy="373" rx="100" ry="57" fill="transparent"/></g>
      <path d="M270 293Q310 272 380 281L618 260 723 291 704 306Q482 338 282 311Z" stroke="#225561" strokeWidth="4" fill="#45796a"/>
      <Pine x={325} y={291} k={1.45}/><Pine x={283} y={300} k={.83}/><Pine x={680} y={296} k={1.28}/><Pine x={708} y={299} k={.75}/>
      <path d="M301 292H702L680 310H320Z" stroke="#763d33" strokeWidth="3" fill="#ce8656"/>
      <path d="M315 295H686" stroke="#ffde8c" strokeWidth="4"/>
      <path d="M300 277V152m402 128V163" stroke="#835342" strokeWidth="5"/>
      <g className="wi-flag"><path d="M302 154l-49 9 14 9-13 15 48-7Z" fill="#d05a40"/><path d="m288 161 3 5 6 1-6 3-3 5-2-6-6-1 6-2Z" fill="#ffe294"/></g>
      <path d="m702 165 42 10-13 8 10 10-39-6Z" fill="#e8a340"/>
      <path d="M300 183Q385 219 480 177T702 194" fill="none" stroke="#774738" strokeWidth="2.5"/>
      {[318,348,383,410,452,558,607,650,685].map((x,i)=><path key={x} transform={`translate(${x},${[190,196,197,196,188,158,163,174,188][i]})`} d="m0 0 17 2-10 19Z" fill={['#e76b42','#ffe795','#349598'][i%3]} />)}
      {s.rooms.map((room,i)=>{
        const x=320+i%3*120, y=i<3?84:188
        if(!room&&!building) return i>=3 ? <Pine key={i} x={x+57} y={y+105} k={.94}/> : null
        return <g key={i} transform={`translate(${x} ${y})`} className="wi-touch" role="button" tabIndex={0}
          aria-label={slots[i]+' · '+(room?buildings[room.kind].name:'空地')} data-testid={'inn-slot-'+i}
          onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();select(i)}}} onClick={()=>select(i)}>
          {room && i<3 && !s.rooms[i+3] && <path d="M19 105v102m82-102v102m-82-95 82 81m0-81-82 81" stroke="#865445" strokeWidth="7" fill="none"/>}
          {room && <Lodge kind={room.kind} upgraded={room.level===2}/>}
          <rect x="2" y="1" width="116" height="102" rx="10" fill={room?'transparent':'#fff8d840'}
            stroke={building&&slot===i?'#fff29c':!room?'#fff8cc':'transparent'} strokeWidth="4" strokeDasharray={!room && slot!==i?'9 6':undefined}/>
          {!room&&<><circle cx="60" cy="53" r="20" fill="#305960"/><path d="M60 43v20m-10-10h20" fill="none" stroke="#fff6c5" strokeWidth="4"/></>}
        </g>
      })}
      <path d="M300 305Q461 365 697 304" stroke="#644536" fill="none" strokeWidth="3"/>
      {Array.from({length:13},(_,i)=><circle key={i} cx={312+i*31} cy={310+Math.sin(i/12*Math.PI)*24} r="4.1" fill="#ffdf86" stroke="#b17647" strokeWidth="1.8"/>)}
    </g>
    {s.port===4 && <path className="wi-bolt" d="M130 5 63 130l40-8-30 84L157 90l-47 10Z" fill="#ffe991"/>}
    {(s.port===3||s.port===4||s.port===5)&& <g className="wi-shower" fill="#fff" pointerEvents="none">
      {ripples.map(([x,y,i])=>s.port===3?<circle key={x} cx={x} cy={y} r={i+2}/>:<path key={x} d={`M${x} ${y}l-8 18`} stroke="#fff" strokeWidth="2"/>)}
    </g>}
  </svg>
}
