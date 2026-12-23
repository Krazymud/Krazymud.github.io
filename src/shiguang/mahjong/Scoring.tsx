import type { Round, Win } from './engine'
import { definitions } from './lessons'
import { factorLabel, fanCount, GUARD_WIN, LIMIT, LIMIT_HANDS, rawPoints, tileName, type Pair, type Value } from './rules'

const fullHands=(value:Value)=>LIMIT_HANDS.filter(title=>value.patterns.includes(title))

function why(value:Value) {
  const c=value.calculation
  if(c.kind==='guard')return ['这次胡的是'+value.patterns.join('、')+'。追胡期间，先胡的人是守方，原来的得分照留，再胡只加 '+GUARD_WIN+' 分。']
  const names=c.kind==='limit'?fullHands(value):c.factors.map(f=>f.name)
  const reasons=names.map(name=>definitions.get(name))
    .filter(item=>item!==undefined).map(item=>item.name+' · '+item.meaning)
  if(value.patterns.includes('龙七对'))reasons.push('这手叫龙七对，七对和根已经分别算过了。')
  if(c.kind==='multiply'&&c.self)reasons.push('这次按自摸算，翻倍算完再加 1 分。')
  if(c.kind==='multiply'&&rawPoints(c)>LIMIT)reasons.push('一次胡牌最多得 '+LIMIT+' 分，多出的部分不再加。已经拿到的杠分照留。')
  if(value.patterns.includes('鸡胡'))reasons.unshift('鸡胡 · 四组加一对，牌型本身拿 1 分底分。')
  return reasons
}

// Show the calculation made by the engine. Never infer multipliers by
// parsing displayed pattern names (e.g. 龙七对 already includes one root).
export function ScoreMath({value}:{value:Value}){
  const c=value.calculation
  if(c.kind==='guard')return <span className="mj-score-math">守方再次胡牌，固定加 {GUARD_WIN} 分，不再翻倍或加自摸分。</span>
  if(c.kind==='limit')return <span className="mj-score-math">{fullHands(value).join('、')}直接拿满 {LIMIT} 分，自摸也一样。杠分另计。</span>
  const fans=fanCount(c)
  const raw=rawPoints(c)
  const formula=['1', ...c.factors.map(f=>'× '+2**f.fans), ...(c.self?['+ 1']:[])].join(' ')
  return <span className="mj-score-math">
    <span className="mj-rate-parts">
      {value.patterns.includes('鸡胡')&&<span>鸡胡 · 底分 1 分</span>}
      {value.patterns.includes('龙七对')&&<b>龙七对</b>}
      {c.factors.map(f=><span key={f.name}>{factorLabel(f)} ×{2**f.fans}</span>)}
      {c.self&&<span>自摸 +1</span>}
    </span>
    <span className="mj-eq">
      <span>{fans} 番 · ×{2**fans}</span>
      <strong>{raw===1?'底分 1 分':formula+' = '+raw+' 分'}</strong>
      {raw>LIMIT&&<b>封顶取 {LIMIT} 分</b>}
    </span>
  </span>
}

function sourceText(win:Win) {
  const tile=tileName(win.tile)
  if(win.source==='起手')return '起手胡'
  if(win.source==='抢杠')return '抢杠胡 '+tile
  return win.source+' · '+tile
}

export function ScoreLedger({round,names}:{round:Round;names:Pair<string>}) {
  if(!round.payments.length)return null
  return <div className="mj-ledger" data-testid="mj-ledger">
    <h3>本局怎么算</h3>
    {round.payments.map((p,i)=>{
      const w=p.winIndex===undefined?null:round.wins[p.winIndex]
      if(!w)return <div key={i} className="mj-payline"><span>{names[p.seat]} · {p.label}，单独记分</span><b>+{p.points} 分</b></div>
      const stage=p.winIndex===0?'首胡':w.calculation.kind==='guard'?'守方再胡':'追胡'
      return <details key={i} className="mj-win-line">
        <summary>
          <span className="mj-payline"><span>{names[w.seat]} · {stage} · {sourceText(w)}</span><b>+{w.points} 分</b></span>
          <ScoreMath value={w}/>
          <span className="mj-why">为什么这样算</span>
        </summary>
        {why(w).map(line=><p key={line}>{line}</p>)}
      </details>
    })}
    {([0,1] as const).map(seat=>{
      const lines=round.payments.filter(p=>p.seat===seat)
      if(lines.length<2)return null
      return <div className="mj-subtotal" key={seat}>{names[seat]}本局共得 {lines.map(p=>p.points).join(' + ')} = {round.points[seat]} 分</div>
    })}
  </div>
}
