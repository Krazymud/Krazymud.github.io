import type { PartnerRole } from '../../vault/types'
import { mergeWhaleLog, type WhaleEvent, type WhaleMove } from '../../vault/whaleLog'
import { blessings, buildings, events, facilities, guestBook, ports, relics, type Facility, type Guest } from './world'

type Room = { kind: Facility; level: 1 | 2 }
type Stock = { gold: number; wood: number; food: number; hp: number; bond: number; stars: number }
type DayLog = { day: number; role: PartnerRole; text: string; skipped?: boolean }
export type Sailing = { from: number; to: number; day: number; income: number; food: number; wood: number; hp: number;
  stars: number; guests: string[]; first: boolean; grade: number; duet: boolean; score: number }
export interface Inn extends Stock {
  day: number; port: number; name: string; rooms: (Room | null)[]; route: number
  booked: number[]; visited: number[]; hosted: number[]; crew: number; relics:number[]
  taken: string[]; helpers: PartnerRole[]; care: number[]
  log: DayLog[]; last?: Sailing; arrival?: string; voyages: number; medals: number; gifts: number; perks: number[]
  seasonPorts: number[]; seasonStars: number; seasonGuests: number; totalGuests: number
}

export function openInn(): Inn {
  return {
    day: 1, port: 0, name: '小满鲸', gold: 58, food: 6, wood: 5, hp: 76, bond: 0, stars: 0,
    rooms: [null, null, null, null, { kind:'cabin', level:1 }, null],
    route: -1, booked: [], visited: [0], hosted: [], crew: -1, relics:[], taken: [], helpers: [], care:[0,0],
    log: [], voyages: 0, medals: 0, gifts: 0, perks: [0,0,0], seasonPorts:[], seasonStars:0, seasonGuests:0, totalGuests:0,
  }
}

export const person = (role: PartnerRole) => role === 'girl' ? '她' : '他'
export const season = (s: Inn) => Math.floor((s.day-1)/7) + 1
export const night = (s: Inn) => (s.day-1)%7+1
export const maxHP = (s: Inn) => 100 + Math.min(5, Math.floor(s.bond/8))*5
export const roomLevel = (s: Inn, kind: Facility) => s.rooms.find(r => r?.kind === kind)?.level ?? 0
export const beds = (s: Inn) => s.rooms.reduce((n,r) => n + (r?.kind==='cabin' ? 1+r.level : 0),0)
export const roomsBuilt = (s: Inn) => s.rooms.filter(Boolean).length
export const mealCost = (s: Inn) => Math.max(0, s.booked.length - Number(s.crew===7))
export const temperament = (s: Inn) => s.bond < 5 ? '好奇' : s.care[0] > s.care[1] ? '贪吃' : '爱冒险'
export const eventIndex = (s: Inn) => s.day === 1 ? 0 : 1+(s.day-2+Math.floor(s.day/7)*3)%7
export const incident = (s: Inn) => events[eventIndex(s)]
export const guestName = (id: number) => guestBook[id].name
export const delta = (n: number) => n>0 ? '+'+n : String(n)
export const crewName = (s: Inn) => s.crew>=0 ? guestName(s.crew) : '未招募'
export const careCost = (s: Inn) => s.hp >= maxHP(s) ? '云鲸精力充沛' : s.food <= mealCost(s) ? '余粮已预留给旅客' : ''
export const slots = ['左上','中上','右上','左下','中下','右下']

// Stable offers for both keepers. Day + port provide the seed, never wall time.
function shuffled(values: number[], seed: number) {
  const list = values.slice()
  for(let i=list.length-1;i>0;i--) {
    seed = (Math.imul(seed,1664525)+1013904223)>>>0
    const j = seed%(i+1)
    ;[list[i],list[j]]=[list[j],list[i]]
  }
  return list
}

export function routes(s: Inn) {
  if (s.day===1) return [1,2,3]
  const safe = [0,1,2,3].filter(p => p!==s.port)
  const order = shuffled(safe, s.day*97+s.port*151)
  const rare = [4]
  if (roomLevel(s,'scope') || s.crew===4) rare.push(5)
  if (s.bond>=12 && s.visited.length>=4) rare.push(6)
  const candidates = shuffled(rare.filter(p=>p!==s.port), s.day*53+s.port)
  const unique = [...new Set([order[0], order[1], ...candidates, ...order])]
  return unique.slice(0,roomLevel(s,'scope') ? 4 : 3)
}

export function offers(s: Inn): Guest[] {
  if(s.day===1) return [0,1,2,5].map(i=>guestBook[i])
  const pool = shuffled(guestBook.map(g=>g.id).filter(i=>i!==s.crew),s.day*319+s.port*983)
  const possible = routes(s)
  const invited = pool.filter(i=>possible.includes(guestBook[i].port)).slice(0,2)
  return [...new Set([...s.booked,...invited,...pool])].slice(0,Math.min(6,Math.max(4,beds(s)+1))).map(i=>guestBook[i])
}
export function neighbors(slot: number) {
  return [slot-3,slot+3,slot%3!==0?slot-1:-1,slot%3!==2?slot+1:-1].filter(i=>i>=0&&i<6)
}
export function links(s: Inn, a: Facility, b: Facility) {
  return s.rooms.reduce((n,r,i)=>n+(r?.kind===a ? neighbors(i).filter(j=>s.rooms[j]?.kind===b).length : 0),0)
}
export function service(s: Inn, g: Guest, destination: number) {
  const atmosphere = g.temper==='quiet' && s.booked.some(i=>guestBook[i].temper==='loud') && !roomLevel(s,'stage')
  const wish = !!roomLevel(s,g.want)
  const arrives = destination===g.port
  const happy = wish && !atmosphere
  const tip = (wish ? 9 : 0) + (arrives ? 14 : 0) - (atmosphere?12:0) + (s.crew===1 ? 5:0) +
    (s.crew===9 && happy?8:0)+s.perks[2]*3+(s.relics.includes(6)?6:0)
  return { atmosphere, wish, arrives, happy, pay: g.fee+tip, stars: Number(happy)+Number(arrives) }
}

export function expeditionReady(s: Inn) {
  return [s.crew>=0, !!roomLevel(s,'garden'), !!roomLevel(s,'stage') && s.booked.some(i=>guestBook[i].temper==='loud'),
    links(s,'garden','spa')>0, s.hp>=60 && s.wood>=4, roomLevel(s,'scope')===2, s.medals>=3 && s.booked.length>=4][s.port]
}

export function rewards(score: number) {
  return {food:1+Math.floor(score/5),wood:1+Math.floor(score/8),gold:2*score}
}

export function seasonGoals(s: Inn) {
  const rank=Math.min(4,season(s)-1)
  return [
    {label:'不同岛屿',n:s.seasonPorts.length,goal:Math.min(6,4+rank)},
    {label:'接待旅客',n:s.seasonGuests,goal:9+rank*3},
    {label:'本季星光',n:s.seasonStars,goal:17+rank*4},
  ]
}
export function voyage(s: Inn, to: number) {
  const port = ports[to]
  const duet=s.helpers.length===2
  const passengers=s.booked.map(id=>service(s,guestBook[id],to))
  const roomRent=s.rooms.filter(r=>r?.kind==='cabin'&&r.level===2).length*5
  const meal = mealCost(s)
  const diner=roomLevel(s,'kitchen'), garden=roomLevel(s,'garden'), spa=roomLevel(s,'spa')
  const show=roomLevel(s,'stage') && s.booked.length && (s.booked.length>=3 || s.crew===3)
    ? 15*roomLevel(s,'stage')+(s.relics.includes(2)?20:0) : 0
  const income = port.gold+passengers.reduce((v,p)=>v+p.pay,0) + (duet?10:0) +
    (s.booked.length ? roomRent+links(s,'kitchen','cabin')*6+show:0) + (s.crew===6 && to===4?35:0)
  const stars = 1+passengers.reduce((v,p)=>v+p.stars,0)+(s.crew===11&&s.booked.length===beds(s)?2:0)+Number(duet)+(s.relics.includes(5)?2:0)
  const food = port.food-meal+garden*2+(diner===2 ? Math.min(2,meal):0)+(s.crew===0||s.crew===8&&garden?2:0)+s.perks[1]+(garden&&s.relics.includes(1)?2:0)
  const wood = port.wood + (roomLevel(s,'scope')===2?2:0) + (s.crew===5?2:0) + Number(s.relics.includes(0))
  const cost = Math.max(5,port.fuel+Math.max(0,roomsBuilt(s)-2)*2 + s.booked.length - (s.crew===2?5:0)
    - s.perks[0]*2 - (temperament(s)==='爱冒险' && to>=4?5:0) - (to>=4&&s.relics.includes(4)?6:0))
  const restore = 4 + (spa?9:0) + (spa===2?6:0) + links(s,'spa','garden')*6 + links(s,'spa','cabin')*3+(s.relics.includes(3)?5:0)
  const reason = !routes(s).includes(to) ? '航线已变化' : s.hp < cost ? '体力不足，先喂食或休整' :
    s.food < meal ? '食材不足，先补给或减少旅客' : ''
  return {income,stars,food,wood,duet,cost,restore,reason,meal,passengers,show}
}

export function expense(kind: Facility, upgrade=false) {
  const factor=upgrade?1.65:1
  return { gold:Math.ceil(buildings[kind].cost*factor), wood:Math.ceil(buildings[kind].wood*factor) }
}
export function buildIssue(s: Inn, slot: number, kind: Facility, upgrade=false) {
  const here=s.rooms[slot]
  if(upgrade && (here?.kind!==kind || here.level===2)) return '无法继续升级'
  if(!upgrade && here) return '此处已有建筑'
  if(kind==='cabin' && beds(s)+(upgrade?1:2)>6) return '床位上限为 6 张'
  if(!upgrade && kind!=='cabin' && roomLevel(s,kind)) return '已建造，可选择升级'
  const price=expense(kind,upgrade)
  if(s.gold<price.gold || s.wood<price.wood) return '金币或漂木不足'
  return ''
}

function stock(s: Inn, patch: Partial<Stock>) {
  for (const key of ['gold','wood','food','stars','bond','hp'] as const) s[key]+=patch[key]??0
  s.hp=Math.min(maxHP(s),s.hp)
  s.seasonStars+=patch.stars??0
}

export function choiceEffects(s: Inn,index:number): Partial<Stock> {
  const choice = incident(s).choices[index]
  const effects: Partial<Stock> = {}
  for (const k of ['gold','food','wood','stars','bond','hp'] as const) if (k in choice) effects[k]=(choice as Partial<Stock>)[k]
  if (eventIndex(s)===2 && index===1 && roomLevel(s,'spa')) effects.hp=0
  return effects
}
export function canChoose(s: Inn, index: number) {
  const x=choiceEffects(s,index)
  return s.food+(x.food??0)>=mealCost(s) && s.gold+(x.gold??0)>=0 && s.wood+(x.wood??0)>=0 && s.hp+(x.hp??0)>=0
}

function arrive(s: Inn, to: number) {
  const v=voyage(s,to)
  if (v.reason) return ''
  const hp=s.hp, first=!s.visited.includes(to)
  const earned = v.stars + (first?2:0)
  stock(s, { gold:v.income, wood:v.wood, food:v.food, hp:v.restore-v.cost, stars:earned, bond:v.duet?2:1 })
  if (first) s.visited.push(to)
  if (!s.seasonPorts.includes(to)) s.seasonPorts.push(to)
  for(const i of s.booked) s.hosted[i]=(s.hosted[i]??0)+1
  s.totalGuests+=s.booked.length
  s.seasonGuests+=s.booked.length
  const score=seasonGoals(s).filter(g=>g.n>=g.goal).length
  const grade=night(s)===7 ? score : -1
  s.last={ day:s.day,from:s.port,to,income:v.income,food:v.food,wood:v.wood,hp:s.hp-hp,
    stars:earned, guests:s.booked.map(guestName), first, grade, duet:v.duet,score }
  if(grade>=0){
    s.medals+=grade
    s.voyages++
    if(grade>=2) s.gifts++
    s.seasonGuests=0
    s.seasonPorts=[]
    s.seasonStars=0
  }
  s.day++
  s.port=to
  s.booked=[]
  s.route=-1
  s.taken=[]
  s.helpers=[]
  return '抵达'+ports[to].name+'，收入 '+v.income+' 金币'
}

function apply(s: Inn, e: WhaleEvent): string {
  const {kind,target,value,role}=e
  const id=Number(target)
  const index=Number.isInteger(id)&&String(id)===target
  const take=(key:string)=>s.taken.push(key)
  const room=s.rooms[id]
  switch (kind) {
    case 'book': {
      if (!index || !offers(s).some(g=>g.id===id) || s.booked.includes(id) || s.booked.length>=beds(s) ||
          s.food<Math.max(0,s.booked.length+1-Number(s.crew===7))) break
      s.booked.push(id)
      return '迎接了'+guestName(id)
    }
    case 'cancel':
      if (!s.booked.includes(id)) break
      s.booked=s.booked.filter(i=>i!==id)
      return '送别了'+guestName(id)
    case 'build':
    case 'upgrade': {
      const type=value as Facility, upgrade=kind==='upgrade'
      if (!index || id<0 || id>=6 || !facilities.includes(type) || buildIssue(s,id,type,upgrade)) break
      const cost=expense(type,upgrade)
      stock(s,{gold:-cost.gold,wood:-cost.wood})
      s.rooms[id]={kind:type, level:upgrade?2:1}
      return (upgrade?'升级':'建成')+buildings[type].name
    }
    case 'move': {
      const next=Number(value)
      if (!room || !Number.isInteger(next) || next<0 || next>5 || next===id) break
      s.rooms[id]=s.rooms[next]
      s.rooms[next]=room
      return '调整了'+buildings[room.kind].name+'的位置'
    }
    case 'remove': {
      if (!room || room.kind!==value || (room.kind==='cabin' && beds(s)-1-room.level<Math.max(2,s.booked.length))) break
      const {gold,wood}=expense(room.kind,room.level===2)
      stock(s,{gold:Math.floor(gold*.6),wood:Math.floor(wood*.6)})
      s.rooms[id]=null
      if (!routes(s).includes(s.route)) s.route=-1
      return '拆除了'+buildings[room.kind].name
    }
    case 'choice': {
      const option=Number(value)
      if(id!==eventIndex(s)||![0,1].includes(option)||s.taken.includes(kind)||!canChoose(s,option)) break
      stock(s,choiceEffects(s,option))
      take(kind)
      return incident(s).choices[option].name
    }
    case 'care':
      if (s.taken.includes('care/'+role)) break
      if (target==='food' && !careCost(s)) {
        stock(s,{food:-1,hp:24+(s.crew===10?12:0)+(temperament(s)==='贪吃'?5:0),bond:2})
        s.care[0]++
      } else if (target==='song') {
        stock(s,{hp:11,bond:3})
        s.care[1]++
      } else break
      take('care/'+role)
      return target==='food'?'喂了云鲸一枚蜜橘':'为云鲸哼了一首歌'
    case 'collect':
      if(!index || id<0||id>18 || s.taken.includes('collect/'+role)) break
      stock(s,rewards(id))
      take('collect/'+role)
      return '兜风采集了 '+id+' 枚星屑'
    case 'rest':
      if(s.hp>=45 || s.taken.includes(kind)) break
      stock(s,{hp:55,gold:-Math.min(8,s.gold)})
      take(kind)
      return '让云鲸靠港休整'
    case 'buy':
      if (target!=='food' && target!=='wood' || s.gold<12 || s.taken.filter(t=>t===kind).length>=3) break
      stock(s,{gold:-12,[target]:target==='food'?3:2})
      take(kind)
      return '采购了'+(target==='food'?'食材':'漂木')
    case 'hire':
      if(!index || !guestBook[id] || (s.hosted[id]??0)<2 || s.booked.includes(id) || s.crew===id || s.gold<25 ||
         (s.crew===7 && s.food<s.booked.length)) break
      stock(s,{gold:-25})
      s.crew=id
      if(!routes(s).includes(s.route)) s.route=-1
      return '聘请了'+guestName(id)+'当领班'
    case 'perk':
      if(!index || !blessings[id] || !s.gifts || s.perks[id]>=3) break
      s.perks[id]++
      s.gifts--
      return '获得'+blessings[id].name
    case 'explore':
      if(id!==s.port || s.relics.includes(id) || s.gold<relics[id].cost || !expeditionReady(s)) break
      stock(s,{gold:-relics[id].cost,stars:4,bond:2})
      s.relics.push(id)
      return '获得群岛珍宝「'+relics[id].name+'」'
    case 'name':
      if(!target.trim() || target.trim()===s.name || Array.from(target).length>8) break
      s.name=target.trim()
      return '为云鲸取名「'+s.name+'」'
    case 'pin':
      if(!index || !routes(s).includes(id) || id===s.route) break
      s.route=id
      return '提议去'+ports[id].name
    case 'sail':
      if(index && ports[id] && value===String(s.port)) return arrive(s,id)
  }
  return ''
}

// Replay the same causally ordered operations on both devices. Each action is
// validated against the current balance; concurrent departures only settle once.
export function play(log: WhaleEvent[]): Inn {
  const s=openInn()
  for (const event of mergeWhaleLog(log)) {
    const { role, day, kind }=event
    if(day!==s.day && kind==='sail' && day<s.day && s.last?.to===Number(event.target)) continue
    const message=day===s.day && event.arrival===s.arrival ? apply(s,event) : ''
    if(message && kind==='sail') s.arrival=day+'/'+s.port
    if(message && kind!=='sail' && !s.helpers.includes(role)) s.helpers.push(role)
    s.log.unshift({day,role,text:message || '计划已变化，这次操作未生效', skipped:!message})
    if(s.log.length>30) s.log.pop()
  }
  return s
}

export type Command = (kind: WhaleMove['kind'], target: number|string, value?: number|string) => void
