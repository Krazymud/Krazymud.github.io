// @vitest-environment node
import { expect, it } from 'vitest'
import { mergeFrameLog, type FrameEvent } from '../../vault/frameLog'
import { animated, scenes } from './scenes'
import { action, award, LIMIT, listGames, locate, nextRound, parseRun, phaseOf, phaseTime, planFor, progress,
  score, targets, type Match, type Mode, type Plan, type Role, type Run } from './rules'

const uuid='3aae2970-4021-4b22-80ce-e4fa21e45364'
function run(plan:Plan,id:number,t=300):Run{
  const {x,y}=scenes[plan.scene].spots[id]
  return {taps:[[t,id,x,y]],end:4000}
}
const empty:Run={taps:[],end:LIMIT}
function lobby(mode:Mode) {
  const events:FrameEvent[]=[{game:uuid,id:'invite',data:mode,role:'girl',at:100,round:0,type:'invite'}]
  const m=():Match=>listGames(mergeFrameLog(events))[0]
  const post=(role:Role,type:FrameEvent['type'],index:number,value?:unknown)=>{
    const p=phaseOf(m(),index)
    events.push({...action(m(),p,type,value),role,id:'e-'+events.length,at:1000+events.length*100})
  }
  return {m,events,post}
}

it('provides 144 well separated targets within the picture on touch screens',()=>{
  expect(scenes.length).toBe(8)
  for(const scene of scenes){
    expect(scene.spots).toHaveLength(18)
    scene.spots.forEach((a,i)=>{
      expect(Math.min(a.x,a.y,720-a.x,480-a.y)).toBeGreaterThan(a.radius)
      for(const b of scene.spots.slice(i+1)){
        expect(Math.hypot(a.x-b.x,a.y-b.y)).toBeGreaterThanOrEqual(Math.max(a.radius+6,35)+Math.max(b.radius+6,35))
      }
    })
  }
})

it('uses the same three different scenes across devices and the same 2/3/2 split for each ordinary round',()=>{
  for(let i=0;i<32;i++){
    const stages=[0,1,2].map(r=>planFor(uuid+i,'blind',r))
    expect(new Set(stages.map(p=>p.scene)).size).toBe(3)
    for(const p of stages){
      expect([0,1,2].map(n=>p.common.filter(id=>Math.floor(id/6)===n).length)).toEqual([2,3,2])
      expect(targets(p,'girl')).toEqual(targets(p,'boy'))
      for(const [n,s] of scenes[p.scene].spots.entries()){
        expect(locate(p,'girl',s.x,s.y,17)).toBe(p.common.includes(n)?n:-1)
      }
    }
  }
})

it('chooses exactly two moving changes without also swapping those objects',()=>{
  for(const [index,scene] of scenes.entries()){
    const p=planFor(uuid,'motion',0,0,index)
    expect(new Set(p.common).size).toBe(7)
    expect(p.motion).toHaveLength(2)
    expect(p.motion.every(id=>p.common.includes(id)&&animated.has(scene.spots[id].type))).toBe(true)
  }
  expect(phaseTime(1500,1000)).toBe(1000)
  expect(phaseTime(3100,1000)).toBe(1100)
})

it('ties within 200ms, never awards an unfound target, rejects duplicate hits and impossible replays',()=>{
  const p=planFor(uuid,'blind',0), id=p.common[0]
  expect(award(p,{girl:run(p,id,0),boy:run(p,id,200)},id)).toEqual({girl:.5,boy:.5})
  expect(award(p,{girl:run(p,id,301),boy:run(p,id,100)},id)).toEqual({girl:0,boy:1})
  expect(award(p,{girl:empty,boy:empty},id)).toEqual({girl:0,boy:0})
  const tap=run(p,id,1500).taps[0]
  expect(parseRun({taps:[[0,-1,0,0],tap],end:1500},p,'girl')).toBeTruthy()
  for(const r of [{taps:[tap,tap],end:3000},{taps:[[1,-1,1,1],tap],end:1600},
    {taps:[[0,id,1,1]],end:5},{taps:[tap],end:50},{...empty,end:LIMIT+1},{...empty,freeze:1}]){
    expect(parseRun(r,p,'girl')).toBeNull()
  }
})

it('assigns six disjoint hiding choices each, scores stolen and defended bonus targets separately',()=>{
  const {m,post}=lobby('hide')
  const p=phaseOf(m(),0).plan
  expect(new Set([...p.common,...p.candidates.boy,...p.candidates.girl]).size).toBe(18)
  post('girl','hide',0,p.candidates.girl[0]);post('boy','hide',0,p.candidates.boy[3])
  const q=phaseOf(m(),0)
  expect(q.plan.bonus.girl).toBe(p.candidates.boy[3])
  expect(q.plan.bonus.boy).toBe(p.candidates.girl[0])
  post('boy','finish',0,run(q.plan,q.plan.bonus.boy!))
  post('girl','finish',0,empty)
  expect(score(phaseOf(m(),0))).toEqual({boy:4,girl:0})
})

it('seals the score until both finish and lets the ghost challenger play independently',()=>{
  const {m,post}=lobby('ghost')
  for(let i=0;i<3;i++){
    const p=phaseOf(m(),i).plan
    post('girl','finish',i,run(p,p.common[1]))
  }
  expect(progress(m()).total).toEqual({girl:0,boy:0})
  expect(nextRound(m(),'boy').round).toBe(0)
  for(let i=0;i<3;i++)post('boy','finish',i,empty)
  expect(progress(m())).toMatchObject({done:true,total:{girl:3,boy:0}})
})
it('prevents late results from resurrecting an interrupted round, including concurrent aborts',()=>{
  const {m,events,post}=lobby('blind')
  post('boy','ready',0);post('girl','ready',0)
  const old=phaseOf(m(),0)
  expect(old.at).toBe(7200)
  post('girl','abort',0)
  const abort=events.at(-1)!
  events.push({...abort,id:'duplicate',role:'boy'})
  events.push({...abort,id:'late',...action(m(),old,'finish',empty)})
  expect(phaseOf(m(),0)).toMatchObject({attempt:1,runs:{},ready:{},at:0})
  expect(phaseOf(m(),0).plan.common).not.toEqual(old.plan.common)
})
it('ties go to a sudden-death round with one target and a bounded number of retries',()=>{
  const {m,post}=lobby('blind')
  for(let i=0;i<6;i++){
    post('girl','finish',i,empty);post('boy','finish',i,empty)
    if(i===2)expect(nextRound(m(),'girl').plan.common).toHaveLength(1)
  }
  expect(progress(m()).done).toBe(true)
  expect(progress(m()).rounds).toHaveLength(6)
})
