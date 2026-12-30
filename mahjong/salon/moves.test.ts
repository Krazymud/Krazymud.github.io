import { expect,it } from 'vitest'
import { actionScore,contactFraction,revealMs as scoreRevealMs } from '../actionScore'
import { nextCue } from '../events'
import { deal } from '../game'
import { practice } from '../protocol'
import { readLayout,seatAxis,stackTile,tableFrame } from './layout'
import { planMove,poseAt,revealMs,withSelection } from './moves'
import { rest,slotYaw,type Pose } from './space'

function view(){
  return tableFrame({width:1280,height:680},0,475)
}
function item(key:string,face:number,seat=0,place:Pose['place']='hand'):Pose {
  const v=view()
  return {...stackTile(v,seat,4,0),key,face,seat,place,back:face<0}
}
function placed(v:ReturnType<typeof view>,key:string,face:number,seat:number,place:Pose['place'],lateral=0,radial?:number):Pose{
  const r=radial??(place==='river'?4.8*v.unit:seat%2?v.rimX:v.rimY)
  const pt=seatAxis(v,seat,lateral*v.unit,r)
  const pitch=place==='hand'?-1.04:0
  return {
    key,face,seat,place,size:v.unit,...pt,z:v.unit*rest(pitch),
    yaw:slotYaw(seat),pitch,roll:0,back:face<0,emphasis:0,
  }
}

it('从 moves.ts 重新导出 revealMs 以兼容旧调用方',()=>{
  expect(revealMs).toBe(scoreRevealMs)
  expect(revealMs).toBe(1160)
})

it('一次轮询合并打出和碰牌时，取刚打出的那张，不从上一张弃牌起飞',()=>{
  const before=practice(deal('classic')),after=structuredClone(before)
  const left=view(),right=view()
  const old=item('river-0-0',9,0,'river')
  left.pieces.push(old,item('hand-0-1',9),item('hand-0-2',9),item('hand-1-0',-1,1),item('hand-1-1',-1,1))
  right.pieces.push(old,item('hand-0-1',9),...[0,1,2].map(i=>item('set-1-0-'+i,9,1,'set')))
  after.table!.history.push({kind:'打',tile:9,seat:0},{kind:'碰',tile:9,seat:1})
  const action=planMove(left,right,before,after,15,{id:before.table!.handId,turn:0,key:'hand-0-1'})!
  const paths=action.paths
  expect(paths.get('set-1-0-2')?.from.key).toBe('hand-0-1')
  expect([...paths.values()].filter(p=>p.kind==='expose')).toHaveLength(3)
  expect([...paths.values()].every(p=>p.from.key!==old.key)).toBe(true)
  expect(action.score?.kind).toBe('碰')
  expect(action.impact).toBe(action.score!.impact)
})

it('第一组补杠时保留后续碰牌的标识，第四张叠在中间，补张取自牌尾且对齐 actionScore',()=>{
  const table=document.createElement('main')
  Object.defineProperties(table,{clientWidth:{value:1240},clientHeight:{value:680}})
  const set=(n:number,i:number,face:number)=>'<div title="'+(n===4?'补杠':'碰')+'" class="set" data-meld="'+i+'">'+
    ('<span class="piece" data-face="'+face+'"></span>').repeat(n)+'</div>'
  const read=(count:number)=>{
    table.innerHTML='<div class="stage"></div><div class="side-1"><div class="rack">'+set(count,0,18)+set(3,1,28)+'</div></div><div class="hand"></div>'
    const hand=table.querySelector<HTMLElement>('.hand')!
    hand.getBoundingClientRect=()=>new DOMRect(0,575,1024,86)
    Object.defineProperty(hand,'offsetHeight',{value:86})
    return readLayout(table)
  }
  const left=read(3),right=read(4)
  const extra=right.pieces[3],middle=right.pieces[1]
  expect(extra.size).toBeGreaterThan(0)
  expect(extra.key).not.toBe(left.pieces[3].key)
  expect(right.pieces[4].key).toBe(left.pieces[3].key)
  expect(extra.x).toBe(middle.x)
  expect(extra.y).toBe(middle.y)
  expect(extra.z-middle.z).toBeCloseTo(extra.size*.682)
  const before=practice(deal('red')),after=structuredClone(before)
  left.pieces.push({...stackTile(left,2,6,1),top:true},{...stackTile(left,3,16,1),tail:true},item('hand-1-0',-1,1))
  right.pieces.push({...item('hand-1-0',-1,1),drawn:true})
  after.table!.active=1
  after.table!.remaining--
  after.table!.history.push({kind:'补杠',tile:18,seat:1})
  const expected=actionScore(nextCue(before.table!,after.table!)!,true,true)
  const action=planMove(left,right,before,after,0)!
  const paths=action.paths
  const expose=paths.get(extra.key)!
  const draw=paths.get('hand-1-0')!
  expect(expose.kind).toBe('expose')
  expect(expose.duration).toBe(expected.flight)
  expect(expose.delay+expose.duration*contactFraction).toBeCloseTo(expected.impact,6)
  expect(draw.from.tail).toBe(true)
  expect(draw.delay).toBeCloseTo(expected.drawAt,6)
  expect(action.score).toEqual(expected)
  expect(action.impact).toBe(expected.impact)
  expect(action.length).toBeGreaterThanOrEqual(expected.duration)
  expect([...paths.values()].filter(p=>p.kind==='expose')).toHaveLength(1)
})

it('打/碰/明杠/暗杠的最后一张均在 score.impact 首次接触桌面，且按 stagger/drawAt/duration 编排',()=>{
  // 1. 打 + 正摸
  {
    const before=practice(deal('classic')),after=structuredClone(before)
    const left=view(),right=view()
    left.pieces.push(
      placed(left,'hand-0-0',5,0,'hand',0),
      {...stackTile(left,2,4,1),top:true},
      {...stackTile(left,3,15,1),tail:true},
    )
    right.pieces.push(
      placed(right,'river-0-0',5,0,'river',0),
      {...placed(right,'hand-1-0',-1,1,'hand',1),drawn:true},
    )
    after.table!.history.push({kind:'打',tile:5,seat:0})
    after.table!.active=1
    after.table!.drawn=true
    after.table!.remaining--
    const cue=nextCue(before.table!,after.table!)!
    const score=actionScore(cue,true,true)
    const action=planMove(left,right,before,after,100)!
    const cast=action.paths.get('river-0-0')!
    const draw=action.paths.get('hand-1-0')!
    expect(action.score).toEqual(score)
    expect(action.impact).toBe(score.impact)
    expect(cast.duration).toBe(score.flight)
    expect(cast.delay+cast.duration*contactFraction).toBeCloseTo(score.impact,6)
    expect(poseAt(cast,score.impact).z).toBeCloseTo(cast.to.z,6)
    expect(poseAt(cast,score.impact-18).z).toBeGreaterThan(cast.to.z+1)
    expect(draw.from.top).toBe(true)
    expect(draw.from.tail).toBeFalsy()
    expect(draw.delay).toBeCloseTo(score.drawAt,6)
  }

  // 2. 碰（无补摸，length 等于 score.duration，不平白加长）
  {
    const before=practice(deal('classic')),after=structuredClone(before)
    before.table!.history.push({kind:'打',tile:12,seat:0})
    after.table!.history.push({kind:'打',tile:12,seat:0},{kind:'碰',tile:12,seat:1})
    after.table!.active=1
    const left=view(),right=view()
    left.pieces.push(
      placed(left,'river-0-0',12,0,'river',0),
      placed(left,'hand-1-0',-1,1,'hand',0),
      placed(left,'hand-1-1',-1,1,'hand',1),
    )
    right.pieces.push(...[0,1,2].map(i=>placed(right,'set-1-0-'+i,12,1,'set',i)))
    const cue=nextCue(before.table!,after.table!)!
    const score=actionScore(cue,true,true)
    const action=planMove(left,right,before,after,20)!
    const exposes=[0,1,2].map(i=>action.paths.get('set-1-0-'+i)!)
    expect(exposes.map(p=>p.duration)).toEqual([score.flight,score.flight,score.flight])
    expect(exposes[1].delay-exposes[0].delay).toBeCloseTo(score.stagger,6)
    expect(exposes[2].delay-exposes[1].delay).toBeCloseTo(score.stagger,6)
    expect(exposes[2].delay+exposes[2].duration*contactFraction).toBeCloseTo(score.impact,6)
    expect(poseAt(exposes[2],score.impact).z).toBeCloseTo(exposes[2].to.z,6)
    expect(poseAt(exposes[2],score.impact-18).z).toBeGreaterThan(exposes[2].to.z+1)
    expect(action.length).toBe(score.duration)
    // A local selection at 100 ms cannot erase the pending contact.
    const from=item('hand-0-0',1),to={...from,selected:true,z:from.z+2}
    const local={time:120,length:126,impact:0,score:null,
      paths:new Map([[to.key,{kind:'pick' as const,delay:0,duration:126,from,to}]])}
    const merged=withSelection(action,local)
    expect(merged.time).toBe(action.time)
    expect(merged.score).toBe(action.score)
    expect(merged.paths.get(exposes[2].to.key)).toBe(exposes[2])
    expect(merged.paths.get(to.key)?.delay).toBe(100)
    expect(withSelection(action,{...local,time:1000}).score).toBeNull()
  }

  // 3. 明杠与暗杠（4 张、尾摸、隐私保持）
  for(const kind of ['明杠','暗杠'] as const){
    const before=practice(deal('classic')),after=structuredClone(before)
    const left=view(),right=view()
    if(kind==='明杠'){
      before.table!.history.push({kind:'打',tile:21,seat:0})
      after.table!.history.push({kind:'打',tile:21,seat:0},{kind:'明杠',tile:21,seat:2})
      left.pieces.push(placed(left,'river-0-0',21,0,'river',0))
      for(let i=0;i<3;i++)left.pieces.push(placed(left,'hand-2-'+i,-1,2,'hand',i))
    }else{
      after.table!.history.push({kind:'暗杠',tile:21,seat:2})
      for(let i=0;i<4;i++)left.pieces.push(placed(left,'hand-2-'+i,-1,2,'hand',i))
    }
    left.pieces.push({...stackTile(left,0,3,1),top:true},{...stackTile(left,1,15,1),tail:true})
    after.table!.active=2
    after.table!.drawn=true
    after.table!.remaining--
    const setFace=kind==='暗杠'?-1:21
    right.pieces.push(
      ...[0,1,2,3].map(i=>placed(right,'set-2-0-'+i,setFace,2,'set',i)),
      {...placed(right,'hand-2-draw',-1,2,'hand',5),drawn:true},
    )
    const cue=nextCue(before.table!,after.table!)!
    const score=actionScore(cue,true,true)
    const action=planMove(left,right,before,after,0)!
    const exposes=[0,1,2,3].map(i=>action.paths.get('set-2-0-'+i)!)
    const draw=action.paths.get('hand-2-draw')!
    expect(action.score).toEqual(score)
    expect(action.impact).toBe(score.impact)
    expect(exposes.every(p=>p.duration===score.flight)).toBe(true)
    for(let i=1;i<4;i++)expect(exposes[i].delay-exposes[i-1].delay).toBeCloseTo(score.stagger,6)
    expect(exposes[3].delay+exposes[3].duration*contactFraction).toBeCloseTo(score.impact,6)
    expect(poseAt(exposes[3],score.impact).z).toBeCloseTo(exposes[3].to.z,6)
    expect(draw.from.tail).toBe(true)
    expect(draw.delay).toBeCloseTo(score.drawAt,6)
    expect(action.length).toBeGreaterThanOrEqual(score.duration)
    if(kind==='暗杠'){
      for(const p of exposes)for(let t=0;t<=p.delay+p.duration;t+=30){
        expect(poseAt(p,t).face).toBe(-1)
      }
    }
  }
})

it('支持外部显式传入 score；纯摸、胡牌与无 cue 选牌/滑动各守其时序',()=>{
  // 自定义 score 覆盖（包括紧缩 stagger 仍保证最后一张于 score.impact 首次触桌）
  {
    const before=practice(deal('classic')),after=structuredClone(before)
    before.table!.history.push({kind:'打',tile:6,seat:0})
    after.table!.history.push({kind:'打',tile:6,seat:0},{kind:'碰',tile:6,seat:1})
    const left=view(),right=view()
    left.pieces.push(
      placed(left,'river-0-0',6,0,'river',0),
      placed(left,'hand-1-0',-1,1,'hand',0),
      placed(left,'hand-1-1',-1,1,'hand',1),
    )
    right.pieces.push(...[0,1,2].map(i=>placed(right,'set-1-0-'+i,6,1,'set',i)))
    const custom={kind:'碰' as const,flight:300,stagger:50,impact:280,drawAt:320,voiceAt:60,duration:640,banner:1150}
    const action=planMove(left,right,before,after,50,undefined,custom)!
    const exposes=[0,1,2].map(i=>action.paths.get('set-1-0-'+i)!)
    expect(action.score).toBe(custom)
    expect(action.impact).toBe(280)
    expect(exposes[0].delay).toBeGreaterThanOrEqual(0)
    expect(exposes[2].delay+exposes[2].duration*contactFraction).toBeCloseTo(280,6)
    expect(action.length).toBe(640)
  }

  // 纯摸牌：起飞时间为 score.drawAt=0，从牌首取牌
  {
    const before=practice(deal('classic')),after=structuredClone(before)
    after.table!.active=0
    after.table!.drawn=true
    after.table!.remaining--
    const left=view(),right=view()
    left.pieces.push({...stackTile(left,2,2,1),top:true})
    right.pieces.push({...placed(right,'hand-0-draw',4,0,'hand',3),drawn:true})
    const action=planMove(left,right,before,after,0)!
    expect(action.score?.kind).toBe('摸')
    expect(action.paths.get('hand-0-draw')?.delay).toBe(0)
    expect(action.paths.get('hand-0-draw')?.from.top).toBe(true)
  }

  // 胡牌：保留原有逐张推倒节奏与 revealMs 总长
  {
    const before=practice(deal('classic')),after=structuredClone(before)
    after.table!.history.push({kind:'胡',tile:2,seat:0})
    after.table!.result={winner:0,method:'自摸',win:null,delta:[0,0,0,0]}
    const left=view(),right=view()
    for(let i=0;i<4;i++){
      left.pieces.push(placed(left,'hand-0-'+i,i,0,'hand',i))
      right.pieces.push({...placed(right,'hand-0-'+i,i,0,'hand',i),pitch:0,z:right.unit*rest(0)})
    }
    const action=planMove(left,right,before,after,0)!
    expect(action.score?.kind).toBe('胡')
    expect(action.impact).toBe(550)
    expect(action.length).toBe(revealMs)
    expect(action.paths.get('hand-0-0')?.delay).toBe(118)
    expect(action.paths.get('hand-0-3')?.delay).toBe(118+3*12)
    expect(action.paths.get('hand-0-0')?.duration).toBe(465)
  }

  // 选牌/滑动（无 cue）：score 为 null，不加 220ms 尾长
  {
    const before=practice(deal('classic')),after=structuredClone(before)
    const left=view(),right=view()
    const base=placed(left,'hand-0-0',7,0,'hand',0)
    left.pieces.push(base)
    right.pieces.push({...base,z:base.z+base.size*.17,selected:true})
    const action=planMove(left,right,before,after,0)!
    expect(action.score).toBeNull()
    expect(action.impact).toBe(0)
    expect(action.length).toBe(126)
    expect(action.paths.get('hand-0-0')?.kind).toBe('pick')
  }
})

it('立起、放下和抛落的每个过渡姿态均在桌面之上，暗牌保持匿名',()=>{
  const from={...item('source',-1,1),pitch:-1.04}
  from.z=from.size*rest(from.pitch)
  const to={...item('target',-1,1,'set'),x:114,y:170,yaw:0}
  for(const kind of ['draw','expose','win','cast'] as const)for(let time=0;time<=480;time+=4){
    const p=poseAt({from,to,kind,delay:40,duration:440},time)
    expect(p.z+1e-5).toBeGreaterThanOrEqual(rest(p.pitch,p.roll)*p.size)
    expect(p.face).toBe(-1)
  }
})
