import {
  BoxGeometry, BufferGeometry, CylinderGeometry, DoubleSide, Float32BufferAttribute, Group, InstancedMesh, LatheGeometry, Mesh,
  MeshBasicMaterial, MeshStandardMaterial, Object3D, Path, PlaneGeometry, Shape, ShapeGeometry,
  TorusGeometry, Vector2, type Material, type Matrix4, type Texture,
} from 'three'
import { canvas, texture } from './atlas'
import { backY, floorZ, lanternSkin, materialSwatch, sideX } from './teaLight'

const pi=Math.PI
export const gateR=.782, gateZ=.226, gardenY=3.04

// Static woodwork is batched by material in room space, including the returns
// of the side walls. There is a real aperture, and no screen-facing backdrop.
export function teaShell(garden:Texture,swatches:HTMLImageElement,high:boolean){
  const shell=new Group()
  const wood=materialSwatch(swatches,0)
  const silk=materialSwatch(swatches,1)
  const bamboo=materialSwatch(swatches,2)
  const plum=materialSwatch(swatches,3)
  const lamp=lanternSkin(bamboo.image as HTMLCanvasElement)
  const bronze=new MeshStandardMaterial({color:'#ce9354',roughness:.38,metalness:.55})
  const joinery=new MeshStandardMaterial({color:'#dcad8c',map:wood,roughness:.36})
  const dark=new MeshStandardMaterial({color:'#582f21',map:wood,roughness:.48})
  const gilt=new MeshStandardMaterial({color:'#c59666',map:plum,roughness:.56})
  const brocade=new MeshStandardMaterial({color:'#9a9982',map:silk,roughness:.73})
  const walls=new MeshStandardMaterial({color:'#91704e',roughness:.87,map:silk})
  const ink=new MeshStandardMaterial({map:bamboo,color:'#fff0dd',roughness:.96})
  const paper=new MeshBasicMaterial({map:lamp,toneMapped:false})
  const outdoors=new MeshBasicMaterial({map:garden,toneMapped:false,side:DoubleSide})
  const cord=new MeshStandardMaterial({color:'#791f11',roughness:.88})
  const trim=new MeshStandardMaterial({color:'#a46432',map:wood,roughness:.32})
  const bins=new Map<Material,Matrix4[]>()
  const box=new BoxGeometry()
  const cursor=new Object3D()
  const point=new Object3D()
  function block(mat:Material,x:number,y:number,z:number,w:number,d:number,h:number,angle=0){
    point.position.set(x,y,z)
    point.rotation.set(0,angle,0)
    point.scale.set(w,d,h)
    point.updateMatrix()
    if(!bins.has(mat))bins.set(mat,[])
    bins.get(mat)!.push(point.matrix.clone().premultiply(cursor.matrix))
  }
  function face(mat:Material,x:number,y:number,z:number,w:number,h:number){
    const wall=new Mesh(new PlaneGeometry(w,h),mat)
    wall.position.set(x,y,z)
    wall.rotation.x=pi/2
    wall.applyMatrix4(cursor.matrix)
    shell.add(wall)
    return wall
  }
  function border(x:number,y:number,z:number,w:number,h:number,size:number,depth:number,mat:Material){
    for (const k of [-1,1]){
      block(mat,x+k*w*.5,y,z,size,depth,h+size)
      block(mat,x,y,z+k*h*.5,w-size,depth,size)
    }
  }
  function lattice(x:number,y:number,z:number,width:number,height:number,nx:number,nz:number){
    const w=width/nx,h=height/nz
    border(x,y,z,width,height,.034,.065,joinery)
    border(x,y-.034,z,width-.05,height-.05,.005,.005,bronze)
    for(let i=1;i<nx;i++)block(dark,x+(i-nx/2)*w,y,z,.017,.031,height)
    for(let j=1;j<nz;j++)block(dark,x,y,z+(j-nz/2)*h,width,.031,.017)
    for(let i=0;i<nx;i++)for(let j=0;j<nz;j++){
      const u=x+(i+.5-nx/2)*w,v=z+(j+.5-nz/2)*h
      const size=Math.min(w,h)*.38
      border(u,y,v,size,size,.011,.02,joinery)
      for(const k of [-1,1]){
        block(joinery,u+k*(w+size)*.25,y,v,.5*(w-size),.02,.011)
        block(joinery,u,y,v+k*(h+size)*.25,.011,.02,.5*(h-size))
      }
    }
  }
  // The moon window looks onto a separate, sunlit garden. Its jamb has
  // thickness and a dark inner return; the rim must occlude the scenery.
  const wall=new Shape()
  const outer=gateR+.154
  wall.moveTo(-outer,floorZ)
  wall.lineTo(outer,floorZ)
  wall.lineTo(outer,2.11)
  wall.lineTo(-outer,2.11)
  wall.closePath()
  const opening=new Path()
  opening.absarc(0,gateZ,gateR,0,pi*2,true)
  wall.holes.push(opening)
  const surround=new Mesh(new ShapeGeometry(wall,72),walls)
  const wallUV=surround.geometry.attributes.uv
  for(let i=0;i<wallUV.count;i++)wallUV.setXY(i,wallUV.getX(i)/2+.5,wallUV.getY(i)/2+.41)
  surround.rotation.x=pi/2
  surround.position.y=backY
  shell.add(surround)
  const jamb=new Mesh(new CylinderGeometry(gateR,gateR,.15,104,1,true),joinery)
  jamb.material.side=DoubleSide
  jamb.position.set(0,backY+.026,gateZ)
  shell.add(jamb)
  for(const [radius,tube,y,material] of [
    [gateR,.047,-.05,joinery],[gateR+.061,.017,-.025,dark],[gateR+.093,.007,-.012,bronze],
    [gateR-.012,.006,-.096,bronze],[gateR-.012,.023,.108,dark],
  ] as const){
    const band=new Mesh(new TorusGeometry(radius,tube,10,108),material)
    band.rotation.x=pi/2
    band.position.set(0,backY+y,gateZ)
    shell.add(band)
  }
  // Recess side foliage separately behind the grilles.
  face(outdoors,.32,gardenY,-.19,4.52,2.6)
  for (const side of [-1,1]){
    const x=side*(sideX+outer)*.5
    const span=sideX-outer
    const sky=canvas(448,576)
    const sx=side<0?0:.682
    const source=garden.image as HTMLImageElement
    sky.filter='blur(1.75px)'
    sky.drawImage(source,sx*source.width,0,.313*source.width,source.height*.81,-9,-9,466,594)
    sky.filter='none'
    const sun=sky.createRadialGradient(side<0?240:0,125,0,180,120,490)
    sun.addColorStop(0,side<0?'#ffe0aaac':'#faddba56')
    sun.addColorStop(.66,'#894b1a43');sun.addColorStop(1,'#220b03b9')
    sky.fillStyle=sun;sky.fillRect(0,0,448,576)
    const skyMat=new MeshBasicMaterial({map:texture(sky.canvas),toneMapped:false})
    face(skyMat,x+side*.23,backY+.44,.36,1.79,2.2)
    // Windows recessed between the posts. Slightly softer light behind
    // latticework keeps its silhouette separate from the main garden.
    lattice(x,backY-.018,.518,span-.124,1.39,5,6)
    block(joinery,x,backY,-.451,span,.103,.54)
    block(gilt,x,backY-.055,-.461,span-.135,.018,.35)
    border(x,backY-.083,-.461,span-.136,.35,.016,.031,trim)
    block(dark,x,backY,1.639,span,.094,.87)
    block(brocade,x,backY-.062,1.39,span-.14,.018,.236)
    for (const k of [-1,1]){
      const px=x+k*span*.5
      block(joinery,px,backY-.017,.648,.107,.15,2.835)
      block(bronze,px,backY-.094,.61,.006,.012,2.665)
      for(const h of [-.66,-.59,1.21,1.29]){
        block(trim,px,backY-.025,h,.145,.18,.051)
        block(bronze,px,backY-.03,h+.034,.133,.176,.008)
      }
    }
    // Side partitions return all the way past the initial camera's position.
    cursor.rotation.z=-side*pi/2
    cursor.position.set(side*sideX,backY-2.96,0)
    cursor.updateMatrix()
    block(dark,0,.06,.644,6.2,.116,2.88)
    for(let b=0;b<5;b++){
      const u=(b-2)*1.2
      block(joinery,u-.565,0,.62,.082,.15,2.86)
      block(brocade,u,-.013,.42,1.02,.022,1.82)
      border(u,-.034,.42,1.011,1.82,.025,.045,trim)
      if(b%2===0){
        block(ink,u,-.049,.44,.72,.019,1.411)
        border(u,-.069,.44,.77,1.46,.016,.015,bronze)
        for (const sign of [-1,1])block(joinery,u,-.085,.44+sign*.743,.905,.075,.035)
      }else{
        lattice(u,-.068,.45,.96,1.52,4,6)
      }
    }
    block(joinery,0,-.015,floorZ+.062,6,.151,.14)
    cursor.rotation.z=0
    cursor.position.set(0,0,0)
    cursor.updateMatrix()
  }
  block(joinery,0,backY-.03,floorZ+.051,4.52,.165,.13)
  block(bronze,0,backY-.107,floorZ+.109,4.52,.023,.009)
  block(dark,0,backY-.027,1.23,4.54,.16,.126)
  block(trim,0,backY-.067,1.14,4.49,.145,.048)
  block(bronze,0,backY-.143,1.135,4.42,.008,.008)
  block(dark,0,-1.04,2.15,4.54,6.09,.155)
  for(let i=0;i<10;i++)block(joinery,0,backY-i*.62,1.997,4.55,.106,.18)

  // A tall jardiniere at the corner of the screen. Slender leaves are
  // individual bent surfaces so the branches overlap the lattice with depth.
  const footX=1.594,footY=1.226
  for(const a of [-1,1])for(const b of [-1,1]){
    block(dark,footX+.145*a,footY+.145*b,floorZ+.304,.039,.036,.609)
    block(bronze,footX+.145*a,footY+.145*b,floorZ+.021,.041,.041,.042)
  }
  block(joinery,footX,footY,floorZ+.157,.343,.343,.024)
  block(joinery,footX,footY,floorZ+.611,.397,.397,.042)
  block(bronze,footX,footY,floorZ+.599,.401,.401,.009)
  const glaze=canvas(512,256)
  glaze.fillStyle='#8faba1';glaze.fillRect(0,0,512,256)
  glaze.globalCompositeOperation='multiply'
  for(const x of [-85,85,255,425])glaze.drawImage(bamboo.image as HTMLCanvasElement,x,0,170,256)
  glaze.globalCompositeOperation='source-over'
  for(const y of [12,18,74,203,207,232]){
    glaze.fillStyle='#24483d';glaze.fillRect(0,y,512,3)
    glaze.fillStyle='#bb894f';glaze.fillRect(0,y+3,512,2)
  }
  const pot=texture(glaze.canvas)
  const celadon=new MeshStandardMaterial({map:pot,roughness:.19})
  const urn=new Mesh(new LatheGeometry([[.02,0],[.137,.006],[.142,.035],[.124,.041],[.145,.108],
    [.187,.262],[.193,.308],[.203,.316],[.204,.334],[.183,.334],[.176,.318],[.01,.298]]
    .map(([r,y])=>new Vector2(r,y)),36),celadon)
  urn.position.set(footX,footY,floorZ+.636)
  urn.rotation.x=pi/2
  shell.add(urn)
  const soil=new Mesh(new CylinderGeometry(.178,.179,.019,40),dark)
  soil.rotation.x=pi/2
  soil.position.set(footX,footY,floorZ+.943)
  shell.add(soil)
  const stems=new MeshStandardMaterial({color:'#59593a',roughness:.87})
  const leaves=new MeshStandardMaterial({color:'#55703c',vertexColors:true,side:DoubleSide,roughness:.82})
  const verts:number[]=[],colours:number[]=[],tri:number[]=[]
  let state=224
  const random=()=>((state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296)
  for(let i=0;i<14;i++){
    const a=(i-6)*.057,l=.405+random()*.452,x=footX+(i-6)*.011,y=footY+random()*.168-.084
    const btm=floorZ+.905
    block(stems,x+.5*Math.sin(a)*l,y,btm+.5*Math.cos(a)*l,.006,.006,l,a)
    for(let j=0;j<12;j++){
      const u=(j*.06+.334)*l,d=j%2===0?1:-1,dir=pi*(random()-.5)
      const ox=x+Math.sin(a)*u,oz=btm+Math.cos(a)*u
      const reach=.067+.177*random(),rise=.039+random()*.126,light=.36+random()*.85
      const tipFall=.068+random()*.181
      for(let k=0;k<5;k++){
        const t=k*.25,dx=d*t*reach*Math.cos(dir),dy=t*reach*Math.sin(dir)
        const width=.012*Math.sin(t*pi)
        const n=verts.length/3
        for(const side of [-1,1]){
          verts.push(ox+dx,y+dy+side*width*.71,oz+t*rise*1.37-tipFall*t*t+side*width*.72)
          const v=light*(.88+side*.18+t*.15)
          colours.push(v,v*1.04,v*.8)
        }
        if(k>0)tri.push(n-2,n-1,n,n,n-1,n+1)
      }
    }
  }
  const foliage=new BufferGeometry()
  foliage.setAttribute('position',new Float32BufferAttribute(verts,3))
  foliage.setAttribute('color',new Float32BufferAttribute(colours,3))
  foliage.setIndex(tri)
  foliage.computeVertexNormals()
  const shrub=new Mesh(foliage,leaves)
  foliage.translate(-footX,-footY,-.18)
  shrub.position.set(footX,footY,.18)
  shell.add(shrub)

  // Suspended ribbed silk shades, turned brass end caps and tassels.
  const glow=canvas(128,128)
  const radial=glow.createRadialGradient(64,64,0,64,64,64)
  radial.addColorStop(0,'#ffb03f85');radial.addColorStop(.46,'#ff962d26');radial.addColorStop(1,'#ec5c1300')
  glow.fillStyle=radial;glow.fillRect(0,0,128,128)
  const halo=texture(glow.canvas)
  const haze=new MeshBasicMaterial({map:halo,transparent:true,depthWrite:false,toneMapped:false,opacity:.57})
  function lantern(x:number,y:number,z:number){
    function turned(points:number[][],mat:Material) {
      const obj=new Mesh(new LatheGeometry(points.map(([r,h])=>new Vector2(r,h)),high?40:28),mat)
      obj.rotation.x=pi/2
      obj.rotation.y=pi
      obj.position.set(x,y,z)
      shell.add(obj)
    }
    turned([[.07,-.193],[.11,-.168],[.127,-.106],[.133,0],[.127,.106],[.11,.168],[.07,.193]],paper)
    for (const h of [-.2,.2]){
      block(dark,x,y,z+h,.178,.178,.036)
      block(bronze,x,y,z+h-.008,.184,.184,.009)
    }
    block(dark,x,y,(2.1+z+.211)/2,.009,.009,2.1-z-.211)
    block(cord,x,y,z-.262,.009,.009,.127)
    block(bronze,x,y,z-.282,.034,.034,.034,pi*.25)
    turned([[.019,-.448],[.014,-.395],[.009,-.335],[.012,-.326],[.01,-.315],[.006,-.296]],cord)
    block(bronze,x,y,z-.329,.022,.022,.014)
    face(haze,x,y-.156,z,.84,.84)
  }
  lantern(-.535,.74,.774)
  lantern(1.055,1.14,.725)
  for(const [mat,matrices] of bins){
    const group=new InstancedMesh(box,mat,matrices.length)
    matrices.forEach((transform,i)=>group.setMatrixAt(i,transform))
    shell.add(group)
  }
  return {shell,wood,breeze(time:number,motion:boolean){
    const phase=motion?time*.001:0
    shrub.rotation.y=.041*Math.sin(1.36*phase)+.012*Math.sin(2.46*phase)
    haze.opacity=.55+.077*Math.sin(phase*2.18)
    paper.color.setRGB(1,.978+.022*Math.cos(phase*2.18),.98+.02*Math.cos(phase*2.18))
  },dispose(){
    const mats=new Set<Material>()
    shell.traverse(o=>{
      if(o instanceof Mesh){
        if(o instanceof InstancedMesh)o.dispose()
        else o.geometry.dispose()
        mats.add(o.material)
      }
    })
    box.dispose()
    for(const m of mats){
      if(m instanceof MeshBasicMaterial && m!==haze && m!==outdoors)m.map?.dispose()
      m.dispose()
    }
    for(const t of [wood,silk,bamboo,plum,lamp,halo,garden,pot])t.dispose()
    shell.removeFromParent()
  }}
}
