import {
  CircleGeometry, CylinderGeometry, DirectionalLight, Group, HemisphereLight, Mesh,
  MeshBasicMaterial, MeshStandardMaterial, PerspectiveCamera, Scene, TorusGeometry,
  WebGLRenderer, type Material,
} from 'three'
import { canvas,texture } from './atlas'
import { diePair } from './dice'
import { alignCamera,clamp } from './space'
import { tumblingMs, type Dice } from '../dealer'

// A close-up of the same rigid dice and optical system used at the table.
// The well radius is in the same units as the precomputed collision ring.
function enamel() {
  const c=canvas(768,768)
  c.translate(384,384)
  const radial=c.createRadialGradient(0,0,0,0,0,383)
  radial.addColorStop(0,'#216850')
  radial.addColorStop(.68,'#13473c')
  radial.addColorStop(.716,'#06241e')
  radial.addColorStop(.73,'#5b3822')
  radial.addColorStop(.759,'#132e2d')
  radial.addColorStop(.95,'#081a1b')
  radial.addColorStop(1,'#542319')
  c.fillStyle=radial
  c.fillRect(-384,-384,768,768)
  c.strokeStyle='#c79e5d'
  c.fillStyle='#f0d59a'
  for (const r of [270,277,299,360,367]){
    c.beginPath()
    c.lineWidth=r===277?4:1.5
    c.arc(0,0,r,0,Math.PI*2)
    c.stroke()
  }
  for (let i=0;i<96;i++){
    if (i%24>1 && i%24<23) {
      c.fillRect(-1.5,-348,3,i%4?9:19)
      if(i%4===0){
        c.beginPath()
        c.arc(0,-318,3.3,0,Math.PI*2)
        c.fill()
      }
    }
    c.rotate(Math.PI/48)
  }
  c.font='bold 41px KaiTi,STKaiti,serif'
  c.textAlign='center'
  c.textBaseline='middle'
  for(const [letter,x,y] of [['竹',0,-330],['间',330,0],['雀',0,330],['馆',-330,0]] as const){
    c.fillText(letter,x,y)
  }
  return texture(c.canvas)
}

export type ThrowImage={key:string;dice:Dice;start:number;animated:boolean}
export function rollBowl(output:HTMLCanvasElement,lost:()=>void){
  const gl=output.getContext('webgl2',{antialias:true,alpha:true,powerPreference:'low-power'})
  if(!gl)return null
  const renderer=new WebGLRenderer({canvas:output,context:gl,alpha:true,antialias:true})
  const side=Math.min(576,Math.max(320,Math.ceil((output.clientWidth||288)*Math.min(2,devicePixelRatio))))
  renderer.setSize(side,side,false)
  renderer.setClearColor(0,0)
  const scene=new Scene(),cup=new Group(),camera=new PerspectiveCamera()
  alignCamera(camera,7.15,7.15)
  const lamp=new DirectionalLight('#fff5dd',2.42)
  lamp.position.set(-4,4,7)
  const edge=new DirectionalLight('#d8eafa',1.45)
  edge.position.set(5,-2,4)
  scene.add(cup,lamp,edge,new HemisphereLight('#fff9ed','#8a7052',1.55))
  const gilded=new MeshStandardMaterial({color:'#ffce78',metalness:.52,roughness:.29})
  const wood=new MeshStandardMaterial({color:'#722a16',metalness:.14,roughness:.28})
  const base=new Mesh(new CylinderGeometry(3.14,2.94,.55,96),wood)
  base.position.z=-.29
  base.rotation.x=Math.PI/2
  cup.add(base)
  const face=enamel()
  const inlay=new Mesh(new CircleGeometry(3.1,96),new MeshBasicMaterial({map:face}))
  cup.add(inlay)
  for (const [radius,z,size] of [[3.1,.026,.084],[3.04,-.32,.036],[2.93,-.53,.051],[2.32,.017,.06],[2.43,.009,.017]]){
    const band=new Mesh(new TorusGeometry(radius,size,12,112),gilded)
    band.position.z=z
    cup.add(band)
  }
  const dice=diePair(side<470?28:44)
  cup.add(dice.group)
  const fade=canvas(96,96)
  const shade=fade.createRadialGradient(48,48,3,48,48,48)
  shade.addColorStop(0,'#01060b')
  shade.addColorStop(.55,'#01060b85')
  shade.addColorStop(1,'#01060b00')
  fade.fillStyle=shade
  fade.fillRect(0,0,96,96)
  const shadow=texture(fade.canvas)
  const pools=dice.group.children.map(()=>{
    const pool=new Mesh(new CircleGeometry(1,28),new MeshBasicMaterial({map:shadow,transparent:true,depthWrite:false}))
    cup.add(pool)
    return pool
  })
  let frame=0,closed=false,current:ThrowImage|null=null
  function paint(now:number){
    if(closed)return
    const t=current?.animated?clamp((now-current.start)/tumblingMs):1
    if(current)dice.place(t,0)
    else dice.rest()
    pools.forEach((pool,i)=>{
      const p=dice.group.children[i].position
      pool.position.set(p.x+.15*p.z,p.y-.18*p.z,.006)
      pool.scale.setScalar(.87+.21*p.z)
      pool.material.opacity=.78/Math.max(1,p.z*1.53)
    })
    renderer.render(scene,camera)
    if(t<1)frame=requestAnimationFrame(step)
  }
  function step(now:number){
    try{paint(now)}catch{lost()}
  }
  return {
    show(next:ThrowImage|null) {
      if(closed)return
      cancelAnimationFrame(frame)
      if(next && next.key!==current?.key)dice.set(next.key,next.dice)
      current=next
      paint(performance.now())
    },
    dispose(){
      if(closed)return
      closed=true
      cancelAnimationFrame(frame)
      dice.group.removeFromParent()
      dice.destroy()
      const materials=new Set<Material>()
      cup.traverse(o=>{
        if(o instanceof Mesh){o.geometry.dispose();materials.add(o.material)}
      })
      materials.forEach(m=>m.dispose())
      face.dispose()
      shadow.dispose()
      renderer.dispose()
      if(!output.isConnected)renderer.forceContextLoss()
    },
  }
}
