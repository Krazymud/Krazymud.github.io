import { expressions,gestures,type Reaction } from './protocol'
import gifts from './art/rooms/gifts.webp'
import stickers from './art/rooms/stickers.webp'
import { measure,type Point } from './salon/space'

const cards:Record<keyof typeof expressions|keyof typeof gestures,number>={
  smile:0,wow:1,think:2,sigh:3,bravo:4,luck:5,tea:1,flower:2,clap:3,cheer:4,
}
export const giftMs=2300
export function card(kind:Reaction) {
  if(!Object.hasOwn(cards,kind))return
  const slot=cards[kind as keyof typeof cards]
  const icon=Object.hasOwn(expressions,kind)
  return {slot,icon,src:icon?stickers:gifts}
}
const clamp=(t:number)=>Math.min(1,Math.max(0,t))
const ease=(t:number)=>{const x=clamp(t);return x*x*(3-2*x)}
const tau=2*Math.PI
const bound=(x:number,lo:number,hi:number)=>Math.max(lo,Math.min(hi,x))

// Use board-local CSS pixels for both endpoints, including a device rotated
// by CSS. Park the gift to the inside of the avatar and clear of the hand.
export function arrival(p:Point,w:number,h:number,top:number,bottom:number,r:number,lane:number) {
  const dir=p.x<w/2?1:-1
  const x=p.x+dir*r*(1.25+lane*.96)
  return {x:bound(x,Math.max(71,r),w-Math.max(71,r)),
    y:bound(p.y+(p.y<h*.5?.39:-.42)*r,top+.88*r,bottom-.84*r-18)}
}
export function giftPath(from:Point,to:Point,t:number,ceiling:number){
  if(t>=.347)return to
  const u=ease(t/.347)
  const dx=to.x-from.x,dy=to.y-from.y
  const lift=Math.min(104,Math.hypot(dx,dy)*.24)
  const arc=Math.sin(Math.PI*u)
  return {x:from.x+dx*u,y:Math.max(ceiling,from.y+dy*u-arc*lift)}
}

type Brush=CanvasRenderingContext2D
function draw(c:Brush,sheet:HTMLImageElement,kind:Reaction,slot:number,t:number,far:number){
  c.clearRect(-120,-120,240,240)
  function image(i:number,x:number,y:number,size:number,angle=0,side=1){
    c.save();c.translate(x,y);c.rotate(angle);c.scale(side,1)
    const cell=sheet.naturalWidth/3
    c.drawImage(sheet,i%3*cell,Math.floor(i/3)*cell,cell,cell,-size/2,-size/2,size,size)
    c.restore()
  }
  function burst(u:number,petals=false){
    if(u<=0 || u>=1)return
    for(let i=0;i<16;i++){
      const a=i*2.4,r=(46+31*(i%5)/4)*(1-(1-u)**2)
      const x=r*Math.cos(a),y=r*Math.sin(a)+57*u*u-23*u
      c.save()
      c.globalAlpha=Math.min(1,u*14,(1-u)*3)
      if(petals && i%3===0)image(5,x,y,17,a+5*u)
      else{
        c.translate(x,y);c.rotate(a+u*6)
        c.fillStyle=petals?'#ffb7cc':['#fff3ab','#ff8064','#76ffcf','#ffcf42'][i%4]
        c.fillRect(-2,-4,4,8)
      }
      c.restore()
    }
  }
  const arc=Math.sin(Math.PI*clamp(t/.347))
  const pop=Math.sin(Math.PI*clamp((t-.33)/.19))
  c.save()
  const enter=.62+.38*ease(t/.14)
  c.scale(enter,enter)
  if(kind==='tea'){
    // Pivot about the spout, then pour into the receiving cup.
    const reach=ease((t-.22)/.16)*(1-ease((t-.65)/.14))
    const pour=ease((t-.33)/.095)*(1-ease((t-.57)/.085))
    const drop=20*reach
    image(1,0,drop,91+6*pop)
    c.save();c.globalAlpha=reach
    c.translate(0,drop)
    if(pour>.01){
      c.lineWidth=4.3*pour;c.lineCap='round';c.strokeStyle='#ffdf8f'
      c.beginPath();c.moveTo(-8,-53);c.quadraticCurveTo(-3,-46,-2,-18);c.stroke()
      c.strokeStyle='#fff4dd';c.lineWidth=1.4
      c.beginPath();c.ellipse(-1,-18,5+10*((t*15)%1),2.8,0,0,tau);c.stroke()
    }
    c.translate(-8,-53);c.rotate(.8*pour)
    image(0,-31,14,77)
    c.restore()
    for(let j=-1;j<=1;j++){
      c.beginPath();c.lineWidth=1.6;c.strokeStyle='rgba(255,248,201,'+(.84*(1-reach))+')'
      const x=j*8,y=drop-25
      c.moveTo(x,y);c.bezierCurveTo(x+14,y-14,x-11,y-16,x+Math.sin(23*t+j)*7,y-35);c.stroke()
    }
  }else if(kind==='clap'){
    const hit=ease((t-.29)/.09)*(1-ease((t-.395)/.15))+.88*ease((t-.52)/.08)*(1-ease((t-.61)/.13))
    for(const s of [-1,1])image(3,s*(54-22*hit),7-12*hit,84,-s*(.08+.37*hit),-s)
    burst((t-.374)/.225);burst((t-.598)/.287)
  }else if(kind==='flower'){
    burst((t-.32)/.56,true)
    image(2,0,2-9*pop,87+10*pop,(arc*.22+Math.sin(t*12)*.065)*far)
  }else if(kind==='cheer'){
    image(4,-13*far,15+8*pop,72,far*(.21*arc+.21*pop),far)
    c.translate(12*far,-17)
    burst((t-.317)/.385)
    burst((t-.486)/.375)
  }else{
    const accent=kind==='think'?-.16:kind==='sigh'?.085:.13
    image(slot,0,kind==='sigh'?10*pop:-9*pop,89+6*pop,accent*(arc+Math.sin(13*t)*.43))
    if(kind==='luck'||kind==='bravo')burst((t-.29)/.455)
  }
  c.restore()
}

export function presentGift(host:HTMLElement,canvas:HTMLCanvasElement,from:number,to:number|null,
    kind:Reaction,animated:boolean,lane:number) {
  const root=host.closest<HTMLElement>('.app')!
  const info=card(kind)
  const ctx=animated && info?canvas.getContext('2d'):null
  const sheet=new Image()
  if(ctx && info)sheet.src=info.src
  let raf=0
  let a:Point,b:Point,top:number
  let frame=0
  const start=performance.now()
  function place(t:number){
    const pos=animated && ctx?giftPath(a,b,t,top):b
    host.style.left=pos.x+'px';host.style.top=pos.y+'px'
  }
  function align(){
    const w=root.clientWidth,h=root.clientHeight
    const locate=measure(root)
    const point=(seat:number)=>{
      const target=root.querySelector('[data-player="'+seat+'"] .portrait')
      return target?locate(target):{x:w/2,y:h/2}
    }
    const radius=bound(Math.min(h*.144,w*.101),35,92)
    top=(root.querySelector<HTMLElement>('.top')?.offsetHeight??0)+7
    const hand=root.querySelector<HTMLElement>('.hand')
    const bottom=hand?locate(hand).y-.5*hand.offsetHeight:h
    a=point(from)
    b=arrival(point(to??from),w,h,top,bottom,radius,lane)
    host.style.setProperty('--gift-size',radius+'px')
    place((performance.now()-start)/giftMs)
  }
  function paint(now:number){
    const t=clamp((now-start)/giftMs)
    if(document.hidden||!host.isConnected)return
    if(now-frame>=16 && ctx && info){
      frame=now
      place(t)
      host.style.opacity=String(Math.min(ease(t/.056),ease((1-t)/.126)))
      if(sheet.complete && sheet.naturalWidth){
        draw(ctx,sheet,kind,info.slot,t,b.x>root.clientWidth/2?-1:1)
        host.dataset.painted='true'
      }
    }
    if(t<1)raf=requestAnimationFrame(paint)
  }
  align()
  const watch=new ResizeObserver(align)
  watch.observe(root)
  window.addEventListener('resize',align)
  if(ctx){
    ctx.setTransform(1.5,0,0,1.5,180,180)
    raf=requestAnimationFrame(paint)
  }
  return ()=>{
    cancelAnimationFrame(raf);watch.disconnect()
    window.removeEventListener('resize',align)
    host.style.removeProperty('opacity')
    delete host.dataset.painted
  }
}
