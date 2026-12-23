import { Gallery } from './Gallery'
import { photos } from './photoScenes'
import { useResolvedPhoto } from './photoAssets'
import { Media } from './Media'
import { memo, useId } from 'react'
import { Feature } from './Details'
import { scenes } from './scenes'

const navy='#203554', butter='#ffedc8', pink='#e96852', jade='#257c7a', ice='#fff5df', gold='#ffbf50'
const each=(n:number,f:(i:number)=>React.ReactNode)=>Array.from({length:n},(_,i)=>f(i))
function Hills({y=256,sea=false}:{y?:number;sea?:boolean}){
  return <g transform={`translate(0 ${y})`}>
    <path fill="#6485a0" opacity=".6" d="M0-80l72-27L139-60 212-122l125 92 110-60 76 27 125-72L720-80V240H0Z"/>
    <path fill="#497584" d="M0-49 123-20l132-58L395-4l89-56 92 12 144-61V240H0Z"/>
    <path fill="#325669" d="M0-78 89-39 130-45 273 31 720-22v270H0Z"/>
    <rect width="720" height="250" fill={sea?'#439fa7':'#47845f'}/>
    {each(37,i=><path key={i} d={`M${i*157%710} ${i*i*51%208+10}h${i%3*15+20}`} stroke="#ffefbf" strokeWidth="4" opacity=".42"/>)}
  </g>
}
function Beams({x,y,n,height=35}:{x:number;y:number;n:number;height?:number}){
  return <g fill="#ffdf96" stroke={navy} strokeWidth="4">
    {each(n,i=><rect key={i} x={x+i*40} y={y} width="29" height={height} rx="6"/>)}
  </g>
}
function Chain({y,x=0,width=720,n=17}:{y:number;x?:number;width?:number;n?:number}){
  return <g transform={`translate(${x} ${y})`}><path d={`M0 0q${width/2} 92 ${width} 0`} fill="none" stroke={navy} strokeWidth="3"/>
    {each(n,i=>{const t=(i+1)/(n+1)
      return <path key={i} d={`M${width*t-8} ${184*t*(1-t)}h16l-8 21Z`} fill={[pink,butter,'#ecac39'][i%3]}/>})}
  </g>
}

function Harbor(){
  return <>
    <Hills y={390} sea/>
    <path fill="#4b8c80" d="M42 152Q120 114 188 152L130 210 91 194Z"/>
    <path fill="#c0f1f4" d="M85 147h13l-4 102-2-19-6 6Z"/>
    <g stroke="#26506b" strokeWidth="4" strokeLinejoin="round">
      <path d="M250 292C380 198 635 225 660 303Q664 354 572 377Q403 409 270 338Q211 309 144 311Q87 338 34 296Q69 283 115 283Q53 263 55 206Q144 211 150 265Q174 318 250 292Z" fill="#398caa"/>
      <path fill="#a9e0d5" stroke="none" d="M216 309Q317 244 506 251L372 238 255 286Z"/>
      <path d="M245 323Q325 370 468 334C526 324 572 378 656 316Q644 379 502 386T245 323Z" fill="#ffedbe"/>
      <path d="M371 331Q340 349 285 391Q318 422 402 368" fill="#31829d"/>
      <path d="M275 252h271l-26 24H302Z" fill="#c97645"/>
      <path d="M288 251V178L354 130 422 178H478V251Z" fill="#ffdfa4"/>
      <path d="M278 180 355 121 429 178H404L354 142 300 186Z" fill="#c9543b"/>
      <path d="M415 252V185h40v67Z" fill="#984e38"/>
    </g>
    <path d="M500 258V140" stroke={navy} strokeWidth="4"/>
    <Chain x={281} width={227} y={257} n={7}/>
    <ellipse cx="539" cy="305" rx="17" ry="9" fill="#ee9683"/>
    <path d="M32 451Q56 417 115 458Q208 410 284 453Q342 421 437 462Q532 420 563 449Q657 384 727 441V488H0Z" fill="#fff5d8" opacity=".75"/>
  </>
}
function Ramen(){
  return <>
    <path fill="#302947" d="M0 71h85v91h107V63h51V24h84v124h257V88h46v56h90v336H0Z"/>
    <Beams n={2} x={10} y={95}/><Beams n={2} x={246} y={49}/>
    <path fill="#64415a" d="M0 360h720v120H0Z"/>
    {each(16,i=><path key={i} stroke="#ffa586" opacity=".45" strokeWidth="4" d={`M${i*59%700} ${377+(i*i*34)%104}h62`}/>)}
    <path fill="#f2ab65" stroke={navy} strokeWidth="6" d="M150 119H570V395H150Z"/>
    <path fill="#174e5b" stroke={navy} strokeWidth="5" d="M103 136 170 69H547L620 136Z"/>
    {each(17,i=><path key={i} d={`M${180+22*i} 76l${(i-8)*7} 53`} stroke="#347471" strokeWidth="8"/>)}
    <rect x="190" y="93" width="333" height="58" rx="15" stroke={navy} strokeWidth="6" fill="#f5d796"/>
    <text x="354" y="134" textAnchor="middle" fontSize="35" fontWeight="bold" fill="#8d3637">月 夜 面 馆</text>
    <rect x="182" y="188" width="356" height="154" fill="#853e49"/>
    {each(5,i=><path key={i} fill={i===2?'#f9d487':pink} stroke="#632b39" strokeWidth="4" d={`M${168+i*78} 162h70v80l-34-6-36 6Z`}/>)}
    <path d="M141 141v36M574 144v44" stroke={navy} strokeWidth="6"/>
    <Beams x={190} y={257} n={4}/><rect x="129" y="354" width="457" height="24" rx="8" fill="#713943" stroke="#f79b61" strokeWidth="4"/>
    <path d="M140 400H585L559 420H165Z" fill="#322d49"/>
    {each(3,i=><g key={i} transform={`translate(${205+i*152} 414)`}>
      <path d="m-22 0-12 51M22 0l12 51" stroke="#241d38" strokeWidth="9"/><rect x="-43" y="-9" width="86" height="21" rx="9" fill="#cc523d" stroke={navy} strokeWidth="5"/>
    </g>)}
  </>
}
function Universe(){
  return <>
    {each(85,i=><circle key={i} cx={i*139%720} cy={i*i*35%460} r={.9+i%3} fill="#fff5bd" opacity=".72"/>)}
    <ellipse cx="391" cy="674" rx="543" ry="382" fill="#c1889d" stroke="#ffd89a" strokeWidth="7"/>
    {each(10,i=><ellipse key={i} cx={i*177%685+20} cy={402+i*41%74} rx={13+i%3*14} ry="10" fill="#7e6286"/>)}
    <path fill="#394568" d="M0 429l135-49 141 68 171-27 99 31 174-62v90H0Z"/>
    <path fill="none" stroke="#fffad9" opacity=".3" strokeWidth="2" d="M-20 250Q529 156 750 27M33 340Q539 212 785 104"/>
    <g stroke="#273351" strokeWidth="6" strokeLinejoin="round">
      <rect x="286" y="279" width="120" height="84" rx="17" fill="#e4a655"/>
      <rect x="268" y="185" width="149" height="102" rx="31" fill="#fff5c8"/>
      <rect x="287" y="207" width="107" height="63" rx="23" fill="#4893b2"/>
      <path d="M274 312l-76-21V261M371 357v51m-52-51v51" fill="none" strokeWidth="17"/>
      <rect x="398" y="209" width="100" height="93" rx="10" fill="#c8d8de"/>
      <path d="M402 295H522V343H401Z" fill="#439097"/>
      <circle cx="431" cy="366" r="22" fill="#455274"/>
      <path d="M582 290v88"/>
    </g>
  </>
}
function Underwater(){
  return <>
    {each(7,i=><path key={i} d={`M${145*i} 0h70l-230 393h-146Z`} fill="#a8fdde" opacity=".085"/>)}
    {each(22,i=><path key={i} d={`M${i*36} 470Q${i*36+36} 382 ${i*36-20} ${272+i*i*11%143}Q${i*36+9} 381 ${i*36-19} 461`} fill="#19878a" opacity=".65"/>)}
    <path d="M0 379Q137 334 321 422T720 340V500H0Z" fill="#e7aa71"/>
    <path fill="#ffc988" stroke="#996956" strokeWidth="4" d="M0 386Q235 426 302 392T730 416V490H0Z"/>
    <g stroke={navy} strokeWidth="6">
      <path fill="#f47a49" d="M249 191 185 225 185 154Z"/>
      <rect x="327" y="113" width="70" height="43" rx="8" fill="#d37940"/>
      <rect x="216" y="130" width="300" height="127" rx="63" fill="#faba52"/>
      <path d="M254 243Q353 309 444 242" fill="#d96840"/>
      <circle cx="298" cy="188" r="42" fill="#99d7cb"/>
      <path d="M327 344h96v62H327ZM331 344v-18q49-61 90 0v18Z" fill="#c3593e"/>
      <path d="M320 342h108" stroke={gold} strokeWidth="9"/>
    </g>
    {each(9,i=><circle key={i} cx={i*171%715} cy={448+i*19%30} r={4+i%3*3} fill="#cf8663"/>)}
  </>
}
function Snow(){
  return <>
    <path fill="#fcf4e5" d="M0 267 119 31l83 87 71-78 120 155 55-76 222-54 50 126V480H0Z"/>
    <path fill="#97b5d3" d="M0 299 88 156 107 196 125 85 206 221 274 112 396 265 581 119 621 167 654 121 720 265V480H0Z"/>
    <path d="M0 304Q309 254 720 358V480H0Z" fill="#f8f6eb"/>
    <path d="M0 437Q610 262 720 340V480H0Z" fill="#d3e9ef"/>
    <path d="M0 82 720 21M0 97 720 36M390 67v64M128 81v160" stroke={navy} strokeWidth="6"/>
    <rect x="295" y="126" width="201" height="152" rx="34" fill={pink} stroke="#873445" strokeWidth="6"/>
    <path d="M396 132v142M307 225H487" stroke="#9e4043" strokeWidth="6"/>
    <path d="M310 137H479" stroke={ice} strokeWidth="12" strokeLinecap="round"/>
    {each(4,i=><path key={i} d={`M${i*190-8} 353l48-120 48 120Z`} fill="#39737a" opacity=".85"/>)}
    <g stroke="#7fa0b9" strokeWidth="4">
      <circle cx="255" cy="410" r="47" fill="#fffef9"/><circle cx="255" cy="360" r="31" fill="#fffef9"/>
      <path d="M226 380h58" stroke={pink} strokeWidth="9"/>
    </g>
    <path d="M242 356h4m17 0h4" stroke={navy} strokeWidth="8"/>
    <path fill="#fa9450" d="M255 359l-20 10 21-1Z"/>
  </>
}
function Studio(){
  return <>
    {each(14,i=><path key={i} d={`M${25+i*52} 0v350`} stroke="#f8cf93" strokeWidth="4"/>)}
    <rect x="34" y="22" width="171" height="149" fill="#82cbd5" stroke="#a25947" strokeWidth="13"/>
    <path d="M126 23v142M43 110H200" stroke="#fff1ce" strokeWidth="8"/>
    <path d="M35 221H274M531 184H695" stroke="#864539" strokeWidth="13"/>
    <path d="M265 30v89" stroke="#85554c" strokeWidth="3"/>
    <path d="M46 336V270H233V348Z" fill="#609491" stroke={navy} strokeWidth="6"/>
    <path d="M335 99 262 456M439 80 509 470" stroke="#a75833" strokeWidth="17" strokeLinecap="round"/>
    <path fill="#fff5d5" stroke="#ab6844" strokeWidth="6" d="M287 105H482V291H287Z"/>
    <path fill="#bde1d7" d="M305 126H466V272H305Z"/>
    <path fill="#659880" d="M305 246Q375 201 465 253V272H305Z"/>
    <path d="M278 294h215" stroke="#7e4837" strokeWidth="14"/>
    <path d="M0 351h720v129H0Z" fill="#ac6a53"/><path d="M0 378h720M0 438h720" stroke="#874c42" strokeWidth="4"/>
    <path d="M563 167h-74V41h160v126Z" fill="#e99466" stroke="#8b4e39" strokeWidth="8"/>
    <path fill="#d8ac78" d="M288 344H684L653 420H282Z"/>
    {each(4,i=><path key={i} fill={[navy,pink,jade,'#eabe58'][i]} d={`M${38+i*20} 213v-49h16v49Z`}/>)}
  </>
}
function Train(){
  return <>
    <Hills y={99} sea/>
    <path fill="#354762" d="M544 163q77-50 170-35v58H551Z"/>
    <path fill="#467062" d="M0 354H720V490H0Z"/>
    <path d="M0 364H720M0 380H720" stroke={navy} strokeWidth="9"/>
    {each(26,i=><rect key={i} x={i*30} y="369" width={12} height={26} fill="#674542"/>)}
    <path fill="#f6d38f" stroke={navy} strokeWidth="6" d="M113 342V230Q113 201 143 200H530Q565 200 584 268L587 342Z"/>
    <path d="M113 307H584V348H113Z" fill={jade} stroke={navy} strokeWidth="4"/>
    <path d="M149 202H522" stroke={navy} strokeWidth="14" strokeLinecap="round"/>
    <path d="M114 301h471" stroke={pink} strokeWidth="9"/>
    <path d="M274 209v134m127-134v134" stroke={navy} strokeWidth="6"/>
    <rect x="526" y="232" width="35" height="49" rx="6" fill={navy}/>
    <path d="M254 357h170" stroke={navy} strokeWidth="19"/>
    {each(25,i=><path key={i} d={`M${i*31} 498l-16 -${i%5*12+37} 29 19 2-26 17 48Z`} fill={i%2?'#285455':'#337365'}/>)}
  </>
}
function Pier(){
  return <>
    <Hills y={164} sea/>
    <path fill="#ba754e" d="M227 333h493v120H231Z"/>
    {each(4,i=><path key={i} d={`M231 ${340+i*31}H720`} stroke="#894f3b" strokeWidth="5"/>)}
    <path d="M306 331V207H668V331M307 296H660" fill="none" stroke="#6a3c33" strokeWidth="16"/>
    <path d="M307 221H662V303H307Z" fill="#2a6660"/>
    {each(9,i=><path key={i} d={`M${329+i*36} 175h35l${(i-4)*1.65} 54q-20 18-40 0Z`} fill={i%2?butter:pink}/>)}
    <path d="M309 170H668" stroke={navy} strokeWidth="12" strokeLinecap="round"/>
    <path d="M240 341H720" stroke="#f6c17a" strokeWidth="9"/>
    <path d="M299 356v87M678 356v87" stroke="#8b5136" strokeWidth="13"/>
    {each(8,i=><circle key={i} cx={344+i*32} cy={294+i%2*24} r="15" fill={i%2?'#f5b44d':'#fc8753'} stroke="#b0562d" strokeWidth="4"/>)}
    <Chain x={-70} width={323} y={6} n={7}/>
  </>
}
const backdrops=[Harbor,Ramen,Universe,Underwater,Snow,Studio,Train,Pier]
function PhotoCard({index,photo,moved,altered}:{index:number;photo:(typeof photos)[number];moved:number[];altered:number[]}){
  const resolved=useResolvedPhoto(index)
  const baseSrc=resolved?.base??photo.base
  const atlasSrc=resolved?.atlas??photo.atlas
  return <svg className="df-drawing" viewBox="0 0 720 480" aria-hidden="true">
    <image key={baseSrc} href={baseSrc} x="0" y="0" width="720" height="480" preserveAspectRatio="none"/>
    {photo.spots.map(({bx,by,bw,bh,sx,sw,sh},i)=>{
      const blink=moved.includes(i),changed=altered.includes(i)
      return (blink||changed)&&<svg key={i} x={bx} y={by} width={bw} height={bh} overflow="hidden"
        preserveAspectRatio="none" viewBox={`${sx} 0 ${sw} ${sh}`}
        className={blink?(changed?'df-blink df-reverse':'df-blink'):undefined}>
        <image key={atlasSrc} href={atlasSrc} width={photo.atlasW} height={photo.atlasH}/>
      </svg>
    })}
  </svg>
}
export const Postcard=memo(function Postcard({index,changes='',motion='',suffix=''}:{index:number;changes?:string;motion?:string;suffix?:string}){
  const item=scenes[index]
  const uid='df'+useId().replace(/[^a-zA-Z0-9]/g,'')+suffix
  const Back=backdrops[index]
  const moved=motion?motion.split(',').map(Number):[]
  const altered=changes?changes.split(',').map(Number):[]
  const photo=photos[index-32]
  if(photo)return <PhotoCard index={index} photo={photo} moved={moved} altered={altered}/>
  return <svg className="df-drawing" viewBox="0 0 720 480" aria-hidden="true">
    <defs><linearGradient id={uid} x1="0" y1="0" x2="0" y2="1">
      {item.sky.map((s,i)=><stop key={s} offset={i/2} stopColor={s}/>)}
    </linearGradient></defs>
    <rect width="720" height="480" fill={'url(#'+uid+')'}/>
    {index>=26?<Media index={index} altered={altered} moved={moved}/>:Back?<Back/>:<Gallery index={index}/>}
    {index<26&&item.spots.map((spot,i)=><Feature theme={index===10?10:index===12||index>=24?9:item.style.id} key={i} spot={spot} moving={!!motion} changed={altered.includes(i)} dynamic={moved.includes(i)&&altered.includes(i)}/>)}
  </svg>
})
