import { fromBreak } from '../LiveWall'
import { allocation,breakIndex } from '../game'
import { clamp, ease, lerp, rest, unwrap, type Pose, type View } from './space'
import { seatAxis,stackTile } from './layout'

export const labels=['升盘','收牌','洗牌','升牌','掷开门骰','确定牌口','抓牌','理牌'] as const
export const beats=[0,.061,.184,.264,.383,.59,.644,.938]
export function phaseAt(u:number){return Math.max(0,beats.findLastIndex(t=>u>=t))}
export interface Shot {id:string;dice:[number,number];dealer:number;you:number;duration:number;arrival?:number[];tea?:boolean}

interface Collect {
  r0:number;rimR:number;rTarget:number;thetaRim:number;swirl:number
  tStart:number;tRim:number;tEnd:number;s1:number
  yawDrift:number;yawDrop:number;maxTilt:number;zExtra:number
}

// Machine aperture in machine.ts is r=3.13 with a brass ring at r=3.12±.06.
// Keep tiles flat on the felt until their centre crosses the inner rim chord
// (r=3.05, where hypot(3.05,.67)<3.13), then tip nose-first into the well
// outside the r=.68 central pillar and finish before the lid lowers at u=.204.
const HOLE_RIM=3.05,T_RIM_FIRST=.068,T_RIM_LAST=.186

function teaCollect(view:View,items:{prior:Pose;rank:number}[]):Collect[] {
  const unit=view.unit
  const meta=items.map(({prior:p,rank})=>{
    const dx=p.x,dy=p.y-view.cy
    const r0=Math.hypot(dx,dy)
    const theta0=r0>1e-4?Math.atan2(dy,dx):(rank*2.399963)%(Math.PI*2)
    const dist=Math.max(0,r0/unit-HOLE_RIM)
    const swirl=.017*dist
    const thetaRim=theta0+swirl
    const zExtra=Math.max(0,p.z-rest(p.pitch,p.roll)*p.size)
    const score=r0/unit-(zExtra/unit)*.9+.42*Math.sin(thetaRim*2+.6)
    return {p,rank,r0,dist,swirl,thetaRim,zExtra,score}
  })
  const order=[...meta].sort((a,b)=>a.score-b.score||a.rank-b.rank)
  const scheduled:{thetaRim:number;dist:number;t:number}[]=[]
  const rawRim=new Map<number,number>()
  const step=.014,arcClear=1.56
  for(const it of order){
    let t=T_RIM_FIRST+.0052*it.dist+.0022*Math.sin(it.thetaRim*2+.6)
    for(const prev of scheduled){
      const dTheta=Math.abs(Math.atan2(Math.sin(it.thetaRim-prev.thetaRim),Math.cos(it.thetaRim-prev.thetaRim)))
      const arc=dTheta*HOLE_RIM
      if(arc<arcClear){
        const need=prev.t+step*(.42+.58*Math.sqrt(1-arc/arcClear))
        if(need>t)t=need
      }
      if(dTheta<.28 && it.dist>prev.dist){
        const needStart=prev.t-.0033*prev.dist+.0033*it.dist+.0038
        if(needStart>t)t=needStart
      }
    }
    rawRim.set(it.rank,t)
    scheduled.push({thetaRim:it.thetaRim,dist:it.dist,t})
  }
  const values=[...rawRim.values()]
  const minR=Math.min(...values),maxR=Math.max(...values)
  const span=maxR-minR
  const scale=span>1e-5?(T_RIM_LAST-T_RIM_FIRST)/span:1
  return meta.map(it=>{
    const tRim=span>1e-5?T_RIM_FIRST+(rawRim.get(it.rank)!-minR)*scale:T_RIM_FIRST
    const dDrop=.0145+.0018*(((it.rank*7)%5)/4)
    const rawSlide=.012+.0033*it.dist
    const dSlide=Math.max(.011,Math.min(tRim-.048,rawSlide*scale))
    const tStart=tRim-dSlide
    const rimR=Math.min(it.r0,HOLE_RIM*unit)
    const rTarget=Math.min(rimR,(1.76+.30*(((it.rank*13)%11)/10))*unit)
    const vDrop0=2*Math.max(0,rimR-rTarget)/dDrop
    const s1=it.dist>.05?Math.max(.85,Math.min(2,vDrop0*dSlide/(it.r0-rimR))):1.5
    return {
      r0:it.r0,rimR,rTarget,thetaRim:it.thetaRim,swirl:it.swirl,
      tStart,tRim,tEnd:tRim+dDrop,s1,
      yawDrift:it.swirl+Math.sin(it.rank*2.7)*.22,
      yawDrop:Math.sin(it.rank*5.1)*.14,
      maxTilt:1.05+.17*(((it.rank*17)%7)/6),
      zExtra:it.zExtra,
    }
  })
}

function teaPose(view:View,p:Pose,c:Collect,u:number):Pose|null {
  if(u>=c.tEnd)return null
  if(u<=c.tStart)return p
  const unit=view.unit
  if(u<=c.tRim){
    const f=clamp((u-c.tStart)/(c.tRim-c.tStart))
    const g=f*f*((3-c.s1)+(c.s1-2)*f)
    const r=lerp(c.r0,c.rimR,g)
    const theta=c.thetaRim-c.swirl*(1-g)
    const size=lerp(p.size,unit,ease(f/.5))
    const flat=ease(f/.42)
    const pitch=lerp(p.pitch,0,flat),roll=lerp(p.roll,0,flat)
    const z=rest(pitch,roll)*size+c.zExtra*(1-ease(f/.48))
    return {
      ...p,x:Math.cos(theta)*r,y:view.cy+Math.sin(theta)*r,z,size,pitch,roll,
      yaw:p.yaw+c.yawDrift*g,emphasis:p.emphasis*(1-ease(f*4)),
    }
  }
  const q=clamp((u-c.tRim)/(c.tEnd-c.tRim))
  const h=1-(1-q)*(1-q)
  const r=lerp(c.rimR,c.rTarget,h)
  const theta=c.thetaRim+.032*h
  const yaw=p.yaw+c.yawDrift+c.yawDrop*q
  const alpha=ease(q/.55)*c.maxTilt
  const sinA=Math.sin(alpha),cosA=Math.cos(alpha)
  const s=p.back?-1:1
  const roll=Math.asin(Math.max(-.999,Math.min(.999,s*sinA*-Math.cos(theta-yaw))))
  const pitch=Math.atan2(sinA*Math.sin(theta-yaw),cosA)
  return {
    ...p,x:Math.cos(theta)*r,y:view.cy+Math.sin(theta)*r,
    z:unit*(.34-1.52*q*q*q),size:unit,pitch,roll,yaw,emphasis:0,
  }
}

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
  const all: {source:Pose;dest?:Pose;prior:Pose;rank:number;batch:number;spot:number;collect?:Collect}[]=[]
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
  if(shot.tea){
    const schedule=teaCollect(view,all)
    for(let i=0;i<all.length;i++)all[i].collect=schedule[i]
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
    for(const {prior:p,rank,collect} of plan) {
      if(collect){
        const pose=teaPose(view,p,collect,u)
        if(pose)put(pose)
        continue
      }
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
