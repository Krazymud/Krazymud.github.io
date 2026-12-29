import {
  Bone,BufferGeometry,Color,Float32BufferAttribute,Group,Mesh,MeshStandardMaterial,
  SphereGeometry,TorusGeometry,PlaneGeometry,MeshBasicMaterial,type Object3D,type Scene,
} from 'three'
import type { Hand } from './preferences'
import { canvas,texture } from './atlas'
import { clamp,ease,slotYaw,type View } from './space'
import { poseAt,type Action,type Path } from './moves'
import type { RoomView } from '../protocol'

type Material=MeshStandardMaterial
type Ring=[y:number,width:number,height:number,z?:number,x?:number]
type Model=Exclude<Hand,'none'>
const palette={
  plain:['#e5a681','#4b5c5e'],sport:['#ad6c46','#242d3b'],jade:['#e4a182','#e5d2b2'],
  silk:['#edac8c','#376674'],suit:['#bd805e','#151d2d'],robot:['#d1d5d4','#1c2c41'],
  cat:['#eee6ce','#faf6e6'],panda:['#47302a','#ac4823'],shiba:['#f2dbb4','#cd7b36'],bamboo:['#26242a','#f7efd8'],
} as const
function material(colour:string,metal=0,roughness=.58){
  const mat=new MeshStandardMaterial({color:colour,metalness:metal,roughness})
  if(roughness>=.8){
    // Short, directional fibres in local space remain attached to the paw
    // through articulation. Two scales break up the shaft and the short pile.
    mat.onBeforeCompile=shader=>{
      shader.vertexShader='varying vec3 pilePoint;\n'+shader.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\npilePoint=position;')
      shader.fragmentShader='varying vec3 pilePoint;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
        #include <color_fragment>
        vec2 fur=vec2(pilePoint.x*53.+sin(pilePoint.y*6.)*.95+pilePoint.z*36.,pilePoint.y*12.);
        vec2 seed=floor(fur);
        float strand=fract(sin(dot(seed,vec2(47.47,68.9)))*9463.);
        float strandWidth=(1.-smoothstep(.18,.47,abs(fract(fur.x)-.5)));
        diffuseColor.rgb*=.75+.39*strand+.15*strandWidth;
        diffuseColor.rgb*=1.-.25*smoothstep(1.5,4.,-pilePoint.y);
      `)
    }
  }
  return mat
}
function part(parent:Object3D,geometry:BufferGeometry,mat:Material){
  const mesh=new Mesh(geometry,mat)
  mesh.castShadow=true
  mesh.receiveShadow=true
  parent.add(mesh)
  return mesh
}
function oval(parent:Object3D,mat:Material,x:number,y:number,z:number,rx:number,ry:number,rz:number) {
  const m=part(parent,new SphereGeometry(1,16,12),mat)
  m.position.set(x,y,z);m.scale.set(rx,ry,rz)
  return m
}

// Cross-sections along the wrist/finger axis, including the knuckle bulges
// and the asymmetric heel of the palm. Coordinates use tile widths.
function loft(parent:Object3D,mat:Material,rings:Ring[],sides=24,finish?:'fabric'|'skin'|'finger'){
  const verts:number[]=[],indices:number[]=[],tones:number[]=[]
  const cuff=rings.at(-1)![0]
  for(const [i,[y,w,h,z=0,x=0]] of rings.entries()){
    for(let j=0;j<sides;j++){
      const a=j*2*Math.PI/sides
      const u=Math.cos(a),v=Math.sin(a)
      let breadth=1,relief=0
      if(finish==='fabric'){
        // Bias the creases across the forearm, fading into a sewn hem.
        const t=cuff-y,hem=ease((t-.36)/.62)
        const fold=Math.sin(t*3.66+3*u+Math.sin(t*.94)+1.65*v)
        const wrinkle=Math.sin(t*7.29-3.6*u+1.81*v)
        const tuck=hem*(.064*fold+.031*wrinkle+.046*Math.cos(a*7+t*.75))
        breadth+=tuck
        const shade=(.74+tuck*1.72+.12*v)*(t<.14?.76:1)
        tones.push(shade,shade,shade*.99)
      }else if(finish==='skin'){
        const t=ease((y+3.42)*.56)*(1-ease((y+.6)*1.5))
        const ridge=Math.cos((u*w+.276)*10.24)*Math.max(0,v)*t
        relief=.028*ridge
        const q=.84+.083*v+.06*ridge-.114*ease((y+.42)*1.7)
        tones.push(q+.044,q,q-.024)
      }else if(finish==='finger'){
        const crease=i===1?.91:i===2?.955:1
        const tone=(.85+.12*v)*crease
        tones.push(tone+.038,tone,tone-.025)
      }
      verts.push(x+w*u*breadth,y,z+h*v*breadth+relief)
      if(i){
        const prev=(i-1)*sides
        const l=prev+j, r=prev+(j+1)%sides
        indices.push(l,l+sides,r,r,l+sides,r+sides)
      }
    }
  }
  const g=new BufferGeometry()
  g.setAttribute('position',new Float32BufferAttribute(verts,3))
  g.setIndex(indices)
  g.computeVertexNormals()
  if(finish){
    g.setAttribute('color',new Float32BufferAttribute(tones,3))
    const tinted=mat.clone()
    tinted.vertexColors=true
    return part(parent,g,tinted)
  }
  return part(parent,g,mat)
}
function band(parent:Object3D,mat:Material,y:number,r:number,w:number) {
  const ring=part(parent,new TorusGeometry(r,w,10,36),mat)
  ring.position.set(0,y,.18)
  ring.rotation.x=Math.PI/2
  ring.scale.y=.79
  return ring
}
// Sewn sleeves have a taper at the wrist and larger, less regular folds
// towards the elbow. The trailing end stays outside the camera on wide phones.
function sleeve(parent:Group,cloth:Material,cuff:number,wide:number,paw=false){
  const rings:Ring[]=[]
  const width=(paw?1.52:1.25)*wide
  const height=(paw?1.24:1.02)*wide
  for(let i=82;i>=0;i--){
    const t=i<60?i*.137:8.22+(i-60)*1.55
    const radius=.99+.22*ease(t/5.3)+.13*ease(t/18)
    const z=(paw?.51:.21)+.183*t
    rings.push([cuff-t,width*radius,height*radius,z,.28*Math.sin(t*.23)])
  }
  rings.push([cuff+.057,width*.93,height*.96,paw?.51:.2],[cuff+.047,width*.68,height*.62,paw?.51:.19])
  loft(parent,cloth,rings,32,'fabric')
}
function finger(root:Group,skin:Material,nail:Material,index:number,length:number,radius:number,mechanical:boolean){
  const thumb=index===0
  const joints:Bone[]=[]
  const lengths=thumb?[.42,.32,.26]:[.45,.305,.245]
  const knuckle=mechanical?material('#293a4b',.67,.23):skin
  let parent:Object3D=root
  for(let j=0;j<3;j++){
    const joint=new Bone()
    const r=radius*(1-j*.087)
    const n=length*lengths[j]
    if(j)joint.position.y=length*lengths[j-1]
    parent.add(joint)
    parent=joint
    joints.push(joint)
    oval(joint,knuckle,0,0,0,r*1.02,r,r*.91)
    const cap:Ring[]=j===2?[[n*.90,r*.8,r*.81],[n*.97,r*.55,r*.51],[n+.016,.001,.001]]:[[n,r*.92,r*.87]]
    loft(joint,skin,[
      [0,r*.99,r*.90],[.18*n,r*.966,r*.904],[.30*n,r*.957,r*.92],
      [.56*n,r*.974,r*.895],[.76*n,r*.91,r*.86],...cap,
    ],16,mechanical?undefined:'finger')
    if(j===2){
      const plate=oval(joint,nail,0,n*.646,r*.84,r*.71,n*.297,r*.138)
      plate.rotation.x=-.038
    }
  }
  return joints
}

function human(model:Model) {
  const group=new Group()
  const robot=model==='robot'
  const slender=model==='jade'||model==='silk'||model==='plain'
  const skin=material(palette[model][0],robot?.44:.015,robot?.24:.54)
  const cloth=material(palette[model][1],robot?.65:.024,robot?.26:.69)
  const nail=material(robot?'#183655':slender?'#e19993':'#c3846c',robot?.45:0,.25)
  const gold=material('#d9a555',.73,.22)
  const jade=material('#58b090',.19,.17)
  const palm=new Group()
  group.add(palm)
  palm.position.set(.66,-2,1.18)
  palm.scale.x=slender?.9:1
  loft(palm,skin,[
    [-8,.94,.87,1],[-3.2,.90,.65,.25],[-2.9,.91,.62,.20],[-2.62,1.01,.59,.12],
    [-2.1,1.17,.56,.045,-.05],[-1.4,1.29,.525,0,-.04],[-.83,1.27,.50,0,.014],
    [-.46,1.21,.46,.012,.04],[-.14,1.10,.39,.005,.02],[.08,.95,.23,-.04],[.24,.55,.015,-.05],
  ],40,robot?undefined:'skin')
  oval(palm,skin,-.86,-1.53,-.17,.54,.85,.45)
  const bones=[finger(palm,skin,nail,0,2.12,.341,robot)]
  const lengths=[2.52,2.76,2.54,2.01],r=[.302,.307,.285,.248]
  for(let i=0;i<4;i++){
    const joints=finger(palm,skin,nail,i+1,lengths[i],r[i],robot)
    joints[0].position.set([-.89,-.275,.318,.864][i],[0,.084,-.04,-.28][i],0)
    bones.push(joints)
  }
  bones[0][0].position.set(-1.08,-1.68,-.18)
  const cuff=model==='plain'?-5.9:model==='jade'?-4.14:-3.33
  const loose=model==='silk'?1.28:1
  if(robot)loft(palm,cloth,[[-40,1.89,1.52,7],[-9,1.58,1.2,1.3],[-6.8,1.46,1.03,.73],
    [cuff-.76,1.25,1.05,.36],[cuff-.16,1.29,1.015,.22],[cuff,1.23,.99,.19],[cuff+.04,.89,.65,.19]])
  else sleeve(palm,cloth,cuff,loose)
  if(model==='jade'){
    band(palm,jade,-3.24,1.13,.157)
    band(palm,gold,-3.6,1.04,.036)
    const braid=material('#216b5b',.16,.54)
    band(palm,braid,cuff-.18,1.253,.091)
    band(palm,gold,cuff-.32,1.26,.036)
  }else if(model==='suit'){
    const linen=material('#fff3da',0,.78)
    loft(palm,linen,[[-3.72,1.12,.87,.25],[-2.93,1.11,.845,.17],[-2.92,.85,.57,.17]])
    oval(palm,gold,.62,-3.13,.86,.118,.112,.078)
  }else if(robot){
    band(palm,skin,-3.1,1.12,.14)
    band(palm,gold,-3.36,1.2,.06)
    oval(palm,cloth,0,-1.43,.48,.74,.77,.08)
    const light=material('#37ddf4',.22,.2)
    light.emissive=new Color('#0a7387')
    oval(palm,light,0,-1.4,.54,.5,.52,.06)
  }else if(model==='silk'){
    for(const n of [0,.13,.53])band(palm,gold,cuff-.07-n,1.255*loose,n?.028:.066)
    for(let i=0;i<9;i++){
      const a=i*Math.PI/8
      oval(palm,gold,1.57*Math.cos(a),cuff-.32,.244+1.298*Math.sin(a),.062,.122,.052)
    }
  }else if(model==='sport'){
    const strap=material('#1a2c38',.15)
    for(let i=0;i<4;i++)band(palm,strap,-2.77-i*.088,1.01,.108)
    oval(palm,gold,0,-2.9,1,.52,.55,.1)
    oval(palm,strap,0,-2.9,1.06,.45,.47,.09)
  }
  function grip(x:number,push:boolean) {
    bones[0][0].rotation.set(-.25-.36*x,0,.78-.62*x,'ZXY')
    bones[0][1].rotation.set(-.34*x,-.22,-.38-.18*x)
    bones[0][2].rotation.set(-.4*x,-.19,-.39)
    for(let i=1;i<=4;i++){
      const curl=push?.13:[0,.79,.99,.91,.83][i]
      const f=x*curl
      bones[i][0].rotation.set(-.139+.147*f,.035,((2.41-i)*.09)*(1-.7*x)-.086*f)
      bones[i][1].rotation.x=-.18-.78*f
      bones[i][2].rotation.x=-.11-.49*f
    }
    palm.rotation.set(.012-.066*x,-.09+.11*x,push?.1:0)
  }
  return {group,grip}
}

function paw(model:Model) {
  const group=new Group()
  const coat=material(palette[model][1],0,.9),toe=material(palette[model][0],0,.8)
  const pink=material(model==='cat'?'#f2989c':'#5b3840')
  const trim=material(model==='panda'?'#a92315':'#1d6054',.16,.38)
  const brass=material('#ecb559',.66,.25)
  const limb=new Group()
  group.add(limb)
  limb.position.set(.13,-1.06,.48)
  loft(limb,coat,[[-28,1.58,1.49,5],[-13,1.38,1.13,1.6],[-6,1.22,1.08,.9],[-4,1.09,.99,.63],[-1.8,1.06,.84,.29],[-.46,.98,.78,.15],[0,.017,.06]])
  oval(limb,toe,0,-.58,.17,1.22,1.41,.82)
  oval(limb,pink,0,-.45,-.64,.74,.68,.125)
  const pads=[-.88,-.309,.309,.88].map((x,i)=>{
    const joint=new Bone()
    joint.position.set(x,Math.abs(x)>.6?.43:.72,.08)
    joint.rotation.z=-x*.26
    limb.add(joint)
    oval(joint,toe,0,.35,.12,.385,.73,.55)
    oval(joint,pink,0,.45,-.38,.247,.32,.112)
    if(model==='panda'||model==='bamboo')oval(joint,brass,0,.97,-.045,.064,.134,.069)
    if(i===0 && model==='shiba')oval(limb,coat,0,-.98,.76,1.02,1.25,.37)
    return joint
  })
  const wrist=new Group()
  limb.add(wrist)
  wrist.position.y=-2.69; wrist.position.z=.27
  wrist.rotation.x=-.11
  if(model==='panda'){
    const silk=material('#12483e',.08,.55)
    sleeve(limb,silk,-3.45,1,true)
    for(const dy of [-1.42,-1.32,-.98,-.93])band(wrist,brass,dy,1.5,.032)
  }
  band(wrist,trim,0,1.09,.16)
  band(wrist,brass,-.18,1.1,.041)
  band(wrist,brass,.18,1.1,.041)
  oval(wrist,brass,-.1,.17,1.16,.345,.35,.30)
  oval(wrist,toe,-.08,.4,1.33,.19,.065,.078)
  function grip(x:number,push:boolean){
    for(let i=0;i<4;i++)pads[i].rotation.x=-(.12+.72*x)*(push?.23:1)*(i%2?.93:1)
    limb.rotation.set(-.04-.115*x,.1-.13*x,-.07*x)
  }
  return {group,grip}
}

function dispose(group:Group){
  const materials=new Set<Material>()
  group.traverse(obj=>{
    if(obj instanceof Mesh){obj.geometry.dispose();materials.add(obj.material)}
  })
  materials.forEach(m=>m.dispose())
  group.removeFromParent()
}

type ModelRig=ReturnType<typeof human>
function isPaw(value:Model){return ['panda','cat','shiba','bamboo'].includes(value)}

function styleAt(own:Model,seat:number,room:RoomView):Model{
  if(!seat)return own
  const id=room.members[(room.you+seat)%4].avatar
  if(id<4)return 'cat'
  if(id>=68)return 'panda'
  if(id<20)return ['cat','panda','shiba','bamboo'][id%4] as Model
  if(id===65||id===64)return 'robot'
  return (['suit','jade','silk','sport'] as const)[id%4]
}
function contactShadow(){
  const c=canvas(112,184)
  const alpha=c.createRadialGradient(56,56,7,56,56,55)
  alpha.addColorStop(0,'rgba(13,16,22,.75)')
  alpha.addColorStop(.5,'rgba(13,16,22,.54)')
  alpha.addColorStop(1,'rgba(13,16,22,0)')
  c.scale(1,184/112)
  c.fillStyle=alpha;c.fillRect(0,0,112,112)
  return texture(c.canvas)
}
export function hands(scene:Scene,soft=false) {
  const mask=soft?contactShadow():null
  const ground=new PlaneGeometry(1,1)
  const shadows=mask?Array.from({length:4},()=>{
    const plane=new Mesh(ground,new MeshBasicMaterial({map:mask,transparent:true,depthWrite:false}))
    plane.visible=false
    scene.add(plane)
    return plane
  }):[]
  const cache=new Map<number,{style:Model;rig:ModelRig}>()
  function model(style:Model,seat:number) {
    const hit=cache.get(seat)
    if(hit?.style===style)return hit.rig
    if(hit)dispose(hit.rig.group)
    const obj=isPaw(style)?paw(style):human(style)
    cache.set(seat,{style,rig:obj})
    scene.add(obj.group)
    return obj
  }
  function show(style:Hand,move:Action|null,time:number,view:View,room:RoomView) {
    for(const shadow of shadows)shadow.visible=false
    for(const cached of cache.values())cached.rig.group.visible=false
    if(!move || style==='none')return
    const paths=[...move.paths.values()]
    const occupied=new Set<number>()
    for(const path of paths){
      if(path.kind==='slide'||path.kind==='pick'||occupied.has(path.to.seat))continue
      if(time<path.delay || time>path.delay+path.duration+220)continue
      const selected=path.kind==='win'?paths.filter(p=>p.kind==='win'):null
      const active=selected?.[Math.floor(selected.length/2)]??path
      occupied.add(path.to.seat)
      pose(style,active,time,view,room)
    }
  }
  function pose(style:Model,path:Path,time:number,view:View,room:RoomView){
    const seat=path.to.seat
    const selected=styleAt(style,seat,room)
    const {group,grip}=model(selected,seat)
    const dt=time-path.delay
    const win=path.kind==='win'
    const u=clamp(dt/path.duration)
    const pos=poseAt(path,time)
    const yaw=slotYaw(seat)
    const dx=Math.cos(yaw),dy=Math.sin(yaw)
    const forwardX=-dy,forwardY=dx
    const unit=Math.min(view.unit*1.49,Math.max(pos.size,view.unit*.86))
    const distance=(seat%2?view.half:(seat===0?view.cy-view.near:view.far-view.cy))+unit*3
    const reach=ease(dt/Math.min(103,path.duration*.31))*(1-ease((dt-path.duration*.78)/230))
    // Reach from the right-hand side of each chair. The shoulder stays
    // outside the playing area as the wrist follows an oblique throw.
    const width=seat%2?(view.far-view.near)*.5:view.half
    const lateral=(pos.x*dx+(pos.y-view.cy)*dy)/width
    const side=Math.max(-.32,Math.min(.62,.336-lateral*.48))*(win?.52:1)
    const retreat=distance*(1-reach)
    const gripStrength=ease((u+.04)/.31)*(1-ease((u-.68)/.32))
    const overhang=win?-unit*.48:isPaw(selected)?-unit*.87:0
    const contact=pos
    const slide=win?(u-.5)*2*unit:0
    const px=contact.x+dx*slide+forwardX*overhang,py=contact.y+dy*slide+forwardY*overhang
    const elevation=contact.z+contact.size*.38+unit*(isPaw(selected)?.23:.12)
    group.visible=true
    group.scale.setScalar(unit*(win?1.13:1))
    group.rotation.z=yaw+side+.052*Math.sin(u*Math.PI)
    group.position.set(px+dx*retreat*.28-forwardX*retreat,py+dy*retreat*.28-forwardY*retreat,
      elevation+(1-reach)*unit*2.7)
    grip(gripStrength,win)
    // Without real-time shadow maps, project the palm's contact shadow on
    // the felt and fade it before it reaches the rail or the camera.
    const s=shadows[seat]
    if(s && reach>.46) {
      const a=group.rotation.z
      const x=group.position.x+unit*(.74*Math.cos(a)+2.88*Math.sin(a)+.32)
      const y=group.position.y+unit*(.74*Math.sin(a)-2.88*Math.cos(a)-.28)
      const edge=Math.min(view.half-Math.abs(x),view.far-y,y-view.near)/unit
      s.visible=edge>1.15
      s.rotation.z=a
      s.position.set(x,y,.054)
      s.scale.set(4.9*unit,8*unit,1)
      s.material.opacity=.5*ease((reach-.46)/.54)*ease((edge-1.15)/2.9)
    }
  }
  return {show,destroy(){
    cache.forEach(p=>dispose(p.rig.group));cache.clear()
    shadows.forEach(s=>{s.removeFromParent();s.material.dispose()})
    ground.dispose();mask?.dispose()
  }}
}
