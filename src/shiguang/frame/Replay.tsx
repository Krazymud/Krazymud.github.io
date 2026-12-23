import { useEffect, useState } from 'react'
import { PairBoard, type Mark, type Pulse } from './Board'
import { useSceneAssets } from './photoAssets'
import { clues, scenes } from './scenes'
import { allSpots, award, both, roundSummary, score, TIE_WINDOW, firstHit, names, other, phaseTime, REPLAY,
  type Phase, type Role, type Run } from './rules'

const colors={girl:'#ce3e47',boy:'#1567ba',both:'#713c99',miss:'#64676d'}
function stamp(t?:number){return t===undefined?'—':(t/1000).toFixed(2)+'秒'}
function marks(p:Phase,time:number,practice:Role|undefined,side:Role,legacy:boolean) {
  const marked:Mark[]=[]
  for(const [i,id] of allSpots(p.plan).entries()){
    if(p.plan.bonus[other(side)]===id)continue
    const a=firstHit(p.runs.girl,id), b=firstHit(p.runs.boy,id)
    if((a??Infinity)>time&&(b??Infinity)>time)continue
    let color:string
    if(practice){
      color=colors[practice]
    }else if(legacy){
      const winner=both(p)?award(p.plan,p.runs,id):null
      color=winner?.boy===winner?.girl?colors.both:winner?.girl?colors.girl:colors.boy
    }else{
      color=a!=null&&b!=null&&Math.abs(a-b)<=TIE_WINDOW?colors.both:(a??Infinity)<(b??Infinity)?colors.girl:colors.boy
    }
    marked.push({id,color,number:i+1})
  }
  return marked
}

export function Replay({p,practice}:{p:Phase;practice?:Role}){
  const [side,setSide]=useState<Role>(practice??'girl')
  const [position,seek]=useState(REPLAY)
  const [watching,watch]=useState(false)
  const [zoom,setZoom]=useState(false)
  const [focus,setFocus]=useState(-1)
  const legacy=p.scoring==='points'
  const assets=useSceneAssets(p.plan.scene,true)
  useEffect(()=>{
    if(!watching)return
    const start=performance.now()-position
    let raf=0
    const update=(now:number)=>{
      const elapsed=Math.min(REPLAY,Math.max(0,now-start))
      seek(elapsed)
      if(elapsed>=REPLAY)watch(false)
      else raf=requestAnimationFrame(update)
    }
    raf=requestAnimationFrame(update)
    return ()=>cancelAnimationFrame(raf)
  },[watching])
  const ids=allSpots(p.plan)
  const duration=Math.max(1,p.runs.girl?.end??0,p.runs.boy?.end??0)
  const time=position/REPLAY*duration
  const pulses:Pulse[]=[]
  if (position<REPLAY) for (const who of ['girl','boy'] as const) {
    for(const tap of p.runs[who]?.taps??[]){
      if(tap[1]===p.plan.bonus[other(side)])continue
      const age=(position-REPLAY*tap[0]/duration)/660
      if(age>=0&&age<1)pulses.push({tap,color:colors[who],age})
    }
  }
  const end=position===REPLAY
  const spots=marks(p,time,practice,side,legacy)
  if(end)for(const [i,id] of ids.entries()){
    if(p.plan.bonus[other(side)]!==id&&!spots.some(m=>m.id===id))spots.push({id,color:colors.miss,number:i+1})
  }
  const tab=(id:number)=>{
    watch(false);seek(REPLAY)
    if(p.plan.bonus[other(side)]===id)setSide(other(side))
    setFocus(id===focus?-1:id)
  }
  const pts=score(p)
  const result=roundSummary(p)
  const describe=(role:Role)=>{
    const r=result[role]
    return names[role]+' '+stamp(r.end)+(r.complete?' 找齐 ':' 找到 ')+r.found+'/'+r.total
  }
  const hits=(run?:Run)=>run?.taps.filter(t=>t[1]>=0&&t[0]<=time).length??0
  return <div className="df-review" data-testid="frame-review">
    <div className="df-row">
      <h3>{scenes[p.plan.scene].name}</h3>
      {practice?<strong>找到了 {hits(p.runs[practice])} / {ids.length} 处</strong>:legacy?<b>
        <span className="df-girl">她 {pts.girl}</span>　·　<span className="df-boy">{pts.boy} 他</span>
      </b>:<b>
        {result.winner?names[result.winner]+(result.gap?(result[result.winner].complete?'快 ':'最后命中早 ')+stamp(result.gap):'')+'胜出':'本轮平局'}
      </b>}
    </div>
    {!practice&&!legacy&&<p><b className="df-girl">{describe('girl')}</b> · <b className="df-boy">{describe('boy')}</b></p>}
    {assets.status==='error'&&<div className="df-row df-assetwarn" role="alert">
      <span>{assets.error}</span>
      <button type="button" className="df-small" onClick={assets.retry}>重试加载图片</button>
    </div>}
    <PairBoard plan={p.plan} role={side} zoom={zoom} pulses={pulses} time={phaseTime(time,p.runs[side]?.freeze)}
      marks={focus<0?spots:spots.filter(m=>m.id===focus)}/>
    <div className="df-row df-scrub">
      <button className="df-small" onClick={()=>{setFocus(-1);if(end)seek(0);watch(!watching)}}>{watching?'暂停':end?'回放 8 秒':'继续'}</button>
      <input type="range" aria-label="回放进度" min={0} max={REPLAY} step={1} value={Math.floor(position)}
        onChange={e=>{watch(false);setFocus(-1);seek(Number(e.target.value))}}/>
      <span>{(time/1000).toFixed(1)}s</span>
      <button className="df-small" onClick={()=>setZoom(!zoom)}>{zoom?'还原':'放大'}</button>
    </div>
    {p.plan.bonus.girl!==undefined&&<div className="df-row"><span>查看藏招题面</span>
      <button className="df-small" onClick={()=>{setFocus(-1);setSide(other(side))}}>{names[side]}的画面 ⇄</button></div>}
    <div className="df-row df-caption">
      <span>点击一行定位差异</span>
      {practice?<span>首次命中</span>:<span><b className="df-girl">她 · {hits(p.runs.girl)} 处</b>　<b className="df-boy">他 · {hits(p.runs.boy)} 处</b></span>}
    </div>
    {ids.map((id,i)=>{
      const a=firstHit(p.runs.girl,id),b=firstHit(p.runs.boy,id)
      const winner=legacy&&both(p)?award(p.plan,p.runs,id):null
      const foundA=a!=null&&a<=time,foundB=b!=null&&b<=time
      const spot=scenes[p.plan.scene].spots[id]
      const label=spot.clue??clues[spot.type]
      const owner=p.plan.bonus.girl===id?'他藏':p.plan.bonus.boy===id?'她藏':''
      return <button key={id} className="df-result" aria-pressed={id===focus} onClick={()=>tab(id)}>
        <i>{i+1}</i>
        <span>{p.plan.motion.includes(id)?'动作相反 · '+label.split(/[的与]/)[0]:label}
          {owner&&<em> {owner}{legacy?' ×2':''}</em>}
          {foundA&&foundB&&<small className="df-gap">相差 {(Math.abs(a!-b!)/1000).toFixed(3)} 秒</small>}</span>
        {practice?<b>{stamp(practice==='girl'?a:b)}</b>:<>
          <b className="df-girl">{foundA?stamp(a):'—'}</b><b className="df-boy">{foundB?stamp(b):'—'}</b>
          <strong>{legacy?(!end||!winner?'':winner.girl===winner.boy?(winner.girl?'平':'漏'):winner.girl?'她':'他'):(!end?'':!foundA&&!foundB?'漏':foundA&&foundB?'✓':foundA?'她':'他')}</strong>
        </>}
      </button>
    })}
    <p className="df-caption">{practice?'灰圈是漏掉的差异。':legacy?'红圈归她，蓝圈归他，紫圈为同时找到，灰圈为漏掉。':'红圈表示她先找到，蓝圈表示他先找到，紫圈为同时找到，灰圈为漏掉。'}回放中带 × 的光点是误点。{p.plan.motion.length>0?'动态目标的运动方向相反。':''}</p>
  </div>
}
