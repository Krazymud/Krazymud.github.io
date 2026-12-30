import {
  CircleGeometry,Color, CylinderGeometry, Group, LatheGeometry, Mesh,
  MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, RepeatWrapping, Scene, SphereGeometry, Texture,
  TorusGeometry, Vector2, type Material,
} from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { canvas,texture } from './atlas'
import { woodGrain } from './materials'
import { type Venue,venues } from './venues'
import { distance,tilt,type View } from './space'
import type { Detail } from './preferences'
import type { Camera } from 'three'
export interface Interior {
  root:Group
  fit:(v:View)=>void
  focus?:(camera:Camera)=>void
  breeze?:(time:number,motion:boolean)=>void
  dispose:()=>void
}

// A quiet woven playing surface. The pattern is printed *on the mesh*, so
// its stitching, corner ornaments and rails all share exactly one projection.
export function baize(id:Venue,pattern:CanvasImageSource|undefined,detail:Detail){
  const w=1536,h=1024
  const scale=detail==='balanced'?.625:1
  const ctx=canvas(w*scale,h*scale,true)
  ctx.scale(scale,scale)
  const scene=venues[id]
  const grad=ctx.createRadialGradient(w*.47,h*.41,0,w*.5,h*.42,w*.57)
  grad.addColorStop(0,scene.felt)
  grad.addColorStop(1,'#'+new Color(scene.felt).multiplyScalar(.36).getHexString())
  ctx.fillStyle=grad;ctx.fillRect(0,0,w,h)
  if(pattern){
    ctx.save()
    // The print is part of the felt. Preserve the room's dye and use the
    // woven artwork only for the brightness of its motifs.
    ctx.globalCompositeOperation='luminosity'
    ctx.globalAlpha=id==='tea'||id==='bamboo'||id==='club'?.53:.31
    ctx.drawImage(pattern,0,0,w,h)
    ctx.restore()
  }
  // Penumbra of the window frame, built into the table's texture. No
  // screen-space overlay that could slide across the cloth as the camera pans.
  if(['tea','sea','bamboo','alley'].includes(id)){
    ctx.save()
    ctx.globalCompositeOperation='screen'
    const light=ctx.createLinearGradient(28,64,1078,557)
    for(const [p,a] of [[0,.16],[.22,.08],[.26,.008],[.28,.003],[.31,.088],[.5,.038],
      [.53,0],[.57,0],[.6,.047],[.73,.019],[.76,0],[1,0]]){
      light.addColorStop(p,'rgba(255,214,147,'+a+')')
    }
    ctx.fillStyle=light;ctx.fillRect(0,0,w,h)
    ctx.restore()
  }
  // Shadows of the recessed textile below the veneered rail.
  for(let j=1;j<22;j++){
    ctx.strokeStyle='rgba(3,12,13,'+(.215*Math.exp(-j*.16))+')'
    ctx.lineWidth=1.2;ctx.beginPath()
    ctx.roundRect(j,j,w-2*j,h-2*j,35-j*.61)
    ctx.stroke()
  }
  const image=ctx.getImageData(0,0,ctx.canvas.width,ctx.canvas.height)
  let state=19521
  for(let y=0,i=0;y<image.height;y++)for(let x=0;x<image.width;x++,i+=4){
    state=(1664525*state+1013904223)>>>0
    const d=((state>>>16)/65535-.5)*12 + ((x+2*y)%4-1.5)*1.25
    for(let j=0;j<3;j++)image.data[i+j]+=d
  }
  ctx.putImageData(image,0,0)
  ctx.strokeStyle=scene.edge;ctx.lineWidth=2
  ctx.globalAlpha=.32
  for(const k of [26,33]){
    ctx.beginPath();ctx.roundRect(k,k,w-k*2,h-k*2,24);ctx.stroke()
  }
  const floral=id==='club'||id==='alley'
  for(const xs of [1,-1])for(const ys of [1,-1]){
    ctx.save()
    ctx.translate(xs>0?0:w,ys>0?0:h);ctx.scale(xs,ys)
    ctx.globalAlpha=.52
    ctx.stroke(new Path2D('M35 102 H58 V58 H102 V35 M41 118 H69 V69 H118 V41 M44 45 H53 V53 H44Z'))
    if(floral){
      ctx.translate(73,73)
      for(let i=0;i<6;i++){
        ctx.rotate(.276)
        ctx.beginPath();ctx.moveTo(0,0);ctx.bezierCurveTo(83,-34,123,3,179,0);ctx.bezierCurveTo(91,4,79,20,0,0)
        ctx.globalAlpha=.17;ctx.stroke()
      }
    }
    ctx.restore()
  }
  ctx.globalAlpha=.095
  ctx.font='bold 32px KaiTi,STKaiti,serif'
  ctx.textAlign='center'
  ctx.fillStyle='#fff8d5'
  ctx.fillText('竹  间  雀  馆',w*.5,h*.818)
  return texture(ctx.canvas)
}

function lit(colour:string,roughness=.56,metalness=0) {
  return new MeshStandardMaterial({color:colour,roughness,metalness})
}
function vessel(host:Group,material:Material,profile:number[][]){
  const cup=new Mesh(new LatheGeometry(profile.map(([r,z])=>new Vector2(r,z)),42),material)
  cup.rotation.x=Math.PI/2
  cup.castShadow=cup.receiveShadow=true
  host.add(cup)
  return cup
}
function trim(host:Group,material:Material,r:number,height:number,radius=.025){
  const t=new Mesh(new TorusGeometry(r,radius,8,48),material)
  t.position.z=height
  host.add(t)
  return t
}

function accessory(id:Venue) {
  const host=new Group(),setting=venues[id]
  const gold=lit(setting.edge,.28,.61)
  const plate=lit(setting.cup,.23),rim=lit('#39251e',.38)
  vessel(host,rim,[[.002,.025],[1.44,.026],[1.54,.135],[1.52,.175],[1.25,.087],[.001,.086]])
  trim(host,gold,1.45,.153)
  if (id==='home'){
    const peel=lit('#ef7b18',.73),leaves=lit('#388043',.68)
    for(const [x,y,z] of [[.63,.31,.67],[-.62,.31,.67],[.02,-.59,.69],[.05,.16,1.51]]){
      const fruit=new Mesh(new SphereGeometry(.65,23,17),peel)
      fruit.scale.z=.875;fruit.position.set(x,y,z);fruit.castShadow=true
      const leaf=new Mesh(new SphereGeometry(.27,16,10),leaves)
      leaf.position.set(x+.17,y,.55+z);leaf.scale.set(1.16,.5,.15);leaf.rotation.y=.28
      host.add(fruit,leaf)
    }
    return host
  }
  const mug=id==='alley'||id==='loft'||id==='sea'
  const h=mug?1.86:1.24
  vessel(host,plate,[[.02,.1],[.57,.105],[.65,.135],[.77,.42],[.925,h-.08],[.92,h],[.855,h],[.805,.6],[.02,.26]])
  trim(host,gold,.89,h,.033)
  trim(host,gold,.843,h*.67,.018)
  const tea=new Mesh(new CircleGeometry(.84,40),lit(id==='bamboo'?'#78712e':'#672109',.135,.16))
  tea.position.z=h-.13
  host.add(tea)
  if (mug) {
    const handle=new Mesh(new TorusGeometry(.52,.111,12,28,Math.PI),plate)
    handle.position.set(.77,0,h*.56)
    handle.rotation.set(Math.PI/2,0,-Math.PI/2)
    handle.castShadow=true;host.add(handle)
  }
  if(id==='sea'){
    const lemon=new Mesh(new CylinderGeometry(.45,.45,.08,24),lit('#ffcb43'))
    lemon.position.set(-.68,.2,h+.06);lemon.rotation.z=.19
    host.add(lemon)
  }
  return host
}

function steamMap(){
  const c=canvas(96,96)
  const g=c.createRadialGradient(48,48,2,48,48,44)
  g.addColorStop(0,'rgba(250,250,255,.55)');g.addColorStop(1,'rgba(250,250,255,0)')
  c.fillStyle=g;c.fillRect(0,0,96,96)
  return texture(c.canvas)
}

// Still-camera fallback if a room's detailed asset cannot be decoded.
export function flatRoom(plate:Texture){
  const root=new Group()
  const wood=woodGrain(true)
  wood.wrapS=wood.wrapT=RepeatWrapping
  wood.repeat.set(4,5)
  const fade=canvas(8,256)
  const mask=fade.createLinearGradient(0,0,0,256)
  mask.addColorStop(0,'#000')
  mask.addColorStop(.295,'#000')
  mask.addColorStop(.406,'#fff')
  mask.addColorStop(1,'#fff')
  fade.fillStyle=mask;fade.fillRect(0,0,8,256)
  const horizon=texture(fade.canvas)
  const floor=new Mesh(new PlaneGeometry(1,1),new MeshStandardMaterial({
    map:wood,color:'#584030',roughness:.82,alphaMap:horizon,transparent:true,
  }))
  const photo=new Mesh(new PlaneGeometry(1,1),new MeshBasicMaterial({map:plate,toneMapped:false,color:'#d9dadb'}))
  photo.rotation.x=tilt+.785
  floor.receiveShadow=true
  floor.renderOrder=-1
  root.add(floor,photo)
  return {root,
    fit(v:View){
      const w=v.width,h=v.height
      floor.position.z=-h*.8
      floor.scale.set(w*5,h*7,1)
      const behind=distance(h)*2
      const width=Math.max(w,h*16/9)*3.48
      photo.scale.set(width,width*9/16,1)
      photo.position.set(0,v.cy+Math.sin(photo.rotation.x)*behind,.266*h-Math.cos(photo.rotation.x)*behind)
    },
    dispose(){
      root.removeFromParent()
      floor.geometry.dispose();floor.material.dispose();photo.geometry.dispose();photo.material.dispose()
      wood.dispose();horizon.dispose();plate.dispose()
    },
  }
}

export function furnish(scene:Scene,id:Venue,environment:Interior,detail:Detail){
  const setting=venues[id],room=new Group()
  const spatial=!!environment.focus
  scene.add(environment.root)
  const leg=new Mesh(new RoundedBoxGeometry(1,1,1,2,.05),lit('#261b15',.28))
  const base=new Mesh(new RoundedBoxGeometry(1,1,1,2,.055),lit(setting.wood,.31))
  const brass=lit(setting.edge,.32,.69)
  const trimWood=woodGrain()
  base.material.map=trimWood
  leg.material.color.set(setting.wood).multiplyScalar(.6)
  leg.material.map=trimWood
  const apron=[-.96,-2.82].map(()=>{
    const r=new Mesh(new RoundedBoxGeometry(1,1,.019,1,.008),brass)
    room.add(r)
    return r
  })
  base.castShadow=leg.castShadow=true
  room.add(leg,base)
  const cup=accessory(id)
  const vapour=steamMap()
  const warm=id!=='home' && id!=='sea' && detail==='ultra'
  const cloud=Array.from({length:warm?5:0},()=>{
    const s=new Mesh(new PlaneGeometry(1,1),new MeshBasicMaterial({map:vapour,transparent:true,
      opacity:.15,depthWrite:false,toneMapped:false}))
    s.renderOrder=3;cup.add(s);return s
  })
  room.add(cup)
  scene.add(room)
  return {
    focus:environment.focus,
    fit(v:View) {
      const h=v.height,unit=v.unit
      environment.fit(v)
      base.scale.set(v.half*1.98,v.far-v.near-.36*unit,unit*3)
      base.position.set(0,(v.far+v.near)/2,-1.84*unit)
      const pedestal=spatial?.76:.82
      leg.scale.set(5.4*unit,5.4*unit,h*pedestal)
      leg.position.set(0,v.cy,-pedestal*.5*h)
      for (const [i,r] of apron.entries()){
        r.position.set(0,(v.far+v.near)*.5,(i?-2.82:-.96)*unit)
        r.scale.set(v.half*(spatial?1.943:1.983),v.far-v.near-(spatial?.85:.33)*unit,unit*3.2)
      }
      cup.scale.setScalar(unit*.87)
      cup.position.set(v.half-v.rail-1.63*unit,v.far-v.rail-2.97*unit,0)
      cup.rotation.z=-.43
      cup.visible=v.half>unit*15.7
    },
    breeze(t:number,motion:boolean){
      environment.breeze?.(t,motion)
      cloud.forEach((p,i)=>{
        const u=(t*.00033+i/5)%1
        p.visible=motion
        p.position.set(Math.sin(u*5+t*.002)*u*.42,Math.cos(t*.001+i)*.11,1.57+2.93*u)
        p.rotation.x=.5
        p.scale.set(.45+u,.8+u,1)
        p.material.opacity=Math.sin(Math.PI*u)*.24
      })
    },
    dispose(){
      const mats=new Set<Material>()
      room.traverse(el=>{if(el instanceof Mesh){el.geometry.dispose();mats.add(el.material)}})
      mats.forEach(m=>m.dispose())
      environment.dispose()
      vapour.dispose();trimWood.dispose();room.removeFromParent()
    }
  }
}
