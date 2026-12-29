import type { Spirit } from './Ceremony'

// Draw just the airborne light, spray and petals. Each effect owns a bounded
// canvas and stops drawing before the settlement becomes interactive.
export function sparks(el:HTMLCanvasElement,kind:Spirit,duration:number) {
  const ctx=el.getContext('2d')
  if(!ctx)return
  const w=el.clientWidth,h=el.clientHeight
  if(!w||!h)return
  const dpr=Math.min(window.devicePixelRatio,1.65,1500/w,950/h)
  el.width=Math.round(w*dpr)
  el.height=Math.round(h*dpr)
  ctx.scale(dpr,dpr)
  const count=w<650?43:79
  const scale=Math.min(w/900,h/420,1.6)
  const air=kind==='crane',water=kind==='dragon'
  const palette=air?['#fff4f3','#fdb9bc','#ffefaf']:water?['#c0fff4','#46d7c5','#e8ba5c']:['#ffd878','#f67935','#fff1a0']
  const dots=Array.from({length:count},(_,i)=>{
    const phase=i*2.399963
    const q=Math.random()
    const speed=scale*(q*245+60)
    return {birth:Math.random()*.38,life:.42+Math.random()*.53,
      x:air?Math.random()*w:w*(.25+Math.random()*.17),y:air?Math.random()*h*.58:h*(.45+.2*Math.random()),
      vx:air?speed*.55:speed*(.65+Math.cos(phase)),
      vy:air?speed*.85:Math.sin(phase)*speed*.8-speed*.2,r:(1+q*3.7)*scale,
      hue:palette[i%3],phase}
  })
  const first=performance.now()
  let frame=0
  const draw=(now:number)=>{
    if(document.hidden || !el.isConnected)return
    const t=(now-first)/duration
    ctx.clearRect(0,0,w,h)
    if(t>=1)return
    ctx.globalCompositeOperation=air?'source-over':'lighter'
    for(const p of dots){
      const a=(t-p.birth)/p.life
      if(a<0||a>1)continue
      const s=1-(1-a)**2.2
      const x=p.x+p.vx*(air?a:s)+(water?16*scale*Math.sin(a*6+p.phase):0)
      const y=p.y+p.vy*(air?a:s)+scale*(water?150:90)*a*a
      ctx.save()
      ctx.translate(x,y)
      ctx.rotate(air?a*6+p.phase:Math.atan2(p.vy+250*a*a,p.vx))
      ctx.globalAlpha=Math.min(1,a*9,1.6*(1-a),5*(1-t))
      ctx.fillStyle=p.hue
      ctx.beginPath()
      ctx.ellipse(0,0,p.r*(air?1.8:1+1.7*(1-a)),p.r*(air?.3+Math.abs(Math.sin(6*a+p.phase)):.4),0,0,Math.PI*2)
      ctx.fill()
      if(!air && p.r>scale*3){
        ctx.globalAlpha*=.22
        ctx.beginPath();ctx.ellipse(0,0,p.r*4,p.r*1.3,0,0,Math.PI*2);ctx.fill()
      }
      ctx.restore()
    }
    frame=requestAnimationFrame(draw)
  }
  frame=requestAnimationFrame(draw)
  return ()=>cancelAnimationFrame(frame)
}
