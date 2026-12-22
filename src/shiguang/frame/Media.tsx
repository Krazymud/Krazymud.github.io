import type { ReactNode } from 'react'
import { scenes } from './scenes'

const ink='#202632', milk='#fff6de', red='#d6402d', gold='#eeb349', blue='#196da2', green='#008574'
function repeat(n:number,f:(i:number)=>ReactNode){
  return Array.from({length:n},(_,i)=><g key={i}>{f(i)}</g>)
}
function line(d:string,stroke=ink,width=4,fill='none'){
  return <path d={d} fill={fill} stroke={stroke} strokeWidth={width}/>
}
function label(value:string,size=24,color=ink,x=0,y=8){
  return <text x={x} y={y} fontFamily="monospace" textAnchor="middle" fontWeight="bold" fontSize={size} fill={color}>{value}</text>
}
function box(x:number,y:number,w:number,h:number,color:string,r=0){
  return <rect x={x} y={y} width={w} height={h} fill={color} rx={r}/>
}
function dot(r:number,color:string,stroke='none',width=3){
  return <circle r={r} fill={color} stroke={stroke} strokeWidth={width}/>
}
const panels=[
 'LINE WEST EXPRESS AIRPORT JUNCTION TERMINAL RAIL LOOP CENTRAL RIVER EAST FORK ROUTES SOUTH PORT RAPID UNION LAST',
 'TRAIN SEAT FARE COACH STUB VALID POST ALP ROMA AIR MAIL VIA GATE FLIGHT TIME CLASS BAG BOARDING',
 'POWER INPUT LEFT RIGHT WAVE HZ BASS TREBLE REVERB SHAPE STEP SYNC 01 CH-A CH-B PAN PHONES MASTER',
]
function backdrop(i:number){
  switch(i){
    case 26:return <>
      {box(0,0,720,480,'#f3f3ec')}
      {line('M407-10Q295 135 420 240T328 500','#acdcf1',42)}
      {line('M60 80H420L580 240H660M180 80V240L340 400H540',red,14)}
      {line('M60 240H660L700 200V120L660 80H540L380 240',blue,14)}
      {line('M300 48V400H540V80M60 400H300',green,14)}
      {line('M60 240L180 360V400H300L420 280V240',gold,12)}
      {repeat(3,j=>repeat(10,k=><circle cx={90+60*k} cy={80+160*j} r="5" fill="white" stroke={ink} strokeWidth="2"/>))}
      {label('M  /  CITY TRANSIT     04',18,ink,165,28)}
    </>
    case 27:return <>
      {box(0,0,720,480,'#735042')}
      {repeat(3,j=><g transform={'translate(9 '+(8+j*157)+')'}>
        {box(4,6,702,147,'#352321',8)}{box(0,0,702,147,[milk,'#d4b888','#dce6d8'][j],8)}
        {box(0,0,702,26,[red,'#735042',blue][j])}
        {label(['EUROPA   /   EXPRESS     •     2ND CLASS','POSTA AEREA     //     ITALIA','BOARDING PASS      LIS   →   MXP'][j],16,milk,350,19)}
        <path d="M570 26V147" strokeDasharray="5 3" stroke={ink}/>
        {repeat(34,k=>box(10+k*16,130,9,4,'#ac9274'))}
      </g>)}
      <rect x="25" y="202" width="208" height="75" stroke={milk} strokeDasharray="6 4" strokeWidth="8" fill="#96bbac"/>
      {line('M470 207L610 264L703 208','#846342',2)}
    </>
    case 28:return <>
      {box(0,0,720,480,'#363c43')}
      {repeat(240,j=>box(0,2*j,720,1,j%3?'#41464c':'#50565c'))}
      {repeat(3,j=><>{box(0,160*j,720,7,'#17191c')}{box(20,17+160*j,680,3,gold)}</>)}
      {repeat(6,j=>box(119+120*j,30,1,420,'#777'))}
    </>
    case 29:return <>
      {box(0,0,720,480,'#e8cd91')}
      {repeat(60,j=><path d={'M'+j*13+' 0v480M0 '+j*13+'h720'} stroke="#976732" opacity=".16"/>)}
      {repeat(3,k=><rect x={10+k*6} y={10+k*6} width={700-k*12} height={460-k*12} stroke="#734428" strokeWidth={k===1?4:1} fill="none"/>)}
      {repeat(12,j=><path transform={'rotate('+j*15+' 420 240)'} d="M-100 240H940" stroke="#94573c" opacity=".47"/>)}
      {line('M23 116L113 125 159 187 140 227 173 252 129 312 98 297 54 341 23 340Z M698 103L605 133 571 181 613 207 590 317 664 365 698 335Z','#694828',4,'#a4a269')}
      <path d="M80 345 Q300 432 279 201T470 105T632 289" strokeDasharray="9 8" stroke={red} fill="none" strokeWidth="3"/>
      {label('M A R E   A U S T R A L E',18,'#734428',362,455)}
    </>
    case 30:return <>
      {box(0,0,720,480,'#292624')}
      {repeat(3,j=><g transform={'translate(0 '+160*j+')'}>
        {box(0,5,720,151,'#101010')}
        {repeat(36,k=><>{box(k*20,10,13,9,'#c1bbaa',2)}{box(k*20,140,13,9,'#c1bbaa',2)}</>)}
        {repeat(4,k=><g transform={'translate('+(8+k*178)+' 30)'}>
          {box(0,0,168,101,['#bbb','#999','#ddd','#777'][(k+j)%4])}
          {repeat(12,m=>box(14*m,100-((m*31+k*19+j*21)%70),14,((m*31+k*19+j*21)%70),'#555'))}
          {line('M0 100V72L41 42L85 76L115 60L168 85V100Z','#242424',1,'#353535')}
          {label('TX  '+(j*4+k+1),10,gold,120,-2)}
        </g>)}
      </g>)}
    </>
    default:return <>
      {box(0,0,720,480,'#d2e3df')}
      {line('M66 184L360 14L654 184V304L360 474L66 304Z','#5a3931',6,'#a56846')}
      {line('M66 184L360 14V122L66 292Z','#734831',3,'#ffdf9e')}
      {line('M654 184L360 14V122L654 292Z','#734831',3,'#db9268')}
      {line('M66 292L360 122L654 292L360 462Z','#734831',3,'#edbd80')}
      {repeat(15,j=>line('M'+(66+j*19.6)+' '+(292-j*11.33)+'l294 170','#cc9259',1))}
      {line('M195 303L363 206L523 298L355 395Z',milk,7,'#227875')}
      {line('M285 285L369 237L477 299L393 347Z',ink,2,'#edbd80')}
      {line('M285 285L393 347V382L285 320Z',ink,2,'#b87653')}
      {line('M393 347L477 299V334L393 382Z',ink,2,'#774638')}
    </>
  }
}
function detail(scene:number,n:number,a:boolean){
  const flip=a?'scale(-1 1)':undefined
  const dir=a?-1:1
  const dial=(n%2?1:-1)*dir
  const arrow=<g transform={flip}>{line('M-24 0H21L6-16M21 0L6 16',ink,8)}</g>
  const wax=<>{dot(28,'#9f2619','#611c19',6)}{line(a?'M-17 0H17M0-17V17':'M-15-15L15 15M15-15L-15 15',gold,6)}</>
  const node=<>{dot(20,'white',ink,6)}{dot(a?4:12,ink)}</>
  const clip=<g transform={'rotate('+dir*27+')'}>{line('M9-16V15A12 12 0 0 1-15 15V-18A16 16 0 0 1 17-18V17','#34373e',9)}{line('M9-16V15A12 12 0 0 1-15 15V-18A16 16 0 0 1 17-18V17','#eee',4)}</g>
  if(scene===26){
    switch(n){
      case 0:return <>{dot(27,red)}{label(a?'5':'2',34,milk)}</>
      case 1:case 8:case 16:return node
      case 2:case 15:return <>{box(-30,-17,60,34,milk)}{arrow}</>
      case 3:return <g transform={'rotate('+dir*45+')'}>{line('M0-28V25M-24 5L0-7L24 5M-10 23H10',ink,8)}</g>
      case 4:case 11:return line(a?'M-32 0H32':'M-32 0H32M0 0L-31-31',n===4?green:red,12)
      case 5:return <>{box(-32,-20,64,40,a?ink:blue,a?20:1)}{label('END',22,milk)}</>
      case 6:return <>{box(-23,-26,46,48,ink,9)}{box(-16,-19,32,18,milk)}{line(a?'M-14 12H14':'M-12 7V18M12 7V18',milk,6)}</>
      case 7:case 12:return line('M-39 0H39',a?red:green,18)
      case 9:return line(a?'M-30-14H30M-30 14H30':'M-30 16Q0-40 30 16',ink,7)
      case 10:return dot(a?19:10,'white',blue,6)
      case 13:case 17:return <>{box(-45,-18,90,36,milk)}{label(n===13?(a?'PARK':'BANK'):(a?'21:30':'23:50'))}</>
      default:return <>{line('M-25 0H25L15 15H-15Z',ink,3,blue)}{line(a?'M0 0V-28L21-8H0':'M-11 0V-16H11V0',ink,4,milk)}</>
    }
  }
  if(scene===27){
    const values=['T82','4A','€36','08','','','25','','16','','','','D6','AZ8','9:30','Y','042']
    const other=['T37','9C','€58','13','','','80','','23','','','','B2','LX3','7:15','F','127']
    switch(n){
      case 4:return line(a?'M-24-24H24V24H-24Z':'M-24-24H24V-10Q0 0 24 10V24H-24Z',red,3,red)
      case 5:return clip
      case 7:return line(a?'M-34 20L-4-24L34 20Z':'M-34 20L-18-21L0 0L15-17L34 20Z',ink,3,green)
      case 8:return <>{dot(33,'none',ink)}{dot(28,'none',ink,1)}{label(a?'23':'16',30)}</>
      case 9:return repeat(a?2:4,j=>line('M-49 '+(j*12-18)+'q24-14 48 0t49 0',ink,4))
      case 10:return wax
      case 11:return <g transform={flip}>{box(-32,-21,64,42,milk)}{line('M-32-21L8 8L32-21')}{box(-24,-12,18,22,red)}</g>
      case 17:return repeat(14,j=>box(-45+j*6,-22,a?j%3+2:j%2*4+1,44,ink))
      default:return label((a?other:values)[n],32,n<4?red:ink)
    }
  }
  if(scene===28){
    switch(n){
      case 0:case 9:return <>{box(-19,-34,38,68,ink,7)}{box(-14,a?-29:2,28,27,milk,4)}</>
      case 1:case 11:return <>{dot(25,'#171719')}{dot(18,a?'#5aff96':'#f42e21')}{dot(9,a?milk:'#af1c17')}</>
      case 2:case 3:return <>{box(-52,-34,104,68,ink,5)}{box(-46,-28,92,56,milk)}{line('M-39-4Q0-41 39-4',red,4)}{line('M0 25L'+dial*29+'-13',ink,5)}{label('VU',11,ink,0,3)}</>
      case 4:return <>{box(-52,-35,104,70,'#0c2021',6)}{line(a?'M-45 20H-23V-20H0V20H23V-20H45':'M-45 0Q-34-44-23 0T0 0T23 0T45 0','#50ffd6',5)}</>
      case 5:case 10:return <>{box(-45,-25,90,50,'#171111')}{label(n===5?(a?'880':'440'):(a?'08':'16'),34,'#ff6642')}</>
      case 12:return <>{dot(18,'#aaa',ink)}{line(a?'M-10-10L10 10':'M10-10L-10 10',ink,6)}</>
      case 13:case 14:case 15:return <>{repeat(9,j=>box(-29,j*9-36,58,2,'#999'))}{box(-6,-38,12,76,ink)}{box(-24,dial*(n===15?10:23)-11,48,22,milk,4)}{box(-24,dial*(n===15?10:23)-2,48,4,red)}</>
      case 16:return <>{dot(24,'#999',ink)}{dot(a?16:8,'black')}</>
      default:return <g transform={'rotate('+[0,30,-70,110][n===17?3:n-6]+')'}>{dot(37,'none',milk,2)}{dot(30,'#17181b','#888',4)}{line('M0 0L'+dial*20+'-23',gold,8)}</g>
    }
  }
  if(scene===29){
    const brown='#66391c'
    switch(n){
      case 0:case 17:return <g transform={'rotate('+(n===17?180:0)+')'}>{line(a?'M-23 30V-28H26M-10 22V-15H22':'M-22 26Q-22-26 28-26',brown,6)}</g>
      case 1:case 14:return label(n===1?(a?'36°':'54°'):(a?'182':'253'),27,brown)
      case 2:case 5:case 15:return repeat(a?2:3,j=>line('M'+(j*21-33)+' '+(j%2*20-6)+'l10-16 11 22-14 4Z',brown,3,n===5?green:milk))
      case 3:return <path d="M-42 15L42-15" stroke={brown} strokeDasharray={a?'23 7':'6 8'} strokeWidth="7"/>
      case 4:return arrow
      case 6:return <g transform={flip}>{line('M-29-29L25-12L-21 25Z',brown,4,'#a4a269')}</g>
      case 7:return <>{line('M-24 12H24L13 24H-17Z',brown,4,brown)}{line(a?'M0-28V12':'M-18-24L18 9M18-24L-18 9',red,7)}</>
      case 8:return <>{dot(17,brown)}{repeat(a?3:5,j=>line('M0 0Q'+(j*14-29)+' 3 '+(j*15-30)+' 26',brown,6))}</>
      case 9:case 10:return <>{dot(36,milk,brown)}{repeat(n===9?8:a?4:8,j=><g transform={'rotate('+j*45+')'}>{line('M-5 0L0-32L5 0Z',brown,1,j%2?gold:brown)}</g>)}{n===9&&<g transform={flip}>{line('M-21 21L-5-6L21-21L5 6Z',red,3,red)}</g>}</>
      case 11:return <g transform={flip}>{line('M-8 25L-4-15H4L8 25Z',brown,4,milk)}{line('M0-15L32-29V-7Z',brown,2,gold)}</g>
      case 12:return repeat(a?4:6,j=>box(j*15-45,-7,15,14,j%2?milk:brown))
      case 13:return <>{line('M-30 10H30L16 24H-18Z',brown,3,brown)}{repeat(a?1:2,j=>line('M'+(j*23-18)+' 9v-38l19 28h-19',brown,3,milk))}</>
      default:return wax
    }
  }
  if(scene===30){
    switch(n){
      case 0:case 11:return repeat(a?2:4,j=>box(-34+j*19,-31,12,17,milk,2))
      case 1:case 4:case 7:case 13:case 16:return <>{box(-34,-17,68,34,'#151515')}{label((a?['22','+2','08','8x','B7']:['35','-1','06','4x','A2'])[[1,4,7,13,16].indexOf(n)],27,gold)}</>
      case 2:return line(a?'M-30 4L0-32L32 4L0-11Z':'M-30 4L0-32L32 4Z','white',2,'white')
      case 3:return dot(a?17:34,'none','#ff3823',6)
      case 5:return clip
      case 6:return dot(17,a?'#321919':'#ff3522',ink)
      case 8:return <>{box(-46,-12,92,8,ink)}{repeat(a?2:4,j=>box(-38+j*23,-6,10,38,ink))}</>
      case 9:return line(a?'M-26 0L-6 24L28-26':'M-24-26L24 26M-24 26L24-26','#ff3823',7)
      case 10:return repeat(4,j=>box(j%2*21-20,Math.floor(j/2)*20-18,16,15,a?'#222':'#fff'))
      case 12:return repeat(5,j=>box(j*17-42,-17,17,34,['#111','#444','#888','#aaa','#eee'][a?4-j:j]))
      case 14:return line(a?'M-24-36L17 32':'M12-36L-10 34','white',4)
      case 15:return box(-13,a?-32:-9,26,a?70:47,'#111')
      default:return line(a?'M-24-24H24V24':'M-24-24V24H24',milk,7)
    }
  }
  const skew='skewY('+(n%6<3?-30:30)+')'
  const books=(count:number)=>repeat(count,j=>box(j*10-33,-23,9,41,[red,milk,green,gold][j%4]))
  switch(n){
    case 0:case 1:case 10:case 11:return <g transform={skew}>
      {box(-42,-40,84,80,'#593729')}{books(a?4:7)}
      {repeat(n===1||n===10?(a?2:3):2,j=>box(-43,-29+j*29,86,7,'#e29b55'))}
    </g>
    case 2:case 3:case 4:case 5:return <g transform={skew}>
      {box(-39,-31,78,62,ink)}{box(-34,-26,68,52,n===3?green:milk)}
      {n===3?label(a?'READ':'BOOK',23,milk):n===4?line(a?'M0-26V26':'M0-26V26M-34 0H34',ink,6):<g transform={flip}>{line('M-29 19L-14-20L20 19Z',green,1,green)}<circle cx="18" cy="-10" r="11" fill={red}/></g>}
    </g>
    case 6:return <g transform="skewX(-14)">{line('M-20-49V46M20-49V46',ink,7)}{repeat(a?3:5,j=>box(-22,j*19-38,44,6,'#9d5535'))}</g>
    case 7:return <g transform={flip}>{box(-15,6,30,20,red)}{line('M0 7Q-36-4-22-28Q3-22 0 7Q4-20 18-12Q22 3 0 7',green,5,green)}</g>
    case 8:case 14:return <>{line(n===8?'M0-44V0':'M0 25V0M-17 25H17',ink,5)}{line('M-26 9L-11-21H11L26 9Z',ink,2,a?red:gold)}</>
    case 9:return <>{line('M0 0V34M-18 34H18')}{dot(26,blue,ink)}{line(a?'M0-24Q-30 0 0 24':'M0-24Q30 0 0 24',milk,6)}</>
    case 12:return <>{repeat(3,j=>line('M'+(j*13-33)+' '+(j*8-5)+'l34-20v11l-34 20Z',ink,2,gold))}{line(a?'M-31-7V-35L0-16V12':'M-31-7L0 12',ink,6)}</>
    case 13:return <g transform="matrix(.866 .5 -.866 .5 0 0)">{repeat(9,j=>box(j%3*18-27,Math.floor(j/3)*18-27,18,18,j%2?green:a?red:milk))}</g>
    case 15:return <g transform={skew}>{box(-25,-27,50,45,ink)}{box(-20,-22,40,18,green)}{label(a?'58':'20',17,milk,0,-7)}{box(-18,3,36,8,milk)}</g>
    case 16:return repeat(a?2:4,j=>line('M-27 '+(20-j*11)+'l28-16 27 16-28 16Z',ink,2,[red,milk,green,gold][j]))
    default:return <g transform={skew}>{box(-34,-24,68,48,'#432d20')}{label(a?'SALE':'OPEN',22,milk)}</g>
  }
}
export function Media({index,altered,moved}:{index:number;altered:number[];moved:number[]}){
  return <>
    {backdrop(index)}
    {scenes[index].spots.map(({x,y},i)=>{
      const changed=altered.includes(i)
      return <g key={i} transform={'translate('+x+' '+y+')'}>
        {index<29&&label(panels[index-26].split(' ')[i],13,index===28?milk:ink,0,index===27?41:55)}
        {moved.includes(i)?<>
          <g className={changed?'df-blink':'df-blink df-reverse'}>{detail(index,i,false)}</g>
          <g className={changed?'df-blink df-reverse':'df-blink'}>{detail(index,i,true)}</g>
        </>:detail(index,i,changed)}
      </g>
    })}
  </>
}
