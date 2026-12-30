import {useContext,useEffect,useRef,useState} from 'react'
import { CastEnabled } from '../cast'
import { Icon } from '../Art'
import { detailFor,type Studio } from './preferences'
import type { Stage,Style3D } from './stage'
import { venues,type Venue } from './venues'

const ids=Object.keys(venues) as Venue[]
type Props={
  first:Venue; studio:Studio; surface:Style3D['surface']; back:(id:Venue)=>Style3D['back']
  select:(id:Venue)=>void; close:()=>void
}

export function RoomVisit({first,select,close,studio,surface,back}:Props){
  const [id,choose]=useState(first)
  const step=(by:number)=>choose(current=>ids[(ids.indexOf(current)+ids.length+by)%ids.length])
  const root=useRef<HTMLDivElement>(null)
  const output=useRef<HTMLCanvasElement>(null)
  const moving=useContext(CastEnabled)
  const travel=moving && studio.config.camera
  const detail=detailFor(studio.config.quality)
  const cover=back(id)
  useEffect(()=>{
    const host=root.current!,el=output.current!
    if(!detail)return
    let disposed=false,timer=0,engine:Stage|null=null,last=0
    el.dataset.loading='true'
    function fail(){
      clearTimeout(timer)
      delete el.dataset.ready
      delete el.dataset.loading
      engine?.dispose();engine=null
    }
    function paint(){
      clearTimeout(timer)
      if(disposed || !engine || document.hidden)return
      try{
        const now=performance.now()
        engine.visit(now,moving,travel)
        delete el.dataset.loading
        if(el.dataset.environment==='plate'){fail();return}
        el.dataset.ready='true'
        if(moving)timer=window.setTimeout(paint,Math.max(5,50-(performance.now()-now)))
        last=now
      }catch{fail()}
    }
    function resize(){if(!moving || performance.now()-last>60)paint()}
    const observer=new ResizeObserver(resize)
    observer.observe(host)
    el.addEventListener('webglcontextlost',fail)
    document.addEventListener('visibilitychange',paint)
    void import('./stage').then(async ({launch})=>{
      if(disposed)return
      const stage=await launch(host,el,detail,{venue:id,back:cover,surface,scene:venues[id].scene},fail,'visit')
      if(disposed){stage?.dispose();return}
      engine=stage
      paint()
    }).catch(fail)
    return ()=>{
      disposed=true
      document.removeEventListener('visibilitychange',paint)
      el.removeEventListener('webglcontextlost',fail)
      observer.disconnect()
      fail()
    }
  },[id,cover,surface,detail,moving,travel])
  return <section className="visit" role="group" aria-label="包间预览"
    onKeyDown={e=>{if(e.key==='ArrowRight'||e.key==='ArrowLeft'){e.preventDefault();step(e.key==='ArrowRight'?1:-1)}}}>
    <div className="visit-view" ref={root} style={{backgroundImage:'url('+venues[id].image+')'}}>
      <canvas key={id} ref={output} aria-hidden="true"/>
    </div>
    <div className="visit-bar">
      <button type="button" className="text-btn" aria-label="上一个包间" onClick={()=>step(-1)}><Icon name="arrow"/></button>
      <strong aria-live="polite">{venues[id].title}</strong>
      <button type="button" className="text-btn" aria-label="下一个包间" onClick={()=>step(1)}><Icon name="arrow"/></button>
      <button type="button" className="primary" onClick={()=>select(id)}>选用</button>
      <button type="button" autoFocus className="text-btn" aria-label="退出预览" onClick={close}><Icon name="close"/></button>
    </div>
  </section>
}
