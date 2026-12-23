import { allFaces, counts, face, other, suit, type Seat, type Tile } from './rules'
import { choices, publicWaits, revealed, visibleTiles, type Match, type Move, type Round } from './engine'

// Per suit and number of melds/eyes, keep the maximum usable partial groups.
// The 5-based key fits in a JS integer. Honors have pairs and triples only.
const memo=new Map<number,Int8Array>()
const keys=allFaces.map(f=>5**(f%9))
function shapes(code:number,honor:boolean):Int8Array{
  const key=code+(honor?2_000_000:0)
  const old=memo.get(key)
  if(old)return old
  if(!code){
    const base=new Int8Array(10).fill(-1);base[0]=0
    memo.set(key,base);return base
  }
  let i=0
  while(Math.floor(code/keys[i])%5===0)i++
  const p=keys[i],copies=Math.floor(code/p)%5
  const best=shapes(code-p,honor).slice()
  function extend(left:number,inc:number,partial=0){
    const a=shapes(left,honor)
    for(let j=0;j<10-inc;j+=inc===1?2:1){
      if(a[j]>=0)best[j+inc]=Math.max(best[j+inc],a[j]+partial)
    }
  }
  if(copies>=2){extend(code-2*p,1);extend(code-2*p,0,1)}
  if(copies>=3)extend(code-3*p,2)
  if(!honor){
    const b=i<=7&&Math.floor(code/(p*5))%5>0
    const c=i<=6&&Math.floor(code/(p*25))%5>0
    if(b)extend(code-6*p,0,1)
    if(c)extend(code-26*p,0,1)
    if(b&&c)extend(code-31*p,2)
  }
  if(memo.size>50000)memo.clear()
  memo.set(key,best)
  return best
}

// Heuristic for the practice partner only. All real wins are checked in rules.ts.
export function distance(tiles:Tile[],open:number){
  const v=[0,0,0,0],a=counts(tiles)
  let pairs=0,unique=0,eye=0
  for(const f of allFaces)if(a[f]){
    v[suit(f)]+=keys[f]*a[f]
    pairs+=a[f]>>1
    if(f>=27||f%9===0||f%9===8){unique++;if(a[f]>1)eye=1}
  }
  let best=open?8:Math.min(6-pairs,13-unique-eye)
  const parts=v.map((code,i)=>shapes(code,i===3))
  function visit(i:number,m:number,e:number,d:number){
    if(i===4){
      best=Math.min(best,8-2*m-Math.min(d,4-m)-e)
      return
    }
    const t=parts[i]
    for(let j=0;j<10;j++)if(t[j]>=0&&!(e&(j&1)))visit(i+1,m+(j>>1),e+(j&1),d+t[j])
  }
  visit(0,open,0,0)
  return best
}

function suggestSwap(hand:Tile[]){
  const a=counts(hand),n=[0,0,0,0]
  for(const t of hand)n[suit(face(t))]++
  const pools=[0,1,2,3].filter(s=>n[s]>=3)
  const cost=(tile:Tile)=>{
    const f=face(tile)
    const around= f>=27?0:[-2,-1,1,2].reduce((v,i)=>v+(suit(f+i)===suit(f)&&a[f+i]?3-Math.abs(i):0),0)
    return (a[f]-1)*5+around+(suit(f)===3?0:1)
  }
  const sets=pools.map(s=>hand.filter(t=>suit(face(t))===s).sort((a,b)=>cost(a)-cost(b)).slice(0,3))
  const score=(t:Tile[])=>t.reduce((v,x)=>v+cost(x),0)
  const result=sets.sort((a,b)=>score(a)-score(b))[0]
  return score(result)>11||distance(hand,0)<=1?[]:result
}

export function swapSuggestion(r:Round,seat:Seat){return suggestSwap(r.players[seat].hand)}

function bestDiscard(r:Round,seat:Seat):Tile{
  const p=r.players[seat],opp=other(seat)
  const seen=counts(visibleTiles(r,seat))
  const unsafe=new Set(revealed(r,opp)?publicWaits(r,opp).map(w=>w.face):[])
  const theirSets=r.players[opp].melds.filter(m=>m.kind!=='concealed')
  const suits=[0,0,0,0]
  for(const t of p.hand.concat(p.melds.flatMap(m=>m.tiles)))suits[suit(face(t))]++
  const major=Math.max(...suits.slice(0,3))
  const tried=new Set<number>()
  let best=-Infinity,out=p.hand.at(-1)!
  for(const t of p.hand){
    const f=face(t)
    if(tried.has(f))continue
    tried.add(f)
    const left=p.hand.filter(x=>x!==t)
    const steps=distance(left,p.melds.length)
    let score=-100*steps
    if(unsafe.has(f))score-=500
    if(major>=9&&suit(f)<3&&suits[suit(f)]!==major)score+=major>=11?111:29
    if(theirSets.length>=2&&suit(f)<3&&theirSets.every(g=>suit(face(g.tiles[0]))===suit(f)))score-=12
    if(seen[f]===4)score+=5
    if(score+85<best)continue
    if(steps===0){
      for(const w of publicWaits(r,seat,t))score+=w.unseen*(4+w.points*1.4)
    }else{
      for(const i of allFaces)if(seen[i]!==4&&distance([...left,i*4],p.melds.length)<steps)score+=4-seen[i]
    }
    if(score>best){best=score;out=t}
  }
  return out
}

export function decide(g:Match,seat:Seat):Move{
  const r=g.round,p=r.players[seat]
  if(r.phase==='swap')return {type:'swap',tiles:swapSuggestion(r,seat)}
  if(r.phase==='chase')return {type:distance(p.hand,p.melds.length)<2||g.past.length===3?'chase':'settle'}
  if(r.phase==='result')return {type:'next'}
  const c=choices(r)
  if(c.hu)return {type:'hu'}
  const op=other(seat)
  const kong=c.kongs.find(k=>k.kind!=='added'||!revealed(r,op)||!publicWaits(r,op).some(w=>w.face===k.face))
  if(kong)return {type:'kong',face:kong.face}
  if(r.phase==='discard')return {type:'discard',tile:bestDiscard(r,seat)}
  if(c.pong){
    const same=p.hand.filter(t=>face(t)===face(r.offered!)).slice(0,2)
    const after=distance(p.hand.filter(t=>!same.includes(t)),p.melds.length+1)
    const before=distance(p.hand,p.melds.length)
    if(after<before || (after===before&&before>0&&face(r.offered!)>=27))return {type:'pong'}
  }
  return {type:'pass'}
}
