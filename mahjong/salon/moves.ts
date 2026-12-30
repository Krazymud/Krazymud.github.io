import { actionScore,contactFraction,revealMs,type ActionScore } from '../actionScore'
import { nextCue } from '../events'
import type { RoomView } from '../protocol'
import { clamp,ease,lerp,rest,unwrap,type Pose,type View } from './space'

export { revealMs }
export type Gesture='cast'|'draw'|'expose'|'slide'|'win'|'pick'
export interface Path {from:Pose;to:Pose;kind:Gesture;delay:number;duration:number}
export interface Action {time:number;paths:Map<string,Path>;length:number;impact:number;score:ActionScore|null}
export type Release={key:string;turn:number;id:string}

const pitch=(tile:Pose)=>tile.pitch+(tile.back?Math.PI:0)
const airborne=(p:Pose)=>Math.max(0,p.z-rest(p.pitch,p.roll)*p.size)
// The win path drops tiles in sequence. A glint follows each actual
// contact, leaving all other tiles, including hidden hands, untouched.
export function winGlint(path:Path,age:number) {
  if(path.kind!=='win')return 0
  const since=age-path.delay-path.duration
  return ease(since/95)*(1-ease((since-115)/260))
}
export function poseAt(path:Path,time:number):Pose {
  const {from:a,to:b,kind,delay,duration}=path
  if(duration<=0)return time>=delay?b:a
  const t=clamp((time-delay)/duration)
  if(!t)return a
  if(t>=1)return b
  const slide=kind==='slide'||kind==='pick',win=kind==='win'
  const end=slide||win?1:contactFraction
  const u=ease(t/end)
  const travel=win?ease(t):u
  const rotate=win?clamp((t-.12)/.83)**1.65:ease((u-.12)/.84)
  const size=lerp(a.size,b.size,travel)
  const curve=slide?0:Math.sin(Math.PI*travel)
  const bounce=t>end?Math.abs(Math.sin((t-end)*Math.PI*2/(1-end)))*(1-t)*.55:0
  const yaw=lerp(a.yaw,unwrap(a.yaw,b.yaw),rotate)
  const ax=pitch(a)
  const p=lerp(ax,unwrap(ax,pitch(b)),rotate)
  const roll=lerp(a.roll,b.roll,u)+(win?0:curve*.11)
  const lift=slide?.018:win?.045:kind==='draw'?2.6:kind==='expose'&&b.seat===2?1.24:kind==='expose'?2.55:1.9
  const height=lerp(airborne(a),airborne(b),u)+rest(p,roll)*size
  const arc=(win||slide?Math.sin(Math.PI*t):curve)*lift*Math.min(a.size,b.size)
  const x=lerp(a.x,b.x,travel)+curve*Math.cos(yaw)*size*(win?0:.24)
  const turnIn=kind==='expose'&&b.seat===2?-1.45:0
  const y=lerp(a.y,b.y,travel)+curve*(Math.sin(yaw)*(win?0:.24)+turnIn)*size
  // Face is always the recipient's filtered destination. A concealed tile
  // carries the neutral face even while the underside is visible in flight.
  return {...b,x,y,z:height+arc+bounce*size,size,yaw,pitch:p,roll,back:false,
    face:b.face<0?-1:b.face,emphasis:lerp(a.emphasis,b.emphasis,u)}
}

// Tapping a tile while a committed meld is in flight must not cancel its
// landing. Keep the original clock and replace only the changing rack paths.
export function withSelection(running:Action|null,local:Action) {
  if(!running?.score || local.score || local.time>=running.time+running.length)return local
  const elapsed=local.time-running.time
  const paths=new Map(running.paths)
  for(const [key,path] of local.paths){
    const previous=running.paths.get(path.from.key)
    const from=previous?poseAt(previous,elapsed):path.from
    paths.set(key,{...path,from,delay:elapsed+path.delay})
  }
  return {...running,paths,length:Math.max(running.length,elapsed+local.length)}
}

function landSchedule(count:number,impact:number,flight:number,stagger:number) {
  if(count<=0 || flight<=0)return {start:0,step:0,duration:0}
  const duration=impact>0 && flight*contactFraction>impact ? impact/contactFraction : flight
  const lastDelay=Math.max(0,impact-duration*contactFraction)
  if(count===1)return {start:lastDelay,step:0,duration}
  const span=Math.min(lastDelay,Math.max(0,stagger)*(count-1))
  return {start:Math.max(0,lastDelay-span),step:span/(count-1),duration}
}

export function planMove(
  previous:View,
  view:View,
  prior:RoomView,
  room:RoomView,
  time:number,
  release?:Release,
  score?:ActionScore|null,
):Action|null{
  const a=prior.table!,b=room.table!
  if(a.handId!==b.handId || a.result || b.history.length-a.history.length>2 || b.history.length<a.history.length)return null
  const cue=nextCue(a,b)
  const timing=score===undefined?(cue?actionScore(cue,true,true):null):score
  const event=cue?.action
  const removed=new Set<string>()
  const tracks=new Map<string,Path>()
  let length=0,handEnd=0
  const impact=timing?.impact??0
  const left=previous.pieces
  const right=view.pieces
  const at=(seat:number)=>(seat-room.you+4)%4
  function append(from:Pose|undefined,to:Pose|undefined,kind:Gesture,duration:number,delay=0) {
    if(!from||!to || tracks.has(to.key) || duration<=0)return
    removed.add(from.key)
    tracks.set(to.key,{from,to,kind,duration,delay})
    length=Math.max(length,duration+delay)
    if(kind!=='slide'&&kind!=='pick')handEnd=Math.max(handEnd,duration+delay+220)
  }
  function find(pos:number,value:number,dropped=false) {
    const rack=left.filter(p=>p.place==='hand'&&p.seat===pos&&!removed.has(p.key)&&(p.face===value||p.face<0))
    const key=dropped && release?.id===a.handId && release.turn===a.history.length ? release.key:undefined
    return rack.find(p=>p.key===key)??rack.find(p=>p.selected)??rack.find(p=>p.drawn)??rack.at(-1)
  }
  function claimedTile(source:number|undefined,face:number,rob=false) {
    if(source===undefined)return
    const seat=at(source)
    const discard=b.history.at(-2)
    // With a slow poll, both discard and claim can arrive together. In
    // that case the claimed tile has never appeared in the local river.
    const combined=b.history.length-a.history.length===2 &&
      discard?.kind==='打' && discard.seat===source && discard.tile===face
    if(rob || combined)return find(seat,face,true)
    return left.findLast(p=>p.seat===seat && p.place==='river' && p.face===face)
  }
  if(event && timing){
    const seat=at(event.seat)
    if(event.kind==='打'){
      const from=find(seat,event.tile,true)
      const {start,duration}=landSchedule(1,timing.impact,timing.flight,0)
      append(from,right.findLast(p=>p.place==='river'&&p.seat===seat),'cast',duration,start)
    }else if(event.kind==='胡'){
      const obtained=b.result?.method==='自摸'?undefined:
        claimedTile(b.active,event.tile,b.result?.method==='抢杠胡')
      const rack=right.filter(p=>p.seat===seat&&p.place==='hand')
      for(const [index,dest] of rack.entries()){
        const original=left.find(p=>p.key===dest.key && !removed.has(p.key) && (p.face===dest.face||p.face<0))
        const src=index===rack.length-1 && obtained?obtained:original??find(seat,dest.face)
        append(src,dest,'win',465,118+index*12)
      }
    }else{
      const priorSets=new Set(left.filter(p=>p.place==='set').map(p=>p.key))
      const added=right.filter(p=>p.place==='set'&&p.seat===seat&&!priorSets.has(p.key))
      const claim=claimedTile(cue?.from,event.tile)
      const {start,step,duration}=landSchedule(added.length,timing.impact,timing.flight,timing.stagger)
      for(const [index,dest] of added.entries()){
        const src=claim&&index===added.length-1?claim:find(seat,event.tile)
        append(src,dest,'expose',duration,start+index*step)
      }
    }
  }
  if (cue?.draw!==undefined) {
    const seat=at(cue.draw)
    const tail=!!event?.kind.endsWith('杠')
    const src=left.find(p=>tail?p.tail:p.top)
    const target=right.find(p=>p.place==='hand'&&p.seat===seat&&p.drawn)
    append(src,target,'draw',387,timing?.drawAt??0)
  }
  // Match equal faces one-to-one, including duplicate copies and manually
  // sorted racks. Unchanged positions are left out of the animation loop.
  for(const dest of right){
    if(dest.place==='wall'||tracks.has(dest.key))continue
    const matches=(p:Pose)=>p.place===dest.place&&p.seat===dest.seat&&p.face===dest.face&&!removed.has(p.key)
    const source=left.find(p=>p.key===dest.key&&matches(p))??left.find(matches)
    if(!source)continue
    removed.add(source.key)
    if(Math.abs(dest.x-source.x)+Math.abs(dest.y-source.y)+Math.abs(dest.z-source.z)<.25)continue
    const chosen=!!dest.selected!==!!source.selected
    append(source,dest,chosen?'pick':'slide',chosen?126:203,chosen?0:event?.kind==='打'?100:34)
  }
  if(event?.kind==='胡')length=Math.max(length,revealMs)
  else if(handEnd)length=Math.max(length,handEnd)
  if(tracks.size && timing)length=Math.max(length,timing.duration)
  return length?{time,paths:tracks,length,impact,score:timing}:null
}
