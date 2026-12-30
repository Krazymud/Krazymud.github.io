import {
  CircleGeometry,Color,CylinderGeometry,DoubleSide,Group,Mesh,MeshBasicMaterial,MeshStandardMaterial,
  PlaneGeometry,SphereGeometry,TorusGeometry,type Scene,
} from 'three'
import { canvas,texture } from './atlas'
import { diePair } from './dice'
import { ease,slotYaw,type View } from './space'
import { seatAxis } from './layout'
import { machineTime,type Shot } from './intro'
import { roundName,wind } from '../game'
import { winds } from '../rules'
import type { RoomView } from '../protocol'

function alloy(color:string,metalness=.58,roughness=.3){
  return new MeshStandardMaterial({color,metalness,roughness})
}

function controlPanel(){
  const dial=canvas(512,512)
  const map=texture(dial.canvas)
  const hud=new Mesh(new CircleGeometry(2.95,80),new MeshBasicMaterial({map,toneMapped:false,transparent:true,depthWrite:false}))
  hud.renderOrder=5
  hud.position.z=1.94
  let value=''
  function refresh(room:RoomView){
    const t=room.table!
    const state=[t.handId,t.turn,t.remaining,room.seconds,t.result?.method,room.you].join('/')
    if(state===value)return
    value=state
    const c=dial
    c.clearRect(0,0,512,512)
    c.save()
    c.translate(256,256)
    c.fillStyle='#091c22'
    c.beginPath();c.arc(0,0,252,0,Math.PI*2);c.fill()
    const grd=c.createRadialGradient(0,-80,0,0,0,240)
    grd.addColorStop(0,'#244443');grd.addColorStop(.86,'#0c2028');grd.addColorStop(1,'#07131b')
    c.fillStyle=grd;c.beginPath();c.arc(0,0,239,0,Math.PI*2);c.fill()
    c.textAlign='center';c.textBaseline='middle'
    for(let i=0;i<4;i++){
      const seat=(room.you+i)%4
      const a=Math.PI*(.5-i*.5)
      const active=seat===t.turn && !t.result
      c.strokeStyle=active?'#fbe085':'#365554';c.lineWidth=active?17:5
      c.beginPath();c.arc(0,0,229,a-.67,a+.67);c.stroke()
      c.fillStyle=active?'#ffe79e':'#a9ccc4'
      c.font='bold 70px KaiTi,serif'
      c.fillText(winds[wind(t,seat)],Math.cos(a)*182,Math.sin(a)*181)
    }
    c.fillStyle='#061014';c.beginPath();c.arc(0,0,137,0,Math.PI*2);c.fill()
    const fraction=room.seconds===null?1:room.seconds/(t.offer?15:45)
    c.lineWidth=7
    c.strokeStyle=room.seconds!==null && room.seconds<=5?'#ff7339':'#59dcc4'
    c.beginPath();c.arc(0,0,135,-Math.PI*.5,Math.PI*(2*fraction-.5));c.stroke()
    c.fillStyle='#f5d49a';c.font='bold 59px serif'
    c.fillText(roundName(t),0,-56,221)
    c.fillStyle='#e2fff5';c.font='bold 108px system-ui'
    c.fillText(String(t.remaining),0,36,137)
    c.font='bold 33px sans-serif';c.fillStyle='#a3c8c6';c.fillText('余',-92,40);c.fillText('张',92,40)
    c.restore()
    map.needsUpdate=true
  }
  return {hud,refresh,map}
}

export function machine(scene:Scene,balanced=false) {
  const root=new Group(),head=new Group(),assembly=new Group()
  root.add(head);head.add(assembly);scene.add(root)
  const brass=alloy('#d4a458',.72,.23),steel=alloy('#65747a',.66,.32),ink=alloy('#101e23',.22,.32)
  const core=alloy('#05090d',.1,.78),well=alloy('#103c33',.05,.64)
  const disk=(group:Group,r:number,z:number,h:number,mat:MeshStandardMaterial)=>{
    const obj=new Mesh(new CylinderGeometry(r,r,h,72),mat)
    obj.rotation.x=Math.PI*.5;obj.position.z=z;obj.receiveShadow=true;group.add(obj)
    return obj
  }
  const band=(group:Group,r:number,z:number,width:number,mat:MeshStandardMaterial)=>{
    const obj=new Mesh(new TorusGeometry(r,width,8,72),mat)
    obj.position.z=z;group.add(obj);return obj
  }
  disk(root,3.13,.006,.028,core)
  band(root,3.12,.052,.06,brass)
  disk(head,.68,-1.24,2.76,steel)
  disk(head,3.02,.16,.28,ink)
  band(head,2.94,.257,.112,brass)
  disk(assembly,2.87,.301,.063,steel)
  disk(assembly,2.61,.35,.07,ink)
  disk(assembly,1.66,.391,.052,well)
  band(assembly,1.7,.404,.055,brass)
  band(assembly,2.59,.385,.023,brass)
  const dome=new Mesh(new SphereGeometry(1.82,44,22,0,Math.PI*2,0,Math.PI/2),
    new MeshStandardMaterial({color:'#91daf8',roughness:.13,transparent:true,opacity:.115,
      metalness:.32,depthWrite:false,side:DoubleSide}))
  dome.scale.y=1.08
  dome.rotation.x=Math.PI/2
  dome.position.z=.417
  dome.renderOrder=4
  assembly.add(dome)
  const gleam=new Mesh(new TorusGeometry(1.57,.027,6,34,1.26),new MeshBasicMaterial({color:0xfaffff,transparent:true,opacity:.58}))
  gleam.position.z=1.43;gleam.rotation.z=1.3;gleam.renderOrder=4;assembly.add(gleam)
  const dice=diePair(balanced?24:44)
  assembly.add(dice.group)
  dice.group.scale.setScalar(.70)
  dice.group.position.z=.42
  const panel=controlPanel()
  head.add(panel.hud)
  const ledOn=new MeshStandardMaterial({color:0xffce6d,emissive:0xc77518,roughness:.26})
  const ledOff=alloy('#344548')
  const keys=Array.from({length:4},(_,i)=>{
    const a=-Math.PI*.5+i*Math.PI*.5
    const k=new Mesh(new CylinderGeometry(.307,.341,.14,28),ledOff)
    k.rotation.x=Math.PI/2
    k.position.set(Math.cos(a)*2.13,Math.sin(a)*2.13,.405)
    assembly.add(k);return k
  })
  const marking=canvas(512,512)
  const labelTexture=texture(marking.canvas)
  const script=new Mesh(new CircleGeometry(2.84,72),new MeshBasicMaterial({map:labelTexture,
    transparent:true,depthWrite:false,toneMapped:false}))
  script.position.z=.495;script.renderOrder=2;assembly.add(script)
  const highlight=new Mesh(new TorusGeometry(1.28,.037,6,42,1.05),
    new MeshBasicMaterial({color:0xe3faff,transparent:true,opacity:.63,depthWrite:false}))
  highlight.position.z=1.82;highlight.rotation.z=.68;highlight.renderOrder=4;assembly.add(highlight)
  const slate=new MeshStandardMaterial({color:'#105040',roughness:.94})
  const throat=new MeshBasicMaterial({color:'#030f0e'})
  const slots=Array.from({length:4},()=>{
    const slot=new Group()
    const base=new Mesh(new PlaneGeometry(17.65,1.62),throat)
    base.position.z=.024
    const lid=new Mesh(new PlaneGeometry(17.55,1.54),slate)
    lid.position.z=.037
    lid.receiveShadow=true
    slot.add(base,lid)
    scene.add(slot)
    return {slot,lid}
  })
  let prev=''
  function layout(v:View,colour:Color){
    root.position.set(0,v.cy,0);root.scale.setScalar(v.unit)
    slate.color.copy(colour)
    slots.forEach(({slot},i)=>{
      const pos=seatAxis(v,i,0,i%2?v.bankX:v.bankY)
      slot.position.set(pos.x,pos.y,0)
      slot.rotation.z=slotYaw(i)
      slot.scale.setScalar(v.unit)
    })
  }
  return {
    layout,
    animate(shot:Shot,room:RoomView|null,t:number) {
      if(shot.id!==prev){
        dice.set(shot.id,shot.dice)
        prev=shot.id
        const c=marking
        c.clearRect(0,0,512,512)
        c.save();c.translate(256,256)
        c.textBaseline='middle';c.textAlign='center';c.font='bold 38px KaiTi,serif'
        for(let n=0;n<4;n++){
          const a=Math.PI/2-n*Math.PI/2
          const seat=(n+shot.you)%4
          c.fillStyle=seat===shot.dealer?'#39220b':'#ffedbe'
          c.fillText(winds[wind(shot,seat)],Math.cos(a)*192,Math.sin(a)*192)
          c.strokeStyle='#cfac61';c.lineWidth=3;c.beginPath();c.arc(0,0,222,a-.47,a+.47);c.stroke()
          for(let tick=-4;tick<=4;tick++){
            const th=a+tick*.046
            c.fillStyle='#f6daa2';c.beginPath();c.arc(Math.cos(th)*241,Math.sin(th)*241,tick===0?3.6:1.9,0,Math.PI*2);c.fill()
          }
          const x=Math.cos(a+.785)*195,y=Math.sin(a+.785)*195
          c.fillStyle='#ae9060';c.beginPath();c.arc(x,y,9,0,Math.PI*2);c.fill()
          c.fillStyle='#2a271d';c.fillRect(x-7,y-1,14,2)
        }
        c.restore();labelTexture.needsUpdate=true
      }
      const {door,opening,rolling}=machineTime(t)
      head.position.z=(1-opening)*2.5
      dice.place(rolling,shot.you)
      const live=t>.626
      panel.hud.visible=live
      assembly.visible=t<.647
      if(live && room){
        panel.refresh(room)
        panel.hud.material.opacity=ease((t-.626)/.021)
        panel.hud.position.z=.321
      }
      for(const {slot,lid} of slots) {
        slot.visible=t>.236 && t<.413
        lid.scale.y=Math.max(.001,1-door)
        lid.position.y=-door*.77
      }
      for (const [i,key] of keys.entries()){
        key.material=t<.38 || ((i+shot.you)%4===shot.dealer)?ledOn:ledOff
      }
    },
    destroy(){
      dice.group.removeFromParent()
      dice.destroy()
      panel.map.dispose();labelTexture.dispose()
      const materials=new Set()
      const clear=(g:Group)=>g.traverse(el=>{
        if(el instanceof Mesh){
          el.geometry.dispose()
          if(!materials.has(el.material)){el.material.dispose();materials.add(el.material)}
        }
      })
      clear(root)
      for(const {slot} of slots)clear(slot)
      ledOn.dispose()
    }
  }
}
