import { lastHand } from './game'
import { patterns, values } from './patterns'
import type { Replay } from './replay'

export type Honors = Record<string, number>
export const milestones = [
  ['初露锋芒','首次胡牌','胡'],
  ['妙手偶得','首次自摸','摸'],
  ['借力打力','首次接炮胡','和'],
  ['见机行事','抢杠胡','抢'],
  ['点石成金','红中替牌胡牌','中'],
  ['高朋满座','完成一局联机','友'],
  ['一鸣惊人','单次胡牌达到 13 分','金'],
  ['名列榜首','完成整桌，独占第一','冠'],
  ['三连捷','同桌连续胡三局','连'],
  ['百花齐放','收集 8 种番型','花'],
] as const

const prefix=(practice:boolean)=>practice?'练习/':'联机/'
export function collect(old:Honors, entries:Replay[]):Honors {
  const next={...old}
  const streaks=new Map<string,{n:number;wins:number}>()
  for (const r of entries.slice().sort((a,b)=>a.started-b.started)) {
    const {winner,method,win}=r.result
    const mine=winner===r.you
    const add=(label:string)=>{
      const key=prefix(r.practice)+label
      next[key]=Math.min(next[key]??Infinity,r.started)
    }
    if (!r.practice) add('高朋满座')
    if (r.series) {
      const key=r.series.id+'.'+r.you
      const prev=streaks.get(key)
      const wins=mine?1+(prev?.n===r.series.number-1?prev.wins:0):0
      if (wins>=3) add('三连捷')
      streaks.set(key,{n:r.series.number,wins})
      if (lastHand(r) && r.points.every((v,i)=>i===r.you || v<r.points[r.you]) &&
        entries.filter(x=>x.series?.id===r.series?.id && x.you===r.you).length===r.series.number) add('名列榜首')
    }
    if (!mine || !win) continue
    add('初露锋芒')
    add(method==='自摸'?'妙手偶得':method==='抢杠胡'?'见机行事':'借力打力')
    if (win.wild.length) add('点石成金')
    if (win.points>=13) add('一鸣惊人')
    for (const part of win.parts) add(part.name)
    const collected=patterns.map(p=>next[prefix(r.practice)+p]).filter(d=>d!==undefined).sort((a,b)=>a-b)
    if (collected.length>=8) next[prefix(r.practice)+'百花齐放']=collected[7]
  }
  return next
}

export function earned(h:Honors, label:string, mode:string) {
  const dates=[mode!=='练习'?h['联机/'+label]:undefined,mode!=='联机'?h['练习/'+label]:undefined]
  return dates.filter((d):d is number=>d!==undefined).sort((a,b)=>a-b)[0]
}
export function title(h:Honors, mode:string) {
  const rare=patterns.filter(p=>earned(h,p,mode)!==undefined && values[p]>=13).at(-1)
  return rare ? rare+' · 雅士' : milestones.filter(([name])=>earned(h,name,mode)!==undefined).at(-1)?.[0] ?? '竹间新客'
}

export function tables(records:Replay[]) {
  const grouped=new Map<string,Replay[]>()
  for (const r of records) {
    const id=r.series?r.series.id+'.'+r.you:r.id
    if (!grouped.has(id)) grouped.set(id,[])
    grouped.get(id)!.push(r)
  }
  return [...grouped.values()].map(rows=>rows.sort((a,b)=>(a.series?.number??0)-(b.series?.number??0)))
}

export function bestHand(records:Replay[]) {
  return records.filter(r=>r.result.winner===r.you && r.result.win).sort((a,b)=>b.result.win!.points-a.result.win!.points)[0]
}
