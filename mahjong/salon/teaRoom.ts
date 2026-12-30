import {
  Box3, Frustum, Group, Matrix4, Mesh, MeshStandardMaterial, PlaneGeometry, SRGBColorSpace, Texture,
  ShaderMaterial, Vector3, type Camera,
} from 'three'
import type { View } from './space'
import type { Detail } from './preferences'
import { teaFurniture } from './teaFurniture'
import { backY, field, floorZ, sideX, teaFloor, teaDaylight, type Footprint } from './teaLight'
import { teaShell } from './teaShell'
import gardenSrc from '../art/tea-garden.webp'
import inlaySrc from '../art/tea-inlay.webp'

async function decode(src:string) {
  const img=new Image()
  img.decoding='async'
  img.src=src
  await img.decode()
  return img
}

let art:Promise<HTMLImageElement[]>|undefined
export function prepareTea(){
  return art??=Promise.all([decode(gardenSrc),decode(inlaySrc)]).catch(e=>{art=undefined;throw e})
}

export function buildTea(detail:Detail,images:HTMLImageElement[]){
  const garden=new Texture(images[0])
  garden.colorSpace=SRGBColorSpace
  garden.needsUpdate=true
  const root=new Group()
  const room=teaShell(garden,images[1],detail==='ultra')
  const furniture=teaFurniture(detail)
  const {chairs,cabinet}=furniture
  const planks=teaFloor(room.wood,detail)
  const floor=new Mesh(new PlaneGeometry(field,field),new MeshStandardMaterial({
    map:planks.map,roughness:.66,metalness:.055,
  }))
  // Stop at the inside of the wall. The garden seen through the bottom
  // of the opening must not be occluded by a plane extending outdoors.
  const {position,uv}=floor.geometry.attributes
  for(let i=0;i<position.count;i++)if(position.getY(i)>backY){
    position.setY(i,backY)
    uv.setY(i,.5+backY/field)
  }
  floor.position.z=floorZ
  floor.receiveShadow=true
  root.add(room.shell,floor,cabinet,...chairs)
  // A wisp rooted at the teapot spout shares the cabinet's transform.
  const vapour=new Mesh(new PlaneGeometry(.21,.38),new ShaderMaterial({
    uniforms:{clock:{value:0}},transparent:true,depthWrite:false,
    vertexShader:`varying vec2 st;
      void main(){st=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 st;uniform float clock;
      void main(){
        float h=st.y;
        float x=st.x-.5-h*.22*sin(h*8.-clock);
        float width=.018+.105*h;
        float fade=sin(3.14159*h)*(.23+.09*sin(h*19.-clock*1.92));
        gl_FragColor=vec4(1.,.92,.79,fade*exp(-x*x/(width*width)));
      }`,
  }))
  vapour.position.set(-.006,-.041,1.123)
  vapour.rotation.x=Math.PI/2
  cabinet.add(vapour)
  const daylight=teaDaylight(root)
  // Work in room units. One long timber batch spans several walls; its
  // bounding sphere would otherwise include the lens even in the dice close-up.
  const bounds=(x:number,y:number,z:number,r:number,t:number,u:number)=>
    new Box3(new Vector3(x,y,z),new Vector3(r,t,u))
  const architecture=[
    bounds(-2.4,1.56,-.79,2.4,3.7,2.3),
    bounds(-2.45,-4.2,-.79,-2.03,1.81,2.3),
    bounds(2.03,-4.2,-.79,2.45,1.81,2.3),
    bounds(-2.4,-4.2,1.88,2.4,1.86,2.3),
    bounds(-1.,.52,.28,-.07,1.17,2.14),
    bounds(.6,.69,.235,1.54,1.44,2.14),
    bounds(.8,.82,-.78,2.38,1.69,1.4),
  ]
  const proj=new Matrix4(),frustum=new Frustum(),cabinetBounds=new Box3()
  const wallBoxes=architecture.map(b=>b.clone())
  // The eye belongs to the near player. The seat is behind the lens.
  chairs[0].visible=false
  return {
    root,
    breeze(time:number,motion:boolean){
      room.breeze(time,motion)
      daylight.move(motion?time/1000:0)
      vapour.visible=motion
      vapour.material.uniforms.clock.value=time*.00156
    },
    focus(camera:Camera){
      root.updateMatrix()
      proj.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse).multiply(root.matrix)
      frustum.setFromProjectionMatrix(proj)
      room.shell.visible=wallBoxes.some(b=>frustum.intersectsBox(b))
      cabinet.visible=frustum.intersectsBox(cabinetBounds)
    },
    fit(v:View) {
      const h=v.height
      const half=v.half/h
      const mid=(v.far+v.near)/2/h
      // Keep the room's physical scale on resizing. Extremely wide phones
      // need a wider bay to leave the same clearance beside the two rails.
      const scale=Math.max(1,(half+.64)/sideX)
      root.scale.setScalar(h)
      room.shell.scale.x=scale
      room.shell.updateMatrix()
      wallBoxes.forEach((box,i)=>box.copy(architecture[i]).applyMatrix4(room.shell.matrix))
      const chairSize=Math.min(1,half/.54)
      daylight.fit(h)
      const places:Footprint[]=[]
      function place(group:Group,x:number,y:number,angle:number,width:number,depth:number,s:number) {
        group.scale.setScalar(s)
        group.position.set(x,y,floorZ)
        group.rotation.z=angle
        places.push({x,y,angle,width:width*s,depth:depth*s})
      }
      place(cabinet,-1.41*scale,backY-.313,.042,1.12,.36,1)
      cabinetBounds.copy(bounds(-.64,-.22,0,.64,.22,1.58)).translate(cabinet.position)
      place(chairs[0],0,v.near/h-.395,Math.PI,.53,.48,chairSize)
      place(chairs[1],half+.32,mid-.038,-Math.PI/2-.082,.53,.48,chairSize)
      place(chairs[2],0,v.far/h+.315,.025,.53,.48,chairSize)
      place(chairs[3],-half-.335,mid+.081,Math.PI/2+.116,.53,.48,chairSize)
      places.push({x:1.594*scale,y:1.226,angle:0,width:.42,depth:.42})
      planks.shade({x:0,y:mid,angle:0,width:2*half,depth:(v.far-v.near)/h},places)
    },
    dispose(){
      root.removeFromParent()
      daylight.dispose()
      vapour.removeFromParent()
      vapour.geometry.dispose()
      vapour.material.dispose()
      room.dispose()
      furniture.dispose()
      floor.geometry.dispose()
      floor.material.dispose()
      planks.map.dispose()
    },
  }
}
