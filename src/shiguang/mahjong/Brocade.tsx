import {memo} from 'react'
import { Landscape } from './Art'
import type { Scene } from './tableStyle'

function BambooSpray() {
  return <g fill="currentColor">
    {[0,1,2].map(n=><g key={n} transform={'translate('+(70*n)+' '+(n*15)+') rotate('+(-24+n*12)+')'}>
      <path fill="none" stroke="currentColor" strokeWidth="6" d="M30 547 Q92 311 54 64"/>
      {[0,1,2,3].map(i=><g key={i} transform={'translate(67 '+(i*103+112)+') rotate('+(i*4-8)+')'}>
        <path d="M-8 0 Q-1 -5 8 -1L8 5Q-1 1-9 5Z"/>
        <path d="M0 0Q21 -45 79 -28Q42 -23 0 0M17 -12Q31 -74 68 -77Q35 -39 17 -12M8 -6Q64 -18 88 17Q55 -2 8 -6"/>
        {i%2===0&&<path d="M0 3Q-68 -5-82 -62Q-38 -13 0 3M-18 -4Q-51 -54 -44 -96Q-20 -62 -18 -4"/>}
      </g>)}
    </g>)}
  </g>
}

function PlumBough() {
  return <g fill="currentColor">
    <path d="M-34 395L26 367L112 293L159 279L250 198L344 189L434 114L474 101L346 196L259 210L169 289L119 305L38 384L-27 425Z"/>
    <path d="M78 330L81 283L51 232L79 155L58 230L90 277L87 326ZM181 266L183 221L161 182L163 143L170 180L191 221L191 258ZM236 213L265 158L255 96L273 158L254 210ZM121 295L232 289L272 268L336 264L370 233L344 270L276 274L241 296L121 305Z"/>
    {[[84,284,1],[160,181,.83],[258,156,1.43],[68,199,.66],[237,287,1.07],[346,191,.7],[301,202,.84],[397,148,1],[196,233,.61],[339,262,.71]].map(([x,y,s],i)=>
      <g key={i} transform={'translate('+x+' '+y+') scale('+s+') rotate('+(i*21)+')'}>
        {[0,72,144,216,288].map(a=><path key={a} transform={'rotate('+a+')'} d="M0 -4Q-17 -15 -6 -24Q-3 -26 0 -23Q4 -26 7 -24Q16 -12 0 -4Z"/>)}
        <circle r="3"/>
      </g>)}
  </g>
}

function Skyline(){
  return <g fill="none" stroke="currentColor">
    {[0,1,2,3].map(n=><path key={n} strokeWidth={n===0?2:1} transform={'translate(0 '+n*10+')'} d="M-20 634L113 545L172 573L234 521L369 579L425 543L552 652L823 632L1058 551L1153 580L1195 544L1230 555L1396 492L1480 512"/>)}
    {Array.from({length:32},(_,n)=>{
      const x=n*46,y=425+96*Math.cos(n*3.021)+76*Math.cos(n*.74)
      return <path key={n} strokeWidth="1.6" d={'M'+x+' 678V'+y+'l20 -14 14 12V675M'+(x+20)+' '+(y-42)+'V619'}/>
    })}
    {Array.from({length:14},(_,i)=><path key={i} strokeWidth="1.4" d={'M0 '+(700+18*i)+'L1440 '+(700+18*i)}/>)}
  </g>
}

export const Brocade=memo(function Brocade({scene}:{scene:Scene}){
  if(scene==='river')return <Landscape/>
  const motif=scene==='tea'?<BambooSpray/>:<PlumBough/>
  return <svg className="mj-cloth-art" aria-hidden="true" viewBox="0 0 1440 840" preserveAspectRatio="none">
    {scene==='roof'?<Skyline/>:<>
      <g transform="translate(18 0)">{motif}</g>
      <g transform="translate(1422 840) rotate(180)">{motif}</g>
      <g fill="none" stroke="currentColor" strokeWidth="1.35">
        {Array.from({length:9},(_,i)=><path key={i} d={'M-32 '+(641+16*i)+'Q246 '+(523+22*i)+' 488 660 T921 663T1483 '+(639+18*i)}/>)}
      </g>
    </>}
  </svg>
})
