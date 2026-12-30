import {
  BoxGeometry, Group, Mesh, MeshStandardMaterial, Quaternion, Vector3,
} from 'three'
import {canvas,texture} from './atlas'
import throws from './throws.json'
import {clamp,lerp} from './space'

// +X,-X,+Y,-Y,+Z,-Z. Opposite faces sum to seven. The correction is a
// symmetry of the cube, fixed before the first frame, never a last-frame flip.
export const dieFaces=[2,5,3,4,1,6]
const axes=[[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]].map(v=>new Vector3(...v))
export function faceUp(q:Quaternion){
  const up=new Vector3(0,0,1).applyQuaternion(q.clone().invert())
  const dots=axes.map(axis=>axis.dot(up))
  return dieFaces[dots.indexOf(Math.max(...dots))]
}
const layout=['','5','19','159','1379','13795','134679']
function spots(n:number){
  return Array.from(layout[n],digit=>{
    const a=Number(digit)-1
    return {x:((a%3)-1)*.242,y:(Math.floor(a/3)-1)*.242,r:n===1?.136:.086}
  })
}
function diceMesh(segments:number){
  const img=canvas(192*6,192)
  const box=new BoxGeometry(1,1,1,segments,segments,segments)
  const pos=box.attributes.position,uv=box.attributes.uv
  const p=new Vector3(),v=new Vector3(),dir=new Vector3()
  for(const [i,n] of dieFaces.entries()){
    const pip=spots(n)
    img.fillStyle='#fff9e9'
    img.fillRect(i*192,0,192,192)
    for(const dot of pip){
      img.beginPath()
      img.arc(192*(i+.5+dot.x),192*(.5-dot.y),192*dot.r,0,Math.PI*2)
      img.fillStyle=n===1 || n===4?'#ce1e0b':'#132638'
      img.fill()
    }
    for(let j=i*pos.count/6;j<(i+1)*pos.count/6;j++) {
      p.fromBufferAttribute(pos,j)
      v.copy(p).clampScalar(-.405,.405)
      dir.copy(p).sub(v).normalize()
      p.copy(v).addScaledVector(dir,.095)
      const u=uv.getX(j),w=uv.getY(j)
      for(const dot of pip) {
        const d=Math.hypot(u-.5-dot.x,w-.5-dot.y)/dot.r
        if(d<1)p.addScaledVector(axes[i],-.031*(1-d*d))
      }
      pos.setXYZ(j,p.x,p.y,p.z)
      uv.setX(j,(i+.012+u*.976)/6)
      uv.setY(j,.012+w*.976)
    }
  }
  box.computeVertexNormals()
  box.clearGroups()
  return new Mesh(box,new MeshStandardMaterial({map:texture(img.canvas),roughness:.25}))
}

export function pathFor(hand:string) {
  let h=17
  for(const c of hand)h=(h*31+c.charCodeAt(0))>>>0
  return h%throws.paths.length
}

export class ThrowTrack {
  private data:Int16Array
  private corrections=[new Quaternion(),new Quaternion()]
  private next=new Quaternion()
  constructor(index:number,values:[number,number]){
    const raw=atob(throws.paths[index])
    const view=new DataView(Uint8Array.from(raw,c=>c.charCodeAt(0)).buffer)
    this.data=Int16Array.from({length:view.byteLength/2},(_,i)=>view.getInt16(i*2,true))
    for (let i=0;i<2;i++){
      const q=this.quat(this.data.length-14+i*7,new Quaternion())
      this.corrections[i].setFromUnitVectors(axes[dieFaces.indexOf(values[i])],axes[dieFaces.indexOf(faceUp(q))])
    }
  }
  private quat(ptr:number,out:Quaternion) {
    return out.set(this.data[ptr+3],this.data[ptr+4],this.data[ptr+5],this.data[ptr+6]).normalize()
  }
  sample(t:number,i:number,position:Vector3,rotation:Quaternion){
    const frame=clamp(t)*(this.data.length/14-1)
    const a=Math.floor(frame)*14+i*7,b=Math.ceil(frame)*14+i*7
    const u=frame-Math.floor(frame)
    position.set(lerp(this.data[a],this.data[b],u),lerp(this.data[a+1],this.data[b+1],u),lerp(this.data[a+2],this.data[b+2],u)).multiplyScalar(.0001)
    this.quat(a,rotation).slerp(this.quat(b,this.next),u).multiply(this.corrections[i])
  }
}

export function diePair(segments=44){
  const group=new Group()
  const one=diceMesh(segments), pair=[one,one.clone()]
  for(const die of pair){die.castShadow=die.receiveShadow=true;group.add(die)}
  let track:ThrowTrack
  return {
    group,
    set(hand:string,values:[number,number]){
      track=new ThrowTrack(pathFor(hand),values)
    },
    rest(){
      group.rotation.z=0
      pair.forEach((mesh,i)=>{
        const sign=i?-1:1
        mesh.position.set(.91*sign,.29*sign,.5)
        mesh.rotation.set(i?0:-Math.PI/2,0,sign*.19,'ZXY')
      })
    },
    place(t:number,seat:number){
      group.rotation.z=-seat*Math.PI/2
      pair.forEach((mesh,i)=>{
        track.sample(t,i,mesh.position,mesh.quaternion)
        if(t===1)mesh.position.z=.5
      })
    },
    destroy(){one.geometry.dispose();one.material.map?.dispose();one.material.dispose()}
  }
}
