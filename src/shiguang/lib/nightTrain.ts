// A continuous railway landscape. Scenery is in world coordinates, while
// scrapbook elements enter and leave independently at each stop.
type Ctx = CanvasRenderingContext2D
const tau = Math.PI * 2
const seed = (n: number) => {
  const x = Math.sin(n * 123.47 + 23.2) * 43357.1
  return x - Math.floor(x)
}
function circle(c: Ctx, x: number, y: number, r: number, color: string) {
  c.fillStyle = color
  c.beginPath()
  c.arc(x, y, r, 0, tau)
  c.fill()
}
function shape(c: Ctx, points: number[], fill: string) {
  c.beginPath()
  c.moveTo(points[0], points[1])
  for (let i = 2; i < points.length; i += 2) c.lineTo(points[i], points[i + 1])
  c.closePath()
  c.fillStyle = fill
  c.fill()
}
function glow(c: Ctx, x: number, y: number, radius: number, tint: string) {
  const a = c.createRadialGradient(x, y, 0, x, y, radius)
  a.addColorStop(0, tint + '90')
  a.addColorStop(.28, tint + '33')
  a.addColorStop(1, tint + '00')
  c.fillStyle = a
  c.fillRect(x - radius, y - radius, radius * 2, radius * 2)
}
function star(c: Ctx, x: number, y: number, size: number) {
  shape(c, [x,y-size*1.4,x+size*.25,y-size*.25,x+size,y,x+size*.25,y+size*.25,
    x,y+size*1.4,x-size*.25,y+size*.25,x-size,y,x-size*.25,y-size*.25], '#ffedbc')
}

function carriage(c: Ctx, lead: boolean, t: number, pair: boolean) {
  const rect = (x: number, y: number, w: number, h: number, color: string) => {
    c.fillStyle=color; c.fillRect(x,y,w,h)
  }
  const ink = '#152136'
  rect(-7,-32,22,15,ink)
  for (const x of [34,61,184,211]) {
    circle(c,x,-11,11,ink)
    circle(c,x,-11,6,'#535067')
    circle(c,x+3*Math.cos(t*9),-11+3*Math.sin(t*9),2,'#c48767')
  }
  c.save()
  c.translate(0,Math.sin(t * 4)*.75)
  c.beginPath()
  c.moveTo(0,-17)
  c.lineTo(0,-87)
  c.quadraticCurveTo(0,-97,12,-97)
  c.lineTo(220,-97)
  c.quadraticCurveTo(244,-97,249,lead?-62:-82)
  c.lineTo(249,-17)
  c.closePath()
  c.fillStyle='#f7d5a1'
  c.fill()
  c.strokeStyle=ink
  c.lineWidth=4
  c.stroke()
  c.clip()
  rect(0,-100,250,12,'#35616c')
  rect(0,-50,250,34,'#24616a')
  rect(0,-46,250,3,'#eaa367')
  rect(0,-26,250,9,'#153c50')
  for (let i=0;i<6;i++) {
    const x = 9+i*40
    rect(x,-82,32,28,'#623a36')
    rect(x+2,-80,28,24,i % 3===1?'#ffe2a2':'#ffbf72')
    rect(x+2,-80,28,4,'#d07654')
    rect(x+4,-78,5,18,'#fff5c5')
    if (i===2 && pair) {
      // Two tiny silhouettes lean towards each other in the lit compartment.
      const d = 1.6 * Math.sin(t * 1.5)
      for(const [px,dy] of [[x+10+d,0],[x+23-d,-2]]) {
        circle(c,px,-65+dy,4.7,ink)
        circle(c,px,-56,6.5,ink)
      }
    } else if (i===1 || i===4) {
      rect(x,-54,32,34,'#174856')
      rect(x+15,-82,2,62,'#61484a')
    }
  }
  if (lead) {
    rect(232,-85,20,32,'#213043')
    rect(228,-40,22,8,'#ffe58b')
  }
  c.restore()
  rect(78,-102,42,6,ink)
  rect(158,-102,21,6,ink)
  if (lead) {
    const light=c.createLinearGradient(246,0,412,0)
    light.addColorStop(0,'#fff4bba6')
    light.addColorStop(1,'#fff4bb00')
    c.fillStyle=light
    c.beginPath()
    c.moveTo(246,-39);c.lineTo(412,-68);c.lineTo(412,0);c.lineTo(246,-31);c.fill()
    glow(c,249,-35,42,'#ffc361')
    circle(c,248,-35,4,'#fff9b7')
  }
}

export function paintJourney(c: Ctx, w: number, h: number, time: number, progress: number) {
  const tall = w < h
  const unit = Math.min(w/870, h/720)
  const rail = h * (tall ? .865 : .842)
  const horizon=h*.64
  const dusk = .5 + .5*Math.cos(progress*Math.PI)
  const sky = c.createLinearGradient(0,0,0,horizon*1.2)
  sky.addColorStop(0, '#101c3c')
  sky.addColorStop(.38, '#384675')
  sky.addColorStop(.72, `hsl(${255+80*dusk} 34% ${47+20*dusk}%)`)
  sky.addColorStop(.97, `hsl(${350+39*dusk} 88% ${74+6*dusk}%)`)
  c.fillStyle=sky
  c.fillRect(0,0,w,h)
  const mx=w*.834, my=h*(tall?.125:.195)+Math.sin(progress*Math.PI)*-12
  glow(c,mx,my,163*unit,'#ffd090')
  circle(c,mx,my,49*unit,'#ffedb7')
  for(let i=1;i<=102;i++) {
    const x=seed(i)*w, y=seed(i+145)*h*.56
    c.globalAlpha=.57+.38*Math.sin(time*(1+seed(i))+i)
    if(i%13===0) star(c,x,y,7*unit)
    else circle(c,x,y,(1+seed(i+19))*unit,'#fff4d9')
  }
  c.globalAlpha=1
  const flight = (time+1.8)%6
  if(flight<1.4) {
    const x=w*.69-flight*245, y=h*.04+flight*100
    c.globalAlpha=Math.sin(Math.PI*flight/1.4)
    shape(c,[x,y,x+125,y-54,x+1,y+3],'#fff5d1a6')
    star(c,x,y,5)
    c.globalAlpha=1
  }
  // Soft horizontal cloud banks, then three mountain ranges on different planes.
  for(let i=0;i<18;i++) {
    const x=(seed(i+59)*(w+520)+time*(2+i%3))%(w+520)-260
    const y=h*(.23+seed(291+i)*.37)
    shape(c,[x,y,x+60,y-3,x+85,y-9,x+135,y-8,x+160,y-3,x+268,y+2,x+155,y+4],'#ffb59932')
  }
  for(let j=0;j<3;j++) {
    c.fillStyle=['#795e82','#4c4f75','#303b60'][j]
    c.beginPath()
    c.moveTo(0,h)
    for(let x=0;x<=w+12;x+=12) {
      const u=x+time*[9,20,42][j]
      const y=horizon+(j-1)*h*.055+unit*(31*Math.sin(u/146+j*4)+21*Math.sin(u/77+j)+9*Math.sin(u/41)+4*Math.cos(u/9))
      c.lineTo(x,y)
    }
    c.lineTo(w,h)
    c.fill()
  }
  const lake=c.createLinearGradient(0,horizon,0,h)
  lake.addColorStop(0,'#855b72'); lake.addColorStop(.46,'#414569'); lake.addColorStop(1,'#14243e')
  c.fillStyle=lake
  c.fillRect(0,h*.698,w,h*.302)
  for(let i=0;i<74;i++) {
    const n=i+Math.floor(time*50/28)
    const x=i*28-time*50%28
    if(x>w+35) break
    const y=h*.7-12-seed(n)*32
    c.fillStyle='#253351'
    c.fillRect(x,y,32,h*.7-y+1)
    shape(c,[x-3,y,x+14,y-12,x+34,y], '#253351')
    for(let k=0;k<3;k++){
      if(seed(7*n+k)>.55) {
        c.fillStyle='#ffd192'
        c.fillRect(x+4+8*k,y+5,4,6)
        c.fillStyle='#ffc48461'
        c.fillRect(x+4+8*k,h*.71+Math.sin(n+time*2)*3,10,3)
      }
    }
  }
  // Bridge arches and sleepers flow past the moving train.
  const speed = time*120
  for (let i=-1; i<w/206+1; i++) {
    const x=206*i-speed%206
    c.fillStyle='#18223c'
    c.beginPath()
    c.moveTo(x,rail); c.lineTo(x+207,rail);c.lineTo(x+207,h);c.lineTo(x+191,h)
    c.bezierCurveTo(x+185,rail-7,x+21,rail-7,x+15,h);c.lineTo(x,h);c.fill()
    c.fillStyle='#35405b'
    c.fillRect(x,rail+20,7,h-rail)
  }
  c.fillStyle='#121c34'
  c.fillRect(0,rail,w,16)
  c.fillStyle='#b18177'
  c.fillRect(0,rail,w,3)
  const size=tall?.88:1
  const head=w*(.78+.073*Math.sin(time*.29)) + 6*Math.sin(time)
  c.save()
  c.translate(head,rail)
  c.scale(size,size)
  for(let i=0;i<3;i++){
    c.save()
    c.translate(-250-258*i,0)
    carriage(c,i===0,time+i*.34,i===0)
    c.restore()
  }
  c.restore()
  for(let i=-1;i< w/448+1;i++){
    const x=i*448-speed%448
    c.fillStyle='#141e36'
    c.fillRect(x,rail-110*unit,7*unit,116*unit)
    c.fillRect(x,rail-110*unit,27*unit,6*unit)
    glow(c,x+24*unit,rail-99*unit,41*unit,'#ffad60')
    circle(c,x+24*unit,rail-99*unit,6*unit,'#ffdc87')
  }
  for (let i=0;i<w/21+3;i++) {
    const x = i*21 - time*211%21
    const v = seed(i+Math.floor(time*211/21))
    const y = h - (7+v*48)*unit
    shape(c,[x-24,h,x,y,x+23,h], '#0e1a2d')
    if (v>.7) circle(c,x,y+12,3,'#f3b780')
  }
  for (let i=0;i<25;i++) {
    const x=(w+seed(i+24)*w-time*28%w)%w
    const y=h*(.82+.18*seed(i+211)) + Math.sin(time*2+i)*16
    c.globalAlpha=.55+.4*Math.sin(i*12+time*2)
    circle(c,x,y,2.5*unit,'#ffe5a1')
  }
  c.globalAlpha=1
}
