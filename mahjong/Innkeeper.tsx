import { useEffect, useRef, type ReactNode } from 'react'
import { actMs, hostPose, type HostAct, type HostPose } from './hostPose'
import art from './art/cast/keeper.webp'
import counter from './art/cast/counter.webp'

type Ctx = CanvasRenderingContext2D

// Each part has an independent rigid transform. Coordinates inside the
// cutout sheet are in source pixels. The stage is 800 units wide.
function paint(ctx:Ctx, sheet:HTMLImageElement, p:HostPose, clock:number, act:HostAct) {
  ctx.clearRect(0,0,800,680)
  // Joint positions are authored in the original sheet's coordinate system.
  const q=sheet.naturalWidth/1536
  const rise=-5*p.breath
  function part(sx:number,sy:number,w:number,h:number,ax:number,ay:number,
    x:number,y:number,size:number,angle:number) {
    ctx.save()
    ctx.translate(x,y)
    ctx.rotate(angle)
    ctx.drawImage(sheet,sx*q,sy*q,w*q,h*q,(sx-ax)*size,(sy-ay)*size,w*size,h*size)
    ctx.restore()
  }
  // Tail sweeps behind the shoulder, the two sleeves overlap the brocade.
  part(1024,512,512,512,1190,926,204,548,.75,-.54+p.tail*.22)
  part(1024,0,512,504,1260,126,392,310+rise,.91,.01*p.breath)
  const headX=393+p.turn*17
  const headY=312+rise+39*p.nod
  const angle=.245*p.turn+.045*p.nod+.025*p.ear
  ctx.save()
  ctx.translate(headX,headY)
  ctx.rotate(angle)
  ctx.scale(.91,.91)
  ctx.translate(-276,-353)
  const smile=(act==='sip'||act==='nap') && p.blink>.48
  if(smile)ctx.drawImage(sheet,521*q,0,503*q,504*q,23,-1,503,504)
  else {
    ctx.drawImage(sheet,0,0,521*q,504*q,0,0,521,504)
    // During a short blink only swap the two eyelid cels. The open
    // smiling mouth does not switch pose every time an eyelid closes.
    if(p.blink>.42){
      ctx.beginPath()
      ctx.ellipse(255,277,58,23,-.05,0,Math.PI*2)
      ctx.moveTo(432,237)
      ctx.ellipse(390,239,43,42,-.22,0,Math.PI*2)
      ctx.clip()
      ctx.drawImage(sheet,521*q,0,503*q,504*q,23,0,503,504)
    }
  }
  ctx.restore()
  // Fold the left elbow out from the waist, then turn the paw at the wrist.
  const elbowX=304-57*p.wave, elbowY=474-79*p.wave+rise
  const pawAngle=-1.02+1.17*p.wave+.29*p.wrist
  part(0,512,512,512,321,852,elbowX,elbowY,.66,pawAngle)
  // Attach the rim to a point on the moving muzzle during contact. The
  // tilt is about that point, keeping the cup at the lips as the head nods.
  const lipX=headX+.91*(80*Math.cos(angle)+31*Math.sin(angle))
  const lipY=headY+.91*(80*Math.sin(angle)-31*Math.cos(angle))
  const cupX=541+(lipX-541)*p.cup+14*Math.sin(p.cup*Math.PI)
  const cupY=417+rise+(lipY-417-rise)*p.cup
  part(512,512,512,512,617,570,cupX,cupY,.62,-.28*p.tilt)
  ctx.save()
  ctx.translate(cupX+10,cupY)
  ctx.lineCap='round'
  for(let i=0;i<3;i++){
    const age=(clock/1690+i/3)%1
    const h=84*age
    const drift=Math.sin(age*4+i*1.7)*9
    ctx.beginPath()
    ctx.moveTo(14*i-12,-6-h)
    ctx.bezierCurveTo(12*i-26+drift,-h-24,12*i+4+drift,-h-26,10*i-12,-h-49)
    ctx.strokeStyle='rgba(255,251,227,'+(p.steam*Math.sin(age*Math.PI)*.69)+')'
    ctx.lineWidth=2+3*age
    ctx.stroke()
  }
  ctx.restore()
  if(p.sleep>.01){
    const r=32*p.sleep
    const x=lipX+43+r*.63,y=lipY-32-r*.55
    const glow=ctx.createRadialGradient(x-r*.18,y-r*.27,r*.2,x,y,r)
    glow.addColorStop(0,'#f2ffff18');glow.addColorStop(.82,'#9bded76d');glow.addColorStop(1,'#e0fffbdc')
    ctx.fillStyle=glow
    ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill()
    ctx.beginPath();ctx.arc(x,y,r*.73,3.6,4.38)
    ctx.strokeStyle='#fffdea';ctx.lineWidth=r*.10;ctx.stroke()
  }
}

const actions=['wave','sip','nap'] as const

export function Innkeeper({children,paused,onMissing}:{
  children:ReactNode;paused:boolean;onMissing:()=>void
}) {
  const ref=useRef<HTMLButtonElement>(null)
  const canvas=useRef<HTMLCanvasElement>(null)
  const controls=useRef<{next:()=>void;pause:(value:boolean)=>void} | null>(null)
  const failure=useRef(onMissing)
  useEffect(()=>{failure.current=onMissing},[onMissing])
  useEffect(()=>{
    const button=ref.current!,el=canvas.current!
    const context=el.getContext('2d')
    if(!context){failure.current();return}
    const ctx=context
    const sheet=new Image()
    sheet.src=art
    let disposed=false,ready=false,blocked=false,visible=true
    let act:HostAct='wave',index=0,age=0,clock=0,last=0,raf=0
    let pose=hostPose(act,0,0),handover:HostPose|undefined
    function change(next:HostAct) {
      handover=pose
      act=next
      age=0
      button.dataset.hostAct=act
    }
    const advance=()=>{
      index=(index+1)%actions.length
      change(actions[index])
    }
    function render(now:number) {
      raf=requestAnimationFrame(render)
      if(last && now-last<(act==='idle'?48:30))return
      const delta=last?Math.min(85,now-last):0
      last=now
      clock+=delta
      age+=delta
      if(age>=actMs[act]){
        if(act==='idle')advance()
        else change('idle')
      }
      pose=hostPose(act,age,clock)
      if(handover && age<310){
        const a=age/310
        const ease=a*a*(3-2*a)
        for(const k of Object.keys(pose) as (keyof HostPose)[]){
          pose[k]=handover[k]+(pose[k]-handover[k])*ease
        }
      }else handover=undefined
      paint(ctx,sheet,pose,clock,act)
    }
    function sync(){
      cancelAnimationFrame(raf)
      last=0
      if(!blocked && visible && !document.hidden && ready && !disposed)raf=requestAnimationFrame(render)
    }
    function size(){
      const w=Math.min(1100,Math.ceil(el.clientWidth*Math.min(devicePixelRatio,2)))
      if(!w || !ready || w===el.width)return
      el.width=w
      el.height=Math.ceil(w*.85)
      ctx.setTransform(w/800,0,0,w/800,0,0)
      paint(ctx,sheet,pose,clock,act)
    }
    const ro=new ResizeObserver(size)
    ro.observe(el)
    const io=typeof IntersectionObserver==='undefined'?null:new IntersectionObserver(entries=>{
      visible=entries[0].isIntersecting
      sync()
    })
    io?.observe(button)
    document.addEventListener('visibilitychange',sync)
    controls.current={next:advance,pause(v){blocked=v;sync()}}
    void sheet.decode().then(()=>{
      if(disposed)return
      ready=true
      size()
      button.dataset.hostAct=act
      sync()
    }).catch(()=>{if(!disposed)failure.current()})
    return ()=>{
      disposed=true
      controls.current=null
      cancelAnimationFrame(raf)
      document.removeEventListener('visibilitychange',sync)
      ro.disconnect()
      io?.disconnect()
    }
  },[])
  useEffect(()=>controls.current?.pause(paused),[paused])
  return <div className="keeper-stage">
    <button type="button" className="innkeeper" ref={ref} title="点一点小熊猫掌柜"
      aria-label="和小熊猫掌柜打招呼" onClick={()=>controls.current?.next()}>
      <canvas ref={canvas} aria-hidden="true"/>
    </button>
    <img className="tea-counter" src={counter} alt="" onError={onMissing}/>
    {children}
  </div>
}
