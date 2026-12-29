import { fromBreak } from '../LiveWall'
import { allocation,breakIndex } from '../game'
import { clamp, ease, lerp, rest, unwrap, type Pose, type View } from './space'
import { seatAxis,stackTile } from './layout'

export const labels=['升盘','收牌','洗牌','升牌','掷开门骰','确定牌口','抓牌','理牌'] as const
export const beats=[0,.061,.184,.264,.383,.59,.644,.938]
export function phaseAt(u:number){return Math.max(0,beats.findLastIndex(t=>u>=t))}
export interface Shot {id:string;dice:[number,number];dealer:number;you:number;duration:number;arrival?:number[]}

// Build a deterministic choreography from *public* locations and the local
// hand only. The closed pieces never contain an opponent's hidden face.
// Spread the first table's anonymous tiles in a loose, reproducible pile.
// Keep a clear aperture around the motor and reject overlapping rectangles.
export function scattered(v:View,id:string){
  const pts:{x:number;y:number;yaw:number}[]=[]
  let state=1161
  for(const c of id)state=(Math.imul(state,37)+c.charCodeAt(0))>>>0
  const random=()=>((state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296)
  const span=Math.min(20,Math.max(11.5,(v.half-v.rail)/v.unit-1.25))
  for (let attempt=0;pts.length<136 && attempt<45000;attempt++){
    const x=(random()*2-1)*span,y=(random()*2-1)*10.4,yaw=random()*Math.PI
    if(Math.hypot(x,y)<4.08 || Math.abs(x)>span*.8 && y>8.1)continue
    const blocked=pts.some(p=>{
      const dx=p.x-x,dy=p.y-y
      if(dx*dx+dy*dy>3.02)return false
      for(const a of [p.yaw,yaw]){
        const c=Math.cos(a),s=Math.sin(a)
        const cs=Math.abs(Math.cos(yaw-p.yaw)),sn=Math.abs(Math.sin(yaw-p.yaw))
        if(Math.abs(dx*c+dy*s)>.51*(1+cs)+.68*sn ||
           Math.abs(dy*c-dx*s)>.68*(1+cs)+.51*sn) return false
      }
      return true
    })
    if(!blocked)pts.push({x,y,yaw})
  }
  if(pts.length<136) {
    // Narrow accessibility views have less room around the pillar.
    pts.length=0
    for(let y=-5;y<=5&&pts.length<136;y++)for(let x=-8;x<=8&&pts.length<136;x++){
      if(Math.hypot(x*1.32,y*1.8)>4.08)pts.push({x:x*1.32,y:y*1.8,yaw:0})
    }
  }
  return pts.map(p=>({x:p.x*v.unit,y:p.y*v.unit+v.cy,yaw:p.yaw}))
}

export function choreography(view:View,shot:Shot,previous?:View) {
  const scatteredTiles=previous?.pieces.length===136?[]:scattered(view,shot.id)
  const first=breakIndex(shot.dealer,shot.dice)
  const all: {source:Pose;dest?:Pose;prior:Pose;rank:number;batch:number;spot:number}[]=[]
  const hands=Array.from({length:4},(_,seat)=>view.pieces.filter(p=>p.place==='hand'&&p.seat===seat))
  for(let side=0;side<4;side++)for(let pile=0;pile<17;pile++)for(let level=0;level<2;level++) {
    const source=stackTile(view,side,pile,level)
    const rank=fromBreak((side+shot.you)%4,pile,first)+(1-level)
    const {seat,spot,batch}=allocation(rank,shot.dealer,shot.you)
    const slot=seat===0 && spot<13 ? shot.arrival?.[spot]??spot : spot
    const prior=previous?.pieces[rank]??{
      ...source,...scatteredTiles[rank],z:view.unit*.34,back:true,
    }
    all.push({source,dest:rank<53?hands[seat][slot]:undefined,prior,rank,batch,spot})
  }
  return all
}

export function machineTime(u:number) {
  return {
    opening:1-ease((u-.006)/.066)+ease((u-.194)/.058),
    door:ease((u-.239)/.042)-ease((u-.366)/.034),
    rolling:clamp((u-.383)/.193),
    lift:ease((u-.274)/.091),
  }
}

export function assemble(view:View,plan:ReturnType<typeof choreography>,u:number,put:(piece:Pose)=>void) {
  const unit=view.unit
  if(u<.204){
    for(const {prior:p,rank} of plan) {
      const r=Math.hypot(p.x,p.y-view.cy)
      const travel=clamp(r/(unit*20))
      const start=.051+.047*travel+.006*Math.sin(rank*8)
      const move=ease((u-start)/(.065+.029*travel))
      if(move>=1)continue
      const theta=Math.atan2(p.y-view.cy,p.x)+.16*move
      const radius=lerp(r,1.1*unit,move)
      const x=Math.cos(theta)*radius
      const y=view.cy+Math.sin(theta)*radius
      const pitch=lerp(p.pitch,0,ease(move*3))+ease((move-.81)/.19)*1.3
      const size=lerp(p.size,unit,ease(move*2.5))
      const z=lerp(p.z,rest(pitch)*size,ease(move*2.5))-unit*1.7*ease((move-.83)/.17)
      put({...p,x,y,size,pitch,yaw:p.yaw+Math.sin(rank*3)*move*.82,z,emphasis:0})
    }
    return
  }
  if(u<.265)return
  const {lift}=machineTime(u)
  for(const {source:p,dest,rank,batch,spot} of plan){
    if(lift<1){
      put({...p,z:p.z-(1-lift)*unit*1.48})
      continue
    }
    const marker=rank<4 && u>=.59 && u<.645
    const weight=marker?Math.sin(Math.PI*clamp((u-.59)/.055)):0
    if(!dest || u<.644) {
      put(marker?{...p,emphasis:weight,z:p.z+weight*.18*unit}:p)
      continue
    }
    const raw=clamp((u-.644-.017*batch-.0006*(rank%4))/.039)
    if(!raw){put(p);continue}
    const d=ease(raw)
    const liftOff=Math.sin(Math.PI*d)
    const s=lerp(p.size,dest.size,d)
    const end=seatAxis(view,dest.seat,0,view.rimY)
    const reveal=dest.seat===0?ease((u-.918-.00087*spot)/.065):d
    const targetX=dest.seat===0?lerp((spot-6)*1.03*unit,dest.x,reveal):dest.x
    const targetY=dest.seat===0?lerp(end.y,dest.y,reveal):dest.y
    const scale=dest.seat===0?lerp(unit,s,reveal):s
    const pitch=dest.seat===0?lerp(Math.PI,dest.pitch,reveal):lerp(0,dest.pitch,d)
    const reordering=dest.seat===0?Math.sin(Math.PI*reveal)*unit*(.45+.59*(spot%3)):0
    const z=lerp(p.z,scale*rest(pitch),ease(d))+liftOff*unit*(2.4+.21*(rank%4))+reordering
    put({...dest,x:lerp(p.x,targetX,d),y:lerp(p.y,targetY,d),z,size:scale,pitch,
      back:dest.seat!==0,yaw:lerp(p.yaw,unwrap(p.yaw,dest.yaw),d)})
  }
}
