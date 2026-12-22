import { Fragment, type ReactNode } from 'react'

const repeat=(n:number,draw:(i:number)=>ReactNode)=>Array.from({length:n},(_,i)=><Fragment key={i}>{draw(i)}</Fragment>)
const cream='#fff1cb',pine='#193f45',red='#bd4230'
function Mountains({night=false}:{night?:boolean}){
  return <>
    {repeat(3,i=><path transform={'translate('+(-i*110)+' '+(i*55)+')'} opacity={.14+i*.09} fill={night?'#211527':pine}
      d="M0 220Q68 155 103 171L216 69Q252 46 330 166L384 138 422 154 530 56Q561 66 614 140L740 80 845 149 980 60V244H0Z"/>)}
    {repeat(9,i=><ellipse cx={(i*173)%720} cy={150+i*21} rx={120+i*12} ry="9" fill={cream} opacity=".25"/>)}
    {repeat(72,i=><path d={'M'+i*10+' '+(i*47%480)+'l-16 32'} stroke={night?cream:pine} opacity=".13"/>)}
    <g transform="translate(671 135)" stroke={red} fill="none" strokeWidth="3"><path d="M0 0H24V34H0ZM5 5H19V12H5ZM6 16V28H17V16M12 17V31"/></g>
  </>
}
function Pavilion({x,y}:{x:number;y:number}){
  return <g transform={'translate('+x+' '+y+')'}>
    <path d="M-117 0V166H117V0M-65 0V166M65 0V166" stroke="#582e28" strokeWidth="12" fill="none"/>
    <path d="M-176-24Q-100 2 0-94Q97 0 176-24L136 12H-136Z" fill="#233636"/>
    {repeat(11,i=><path d={'M'+(i*12-60)+' -49L'+(i*26-130)+' 1'} stroke={cream} opacity=".42" strokeWidth="3"/>)}
    <path d="M-147 170H147M-167 187H167" stroke="#4a3931" strokeWidth="14"/>
  </g>
}
function grid(step:number){
  return <g stroke="currentColor" opacity=".18">
    {repeat(720/step,i=><path d={'M'+step*i+' 0V480M0 '+step*i+'H720'}/>)}
  </g>
}
function Blocks(){
  return <>{repeat(17,i=>{
    const h=110+i*83%173
    return <g transform={'translate('+i*44+' '+(338-h)+')'}>
      <rect width="46" height={h} fill={i%2?'#231741':'#151231'}/>
      {repeat(6,j=><path d={'M6 '+(14+j*15)+'h9m8 0h12'} stroke={j%3?'#ff438d':'#45ede9'} strokeWidth="5" opacity={i%3?.48:.8}/>)}
    </g>
  })}</>
}
function Road(){
  return <>
    <path d="M0 306H720V480H0Z" fill="#190f39"/>
    <g stroke="#cf50fa" strokeWidth="2">
      {repeat(20,i=><path d={'M360 290L'+(i*130-900)+' 480'}/>)}
      {repeat(10,i=><path d={'M0 '+(306+i*i*2)+'H720'}/>)}
    </g>
    <path d="M342 306H378L576 480H144Z" fill="#241336" stroke="#58ffff" strokeWidth="6"/>
    <path d="M360 318V480" stroke={cream} strokeWidth="7" strokeDasharray="20 13"/>
  </>
}
export function Gallery({index}:{index:number}){
  switch(index){
    case 8:return <>
      <Mountains/>
      <path fill="#629496" d="M0 300H720V480H0Z"/>
      {repeat(34,i=><path d={'M'+i*179%706+' '+(306+i*43%170)+'h'+(28+i%6*14)} stroke="#f6f2da" strokeWidth="3" opacity=".54"/>)}
      <path fill="#495151" d="M0 287Q336 17 720 287V361H553C503 152 216 152 154 361H0Z"/>
      <path d="M0 262Q336-8 720 262M0 285Q336 15 720 285" fill="none" stroke="#8c826f" strokeWidth="9"/>
      {repeat(17,i=><path d={'M'+i*45+' '+(115+Math.pow(i-8,2)*2.12)+'v42'} stroke="#514740" strokeWidth="9"/>)}
      <path d="M0 432Q98 358 176 427L241 480H0Z" fill={pine}/>
    </>
    case 9:return <>
      <Mountains/><Pavilion x={360} y={164}/>
      {repeat(8,i=><g transform={'translate('+(i<4?i*41:720-(i-4)*42)+' 0) rotate('+(i%2?6:-5)+')'} fill={pine} opacity={.48+i%3*.22}>
        <path d="M0-60V560" stroke={pine} strokeWidth={9+i%4*3} strokeDasharray="83 3"/>
        {repeat(5,j=><path transform={'translate(0 '+(j*86)+') scale('+((j+i)%2?1:-1)+' 1)'} d="M0 0Q15-49 93-55Q22-13 0 0Q41-14 77 26Q36 22 0 0"/>)}
      </g>)}
      <path d="M102 364H608L675 442H57Z" fill="#946441"/>
      <path d="M57 442H675" stroke="#563b32" strokeWidth="18"/>
    </>
    case 10:return <>
      <Mountains night/><Pavilion x={360} y={175}/><Pavilion x={72} y={208}/><Pavilion x={650} y={208}/>
      <path d="M0 341H720V480H0Z" fill="#642839"/>
      <path d="M210 480L317 341H407L526 480" fill="#d1885e"/>
      {repeat(2,j=><g transform={'translate(0 '+j*83+')'}><path fill="none" stroke="#301c26" strokeWidth="5" d="M0 57Q360 206 720 57"/>
        {repeat(16,i=><g transform={'translate('+(i*48)+' '+(154-1.32*(i-7.5)**2)+')'}><ellipse rx="16" ry="21" fill="#e9442b" stroke="#ffb333" strokeWidth="3"/><path d="M0 18V33" stroke="#ffc659" strokeWidth="5"/></g>)}</g>)}
    </>
    case 11:case 12:return <g color={index===11?'#dbfbff':'#562a21'} stroke="currentColor" fill="none">
      {grid(24)}
      <path strokeWidth="3" d="M16 16H704V464H16ZM18 436H702M550 436V464M585 436V464"/>
      <path strokeDasharray="13 6 2 6" d="M360 20V426M28 242H692M100 38V412M620 38V412"/>
      {index===11?<g strokeWidth="3">
        <path d="M162 393V233A198 198 0 0 1 558 233V393ZM130 395H590M139 234H581V253H139ZM175 210H545M198 258V392M522 258V392"/>
        {repeat(5,i=><ellipse cx="360" cy="232" rx={32+i*36} ry="192" strokeWidth="1.4"/>)}
        <g transform="rotate(-32 360 220)" fill="#124778"><path d="M238 195H539V245H238ZM510 181H552V259H510ZM212 208H238V232H212Z"/><circle cx="360" cy="220" r="26"/></g>
        <path d="M273 395L360 226 447 395M27 410H693M40 402L30 410 40 418M680 402L691 410 680 418"/>
      </g>:<g strokeWidth="4">
        <path fill="#ebc58c" d="M84 337V155H253V210H575Q637 209 637 291V333ZM64 155V134H266V155ZM517 210V143L492 106H581L558 146V210M116 187H220V266H116Z"/>
        <path d="M37 332H668L698 382H660M29 411H690M27 422H694M264 238H612M269 300H615"/>
        {repeat(6,i=><g transform={'translate('+(60+i*120)+' 369)'} stroke="#972d1d"><circle r="42"/><circle r="34"/>{repeat(6,j=><path transform={'rotate('+j*30+')'} d="M-34 0H34" strokeWidth="2"/>)}</g>)}
        <path d="M56 371H423L562 321H624" stroke={red} strokeWidth="9"/>
      </g>}
    </g>
    case 13:return <g shapeRendering="crispEdges">
      <Road/>
      {repeat(6,i=><g transform={'translate('+(i*120+6)+' 128)'} fill={i%2?'#45cdee':'#f34d86'}>
        <path d="M0 0H108V157H96V189H108V310H0V189H12V157H0Z"/>
        <path fill="#130f30" d="M9 12H99V42H9ZM12 52H96V142H12ZM8 206H100V300H8Z"/>
        <path d="M20 164H91V183H20Z" fill="#271d42"/>
        {repeat(4,j=><rect x={26+j*16} y="169" width="9" height="9" fill="#ffcb3e"/>)}
      </g>)}<g color="#190f34">{grid(8)}</g>
    </g>
    case 14:return <g shapeRendering="crispEdges">
      {repeat(12,i=><path transform={'translate('+i*68+' '+(148+i*73%103)+')'} fill={i%3?'#402646':'#613352'} d="M-68 166V94H-42V62H-21V28H0V0H22V32H42V66H68V166Z"/>)}
      <path fill="#153432" d="M0 308H720V480H0Z"/>
      {repeat(45,i=><path d={'M'+(i*71%720)+' '+(314+i*23%167)+'h26'} stroke="#43784c" strokeWidth="7"/>)}
      {repeat(7,i=><path d={'M'+(170+i*15)+' '+(326-i*22)+'h'+(208-i*30)+'v23h-'+(208-i*30)+'Z'} fill={i<4?'#ec703e':'#ffa342'}/>)}
      <path d="M256 348V308H269V273H285V308H299V348ZM421 367V330H434V290H450V314H469V367Z" fill="#ffda51"/><g color="#1e1239">{grid(8)}</g>
    </g>
    case 15:return <>
      <Blocks/><Road/>
      {repeat(2,j=><g transform={j?'translate(720 0) scale(-1 1)':undefined}>
        <path fill="#130e29" d="M0 0L230 103V310L0 447Z"/>
        {repeat(4,i=><path d={'M12 '+(i*93)+'L219 '+(113+i*60)+'v37L12 '+(72+i*93)+'Z'} fill="#40194b" stroke={i%2?'#ff178a':'#44f4ff'} strokeWidth="5"/>)}
      </g>)}
      {repeat(110,i=><path d={'M'+i*163%720+' '+i*73%480+'l-6 29'} opacity=".42" stroke="#c6e7ff" strokeWidth="2"/>)}
      {repeat(28,i=><path d={'M'+i*71%720+' '+(375+i*37%106)+'h42'} stroke={i%2?'#ff1688':'#36f5ff'} strokeWidth="4" opacity=".7"/>)}
    </>
    case 16:return <>
      <circle cx="360" cy="176" r="140" fill="#ffce56"/>
      {repeat(11,i=><path d={'M219 '+(136+i*15)+'H501'} stroke="#dc3976" strokeWidth={i+2}/>)}
      <path d="M0 90L137 229 180 181 324 304H400L576 160 611 195 720 103V319H0Z" fill="#391452" stroke="#e77dff" strokeWidth="4"/>
      <Road/>
    </>
    case 17:return <g stroke="#100e23" strokeWidth="7">
      {repeat(6,i=><path transform={'translate('+i*120+' 0)'} d="M0 480V132Q0 34 60 0Q120 34 120 132V480Z" fill={i%2?'#126b94':'#86255c'}/>)}
      <g transform="translate(360 230)">
        <circle r="225" fill="#efa743"/>
        {repeat(24,i=><g transform={'rotate('+i*15+')'}>
          <path d="M0 0L-28-204 0-217 28-204Z" fill={i%2?'#2858aa':'#13a592'}/>
          <path d="M0 0Q-49-112 0-172Q49-112 0 0Z" fill={i%2?'#cf294d':'#f18248'}/>
          <circle cy="-192" r="13" fill="#ffd175"/>
        </g>)}
        <circle r="80" fill="#702f76"/>
        {repeat(8,i=><ellipse transform={'rotate('+i*45+')'} cy="-41" rx="17" ry="34" fill="#f6bc45"/>)}
      </g>
    </g>
    case 18:return <g stroke="#e5bb68" strokeWidth="4" fill="none">
      {repeat(13,i=><path d={'M360 355L'+(i*60)+' 0'}/>)}
      {repeat(6,i=><path d={'M'+(26+i*39)+' 445V'+(160-i*19)+'H'+(694-i*39)+'V445Z'} fill={i%2?'#103533':'#174742'}/>)}
      <path d="M269 445V168L360 108 451 168V445Z" fill="#041c22"/>
      {repeat(7,i=><path d={'M360 279L'+(280+i*27)+' 181V435'}/>)}
      {repeat(5,i=><path d={'M'+(232-i*33)+' '+(431+i*11)+'h'+(256+i*66)}/>)}
      <path d="M34 169H686L625 207H95Z" fill="#996338"/>
      {repeat(24,i=><circle cx={82+i*24} cy="186" r="5" fill={cream}/>)}
    </g>
    case 19:return <>
      <path fill="#b74229" d="M151 345L392 154 484 151 720 307V420H151Z"/>
      <path fill={cream} d="M308 221L392 154 484 151 567 206 478 182 504 225 431 180 390 211 402 182Z"/>
      <path fill="#143357" d="M0 169Q223-91 300 203Q168 115 214 270T720 303V480H0Z"/>
      {repeat(10,i=><path transform={'translate('+(-i*12)+' '+i*21+')'} d="M-30 204Q106 1 270 152Q106 130 206 281T871 282" stroke={i%2?'#41829a':cream} fill="none" strokeWidth={i%3?4:10}/>)}
      {repeat(23,i=><path transform={'translate('+i*13+' '+(96+(i-11)**2*.76)+')'} d="M-20 15Q0-24 28 6L12 0 17 14 4 8 0 26Z" fill={cream}/>)}
    </>
    case 20:return <>
      <path fill="#006db2" d="M0 188H720V480H0Z"/>
      <path fill="#fffae3" d="M0 119H192V215H268V480H0ZM720 83H499V259H418V480H720Z"/>
      <path fill="#fb7141" d="M0 110H204V131H0ZM480 83Q600-71 711 83Z"/>
      {repeat(9,i=><g transform={'translate('+(271-i*22)+' '+(257+i*25)+')'}>
        <rect width={160+i*44} height="25" fill="#ffe0a3"/>
        <rect width={160+i*44} height="10" fill="#518bbc"/>
      </g>)}
      <path fill="#13599b" d="M31 343V220A50 50 0 0 1 131 220V343ZM565 337V218A53 53 0 0 1 671 218V337Z"/>
      {repeat(28,i=><circle cx={498+i*77%228} cy={105+i*39%53} r={9+i%5} fill={i%2?'#fc385f':'#bc1453'}/>)}
    </>
    case 21:return <>
      {repeat(3,i=><g transform={'translate('+(i*237+12)+' 14)'}>
        <rect width="222" height="453" fill="#fff4d8" stroke="#916a45" strokeWidth="2"/>
        <path d="M12 13H210V437H12Z" stroke="#b69a6f" fill="none"/>
        <path d="M110 392Q58 236 136 37M89 253L37 191M97 185L179 116M98 333L181 274" fill="none" stroke="#726442" strokeWidth="4"/>
        {repeat(12,j=><path transform={'translate('+(100+14*Math.cos(j/2))+' '+(78+j*24)+') rotate('+(j%2?48:-68)+')'} d="M0 0Q-34-29 0-83Q30-23 0 0" fill={['#7b843e','#b06a39','#456855'][i]} opacity=".8" stroke="#564934"/>)}
        <path d="M81 404H144M66 415H158" stroke="#735637" strokeWidth="3"/>
      </g>)}
    </>
    case 22:return <>
      <circle cx="368" cy="185" r="101" fill="#ffda80"/>
      {repeat(6,i=><g transform={'translate(360 222) scale('+(1+i*.21)+')'}>
        <path d="M-380-230H380V270H-380Z M-166 25Q-160-136-47-106Q52-151 142-63Q195-20 140 99Q87 44 0 91Q-131 44-166 25Z" fillRule="evenodd" fill="#06162e" opacity=".44" transform="translate(2 6)"/>
        <path d="M-380-230H380V270H-380Z M-166 25Q-160-136-47-106Q52-151 142-63Q195-20 140 99Q87 44 0 91Q-131 44-166 25Z" fillRule="evenodd" fill={['#f78363','#be4062','#684780','#277481','#155071','#152447'][i]}/>
      </g>)}
    </>
    case 23:return <>
      <path d="M0 346H720V480H0Z" fill="#ecd094"/>
      <path d="M0 0H195V326H0Z" fill="#1743ac"/>
      <circle cx="417" cy="170" r="144" fill="#e6321c"/>
      <path d="M113 354V196A115 115 0 0 1 343 196V354H269V196A41 41 0 0 0 187 196V354Z" fill="#ffc600"/>
      <path d="M720 324H386L720 32Z" fill="#141518"/>
      {repeat(8,i=><path d={'M'+(379+i*37)+' 321v87'} stroke="#1743ac" strokeWidth="17"/>)}
    </>
    case 24:return <>
      {repeat(12,i=><path transform={'translate('+i*92+' 0)'} d="M0 0L-34 78 15 186-96 262-231 448-315 480" fill="none" stroke="#888281" strokeWidth={i%4+1} opacity=".17"/>)}
      <path d="M-25 89L199 13 354 446 130 508Z" fill="#97735a"/>
      {repeat(11,i=><path d={'M'+(i*19)+' 78l145 415'} stroke="#eebf9c" strokeWidth="3"/>)}
      {repeat(2,i=><g transform={i?'translate(529 299) scale(.86)':'translate(197 208)'}>
        <circle r="134" cx="10" cy="12" opacity=".18"/>
        <circle r="134" fill="#fffaf2" stroke="#b6a392" strokeWidth="6"/>
        <circle r="105" fill="#dccdbb"/>
        <rect x="62" y="-24" width="56" height="48" rx="16" fill="#fff"/>
        <circle r="87" fill="#fff"/><circle r="76" fill="#623619" stroke="#b17b48" strokeWidth="7"/>
        {repeat(6,j=><ellipse cy={33-j*12} rx={13+j*6} ry="10" fill={cream}/>)}
      </g>)}
    </>
    default:return <>
      {repeat(18,i=><g transform={'translate('+i%6*120+' '+Math.floor(i/6)*156+')'}>
        <rect x="4" y="3" width="113" height="153" fill="#39201b" stroke="#ae6c38" strokeWidth="6"/>
        <path d="M42 6H78L117 146H3Z" fill="#ffbe6a" opacity=".21"/>
        <path d="M37 20L46 5H74L83 20Z" fill="#e6ab58"/>
        <ellipse cx="60" cy="137" rx="42" ry="7" fill="#241010"/>
        <path d="M30 132H90L84 116H36Z" fill="#9f603a" stroke="#db9e61" strokeWidth="2"/>
      </g>)}
    </>
  }
}
