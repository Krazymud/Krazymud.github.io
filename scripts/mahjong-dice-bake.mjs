// Offline rigid-body bake. The compact trajectories, not the physics engine,
// ship to the client. Positions and unit-quaternions are sampled together.
import RAPIER from '@dimforge/rapier3d-compat'
import { writeFile } from 'node:fs/promises'
import { Quaternion,Vector3 } from 'three'
await RAPIER.init()
let seed=1491052
const random=()=>((seed=seed*16807%2147483647)/2147483647)
const spin=n=>(random()*2-1)*n
const turn=Math.PI*2
const fps=40
const radius=2.26
function run(){
  const R=RAPIER
  const world=new R.World({x:0,y:0,z:-90})
  world.timestep=1/120
  world.numSolverIterations=8
  const fixed=world.createRigidBody(R.RigidBodyDesc.fixed())
  function wall(x,y,z,sx,sy,sz,theta=0) {
    world.createCollider(R.ColliderDesc.cuboid(sx,sy,sz)
      .setFriction(.45).setRestitution(.34)
      .setTranslation(x,y,z).setRotation({x:0,y:0,z:Math.sin(theta/2),w:Math.cos(theta/2)}),fixed)
  }
  wall(0,0,-.1,4,4,.1)
  wall(0,0,2.63,4,4,.1)
  for(let i=0;i<36;i++) {
    const a=i/36*turn
    wall((radius+.12)*Math.cos(a),(radius+.12)*Math.sin(a),1.5,.12,.27,2,a)
  }
  const dice=[1,-1].map(i=>{
    const body=world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(i*.91,.29*i,.56)
      .setRotation({x:0,y:0,z:0,w:1}).setCcdEnabled(true).setAngularDamping(1.02).setLinearDamping(.41))
    world.createCollider(R.ColliderDesc.roundCuboid(.405,.405,.405,.095)
      .setRestitution(.46).setFriction(.52).setDensity(1),body)
    return body
  })
  const samples=[]
  let colliding=false,travel=0
  for(let n=0;n<=240;n++){
    const positions=dice.map(d=>d.translation())
    const dx=positions[0].x-positions[1].x,dy=positions[0].y-positions[1].y
    if(Math.hypot(dx,dy,positions[0].z-positions[1].z)<1.32)colliding=true
    if(n%3===0)for (const body of dice){
      const {x,y,z}=body.translation(),q=body.rotation()
      samples.push(x,y,z,q.x,q.y,q.z,q.w)
    }
    if(n===0||n===32||n===61)dice.forEach((body,j)=>{
      const p=body.translation()
      const energy=1-n/168
      body.setLinvel({x:(-p.y*7+spin(7))*energy,y:(p.x*7+spin(6))*energy,z:(10+random()*5)*energy},true)
      body.setAngvel({x:spin(23)*energy,y:spin(29)*energy,z:(j?1:-1)*(20+spin(12))*energy},true)
    })
    world.step()
    const p=dice[0].translation()
    travel+=Math.hypot(p.x-positions[0].x,p.y-positions[0].y)
  }
  const accepted=colliding && travel>4 && dice.every(d=>{
    const q=d.rotation()
    const up=new Vector3(0,0,1).applyQuaternion(new Quaternion(q.x,q.y,q.z,q.w).invert())
    const v=d.linvel(),a=d.angvel()
    return Math.max(Math.abs(up.x),Math.abs(up.y),Math.abs(up.z))>.99995 &&
      Math.abs(d.translation().z-.5)<.008 &&
      Math.hypot(v.x,v.y,v.z,a.x,a.y,a.z)<.18
  })
  const final=dice.map(d=>d.translation())
  world.free()
  if(!accepted||Math.hypot(final[0].x-final[1].x,final[0].y-final[1].y)<1.19)return null
  const bytes=Buffer.alloc(samples.length*2)
  samples.forEach((value,i)=>bytes.writeInt16LE(Math.round(value*10000),i*2))
  return bytes.toString('base64')
}
const paths=[]
for(let i=0;i<240 && paths.length<12;i++){
  const path=run()
  if(path)paths.push(path)
}
if(paths.length!==12)throw Error('Too few settled paths: '+paths.length)
await writeFile(new URL('../mahjong/salon/throws.json',import.meta.url),JSON.stringify({fps,radius,paths},null,2)+'\n')
console.log('Saved',paths.length,'two-die throws at',fps,'fps')
