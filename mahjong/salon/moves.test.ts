import { expect,it } from 'vitest'
import { deal } from '../game'
import { practice } from '../protocol'
import { readLayout,stackTile,tableFrame } from './layout'
import { planMove,poseAt } from './moves'
import { rest,type Pose } from './space'

function view(){
  return tableFrame({width:1280,height:680},0,475)
}
function item(key:string,face:number,seat=0,place:Pose['place']='hand'):Pose {
  const v=view()
  return {...stackTile(v,seat,4,0),key,face,seat,place,back:face<0}
}
it('一次轮询合并打出和碰牌时，取刚打出的那张，不从上一张弃牌起飞',()=>{
  const before=practice(deal('classic')),after=structuredClone(before)
  const left=view(),right=view()
  const old=item('river-0-0',9,0,'river')
  left.pieces.push(old,item('hand-0-1',9),item('hand-0-2',9),item('hand-1-0',-1,1),item('hand-1-1',-1,1))
  right.pieces.push(old,item('hand-0-1',9),...[0,1,2].map(i=>item('set-1-0-'+i,9,1,'set')))
  after.table!.history.push({kind:'打',tile:9,seat:0},{kind:'碰',tile:9,seat:1})
  const paths=planMove(left,right,before,after,15,{id:before.table!.handId,turn:0,key:'hand-0-1'})!.paths
  expect(paths.get('set-1-0-2')?.from.key).toBe('hand-0-1')
  expect([...paths.values()].filter(p=>p.kind==='expose')).toHaveLength(3)
  expect([...paths.values()].every(p=>p.from.key!==old.key)).toBe(true)
})

it('第一组补杠时保留后续碰牌的标识，第四张叠在中间，补张取自牌尾',()=>{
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
  const paths=planMove(left,right,before,after,0)!.paths
  expect(paths.get(extra.key)?.kind).toBe('expose')
  expect(paths.get('hand-1-0')?.from.tail).toBe(true)
  expect([...paths.values()].filter(p=>p.kind==='expose')).toHaveLength(1)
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
