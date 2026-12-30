import { it,expect } from 'vitest'
import { allocation,breakIndex,deal,distribute } from '../game'
import { buildWall, fromBreak } from '../LiveWall'
import { seatAxis, stackTile, tableFrame } from './layout'
import { assemble,choreography, machineTime } from './intro'
import { rest, type Pose, type View } from './space'

it('四个视角从同一个缺口按四张一手取牌，庄家十四张，其余十三张',()=>{
  for(let dealer=0;dealer<4;dealer++)for(let sum=2;sum<=12;sum++){
    const dice:[number,number]=[Math.floor(sum/2),Math.ceil(sum/2)]
    const first=breakIndex(dealer,dice)
    const global=buildWall({dealer,dice,remaining:83},0)
    for(let you=0;you<4;you++){
      const wall=buildWall({dealer,dice,remaining:83},you)
      const seats=new Set<string>()
      for(let side=0;side<4;side++)for(let i=0;i<17;i++){
        expect(wall[side][i].layers).toBe(global[(side+you)%4][i].layers)
        const rank=fromBreak((side+you)%4,i,first)
        for(let j=0;j<2-wall[side][i].layers;j++){
          const {seat,spot}=allocation(rank+j,dealer,you)
          seats.add(seat+'-'+spot)
        }
      }
      expect(seats.size).toBe(53)
      expect(seats.has((dealer-you+4)%4+'-13')).toBe(true)
    }
  }
})

it('杠后补牌从尾端取，不破坏正摸牌口',()=>{
  const g={dealer:0,dice:[1,6] as [number,number],remaining:79}
  const a=buildWall(g,3).flat()
  const b=buildWall({...g,remaining:78},3,1).flat()
  expect(a.findIndex(p=>p.draw)).toBe(b.findIndex(p=>p.draw))
  expect(a.filter((p,i)=>p.layers!==b[i].layers)).toMatchObject([{tail:true}])
})

it('开局动画的136张逐一入位，对手牌没有额外身份',()=>{
 const v=tableFrame({width:1280,height:670},0,515)
 const game=deal('classic')
 for(let i=0;i<4;i++) for(let j=0;j<game.players[i].hand.length;j++) {
   const tile=stackTile(v,i,0,0)
   v.pieces.push({...tile,place:'hand',...seatAxis(v,i,(j-6)*v.unit,v.rimY),key:'hand-'+i+'-'+j,
     face:i===0?game.players[0].hand[j]:-1,back:i!==0})
 }
 const plan=choreography(v,{id:'unit',dealer:0,dice:[3,4],duration:8900,you:0})
 const frames:Pose[]=[]
 for(const t of [.37,.41,.59,.657,.7,.8,.93,1]){
   frames.length=0
   assemble(v,plan,t,x=>frames.push(x))
   expect(frames).toHaveLength(136)
   expect(new Set(frames.map(x=>x.key)).size).toBe(136)
   expect(frames.every(x=>x.seat===0 || x.face===-1)).toBe(true)
 }
 expect(frames.filter(x=>x.place==='hand')).toHaveLength(53)
 expect(machineTime(.48).lift).toBe(1)
 expect(machineTime(.62).rolling).toBe(1)
})
it('从物理开门处依次抓四张，最后各一张。保留私人理牌映射',()=>{
  const ordered=Array.from({length:136},(_,i)=>i)
  const hands=distribute(ordered,3)
  expect(hands[3]).toEqual([0,1,2,3,16,17,18,19,32,33,34,35,48])
  expect(hands[0]).toEqual([4,5,6,7,20,21,22,23,36,37,38,39,49])
  const g=deal('red')
  for(const seat of [0,1,2,3]){
    expect(g.arrival![seat].slice().sort((a,b)=>a-b)).toEqual(ordered.slice(0,13))
  }
})

function sampleView(){
  const v=tableFrame({width:1280,height:670},0,515)
  const game=deal('classic')
  for(let i=0;i<4;i++) for(let j=0;j<game.players[i].hand.length;j++) {
    const tile=stackTile(v,i,0,0)
    v.pieces.push({...tile,place:'hand',...seatAxis(v,i,(j-6)*v.unit,v.rimY),key:'hand-'+i+'-'+j,
      face:i===0?game.players[0].hand[j]:-1,back:i!==0})
  }
  return v
}

it('茶室收牌在洞口外保持贴毡不下沉，入孔后倾斜下落并在洞口内消失',()=>{
  const v=sampleView()
  const plan=choreography(v,{id:'tea-open',dealer:0,dice:[3,4],duration:8900,you:0,tea:true})
  const startFrame:Pose[]=[]
  assemble(v,plan,0,x=>startFrame.push(x))
  expect(startFrame).toHaveLength(136)

  const lastSeen=new Map<string,{p:Pose;u:number}>()
  const maxTilt=new Map<string,number>()
  for(let step=0;step<=240;step++){
    const u=(step/240)*.2039
    const headZ=(1-machineTime(u).opening)*2.5*v.unit
    const frame:Pose[]=[]
    assemble(v,plan,u,x=>frame.push(x))
    for(const p of frame){
      const r=Math.hypot(p.x,p.y-v.cy)
      const halfH=rest(p.pitch,p.roll)*p.size
      if(r>3.13*v.unit){
        expect(p.z-halfH).toBeGreaterThanOrEqual(-1e-4*v.unit)
        expect(p.pitch).toBe(0)
        expect(p.roll).toBe(0)
      }
      if(r<3.02*v.unit){
        expect(p.z+halfH).toBeLessThanOrEqual(headZ+1e-3*v.unit)
      }
      lastSeen.set(p.key,{p,u})
      maxTilt.set(p.key,Math.max(maxTilt.get(p.key)??0,Math.hypot(p.pitch,p.roll)))
    }
  }
  const after:Pose[]=[]
  assemble(v,plan,.204,x=>after.push(x))
  expect(after).toHaveLength(0)
  expect(lastSeen.size).toBe(136)
  for(const [key,{p}] of lastSeen){
    const r=Math.hypot(p.x,p.y-v.cy)/v.unit
    expect(r).toBeLessThan(3.13)
    expect(r).toBeGreaterThan(1.45)
    expect(p.z).toBeLessThan(0)
    expect(maxTilt.get(key)!).toBeGreaterThan(.8)
  }

  // Deterministic and frame-rate independent: querying out-of-order returns identical poses.
  const a:Pose[]=[],b:Pose[]=[]
  assemble(v,plan,.124,x=>a.push(x))
  assemble(v,plan,.08,()=>undefined)
  assemble(v,plan,.124,x=>b.push(x))
  expect(b).toEqual(a)
})

it('茶室收牌复用上一把姿态（含放大自家手牌与双层牌墙）时无跳变且洞口外不下沉',()=>{
  const v=sampleView()
  const pieces:Pose[]=[]
  let idx=0
  for(let i=0;i<14;i++){
    const size=v.unit*1.72,pitch=.8635
    pieces.push({key:'prev-self-'+i,face:i,seat:0,place:'hand',
      x:(i-6.5)*size*1.02,y:v.cy-13.5*v.unit,z:rest(pitch)*size,size,
      yaw:0,pitch,roll:0,back:false,emphasis:i===0?.9:0})
    idx++
  }
  for(let seat=1;seat<4;seat++)for(let i=0;i<13;i++){
    const pitch=-1.04
    const pt=seatAxis(v,seat,(i-6)*1.022*v.unit,seat%2?v.rimX:v.rimY)
    pieces.push({key:'prev-opp-'+seat+'-'+i,face:-1,seat,place:'hand',...pt,
      z:rest(pitch)*v.unit,size:v.unit,yaw:seat===3?-Math.PI/2:seat*Math.PI/2,pitch,roll:0,back:true,emphasis:0})
    idx++
  }
  for(let seat=0;seat<4;seat++)for(let j=0;j<12;j++){
    const cols=seat%2?7:8
    const r0=(seat%2?5.47:4.62)*v.unit
    const pt=seatAxis(v,seat,(j%cols-(cols-1)/2)*v.unit*1.05,r0+Math.floor(j/cols)*1.417*v.unit)
    pieces.push({key:'prev-riv-'+seat+'-'+j,face:j,seat,place:'river',...pt,
      z:v.unit*.34,size:v.unit,yaw:seat===3?-Math.PI/2:seat*Math.PI/2,pitch:0,roll:0,back:false,emphasis:0})
    idx++
  }
  for(let i=0;pieces.length<136;i++){
    const side=Math.floor(i/10)%4,pile=(i%10)+3
    for(let level=0;level<2 && pieces.length<136;level++){
      pieces.push({...stackTile(v,side,pile,level),key:'prev-wall-'+(idx++)})
    }
  }
  const previous:View={...v,pieces}
  const plan=choreography(v,{id:'tea-carry',dealer:1,dice:[2,5],duration:3650,you:0,tea:true},previous)
  const atZero:Pose[]=[]
  assemble(v,plan,0,x=>atZero.push(x))
  expect(atZero).toHaveLength(136)
  const byKey=new Map(atZero.map(p=>[p.key,p]))
  for(const orig of pieces){
    expect(byKey.get(orig.key)).toEqual(orig)
  }

  for(let step=1;step<=200;step++){
    const u=(step/200)*.2039
    const frame:Pose[]=[]
    assemble(v,plan,u,x=>frame.push(x))
    for(const p of frame){
      const r=Math.hypot(p.x,p.y-v.cy)
      if(r>3.13*v.unit){
        expect(p.z-rest(p.pitch,p.roll)*p.size).toBeGreaterThanOrEqual(-1e-4*v.unit)
      }else{
        expect(p.size).toBeCloseTo(v.unit,4)
        expect(r).toBeGreaterThan(1.45*v.unit)
      }
    }
  }
  const endCollect:Pose[]=[]
  assemble(v,plan,.204,x=>endCollect.push(x))
  expect(endCollect).toHaveLength(0)
})

it('未传 tea 时保留原收牌路径，茶室模式不影响洗牌后的所有开局阶段',()=>{
  const v=sampleView()
  const base={id:'parity',dealer:2,dice:[4,6] as [number,number],duration:8900,you:1}
  const plainPlan=choreography(v,base)
  const falsePlan=choreography(v,{...base,tea:false})
  const teaPlan=choreography(v,{...base,tea:true})

  const a:Pose[]=[],b:Pose[]=[],c:Pose[]=[]
  assemble(v,plainPlan,.11,x=>a.push(x))
  assemble(v,falsePlan,.11,x=>b.push(x))
  assemble(v,teaPlan,.11,x=>c.push(x))
  expect(b).toEqual(a)
  expect(c).not.toEqual(a)

  for(const u of [.265,.37,.59,.657,.85,1]){
    const p1:Pose[]=[],p2:Pose[]=[]
    assemble(v,plainPlan,u,x=>p1.push(x))
    assemble(v,teaPlan,u,x=>p2.push(x))
    expect(p2).toEqual(p1)
  }
})
