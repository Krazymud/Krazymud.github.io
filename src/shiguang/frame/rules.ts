import type { FrameEvent, FrameMove } from '../../vault/frameLog'
import type { PartnerRole } from '../../vault/types'
import { animated, scenes } from './scenes'

export const modes = {
  blind: { title:'盲抢竞速', line:'同画竞速，先找齐七处获胜', detail:'同一对画面，谁先找齐七处谁赢。本轮结束后揭晓对方的标记。' },
  motion: { title:'动态找茬', line:'五静两动，先找齐七处获胜', detail:'五处图案、两处动作不同，先找齐七处获胜。可定格一次，持续 2 秒，倒计时继续。' },
  hide: { title:'你藏我找', line:'各藏一处，拖慢对手', detail:'各给对方藏一处，加上六处公共目标，先找齐七处获胜。' },
  ghost: { title:'幽灵挑战', line:'错峰三轮，逐轮比谁先找齐', detail:'各自完成三轮，每轮先找齐七处获胜。双方交卷后揭晓成绩和轨迹。' },
} as const
export const legacyModes = {
  blind: { title: '盲抢竞速', line: '看同一对画面，逐处比快', detail: '每处先找到拿 1 分，相差不超过 0.2 秒各得半分。对手的标记赛后才会出现。' },
  motion: { title: '动态找茬', line: '七处破绽，有两处在动', detail: '五处图案变化、两处动作变化。画面每 6 秒循环。可定格一次，持续 2 秒，比赛照常计时。' },
  hide: { title: '你藏我找', line: '各埋一处双倍分的藏招', detail: '先从六个候选位置中选一处给对手。六处公共目标比快，额外的藏招找到得 2 分，漏掉则对方得 2 分。' },
  ghost: { title: '幽灵挑战', line: '先留下成绩，等对方来追', detail: '双方各自完成三轮，可以错开时间。挑战之前看不到答案和成绩，双方完成后再看轨迹回放。' },
} as const
export type Mode = keyof typeof modes
export type Role = PartnerRole
export type Scoring = 'points' | 'race'
export const roles: Role[] = ['girl','boy']
export const other = (role: Role): Role => role === 'girl' ? 'boy' : 'girl'
export const names = { girl: '她', boy: '他' }
export const LEGACY_LIMIT = 45_000
export const LIMIT = 60_000
export const PENALTY = 1500
export const FREEZE = 2000
export const COUNTDOWN = 3_000
export const REPLAY = 8_000
export const TIE_WINDOW = 200
export const ROUND_COUNT = 3
export const MAX_ROUNDS = 6
export function scoringOf(id:string):Scoring {
  return id[14]==='8'||id[14]==='9'?'race':'points'
}
export function limitFor(id:string):number {
  return scoringOf(id)==='points'?LEGACY_LIMIT:LIMIT
}
function sceneFor(id:string,round:number){
  if(id[14]!=='9'){
    const size=id[14]==='8'?26:8
    return shuffle(Array.from({length:size},(_,i)=>i),id)[round%size]
  }
  const deck=shuffle(scenes.map((_,i)=>i),id)
  const groups=shuffle([deck.filter(i=>i<26),deck.filter(i=>i>=26&&i<32),deck.filter(i=>i>=32)],id+'media')
  const group=groups[round%3]
  return group[Math.floor(round/3)%group.length]
}
export type Plan = {
  scene: number
  common: number[]
  motion: number[]
  candidates: Record<Role,number[]>
  bonus: Partial<Record<Role,number>>
  tie: boolean
}
export type Tap = [time:number, target:number, x:number, y:number]
export type Run = { taps:Tap[]; end:number; freeze?:number }
export type Match = {id:string; mode:Mode; host:Role; at:number; events:FrameEvent[]}
export type Score = Record<Role, number>
export type Phase = { round:number; attempt:number; plan:Plan; runs:Partial<Record<Role,Run>>;
  ready:Partial<Record<Role,number>>; started:Partial<Record<Role,number>>; scoring?:Scoring }

function shuffle<T>(list: T[], key: string) {
  const out=list.slice()
  let state=37
  for(const ch of key) state=(Math.imul(state,31)+ch.charCodeAt(0))>>>0
  for(let i=out.length-1;i>0;i--) {
    state=(Math.imul(state,1664525)+1013904223)>>>0
    const j=Math.floor(state/4294967296*(i+1))
    ;[out[i],out[j]]=[out[j],out[i]]
  }
  return out
}

export function planFor(id:string,mode:Mode,round:number,attempt=0,sceneOverride?:number):Plan {
  const tie=round>=ROUND_COUNT
  const seed=id+'/'+round+'/'+attempt
  const scene=sceneOverride??sceneFor(id,round)
  const indices=scenes[scene].spots.map((_,i)=>i)
  const detail=scenes[scene].spots
  const motion=mode==='motion'&&!tie ? shuffle(indices.filter(i=>animated.has(detail[i].type)),seed+'move').slice(0,2) : []
  const levels=[0,1,2].map(n=>shuffle(indices.filter(i=>Math.floor(i*3/detail.length)===n&&!motion.includes(i)),seed+'level'+n))
  const common=tie?[levels[1][0]]:levels.flatMap((spots,n)=>spots.slice(0,
    mode==='motion'?[2,2,1][n]:mode==='hide'?2:[2,3,2][n]))
  common.push(...motion)
  // Shorter decks can exhaust a band when both animated targets land there.
  const count=tie?1:mode==='hide'?6:7
  common.push(...levels.flat().filter(i=>!common.includes(i)).slice(0,count-common.length))
  const spare=shuffle(indices.filter(i=>!common.includes(i)),seed+'hide')
  const half=Math.min(6,Math.floor(spare.length/2))
  return {scene,common:common.sort((a,b)=>a-b),motion,candidates:{girl:spare.slice(0,half),boy:spare.slice(half,half*2)},bonus:{},tie}
}

export function targets(plan:Plan, role:Role){
  const bonus=plan.bonus[role]
  return bonus===undefined?plan.common:[...plan.common,bonus]
}

export function locate(plan:Plan,role:Role,x:number,y:number,slop:number) {
  const details=scenes[plan.scene].spots
  const distance=(i:number)=>Math.hypot(x-details[i].x,y-details[i].y)
  const [nearest]=details.map((_,i)=>i).sort((a,b)=>distance(a)-distance(b))
  return targets(plan,role).includes(nearest) && distance(nearest)<=Math.max(details[nearest].radius+6,Math.min(35,slop)) ? nearest : -1
}

export function firstHit(run:Run|undefined,id:number){
  return run?.taps.find(t=>t[1]===id)?.[0]
}

export function award(plan:Plan,runs:Record<Role,Run>,id:number):Score {
  const a=firstHit(runs.girl,id),b=firstHit(runs.boy,id)
  if(plan.bonus.girl===id) return a!=null?{girl:2,boy:0}:{girl:0,boy:2}
  if(plan.bonus.boy===id) return b!=null?{girl:0,boy:2}:{girl:2,boy:0}
  if(a==null&&b==null)return {girl:0,boy:0}
  if(a!=null&&b!=null&&Math.abs(a-b)<=TIE_WINDOW)return {girl:.5,boy:.5}
  return (a??Infinity)<(b??Infinity)?{girl:1,boy:0}:{girl:0,boy:1}
}
export function both(p:Phase):p is Phase&{runs:Record<Role,Run>}{return !!p.runs.girl && !!p.runs.boy}
export function allSpots(plan:Plan){return [...plan.common,...Object.values(plan.bonus)]}
export function completionStats(run:Run|undefined,total:number){
  const hits=run?.taps.filter(t=>t[1]>=0)??[]
  const last=hits.at(-1)?.[0]
  const complete=hits.length===total
  return {found:hits.length,total,complete,last,end:complete?last:run?.end}
}
export function roundSummary(p:Phase){
  const stats=(role:Role)=>completionStats(p.runs[role],targets(p.plan,role).length)
  const girl=stats('girl'),boy=stats('boy')
  const delta=(boy.last??0)-(girl.last??0)
  const count=girl.found-boy.found
  const lead=Number(girl.complete)-Number(boy.complete)||count||(Math.abs(delta)>TIE_WINDOW?delta:0)
  const winner:Role|null=!both(p)||!lead?null:lead>0?'girl':'boy'
  return {girl,boy,winner,gap:count?undefined:Math.abs(delta)}
}
export function score(p:Phase):Score {
  if(p.scoring==='points'){
    const sum={girl:0,boy:0}
    if(both(p)) for(const id of allSpots(p.plan)) {
      const points=award(p.plan,p.runs,id)
      sum.girl+=points.girl
      sum.boy+=points.boy
    }
    return sum
  }
  const {winner}=roundSummary(p)
  return {girl:Number(winner==='girl'),boy:Number(winner==='boy')}
}

// Normalize received replays before scoring. Duplicate hits and taps during a penalty never count.
export function parseRun(raw:unknown, plan:Plan, role:Role, limit=LIMIT): Run|null {
  if(!raw||typeof raw!=='object')return null
  const {taps,end,freeze}=raw as Run
  const maxTaps=Math.max(40,Math.ceil(limit/PENALTY)+7)
  if(!Number.isInteger(end)||end<0||end>limit||!Array.isArray(taps)||taps.length>maxTaps)return null
  let next=0
  const seen=new Set<number>()
  for(const tap of taps) {
    if(!Array.isArray(tap)||tap.length!==4||!tap.every(Number.isInteger))return null
    const [time,id,x,y]=tap
    if(time<next||time>end||x<0||x>720||y<0||y>480)return null
    if(id!==-1 && (seen.has(id)||locate(plan,role,x,y,35)!==id))return null
    if(id>=0)seen.add(id)
    next=time+(id<0?PENALTY:0)
  }
  if(freeze!==undefined && (!Number.isInteger(freeze)||freeze<0||freeze>end||!plan.motion.length))return null
  return {taps,end,freeze}
}
export function listGames(events:FrameEvent[]):Match[] {
  const invites=events.filter(e=>e.type==='invite' && Object.hasOwn(modes,e.data))
  return invites.map(invite=>({ id:invite.game,mode:invite.data as Mode,host:invite.role,at:invite.at,
    events:events.filter(e=>e.game===invite.game) })).reverse()
}
export function action(match:Match, p:Pick<Phase,'round'|'attempt'>, type:FrameMove['type'],value?:unknown):FrameMove {
  return {game:match.id,type,round:p.round,data:JSON.stringify({n:p.attempt,value})}
}

export function phaseOf(match:Match, round:number):Phase {
  const events=match.events.filter(e=>e.round===round&&e.type!=='invite').flatMap(e=>{
    try {
      const v=JSON.parse(e.data)
      if(Number.isInteger(v.n)&&v.n>=0&&v.n<10000)return [{...e,n:v.n as number,value:v.value as unknown}]
    } catch { /* ignore incompatible data */ }
    return []
  })
  const attempt=events.reduce((n,e)=>e.type==='abort'?Math.max(n,e.n+1):n,0)
  const plan=planFor(match.id,match.mode,round,attempt)
  const current=events.filter(e=>e.n===attempt)
  const phase:Phase={round,attempt,plan,runs:{},ready:{},started:{},scoring:scoringOf(match.id)}
  for(const e of current){
    if(e.type==='hide'&&match.mode==='hide'&&!plan.tie&&typeof e.value==='number'&&plan.candidates[e.role].includes(e.value)){
      plan.bonus[other(e.role)]??=e.value
      phase.ready[e.role]??=e.at
    }
    if(e.type==='ready'&&(match.mode!=='hide'||plan.tie)) phase.ready[e.role]??=e.at
    if(e.type==='start')phase.started[e.role]??=e.at
  }
  for(const e of current){
    if(e.type!=='finish'||phase.runs[e.role])continue
    const run=parseRun(e.value,plan,e.role)
    if(run)phase.runs[e.role]=run
  }
  return phase
}

export function progress(match:Match) {
  const rounds:Phase[]=[]
  const total:Score={girl:0,boy:0}
  let done=false
  for(let i=0;i<MAX_ROUNDS;i++){
    const p=phaseOf(match,i)
    rounds.push(p)
    if(both(p)){
      const points=score(p)
      total.girl+=points.girl
      total.boy+=points.boy
    }else if(match.mode!=='ghost'||i>=ROUND_COUNT)break
    if(i>=ROUND_COUNT-1){
      if(!rounds.every(both))break
      if(total.girl!==total.boy||i===MAX_ROUNDS-1){done=true;break}
    }
  }
  const closed=match.events.some(e=>e.type==='leave')
  return {rounds,total,done,closed}
}
export function nextRound(match:Match,role:Role){
  const status=progress(match)
  return status.rounds.find(p=>!p.runs[role])??status.rounds.at(-1)!
}

export function phaseTime(t:number,freeze?:number) {
  return freeze===undefined||t<freeze?t:t-Math.min(t-freeze,FREEZE)
}
