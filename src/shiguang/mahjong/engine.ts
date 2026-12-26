import { face, GUARD_WIN, KONG_POINTS, nameOf, other, sortTiles, suit, tileName, valueOf, waits,
  type Bonus, type Face, type Meld, type Pair, type Seat, type Tile, type Value } from './rules'

export const HANDS=4
export const CHASE_TURNS=12 // six turns per seat; a kong replacement is part of the same turn.
export type Move =
  | {type:'swap'; tiles: Tile[]}
  | {type:'discard'; tile: Tile}
  | {type:'kong'; face: Face}
  | {type:'pong' | 'pass' | 'hu' | 'chase' | 'settle' | 'next' | 'decider'}
export type Phase = 'swap'|'discard'|'reply'|'rob'|'chase'|'result'|'done'
export interface Player {
  hand: Tile[]
  melds: Meld[]
  river: { tile: Tile; taken: boolean }[]
}
export interface Win extends Value {
  seat: Seat
  tile: Tile
  self: boolean
  source: '自摸'|'接炮'|'抢杠'|'起手'
}
export interface Round {
  dealer: Seat
  actor: Seat
  phase: Phase
  suddenDeath: boolean
  wall: Tile[]
  players: Pair<Player>
  swaps: Pair<Tile[] | null>
  ready: Pair<boolean>
  drawn: Tile|null
  offered: Tile|null
  afterKong: boolean
  wins: Win[]
  chaseTurns: number|null
  points: Pair<number>
  payments: {seat:Seat;points:number;label:string;winIndex?:number}[]
  finish: string
  prompt: string
}
export interface Step { seat: Seat; move: Move }
export interface RecordHand {
  priorUsed: Pair<boolean>
  deck: Tile[]
  steps: Step[]
  dealer: Seat
  points: Pair<number>
  wins: Win[]
  finish: string
  suddenDeath?: boolean
}
export interface Match {
  id: string
  revision: number
  round: Round
  deck: Tile[]
  steps: Step[]
  past: RecordHand[]
  used: Pair<boolean>
}

export function shuffled(): Tile[] {
  const tiles=Array.from({length:136},(_,i)=>i)
  const buf=new Uint32Array(160)
  let n=buf.length
  for(let i=tiles.length-1;i>0;i--){
    const bound=Math.floor(4294967296/(i+1))*(i+1)
    let x
    do{
      if(n===buf.length){crypto.getRandomValues(buf);n=0}
      x=buf[n++]
    }while(x>=bound)
    const j=x%(i+1)
    ;[tiles[i],tiles[j]]=[tiles[j],tiles[i]]
  }
  return tiles
}

export function newId():string {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,'0')).join('')
}

function deal(deck:Tile[],dealer:Seat,suddenDeath=false):Round{
  if(deck.length!==136 || new Set(deck).size!==136 || deck.some(t=>!Number.isInteger(t)||t<0||t>=136))throw Error('牌墙无效')
  const player=():Player=>({hand:[],melds:[],river:[]})
  const players:Pair<Player>=[player(),player()]
  for(let i=0;i<27;i++)players[i%2===0?dealer:other(dealer)].hand.push(deck[i])
  for(const p of players)sortTiles(p.hand)
  return {
    dealer,actor:dealer,phase:'swap',suddenDeath,wall:deck.slice(27),players,swaps:[null,null],ready:[false,false],
    drawn:null,offered:null,afterKong:false,wins:[],chaseTurns:null,points:[0,0],payments:[],
    finish:'',prompt:suddenDeath?'决胜局 · 不追胡，先胡者胜':'选择三张同类牌，或保留原手',
  }
}
export function createMatch(dealer:Seat=0, deck=shuffled(), id=newId(), suddenDeath=false):Match{
  return {id,revision:0,round:deal(deck,dealer,suddenDeath),deck,steps:[],past:[],used:[false,false]}
}

export function totals(match:Match):Pair<number>{
  const [a,b]=match.round.points
  return match.past.reduce<Pair<number>>((s,h)=>[s[0]+h.points[0],s[1]+h.points[1]],[a,b])
}
export function pointsLeader(points:Pair<number>):Seat|null{
  return points[0]===points[1]?null:points[0]>points[1]?0:1
}

// Kong payments stay on the ledger. A decider win overrides the points ranking.
export function matchWinner(game:Match):Seat|null{
  const r=game.round
  return r.suddenDeath && r.wins.length ? r.wins[0].seat : pointsLeader(totals(game))
}

export function canDecideTie(match:Match):boolean{
  if(match.round.phase!=='done'||match.round.suddenDeath||match.past.length!==HANDS-1)return false
  const [a,b]=totals(match)
  return a===b
}
export interface ChaseInsight {
  guard: Seat
  chaser: Seat
  roundGap: number
  matchGap: number
  tieNeed: number
  leadNeed: number
  cycle: number
  spent: number
  finalCycle: boolean
  summary: string
  shortHint: string
}
export function chaseInsight(match:Match):ChaseInsight|null{
  const r=match.round
  if(!r.wins.length||(r.phase!=='chase'&&r.chaseTurns===null))return null
  const guard=r.wins[0].seat, chaser=other(guard)
  const roundGap=r.points[guard]-r.points[chaser]
  const total=totals(match)
  const matchGap=total[guard]-total[chaser]
  const tieNeed=Math.max(0,matchGap)
  const leadNeed=Math.max(1,matchGap+1)
  const rawStep=r.chaseTurns===null?0:Math.max(0,r.chaseTurns-(r.phase==='reply'?1:0))
  const spent=r.chaseTurns===null?0:Math.min(5,Math.floor(rawStep/2))
  const cycle=r.chaseTurns===null?0:Math.min(6,spent+1)
  const finalCycle=r.chaseTurns!==null&&cycle===6
  let summary='', shortHint=''
  if(matchGap>16){
    summary=`总分落后 ${matchGap} 分 · 需大牌封顶(16分)配杠分追近`
    shortHint=`差${matchGap}分 · 冲满贯`
  }else if(matchGap>0){
    summary=matchGap===16
      ? '总分差 16 分 · 胡满贯(16分)追平，配杠分反超'
      : `总分差 ${matchGap} 分 · 胡 ${matchGap} 分追平，胡 ${matchGap+1} 分反超`
    shortHint=`${matchGap}分平 · ${matchGap+1<=16?`${matchGap+1}分超`:'满贯+杠超'}`
  }else if(matchGap===0){
    summary='总分已平 · 任意胡牌即可反超'
    shortHint='总分平 · 胡即反超'
  }else{
    summary=`总分领先 ${-matchGap} 分 · 注意守方再胡 +${GUARD_WIN} 分`
    shortHint=`领先${-matchGap}分 · 守方再胡+${GUARD_WIN}`
  }
  return {guard,chaser,roundGap,matchGap,tieNeed,leadNeed,cycle,spent,finalCycle,summary,shortHint}
}
export function record(match:Match):RecordHand{
  const {deck,steps,round:{points,dealer,wins,finish,suddenDeath}}=match
  const priorUsed:Pair<boolean>=[...match.used]
  if(match.round.chaseTurns!==null)priorUsed[other(wins[0].seat)]=false
  return suddenDeath?{deck,steps,points,dealer,wins,finish,priorUsed,suddenDeath}:{deck,steps,points,dealer,wins,finish,priorUsed}
}
export function exchangeOK(p:Player,tiles:Tile[]){
  return !tiles.length || (tiles.length===3 && new Set(tiles).size===3 &&
    tiles.every(t=>p.hand.includes(t) && suit(face(t))===suit(face(tiles[0]))))
}
export function isTurn(r:Round,who:Seat){
  if(r.phase==='swap')return r.swaps[who]===null
  if(r.phase==='result')return !r.ready[who]
  return r.phase!=='done' && r.actor===who
}
export function revealed(r:Round,s:Seat){
  return r.phase==='result'||r.phase==='done'||r.wins.some(w=>w.seat===s)
}
export function visibleTiles(r:Round,s:Seat):Tile[]{
  const out=r.wins.map(w=>w.tile)
  for(const i of [0,1] as const){
    const p=r.players[i]
    if(i===s||revealed(r,i))out.push(...p.hand)
    for(const m of p.melds)if(m.kind!=='concealed'||i===s||revealed(r,i))out.push(...m.tiles)
    for(const d of p.river)out.push(d.tile)
  }
  if(r.offered!==null)out.push(r.offered)
  return out
}
function opening(r:Round){return !r.players[0].river.length&&!r.players[1].river.length&&!r.wins.length}
function winValue(r:Round):Value|null{
  const p=r.players[r.actor]
  const self=r.phase==='discard'
  if(self&&r.drawn===null&&!opening(r))return null
  if(!self&&r.offered===null)return null
  const bonus:Bonus|undefined=r.phase==='rob'?'抢杠胡':r.afterKong?(self?'杠上花':'杠上炮')
    :!r.wall.length?(self?'海底捞月':'海底炮'):undefined
  const score=valueOf(self?p.hand:[...p.hand,r.offered!],p.melds,self,bonus)
  if(score && r.wins[0]?.seat===r.actor) return {...score,points:GUARD_WIN,calculation:{kind:'guard'}}
  return score
}

export interface Choices {
  hu: Value|null
  pong: boolean
  kongs: {face:Face;kind:Exclude<Meld['kind'],'pong'>}[]
}
export function choices(r:Round):Choices{
  const result:Choices={hu:null,pong:false,kongs:[]}
  if(r.phase!=='discard'&&r.phase!=='reply'&&r.phase!=='rob')return result
  const p=r.players[r.actor]
  result.hu=winValue(r)
  if(!r.wall.length||r.chaseTurns===CHASE_TURNS)return result
  if(r.phase==='reply'){
    const f=face(r.offered!)
    const matches=p.hand.filter(t=>face(t)===f)
    result.pong=matches.length>=2
    if(matches.length===3)result.kongs.push({face:f,kind:'open'})
  }
  if(r.phase==='discard'&&(r.drawn!==null||opening(r))){
    for(const f of new Set(p.hand.map(face))){
      if(p.hand.filter(t=>face(t)===f).length===4)result.kongs.push({face:f,kind:'concealed'})
      if(p.melds.some(m=>m.kind==='pong'&&face(m.tiles[0])===f))result.kongs.push({face:f,kind:'added'})
    }
  }
  return result
}

function payKong(r:Round,seat:Seat,label:keyof typeof KONG_POINTS){
  const points=KONG_POINTS[label]
  r.points[seat]+=points
  r.payments.push({seat,points,label})
}
function finish(game:Match,reason:string){
  const r=game.round
  r.phase=r.suddenDeath||game.past.length>=HANDS-1?'done':'result'
  r.finish=reason
  r.prompt=reason
  r.drawn=r.offered=null
  r.actor=other(r.dealer)
}

function draw(game:Match,tail=false) {
  const r=game.round
  r.offered=null
  if(r.chaseTurns===CHASE_TURNS||r.wall.length===0){
    const reason=r.chaseTurns===CHASE_TURNS?'六巡已尽':r.wins.length?'牌墙已尽':
      r.suddenDeath?(r.points[0]===r.points[1]?'决胜流局':'决胜定局'):'流局'
    finish(game,reason)
    return
  }
  const tile=tail?r.wall.pop()!:r.wall.shift()!
  const p=r.players[r.actor]
  sortTiles(p.hand).push(tile)
  r.phase='discard'
  r.drawn=tile
  r.afterKong=tail
}
function claim(r:Round){
  const discard=r.players[other(r.actor)].river.at(-1)!
  discard.taken=true
  r.offered=null
  return discard.tile
}
function take(p:Player,t:Tile) {
  const i=p.hand.indexOf(t)
  if(i<0)throw Error('手中没有这张牌')
  p.hand.splice(i,1)
  sortTiles(p.hand)
  return t
}

function addedKong(game:Match){
  const r=game.round, p=r.players[r.actor], t=r.offered!
  const m=p.melds.find(m=>m.kind==='pong'&&face(m.tiles[0])===face(t))!
  m.kind='added'
  m.tiles.push(take(p,t))
  payKong(r,r.actor,'补杠')
  r.prompt='补杠 · '+tileName(t)
  draw(game,true)
}
function kong(game:Match,k:Choices['kongs'][number]){
  const r=game.round, p=r.players[r.actor]
  const copies=p.hand.filter(t=>face(t)===k.face)
  if(k.kind==='added'){
    r.offered=copies[0];r.drawn=null;r.phase='rob';r.actor=other(r.actor)
    r.prompt='补杠 · '+nameOf(k.face)
    if(!winValue(r)){r.actor=other(r.actor);addedKong(game)}
    return
  }
  const concealed=k.kind==='concealed'
  const tiles=copies.map(t=>take(p,t))
  if(!concealed)tiles.push(claim(r))
  p.melds.push({kind:k.kind,tiles})
  payKong(r,r.actor,concealed?'暗杠':'明杠')
  r.prompt=concealed?'暗杠':'明杠 · '+nameOf(k.face)
  draw(game,true)
}

function win(game:Match,value:Value){
  const r=game.round,seat=r.actor,p=r.players[seat],self=r.phase==='discard',rob=r.phase==='rob'
  const firstDeal=opening(r)&&r.drawn===null
  // The winning tile is displayed separately. The winner remains on the same
  // 13-tile wait (including melds) and may switch waits once a chase starts.
  const tile=self?take(p,r.drawn??p.hand.at(-1)!):rob?take(r.players[other(seat)],r.offered!):claim(r)
  const source=firstDeal?'起手':self?'自摸':rob?'抢杠':'接炮'
  r.wins.push({...value,seat,tile,self,source})
  r.points[seat]+=value.points
  r.payments.push({seat,points:value.points,label:value.patterns.join(' · '),winIndex:r.wins.length-1})
  r.offered=r.drawn=null
  r.afterKong=false
  if(r.suddenDeath)return finish(game,firstDeal?'决胜起手胡':'决胜胡牌')
  if(r.wins.length===2)return finish(game,seat===r.wins[0].seat?'守方再胡':'追胡成功')
  if(game.used[other(seat)]||!r.wall.length||firstDeal)return finish(game,firstDeal?'起手胡':'首胡结算')
  r.actor=other(seat)
  r.phase='chase'
  r.prompt='首胡 · '+tileName(tile)
}

function swap(r:Round,s:Seat,tiles:Tile[]){
  if(!exchangeOK(r.players[s],tiles))throw Error('请选择同类的三张牌')
  r.swaps[s]=tiles.slice()
  if(r.swaps[other(s)]===null){r.actor=other(s);return}
  const exchanged=r.swaps.every(a=>a?.length===3)
  if(exchanged){
    const [a,b]=r.swaps as Pair<Tile[]>
    for(const i of [0,1] as const){
      const p=r.players[i]
      for(const t of r.swaps[i]!)take(p,t)
      p.hand=sortTiles(p.hand.concat(i===0?b:a))
    }
  }else r.swaps=[[],[]]
  r.actor=r.dealer;r.phase='discard'
  r.prompt=r.suddenDeath?(exchanged?'决胜换牌完成，先胡者胜':'决胜原手开局，先胡者胜'):
    exchanged?'换牌完成，庄家先打':'保留原手，庄家先打'
}

// Reject stale taps and illegal calls before changing any state. The active
// deck and actions also form a bounded replay for this four-hand match.
export function play(previous:Match, seat:Seat, move:Move, nextDeck?:Tile[]):Match{
  const tieVote=move.type==='decider'&&canDecideTie(previous)&&!previous.round.ready[seat]
  if(!tieVote&&!isTurn(previous.round,seat))throw Error('还没有轮到你')
  const g={...previous,revision:previous.revision+1,round:structuredClone(previous.round),used:[...previous.used] as Pair<boolean>}
  const r=g.round,p=r.players[seat],{type}=move
  if(tieVote){
    r.ready[seat]=true
    r.actor=other(seat)
    if(r.ready.every(Boolean)){
      g.past=[...g.past,record(previous)]
      g.deck=nextDeck??shuffled()
      g.round=deal(g.deck,other(r.dealer),true)
      g.steps=[]
    }
    return g
  }
  if(type==='next'&&r.phase==='result'){
    r.ready[seat]=true
    r.actor=other(seat)
    if(r.ready.every(Boolean)){
      g.past=[...g.past,record(previous)]
      g.deck=nextDeck??shuffled()
      g.round=deal(g.deck,other(r.dealer))
      g.steps=[]
    }
    return g
  }
  g.steps=[...previous.steps,{seat,move}]
  if(type==='swap'&&r.phase==='swap')swap(r,seat,move.tiles)
  else if(type==='chase'&&r.phase==='chase'&&!g.used[seat]){
    g.used[seat]=true;r.chaseTurns=0;r.prompt='开始追胡，追方先摸'
    draw(g)
  }else if(type==='settle'&&r.phase==='chase')finish(g,'收桌')
  else if(type==='discard'&&r.phase==='discard'){
    take(p,move.tile)
    p.river.push({tile:move.tile,taken:false})
    r.offered=move.tile;r.drawn=null;r.actor=other(seat);r.phase='reply'
    r.prompt='打出 · '+tileName(move.tile)
    if(r.chaseTurns!==null)r.chaseTurns++
    const c=choices(r)
    if(!c.hu&&!c.pong&&!c.kongs.length)draw(g)
  }else if(type==='pass'&&r.phase==='reply')draw(g)
  else if(type==='pass'&&r.phase==='rob'){
    r.actor=other(seat)
    addedKong(g)
  }else if(type==='pong'&&choices(r).pong){
    const t=claim(r)
    const tiles=p.hand.filter(x=>face(x)===face(t)).slice(0,2)
    p.melds.push({kind:'pong',tiles:[...tiles.map(x=>take(p,x)),t]})
    r.prompt='碰 · '+tileName(t);r.phase='discard';r.afterKong=false
  }else if(type==='kong'){
    const k=choices(r).kongs.find(k=>k.face===move.face)
    if(!k)throw Error('这张牌不能杠')
    kong(g,k)
  }else if(type==='hu'){
    const score=winValue(r)
    if(!score||!['discard','reply','rob'].includes(r.phase))throw Error('还不能胡牌')
    win(g,score)
  }else throw Error('操作与当前牌局不符')
  return g
}

export function publicWaits(r:Round,who:Seat,discard?:Tile){
  const p=r.players[who]
  return waits(p.hand.filter(t=>t!==discard),p.melds,visibleTiles(r,who))
}

export function replay(hand:RecordHand):Round[]{
  let g=createMatch(hand.dealer,hand.deck,'review',Boolean(hand.suddenDeath))
  g.used=hand.priorUsed
  const rows=[g.round]
  for(const step of hand.steps){
    g=play(g,step.seat,step.move)
    rows.push(g.round)
  }
  return rows
}
