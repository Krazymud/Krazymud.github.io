import type { SpiritPose } from './spiritPose'
import { ramp } from './spiritPose'
import type { Spirit } from './Ceremony'

type Brush=CanvasRenderingContext2D
const tau=Math.PI*2

export function halo(ctx:Brush,x:number,y:number,r:number,color:string,alpha:number){
  if(alpha<=0 || r<=0)return
  ctx.save()
  ctx.globalAlpha*=alpha
  ctx.globalCompositeOperation='lighter'
  const g=ctx.createRadialGradient(x,y,0,x,y,r)
  g.addColorStop(0,color);g.addColorStop(1,'transparent')
  ctx.fillStyle=g
  ctx.fillRect(x-r,y-r,2*r,2*r)
  ctx.restore()
}

// Each quadrant is a separate painted element. Pivots are in the original
// 1254px drawing, independent of the compressed atlas and screen resolution.
function joint(c:Brush,sheet:HTMLImageElement,index:number,ax:number,ay:number,
  x:number,y:number,size:number,angle:number) {
  const d=sheet.naturalWidth/2
  const u=index%2,v=index>>1
  c.save()
  c.translate(x,y)
  c.rotate(angle)
  c.drawImage(sheet,d*u,d*v,d,d,(627*u-ax)*size,(627*v-ay)*size,627*size,627*size)
  c.restore()
}

function bird(c:Brush,s:HTMLImageElement,p:SpiritPose,fire:boolean) {
  // The far wing leads the near one slightly. Legs and train follow
  // the rump while the chest lifts independently of the downstroke.
  const w=p.wing
  if(fire){
    joint(c,s,3,1195,694,-112,61,.45,.21+.19*p.tail)
    joint(c,s,2,553,1108,12,-12,.384,-.43+.83*w+.06*p.tail)
    joint(c,s,0,388,375,0,0,.612,0)
    joint(c,s,1,1184,444,-3,-1,.474,-1.12+1.12*w)
  }else{
    joint(c,s,3,1163,754,-97,10,.34,.49+.09*p.tail)
    joint(c,s,2,546,1086,0,-23,.39,-.29+.71*w+.055*p.tail)
    joint(c,s,0,331,394,0,0,.694,0)
    joint(c,s,1,1161,513,-2,-4,.46,-1.08+1.08*w)
  }
}

function loong(c:Brush,s:HTMLImageElement,p:SpiritPose,t:number) {
  const neckX=55,neckY=-102
  const reach=ramp(t,.14,.47)
  const toss=.2*(1-reach)-.19*p.flare+.04*p.tail
  joint(c,s,1,1155,122,neckX,neckY,.73,.10*p.tail)
  joint(c,s,2,153,778,-94,-17,.345,.59-.91*reach+.12*p.tail)
  c.save()
  c.translate(neckX,neckY)
  c.rotate(toss)
  joint(c,s,0,313,323,0,0,.606,0)
  halo(c,106,-9,18,'#ffc342',.32+.61*p.flare)
  // Gold whiskers are attached to the moving muzzle, not the screen.
  c.lineCap='round'
  for(const side of [-1,1]){
    c.beginPath()
    c.moveTo(147,12)
    c.bezierCurveTo(224,-9+side*28,235,side*(94+p.tail*25),169,side*101)
    c.bezierCurveTo(104,side*113,43,side*24,-78,side*(96+15*p.tail))
    c.strokeStyle=side===1?'#ffe3a5db':'#e9a852ba'
    c.lineWidth=1.7;c.stroke()
  }
  c.restore()
  const x=144+52*reach,y=59+11*p.tail-37*reach
  halo(c,x,y,57,'#67ffde',.57+.23*p.flare)
  const orb=c.createRadialGradient(x-6,y-8,0,x,y,21)
  orb.addColorStop(0,'#fffceb');orb.addColorStop(.56,'#a1ffdf');orb.addColorStop(.89,'#129284');orb.addColorStop(1,'#ffd976')
  c.fillStyle=orb;c.beginPath();c.arc(x,y,21,0,tau);c.fill()
}

export function drawSpirit(c:Brush,s:HTMLImageElement,kind:Spirit,p:SpiritPose,t:number){
  c.save()
  c.globalAlpha=p.reveal
  c.translate(p.x,p.y)
  c.rotate(p.angle)
  c.scale(p.scale,p.scale)
  if(kind==='dragon')loong(c,s,p,t)
  else bird(c,s,p,kind==='phoenix')
  c.restore()
  if(kind==='dragon'){
    const wave=ramp(t,.1,.41)*(1-ramp(t,.53,.98))
    joint(c,s,3,1000,1080,86-26*t,535-73*wave,.51,.15*wave)
    c.save()
    c.translate(632,0)
    c.scale(-1,1)
    joint(c,s,3,1000,1080,177-42*t,580-88*wave,.53,-.08*wave)
    c.restore()
  }
}
