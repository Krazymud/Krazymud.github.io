import {
  BoxGeometry, BufferGeometry, Color, CylinderGeometry, DoubleSide, Float32BufferAttribute, Group,
  InstancedMesh, Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D, PlaneGeometry, SphereGeometry,
  type Material, type Texture, type Matrix4,
} from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { canvas,texture } from './atlas'
import { woodGrain } from './materials'

// All meshes in this module are Z-up and use the same units as the physical
// tea room. Static details share one transform buffer per material and shape.
export function roomKit(high:boolean) {
  const pi=Math.PI
  const wood=woodGrain()
  const shapes={
    box:new BoxGeometry(),
    round:new RoundedBoxGeometry(1,1,1,high?2:1,.13),
    orb:new SphereGeometry(.5,high?24:16,high?14:9),
    rod:new CylinderGeometry(.5,.5,1,high?24:14).rotateX(pi/2),
    cone:new CylinderGeometry(.38,.5,1,high?28:16).rotateX(pi/2),
  }
  const mats=new Set<Material>()
  const maps=new Set<Texture>([wood])
  const geometries=new Set<BufferGeometry>(Object.values(shapes))
  const moving:((t:number)=>void)[]=[]
  const track=<T extends Material>(m:T)=>{mats.add(m);return m}
  const surface=(color:string,roughness=.65,metalness=0,map?:Texture)=>{
    if(map)maps.add(map)
    return track(new MeshStandardMaterial({color,roughness,metalness,map:map??null}))
  }
  const paint=(color:string,map?:Texture)=>{
    if(map)maps.add(map)
    return track(new MeshBasicMaterial({color,toneMapped:false,map:map??null}))
  }
  const brass=surface('#e3b570',.32,.56)
  const black=surface('#241b1c',.43,.22)
  const light=paint('#ffe1a6')
  const lamp=paint('#fff1d2')
  const glow=canvas(128,128)
  const g=glow.createRadialGradient(64,64,0,64,64,64)
  g.addColorStop(0,'white');g.addColorStop(.31,'#ffffff70');g.addColorStop(1,'#ffffff00')
  glow.fillStyle=g;glow.fillRect(0,0,128,128)
  const halo=texture(glow.canvas)
  maps.add(halo)
  function mesh(host:Group,geo:BufferGeometry,mat:Material,x:number,y:number,z:number){
    geometries.add(geo)
    const m=new Mesh(geo,mat)
    m.position.set(x,y,z)
    host.add(m)
    return m
  }
  function panel(host:Group,mat:Material,x:number,y:number,z:number,w:number,h:number){
    const m=mesh(host,new PlaneGeometry(w,h),mat,x,y,z)
    m.rotation.x=pi/2
    return m
  }
  function haze(host:Group,x:number,y:number,z:number,d:number,color:string,opacity=.46){
    const mat=track(new MeshBasicMaterial({map:halo,transparent:true,opacity,depthWrite:false,toneMapped:false,color}))
    const m=panel(host,mat,x,y,z,d,d)
    m.renderOrder=2
    return m
  }
  function batch(host:Group){
    const bins=new Map<BufferGeometry,Map<Material,Matrix4[]>>()
    const tmp=new Object3D()
    function add(shape:keyof typeof shapes,m:Material,x:number,y:number,z:number,
        w:number,d:number,h:number,yaw=0,pitch=0,roll=0){
      tmp.position.set(x,y,z)
      tmp.rotation.set(pitch,roll,yaw,'ZXY')
      tmp.scale.set(w,d,h)
      tmp.updateMatrix()
      const geom=shapes[shape]
      if(!bins.has(geom))bins.set(geom,new Map())
      const map=bins.get(geom)!
      if(!map.has(m))map.set(m,[])
      map.get(m)!.push(tmp.matrix.clone())
    }
    function bar(m:Material,x:number,y:number,z:number,a:number,b:number,c:number,r:number){
      const dx=a-x,dy=b-y,dz=c-z
      add('rod',m,(x+a)/2,(y+b)/2,(z+c)/2,r,r,Math.hypot(dx,dy,dz),
        Math.atan2(dy,dx),0,Math.atan2(Math.hypot(dx,dy),dz))
    }
    function box(m:Material,x:number,y:number,z:number,w:number,d:number,h:number,yaw=0){
      add('box',m,x,y,z,w,d,h,yaw)
    }
    function frame(m:Material,x:number,y:number,z:number,w:number,h:number,t=.024,depth=.03){
      for(const side of [-1,1]){
        box(m,x+side*w*.5,y,z,t,depth,h+t)
        box(m,x,y,z+side*h*.5,w-t,depth,t)
      }
    }
    function finish(){
      for(const [geo,byMat] of bins)for(const [mat,transforms] of byMat){
        const obj=new InstancedMesh(geo,mat,transforms.length)
        transforms.forEach((matrix,i)=>obj.setMatrixAt(i,matrix))
        obj.computeBoundingSphere()
        host.add(obj)
      }
      bins.clear()
    }
    return {add,bar,box,frame,finish}
  }
  // Folded broad or narrow leaves. Each blade has a separate arched midrib
  // and normals; the plant can sway around its stem without sliding the pot.
  function plant(host:Group,x:number,y:number,z:number,size:number,palm=false){
    const crown=new Group()
    crown.position.set(x,y,z)
    host.add(crown)
    const verts:number[]=[],cols:number[]=[],indices:number[]=[]
    const mat=surface('#ffffff',.74)
    mat.side=DoubleSide;mat.vertexColors=true
    for(let i=0;i<(palm?42:68);i++){
      const a=i*2.39996,l=size*(.56+.44*Math.sin(13*i+1)**2)
      const end=(palm?.42:.26)*size*(.55+.45*Math.cos(i*3.7))
      const bottom=palm?0:size*.68*(i/68)
      const colour=new Color().setHSL(.243+.055*Math.cos(i),.51,.09+.14*Math.sin(i*30)**2)
      for(let j=0;j<=7;j++){
        const t=j/7
        const r=end*t*(palm?1.5:1.22)
        const h=bottom+(l-bottom)*t+size*(palm?.28:.13)*Math.sin(t*pi)
        const w=(.02+Math.sin(pi*t)**.7)*size*(palm?.061:.026)
        const offset=verts.length/3
        for(const s of [-1,0,1]){
          verts.push(Math.cos(a)*r-s*w*Math.sin(a),Math.sin(a)*r+s*w*Math.cos(a),h-Math.abs(s)*w*.52)
          const c=colour.clone().multiplyScalar((s===0?1.28:.87)*(.35+.72*t))
          cols.push(c.r,c.g,c.b)
        }
        if(j)for(const k of [offset,offset+1])indices.push(k-3,k-2,k,k,k-2,k+1)
      }
    }
    const geo=new BufferGeometry()
    geo.setAttribute('position',new Float32BufferAttribute(verts,3))
    geo.setAttribute('color',new Float32BufferAttribute(cols,3))
    geo.setIndex(indices);geo.computeVertexNormals()
    mesh(crown,geo,mat,0,0,0)
    moving.push(t=>{crown.rotation.y=.026*Math.sin(1.56*t+x)+.009*Math.sin(2.91*t)})
  }
  function dispose(root:Group){
    root.traverse(obj=>{if(obj instanceof InstancedMesh)obj.dispose()})
    root.removeFromParent()
    for(const item of [...mats,...maps,...geometries])item.dispose()
    moving.length=0
  }
  return {wood,surface,paint,brass,black,light,lamp,maps,track,mesh,panel,haze,batch,plant,moving,dispose}
}
export type Kit=ReturnType<typeof roomKit>
export type Parts=ReturnType<Kit['batch']>
