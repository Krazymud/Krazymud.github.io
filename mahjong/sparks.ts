import type { Spirit } from './Ceremony'
import type { Pattern } from './patterns'
import { drawSpirit, halo } from './spiritActors'
import type { SpiritArt } from './spiritArt'
import { lampAge, lampCount, ramp, spiritPose, unit } from './spiritPose'

type Brush=CanvasRenderingContext2D
const tau=2*Math.PI
const colors={dragon:'#9dffe4',phoenix:'#ffba4a',crane:'#ffc6df'}
const frac=(x:number)=>x-Math.floor(x)

// Nine individually lit lotus lanterns. A brief pulse runs from the
// leftmost wick to the ninth, then the lettering is stamped into place.
function lotus(c:Brush,x:number,y:number,age:number) {
  const lit=ramp(age,0,.045)
  const pulse=lit*(1-ramp(age,.055,.21))
  c.save()
  c.translate(x,y)
  c.globalAlpha=ramp(age,-.094,0)
  c.scale(.78+.22*lit,.78+.22*lit)
  halo(c,0,-11,46+13*pulse,'#f57518',.62*lit)
  c.lineWidth=1.55
  for(let i=-2;i<=2;i++){
    c.save()
    c.rotate(.56*i)
    c.beginPath()
    c.moveTo(0,6)
    c.bezierCurveTo(-4,1,-15,-4,0,-25)
    c.bezierCurveTo(15,-4,4,1,0,6)
    c.fillStyle=lit<.3?'#541321':'#e34413'
    c.fill()
    c.strokeStyle=lit<.3?'#c78660':'#ffd866'
    c.stroke()
    c.restore()
  }
  c.globalAlpha=lit
  c.beginPath();c.ellipse(0,-20,5+pulse*2,12+6*pulse,0,0,tau)
  c.fillStyle='#fff5b2';c.fill()
  halo(c,0,-17,27,'#ffb32c',.68)
  c.fillStyle='#ffc757';c.fillRect(-10,7,20,2)
  c.restore()
}

function atmosphere(c:Brush,kind:Spirit,t:number,w:number) {
  const water=kind==='dragon',air=kind==='crane'
  const n=w<730?48:90
  for(let i=0;i<n;i++){
    // Fixed seeds keep trajectories stable through resize and frame drops.
    const seed=frac(i*.61803399),spin=i*2.399963
    const age=unit((t-frac(i*.3347)*.4)/(.48+.55*seed))
    if(age<=0 || age>=1)continue
    const radius=1-(1-age)**2
    const speed=120+340*seed
    let x=318+Math.cos(spin)*radius*speed
    let y=290+Math.sin(spin)*radius*speed-180*age
    if(water){
      x=280+Math.cos(spin)*age*speed*1.4
      y=432-(300+seed*1250)*age+1510*age*age
    }else if(air){
      x=frac(i*.372)*1140+240*age+26*Math.cos(8*age+spin)
      y=-40+age*(530+200*seed)+Math.sin(4*age+spin)*80
    }else if(t<.3){
      // Pull cinders inward toward the breast before the burst.
      const charge=1-ramp(t,0,.3)
      x+=Math.cos(spin)*charge*350
      y+=Math.sin(spin)*charge*290
    }
    const r=(1+seed*3.5)*(air?1.65:1)
    c.save()
    c.globalAlpha=Math.sin(Math.PI*age)**.55*(x>630?.35:.92)
    c.translate(x,y)
    c.rotate(air?spin+age*5:water?Math.atan2(age*4-2,Math.cos(spin)):spin)
    c.fillStyle=i%3===0?'#fff6bf':colors[kind]
    c.beginPath()
    if(air){
      c.scale(1,.25+.75*Math.abs(Math.cos(spin+age*7)))
      c.moveTo(-r,0);c.bezierCurveTo(0,-r,2*r,-r,1.5*r,0)
      c.bezierCurveTo(2*r,r,0,r,-r,0)
    }else c.ellipse(0,0,r*1.6,r*.48,0,0,tau)
    c.fill()
    c.restore()
  }
}

function scenery(c:Brush,kind:Spirit,t:number) {
  const air=kind==='crane'
  const up=ramp(t,.01,.4)
  c.save()
  c.globalCompositeOperation='lighter'
  c.lineWidth=1.4
  for(let i=0;i<4;i++){
    c.beginPath()
    if(air){
      c.globalAlpha=.6*(1-t)
      c.ellipse(305,417,48+i*45+116*t,3+i*4+8*t,0,0,tau)
    }else{
      c.globalAlpha=(.46-.075*i)*up*(1-ramp(t,.52,.91))
      const a=t*3.4+i*1.85
      c.ellipse(310,271,186+i*23,135+i*21,-.36,a,a+3.6*up)
    }
    c.strokeStyle=i%2?colors[kind]:'#ffe3a3'
    c.stroke()
  }
  c.restore()
}

export function paintVictory(c:Brush,art:SpiritArt,kind:Spirit,name:Pattern,t:number,short:boolean) {
  const pose=spiritPose(kind,t,short)
  const w=c.canvas.width,h=c.canvas.height
  const tall=h>w*.8
  c.setTransform(w/1200,0,0,h/(tall?1200:550),0,0)
  const drift=1-ramp(t,0,.76)
  c.drawImage(art.sky,-22*drift,-17*drift,(tall?1800:1200)+54*drift,(tall?825:550)+32*drift)
  c.save()
  if(tall){c.scale(1.46,1.46);c.translate(84,0)}
  scenery(c,kind,t)
  halo(c,pose.x,pose.y,270,colors[kind],.1+.35*pose.flare)
  drawSpirit(c,art.sheet,kind,pose,t)
  atmosphere(c,kind,t,w)
  c.restore()
  if(tall){
    const fade=c.createLinearGradient(0,524,0,820)
    fade.addColorStop(0,'transparent');fade.addColorStop(1,'#090d1e')
    c.fillStyle=fade
    c.fillRect(0,524,1200,676)
  }
  if(name==='九莲宝灯'){
    for(let i=0;i<9;i++){
      lotus(c,147+i*113.25,(tall?1109:464)+22*Math.sin(i*Math.PI/8),lampAge(t,i))
    }
  }
}

// The caller owns the wall clock. A slow decode or a resized viewport
// can never extend a turn or delay the settlement.
export function sparks(el:HTMLCanvasElement,art:SpiritArt,kind:Spirit,name:Pattern,start:number,duration:number){
  const ctx=el.getContext('2d')
  if(!ctx)return
  const resize=()=>{
    const w=el.clientWidth,h=el.clientHeight
    if(!w||!h)return
    const ratio=Math.min(window.devicePixelRatio||1,1.75,1536/w,768/h)
    el.width=Math.round(w*ratio)
    el.height=Math.round(h*ratio)
  }
  resize()
  const resizeObserver=new ResizeObserver(resize)
  resizeObserver.observe(el)
  let frame=0,last=0
  function draw(now:number){
    if(document.hidden || !el.isConnected)return
    const t=unit((now-start)/duration)
    if(now-last>15 || last===0){
      paintVictory(ctx!,art,kind,name,t,duration<1600)
      if(name==='九莲宝灯')el.dataset.lamps=String(lampCount(name,t))
      last=now
    }
    if(t<1)frame=requestAnimationFrame(draw)
  }
  draw(performance.now())
  return ()=>{cancelAnimationFrame(frame);resizeObserver.disconnect()}
}
