import {
  ACESFilmicToneMapping, AmbientLight, Color, DirectionalLight, EquirectangularReflectionMapping,
  HemisphereLight, Mesh, MeshStandardMaterial, PCFShadowMap, Scene, WebGLRenderer,
  type Texture,
} from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import type { Setting } from './venues'
import type { Detail } from './preferences'
import { canvas,texture } from './atlas'
import type { View } from './space'

// A small local light probe for window strips and a warm ceiling softbox.
function probe(){
  const c=canvas(512,256)
  const grad=c.createLinearGradient(0,0,0,256)
  for(const [i,col] of ['#dddbd3','#bdc1bd','#587075','#4e3932','#292126'].entries())grad.addColorStop(i/4,col)
  c.fillStyle=grad
  c.fillRect(0,0,512,256)
  for(const x of [22,48,74,100,312,338,364]){
    c.fillStyle=x<200?'#fffff8':'#ffe4bc'
    c.fillRect(x,56,23,53)
  }
  const env=texture(c.canvas)
  env.mapping=EquirectangularReflectionMapping
  return env
}

export function lighting(renderer:WebGLRenderer,scene:Scene,detail:Detail,setting?:Setting){
  renderer.toneMapping=ACESFilmicToneMapping
  renderer.toneMappingExposure=1.1
  const sky=new HemisphereLight('#f8fbff','#b89a71',1.18)
  const lamp=new DirectionalLight(setting?.lamp??'#fff2dc',2.34)
  const rim=new DirectionalLight('#c9deff',.68)
  const ambient=new AmbientLight('#fdf8f2',.29)
  const high=detail==='ultra'
  renderer.shadowMap.enabled=high
  renderer.shadowMap.type=PCFShadowMap
  if(high){
    lamp.castShadow=true
    lamp.shadow.mapSize.set(1536,1536)
    lamp.shadow.intensity=.68
    lamp.shadow.bias=-.00028
    lamp.shadow.normalBias=.38
    lamp.shadow.radius=2
    const probeMap=probe()
    scene.environment=probeMap
    scene.environmentIntensity=.68
  }
  scene.add(lamp,lamp.target,rim,rim.target,sky,ambient)
  return {
    align({width:w,height:h}:View) {
      const d=Math.max(w,h),cy=0
      lamp.position.set(-.49*d,cy+.36*d,d*1.68)
      lamp.target.position.set(0,cy,0)
      rim.position.set(w,cy-d*.55,.46*d)
      rim.target.position.copy(lamp.target.position)
      const lens=lamp.shadow.camera
      lens.left=lens.bottom=-.74*d
      lens.right=lens.top=.74*d
      lens.far=d*3
      lens.updateProjectionMatrix()
    },
    destroy(){lamp.shadow.dispose();scene.environment?.dispose()}
  }
}

export function woodGrain(planks=false){
  const c=canvas(1024,256)
  const stain=c.createLinearGradient(10,0,1010,0)
  for(const [i,s] of ['#75401e','#b2744e','#8e4e29','#a96b47','#75401e'].entries())stain.addColorStop(i*.25,s)
  c.fillStyle=stain
  c.fillRect(0,0,1024,256)
  if(planks)for(let i=0;i<9;i++){
    const edge=i*31
    c.fillStyle=i%2?'#6e2f1418':'#f4d9a310';c.fillRect(0,edge,1024,31)
    c.fillStyle='#38170bb0';c.fillRect(0,edge,1024,1.6)
    c.fillRect((i*320)%1024,edge,2,31)
    c.fillStyle='#f0c36e7a';c.fillRect(0,edge+2,1024,.8)
  }
  for(let i=0;i<710;i++){
    const v=i*.41,y=v-12,offset=Math.sin(i*.034)*6
    c.strokeStyle=i%3?'rgba(41,15,9,.15)':'rgba(254,190,116,.18)'
    c.beginPath()
    c.moveTo(0,y)
    c.bezierCurveTo(350,y+offset,450,y-13*Math.sin(v/11),1024,y+offset)
    c.lineWidth=.2+Math.cos(i)**2*.8
    c.stroke()
  }
  return texture(c.canvas)
}

export function lacquer(scene:Scene,mat:Texture,setting?:Setting){
  const geo=new RoundedBoxGeometry(1,1,.12,2,.031)
  const wood=woodGrain()
  const parts=[
    new Mesh(geo,new MeshStandardMaterial({map:wood,color:'#894d32',roughness:.24})),
    new Mesh(geo,new MeshStandardMaterial({color:'#e0a657',metalness:.72,roughness:.39})),
    new Mesh(geo,new MeshStandardMaterial({map:wood,color:'#e0a583',roughness:.42})),
    new Mesh(geo,new MeshStandardMaterial({color:'#412722',roughness:.44})),
    new Mesh(geo,new MeshStandardMaterial({color:'#b98036',metalness:.5,roughness:.28})),
    new Mesh(geo,new MeshStandardMaterial({map:mat,color:new Color('#ffffff'),roughness:.94})),
  ]
  if(setting){
    parts[2].material.color.set(setting.wood).multiplyScalar(1.08)
    for(const i of [1,4])parts[i].material.color.set(setting.edge)
  }
  for(const m of parts){m.receiveShadow=true;scene.add(m)}
  return {
    align(view:View) {
      const {half,rail,far,near}=view
      for(const [i,m] of parts.entries()){
        const margin=[0,.074,.16,.78,.9,1][i]*rail
        const z=[-.12,-.08,-.06,-.04,-.02,0][i]*rail
        const rise=i===0?rail*1.8:rail*.29
        m.position.set(0,(far+near)*.5,z-rise*.5)
        m.scale.set(2*(half-margin),far-near-2*margin,rise/.12)
      }
    },
    destroy(){for(const m of parts)m.material.dispose();wood.dispose();mat.dispose();geo.dispose()}
  }
}
