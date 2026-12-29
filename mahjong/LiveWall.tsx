import { memo } from 'react'
import { seats } from './rules'
import type { RoomView } from './protocol'

type TableView=NonNullable<RoomView['table']>

// Count exposed movements from the dice break. Supplemental draws consume
// the opposite end. Neither the stack order nor its rendering requires faces.
import { breakIndex } from './game'
export function fromBreak(side:number,pile:number,first:number){
  return (17*side+pile-first+68)%68*2
}
export function supplements(history:TableView['history']){
  return history.filter(event=>['补杠','暗杠','明杠'].includes(event.kind)).length
}
export function buildWall({remaining,dice,dealer}:Pick<TableView,'remaining'|'dice'|'dealer'>,you:number,tail=0) {
  const first=breakIndex(dealer,dice)
  const front=136-remaining-tail
  const end=136-tail
  return seats.map(pos=>Array.from({length:17},(_,pile)=>{
    const dist=fromBreak((pos+you)%4,pile,first)
    const layers=Math.max(0,Math.min(dist+2,end)-Math.max(dist,front))
    return {layers,draw:layers>0 && dist<=front && dist+1>=front,tail:layers>0 && dist<end && dist+2>=end}
  }))
}

export const LiveWall=memo(function LiveWall({remaining,dice,dealer,you,tail}:Pick<TableView,'remaining'|'dice'|'dealer'>&{you:number;tail:number}){
  return <div className="live-wall" aria-hidden="true">
    {buildWall({remaining,dice,dealer},you,tail).map((strip,i)=>
      <div className={'bank bank-'+i} key={i}>
        {strip.map(({layers,draw,tail},n)=><i key={n} data-layers={layers} data-tail={tail||undefined} data-next={draw||undefined}/>)}
      </div>)}
  </div>
})
