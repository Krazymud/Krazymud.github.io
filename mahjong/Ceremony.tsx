import type { CSSProperties } from 'react'
import { Piece } from './Tiles'
import type { Pattern } from './patterns'

const pips=['','5','19','159','1379','13579','134679']
function Die({face}:{face:number}) {
  return <span className="round-die" data-face={face} data-red={face===1 || face===4}>
    {Array.from({length:9},(_,i)=><i key={i} data-pip={pips[face].includes(String(i+1))}/>)}
  </span>
}

export function Opening({dice}:{dice:[number,number]}) {
  return <div className="opening" aria-hidden="true">
    {[0,1,2,3].map(side=><div className="wall-stack" key={side} style={{'--side':side} as CSSProperties}>
      {Array.from({length:17},(_,i)=><Piece key={i} f={-1}/>)}
    </div>)}
    <div className="dice"><Die face={dice[0]}/><Die face={dice[1]}/></div>
  </div>
}

const motifs:Partial<Record<Pattern,string>>={'九莲宝灯':'莲','十三幺':'星','十八罗汉':'印','大七星':'星','大四喜':'喜','三龙七':'龙'}
export function Celebration({name,score}:{name:Pattern;score:number}) {
  const motif=motifs[name] ?? (score>=13?'玉':'金')
  return <div className="celebration" data-motif={motif} aria-hidden="true">
    {Array.from({length:motif==='莲'?9:motif==='星'?13:18},(_,i)=>
      <i key={i} style={{'--ray':i/(motif==='莲'?9:motif==='星'?13:18)} as CSSProperties}/>)}
    {score>=10 && <strong>{name}</strong>}
  </div>
}
