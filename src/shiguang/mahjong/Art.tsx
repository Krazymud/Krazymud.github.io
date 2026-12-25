import { useEffect, useRef } from 'react'
import { Piece } from './Tiles'

// A small repeating weave is painted once, rather than running a noise filter
// over the whole board every time a tile moves.
export function Felt(){
  const ref=useRef<HTMLDivElement>(null)
  useEffect(()=>{
    const tile=document.createElement('canvas')
    tile.width=tile.height=192
    const ctx=tile.getContext('2d')
    if(!ctx||!ref.current)return
    const pixels=ctx.createImageData(192,192)
    let n=329
    for(let i=0;i<192*192;i++){
      n=(Math.imul(n,1664525)+1013904223)>>>0
      const x=i%192,y=Math.floor(i/192)
      // Broken twill: short fibres cross in alternating directions.
      const strand=((x+y)%4<2?Math.cos(x*Math.PI/2):Math.sin(y*Math.PI/2))*32
      const v=122+(n>>>24)*.47-60+strand+11*Math.sin((x-y)*Math.PI/12)
      pixels.data.set([v,v,v,255],i*4)
    }
    ctx.putImageData(pixels,0,0)
    ref.current.style.backgroundImage='url('+tile.toDataURL()+')'
  },[])
  return <div aria-hidden="true" className="mj-weave" ref={ref}/>
}

function Crane(){
  return <g>
    <path d="M201 123Q164 135 120 97C83 63 59 52 15 56Q36 63 48 79L12 69Q17 82 48 93L19 86Q35 106 61 110L26 102Q51 129 97 134Q64 137 52 130Q89 158 140 148L97 160Q154 176 224 142" fill="#eee7cc"/>
    <path d="M106 134Q49 127 26 102L61 110Q37 103 19 86L45 92Q17 82 12 69L48 79Q34 60 15 56Q50 48 96 81Q57 62 48 63Q62 86 89 103L58 90Q74 109 97 115L70 111Q84 125 106 134" fill="#153e3d"/>
    <path d="M167 126C128 79 184 23 260 2Q233 21 229 29Q248 16 270 18L237 37L277 26L242 48L266 44L222 62L239 63Q201 71 203 120" fill="#e0daba"/>
    <path d="M162 125Q145 53 244 13Q188 46 186 82M190 115Q174 61 241 40M192 109Q181 86 222 67M56 74Q126 143 172 136M91 97Q134 132 167 132M88 123Q111 141 157 142" fill="none" stroke="#b29963" strokeWidth="1.3"/>
    <path d="M121 167Q87 182 31 213M124 169Q85 194 48 215" stroke="#ccb57c" strokeWidth="3" fill="none"/>
    <path d="M148 139L91 174L130 163L100 181L169 159Z" fill="#143f3b"/>
    <path d="M115 168Q158 120 208 117Q257 126 279 95Q289 77 307 91L320 98L299 99Q253 147 211 143Q182 160 115 168" fill="#f6eed6"/>
    <path d="M304 95L361 99L303 101Z" fill="#c39b55"/>
    <path d="M200 138Q254 136 282 99L309 95L305 102Q263 141 216 142Z" fill="#173f38"/>
    <path d="M285 89Q295 78 309 92L302 95Z" fill="#b4482e"/>
    <circle cx="300" cy="97" r="2" fill="#181e1e"/>
  </g>
}

export function Landscape(){
  return <><svg aria-hidden="true" className="mj-land" viewBox="0 0 1440 840" preserveAspectRatio="xMidYMid slice">
    <defs>
      <linearGradient id="mj-hills" x1="0" x2="0" y1="0" y2="1">
        <stop stopColor="#d2ce93" stopOpacity=".27"/><stop offset="1" stopColor="#c3ba84" stopOpacity="0"/>
      </linearGradient>
      <pattern id="mj-tides" width="52" height="28" patternUnits="userSpaceOnUse">
        {[25,21,17,13,9,5].map(r=><path key={r} d={'M'+(26-r)+' 28a'+r+' '+r+' 0 0 1 '+(2*r)+' 0'} stroke="#d8ca8a" strokeWidth=".65" fill="none"/>)}
      </pattern>
      <linearGradient id="mj-water" x1="0" x2="0" y1="0" y2="1"><stop stopColor="white" stopOpacity="0"/><stop offset="1" stopColor="white" stopOpacity=".4"/></linearGradient>
      <mask id="mj-fade"><rect width="1440" height="300" fill="url(#mj-water)"/></mask>
    </defs>
    <circle cx="390" cy="323" r="169" fill="none" stroke="url(#mj-gold)" strokeWidth="1.4" opacity=".75"/>
    <circle cx="390" cy="323" r="157" fill="none" stroke="#f3d896" strokeDasharray="1 5" strokeWidth="4" opacity=".45"/>
    <path fill="url(#mj-hills)" d="M-10 404L61 317L120 343 202 281 270 364 319 300 426 402 474 325 508 354 538 301 665 428 840 477 978 405 1095 432 1188 336 1271 383 1360 273 1456 337V780H0Z"/>
    {Array.from({length:13},(_,i)=><path key={i} d="M0 414Q147 282 324 473T660 496T1027 504T1440 410" transform={'translate(0 '+(i*8)+')'} fill="none" stroke="#dfc887" strokeOpacity={.27-i*.016}/>)}
    <path d="M-20 499L66 420L190 471 236 441 409 536 531 455 587 467 666 556 864 580 983 530 1082 561 1140 520 1325 389 1480 500V830H0Z" fill="url(#mj-hills)" stroke="#d4bc77" strokeOpacity=".26"/>
    <g transform="translate(0 540)" mask="url(#mj-fade)"><rect width="1440" height="300" fill="url(#mj-tides)"/></g>
    <g transform="translate(52 121) rotate(-8) scale(.68)"><Crane/></g>
    <g transform="translate(1210 546) rotate(13) scale(.58)"><Crane/></g>
    <g fill="none" stroke="#eddb9a" strokeWidth="1.8" opacity=".56">
      <path d="M75 255H298Q323 255 323 240C323 226 301 223 296 237Q293 211 272 218Q260 184 238 216L229 210Q215 211 214 223H145"/>
      <path d="M98 269H264M185 242H245Q253 228 263 243M1108 274H1315M1176 257H1285Q1272 226 1249 239Q1238 216 1201 239H1139"/>
    </g>
    <g fill="#071e1a" opacity=".45">
      {Array.from({length:12},(_,i)=><g key={i} transform={'translate('+(1125+i*31)+' '+(45+Math.sin(i*.44)*102)+') rotate('+(36+i%4*26)+')'}>
        <path d="M-13 -8Q31 -23 106 4Q61 13 -13 -8M-11 -8Q73 17 80 91Q49 50 -11 -8M-14 -7Q91 -48 116 -1Q49 -32 -14 -7"/>
      </g>)}
    </g>
  </svg>
    <svg aria-hidden="true" className="mj-crane" viewBox="0 0 370 235"><Crane/></svg>
  </>
}

export function Hero(){
  return <div aria-hidden="true" className="mj-hero">
    <div className="mj-plinth"><i/></div>
    <div className="mj-hero-back"><Piece f={null}/><Piece f={null}/><Piece f={null}/></div>
    <div className="mj-hero-fan"><Piece f={18}/><Piece f={31}/><Piece f={9}/></div>
    <svg className="mj-cord" viewBox="0 0 230 96">
      <path fill="none" stroke="#6b2113" strokeWidth="6" d="M175 6q49 15 21 45T96 54Q43 46 20 74"/>
      <path fill="none" stroke="#df6942" strokeWidth="3.5" d="M175 5q49 15 21 45T96 53Q43 45 20 73"/>
      <g transform="translate(138 59) rotate(12)">
        <circle r="29" fill="#754324"/><circle r="26" fill="url(#mj-gold)" stroke="#f1d284" strokeWidth="2"/>
        <circle r="22" fill="#255549" stroke="#ac7332" strokeWidth="2"/>
        <path fill="none" stroke="#ead38f" strokeWidth="3" d="M0-17L17 0 0 17-17 0Z M-6-6H6V6H-6Z"/>
      </g>
      {Array.from({length:11},(_,i)=><path key={i} d={'M49 55Q18 '+(63+i)+' '+(3+i*2)+' '+(75+i)} fill="none" stroke={i%3===0?'#cd6946':'#aa3823'} strokeWidth="3"/>)}
      <path stroke="#e0b571" strokeWidth="10" d="M40 55L48 66"/>
    </svg>
  </div>
}

const paths={
  learn:'M3 5h18v12H3zM10 8.5v5l5-2.5zM8 21h8m-4-4v4',
 view:'M3 20V5a1 1 0 0 1 1-1h16a1 1 0 0 1 1 1v15H3ZM3 16l5-5 4 4 3-3 6 6M16 8a1.5 1.5 0 1 0 0 .1',
 back:'M15 5l-7 7 7 7M8 12h12',sound:'M3 9v6h4l5 4V5L7 9H3Zm13-1a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14',
 mute:'M3 9v6h4l5 4V5L7 9H3Zm13 1 5 5m0-5-5 5',
 book:'M12 6q-5-3-10-1v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',
 lock:'M5 10h14v11H5zM8 10V7a4 4 0 1 1 8 0v3m-4 4v3',
 records:'M4 11a8 8 0 1 1 2 7M4 5v6h6m2-3v5l3 2',
 album:'M12 3l2.6 5.3 5.9.9-4.2 4.1 1 5.8L12 16.3 6.7 19.1l1-5.8L3.5 9.2l5.9-.9Z',
 close:'M6 6l12 12M6 18 18 6',next:'M5 12h14m-6-6 6 6-6 6',eye:'M2 12Q12-2 22 12 12 26 2 12ZM9 12a3 3 0 1 0 6 0 3 3 0 1 0-6 0',
}
export function Icon({name}:{name:keyof typeof paths}){
  return <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]}/></svg>
}
