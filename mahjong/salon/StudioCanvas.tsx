import {useEffect,useLayoutEffect,useRef,type RefObject} from 'react'
import type { Feed,Stage } from './stage'
import {detailFor,type Studio} from './preferences'
import {labels} from './intro'

type Props=Omit<Feed,'config'>&{
  field:RefObject<HTMLElement|null>;studio:Studio;picked:number;order:number[]
}
export function StudioCanvas({field,studio,style3d,room,picked,order,intro,sound,motion,release,present}:Props){
  const output=useRef<HTMLCanvasElement>(null)
  const stage=useRef<Stage|null>(null)
  const {setStatus,config}=studio
  const latest=useRef<Feed>({room,style3d,config,intro,sound,motion,present})
  const detail=detailFor(config.quality)
  const t=room.table!
  const preparing=studio.status==='off'||studio.status==='loading'
  const action=t.history.length
  const current=t.handId
  const hand=t.players[room.you].hand.join('.')
  const positions=order.join('.')
  const commands=t.choices.map(c=>c.kind).join()
  const failure=useRef<()=>void>(()=>{})
  useLayoutEffect(()=>{latest.current={room,style3d,config,intro,sound,motion,release,present}})
  useLayoutEffect(()=>{
    try{stage.current?.paint(latest.current)}catch{failure.current()}
  },[current,hand,action,picked,positions,commands,t.remaining,t.turn,t.drawn,room.paused,
    style3d.back,style3d.surface,intro.start,motion,config])
  useLayoutEffect(()=>{
    try{stage.current?.tick(latest.current.room)}catch{failure.current()}
  },[room.seconds])
  useEffect(()=>{
    const root=field.current,el=output.current
    if(!root||!el)return
    let closed=false,frame=0
    const clear=()=>{
      delete root.dataset.rendered
      delete root.dataset.proportion
      root.querySelector<HTMLElement>('.hand')?.style.removeProperty('--hand-zoom')
      stage.current?.dispose()
      stage.current=null
    }
    if(!detail){clear();setStatus('off');return}
    const failed=()=>{
      if(closed)return
      closed=true
      clear()
      setStatus('unavailable')
    }
    failure.current=failed
    function repaint() {
      if(closed || !stage.current || !root || document.hidden)return
      try {
        stage.current.paint(latest.current,true)
        root.dataset.rendered=detail!
      } catch {failed()}
    }
    const later=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(repaint)}
    const fallbackTimer=window.setTimeout(()=>{if(!stage.current)failed()},4900)
    const ro=new ResizeObserver(later)
    ro.observe(root)
    for (const el of root.querySelectorAll('.stage,.dock,.hand'))ro.observe(el)
    window.addEventListener('resize',later)
    const visibility=()=>{if(document.hidden)stage.current?.suspend();else later()}
    document.addEventListener('visibilitychange',visibility)
    el.addEventListener('webglcontextlost',failed)
    setStatus('loading')
    void import('./stage').then(async ({launch})=>{
      if(closed)return
      const engine=await launch(root,el,detail,style3d,failed)
      if(!engine)return
      if(closed){engine.dispose();return}
      window.clearTimeout(fallbackTimer)
      stage.current=engine
      repaint()
      if(!closed)setStatus(detail)
    }).catch(failed)
    return ()=>{
      closed=true
      window.clearTimeout(fallbackTimer)
      ro.disconnect()
      window.removeEventListener('resize',later)
      document.removeEventListener('visibilitychange',visibility)
      el.removeEventListener('webglcontextlost',failed)
      cancelAnimationFrame(frame)
      clear()
    }
  },[field,detail,style3d.scene,style3d.venue,setStatus])
  return <>
    {detail && <canvas aria-hidden="true" className="physical-table" key={String(detail)+style3d.scene+style3d.venue} ref={output}/>}
    {intro.start && <div className="machine-intro">
      <div className="deal-state" role="status">
        <span>{preparing?'准备牌桌':labels[intro.beat]}</span>
        {intro.beat===5 && t.dice && <strong>{t.dice[0]} + {t.dice[1]} 点</strong>}
        <progress value={preparing?0:intro.beat+1} max="8"/>
      </div>
      <button className="skip-deal secondary" type="button" onClick={intro.skip}>跳过开场</button>
    </div>}
  </>
}
