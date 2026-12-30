import { canvas, texture } from './atlas'
import type { Venue } from './venues'
import type { Detail } from './preferences'
import { Mesh,MeshStandardMaterial,type Group,type Texture } from 'three'

// Z-up, in room units. The floor light map uses these same coordinates so
// the pools of light and the furniture feet never part company during a move.
export const floorZ=-.76, backY=1.78, sideX=2.2
export const field=7
export type Footprint = { x:number; y:number; width:number; depth:number; angle:number }

export function materialSwatch(source:HTMLImageElement,cell:number) {
  const ctx=canvas(512,512)
  const s=source.width/2
  ctx.drawImage(source,(cell%2)*s+4,Math.floor(cell/2)*s+4,s-8,s-8,0,0,512,512)
  return texture(ctx.canvas)
}

// Bake indirect light, occlusion and the penumbra of the screen once.
// The stationary architecture needs no additional live shadow camera.
export function teaFloor(timber:Texture,detail:Detail,venue:Venue='tea') {
  const n=detail==='ultra'?1536:detail==='balanced'?640:1024
  const c=canvas(n,n)
  const base=canvas(n,n)
  let seed=27061
  const random=()=>((seed=Math.imul(1664525,seed)+1013904223)>>>0)/4294967296
  const wood=timber.image as HTMLCanvasElement
  const run=n/30
  const grade=base.createLinearGradient(0,0,n,n)
  grade.addColorStop(0,'#955d42')
  grade.addColorStop(.5,'#704330')
  grade.addColorStop(1,'#533021')
  base.fillStyle=grade
  base.fillRect(0,0,n,n)
  for(let y=0;y<n;y+=run){
    for(let x=-random()*n*.36;x<n;){
      const w=n*(.26+random()*.18)
      base.globalAlpha=.4+random()*.21
      base.drawImage(wood,0,random()*356,512,60+random()*80,x,y,w,run)
      base.globalAlpha=1
      base.fillStyle='#271616aa'
      base.fillRect(x,y,w,1.35)
      base.fillRect(x,y,1.5,run)
      base.fillStyle='#ffe2bb4d'
      base.fillRect(x,y+1.25,w,1)
      x+=w
    }
  }
  const gradient=base.createRadialGradient(n*.48,n*.515,n*.035,n*.51,n*.48,n*.33)
  gradient.addColorStop(0,'#16172928')
  gradient.addColorStop(.7,'#0e0a192e')
  gradient.addColorStop(1,'#130906d1')
  base.fillStyle=gradient
  base.fillRect(0,0,n,n)
  const light=canvas(n,n)
  light.translate(n/2,n/2)
  light.scale(n/field,n/field)
  light.transform(1,-.032,-.68,1,0,0)
  if(venue==='tea'||venue==='alley'||venue==='bamboo'){
    // Raking light through timber mullions.
    for(const side of [-1,1]){
      light.save()
      light.translate(side*1.36-.58,-.34)
      for(let i=-1;i<=1;i++)for(let j=-3;j<=3;j++){
        light.fillStyle='rgba(255,195,109,'+(.18+random()*.18)+')'
        light.fillRect(i*.239,j*.24,.212,.211)
        light.fillStyle='#ffc57628'
        light.fillRect(i*.239+.012,j*.24+.012,.034,.034)
      }
      light.restore()
    }
    const well=light.createRadialGradient(-.23,-.58,0,-.23,-.58,.79)
    well.addColorStop(0,'#ffeead87')
    well.addColorStop(.86,'#ffcf7683')
    well.addColorStop(1,'#d18a4400')
    light.fillStyle=well
    light.fillRect(-1.1,-1.42,1.8,1.77)
    for(let j=0;j<290;j++){
      light.globalCompositeOperation='destination-out'
      light.fillStyle='rgba(0,0,0,'+random()*.52+')'
      light.beginPath()
      light.ellipse((random()-.5)*3.82,random()*1.6-1.22,.11*random(),.03*random(),random()*Math.PI,0,2*Math.PI)
      light.fill()
    }
  }else{
    const night=venue==='club'||venue==='rain'
    base.fillStyle=night?'#1e0e1b8a':venue==='loft'?'#bcb0a495':'#ffd59241'
    base.fillRect(0,0,n,n)
    const colours=venue==='rain'?['#5aa7ec55','#bb5d8050']:night?['#db811355','#e3942355']:['#ffdda974','#fff1bb50']
    for(let i=-3;i<=3;i++){
      const sun=light.createLinearGradient(0,-1.55,0,1.16)
      sun.addColorStop(0,colours[i<0?0:1]);sun.addColorStop(1,'transparent')
      light.fillStyle=sun
      light.fillRect(.564*i,-1.55,night?.18:.51,2.72)
    }
  }
  base.save()
  base.globalCompositeOperation='screen'
  base.filter='blur('+n*.004+'px)'
  base.drawImage(light.canvas,0,0)
  base.restore()
  const map=texture(c.canvas)
  map.anisotropy=4
  function shade(table:Footprint,furniture:Footprint[]) {
    c.drawImage(base.canvas,0,0)
    c.save()
    c.translate(n*.5,n*.5)
    c.scale(n/field,-n/field)
    function shadow(p:Footprint,grow:number,opacity:number){
      c.save()
      c.translate(p.x,p.y)
      c.rotate(p.angle)
      c.scale(p.width*grow,p.depth*grow)
      const g=c.createRadialGradient(0,0,.15,0,0,.73)
      g.addColorStop(0,'rgba(13,6,9,'+opacity+')')
      g.addColorStop(.65,'rgba(10,6,9,'+opacity*.56+')')
      g.addColorStop(1,'#0e080700')
      c.fillStyle=g
      c.fillRect(-.75,-.75,1.5,1.5)
      c.restore()
    }
    shadow(table,1.45,.65)
    shadow({...table,x:table.x+.28,y:table.y-.49},1.21,.49)
    for(const item of furniture) {
      shadow(item,1.26,.68)
      shadow({...item,x:item.x+.083,y:item.y-.16},1.46,.39)
    }
    c.restore()
    map.needsUpdate=true
  }
  return {map,shade}
}

export function lanternSkin(print:HTMLCanvasElement){
  const c=canvas(256,256)
  const g=c.createLinearGradient(0,0,0,256)
  g.addColorStop(0,'#713016')
  g.addColorStop(.14,'#e39244')
  g.addColorStop(.43,'#fff2bd')
  g.addColorStop(.64,'#ffdd88')
  g.addColorStop(.92,'#cf6523')
  g.addColorStop(1,'#5d200e')
  c.fillStyle=g
  c.fillRect(0,0,256,256)
  c.save()
  c.globalCompositeOperation='multiply'
  c.globalAlpha=.59
  c.drawImage(print,78,9,108,235)
  c.restore()
  for(let y=0;y<256;y+=6){
    c.fillStyle='#65260759';c.fillRect(0,y,256,1.3)
    c.fillStyle='#fff2cc34';c.fillRect(0,y+1,256,1)
  }
  for(let x=0;x<256;x+=32){
    c.fillStyle='#74320a9c'
    c.fillRect(x,0,1.8,256)
  }
  c.fillStyle='#6f350d59'
  for(let i=1;i<7;i++){
    c.fillRect(0,i*2,256,1)
    c.fillRect(0,254-i*2,256,1)
  }
  return texture(c.canvas)
}

// Sample the same pool of window light on a curved chair and on a flat
// partition. In room coordinates these shadows stay still as the lens moves.
export function teaDaylight(root:Group){
  const ctx=canvas(512,512)
  let seed=80412
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223)>>>0)/4294967296
  ctx.fillStyle='#000'
  ctx.fillRect(0,0,512,512)
  ctx.translate(256,256);ctx.rotate(-.57)
  for(let i=-7;i<8;i++)for(let j=-6;j<8;j++){
    ctx.fillStyle='#fbefd5'
    ctx.fillRect(i*51,j*57,40,48)
    ctx.fillStyle='#322318'
    ctx.fillRect(i*51+16,j*57+19,9,10)
  }
  for(let i=0;i<370;i++){
    ctx.fillStyle='rgba(6,5,1,'+(.22+rand()*.56)+')'
    ctx.beginPath()
    ctx.ellipse(rand()*712-356,rand()*712-356,6+rand()*42,3+rand()*7,rand()*Math.PI,0,Math.PI*2)
    ctx.fill()
  }
  const filtered=canvas(512,512)
  filtered.filter='blur(4px)';filtered.drawImage(ctx.canvas,0,0)
  const sun=texture(filtered.canvas,true)
  const inverseHeight={value:1}
  const time={value:0}
  const visited=new Set<MeshStandardMaterial>()
  root.traverse(obj=>{
    if(!(obj instanceof Mesh) || !(obj.material instanceof MeshStandardMaterial))return
    const m=obj.material
    if(visited.has(m))return
    visited.add(m)
    m.onBeforeCompile=shader=>{
      shader.uniforms.teaScale=inverseHeight
      shader.uniforms.leafTime=time
      shader.uniforms.teaWindow={value:sun}
      shader.vertexShader='uniform float teaScale; varying vec3 teaPoint;\n'+shader.vertexShader.replace(
        '#include <project_vertex>',`
        #include <project_vertex>
        vec4 localTea = vec4(transformed,1.);
        #ifdef USE_INSTANCING
          localTea=instanceMatrix*localTea;
        #endif
        teaPoint=(modelMatrix*localTea).xyz*teaScale;
      `)
      shader.fragmentShader='varying vec3 teaPoint; uniform float leafTime; uniform sampler2D teaWindow;\n'+shader.fragmentShader.replace(
        '#include <opaque_fragment>',`
        vec2 litAt=teaPoint.xy+vec2(-.69,.83)*teaPoint.z;
        float shadow=texture2D(teaWindow,litAt*.163+.5).r;
        float foliage=sin(litAt.x*21.+sin(litAt.y*18.+leafTime)+.53*leafTime);
        shadow*=.91+.09*foliage;
        float sunbeam=1.-smoothstep(-1.45,1.75,litAt.x-.48*litAt.y);
        float penumbra=1.-smoothstep(1.6,1.82,teaPoint.y);
        float reflected=exp(-3.8*abs(teaPoint.z+.76))*exp(-3.*abs(teaPoint.x))*.18;
        float warm=exp(-2.4*distance(teaPoint,vec3(-.535,.74,.774)))+
                   exp(-2.5*distance(teaPoint,vec3(1.055,1.14,.725)));
        float falloff=.41+.46*clamp(teaPoint.z+.66,0.,1.);
        float windowDip=1.-.41*smoothstep(1.2,1.91,abs(teaPoint.x));
        float inside=smoothstep(-.76,-.65,teaPoint.z);
        float canopy=1.-.25*smoothstep(.5,1.55,teaPoint.z);
        outgoingLight*=falloff*vec3(.9,.95,1.02)*windowDip*canopy;
        float spotLight=(.34+.66*max(0.,dot(inverseTransformDirection(normal,viewMatrix),vec3(-.46,.58,.67))));
        outgoingLight+=diffuseColor.rgb*(vec3(.94,.77,.54)*(reflected+2.20*sunbeam*shadow*penumbra*spotLight)
                      +vec3(1.20,.63,.24)*warm*inside);
        #include <opaque_fragment>
      `)
    }
  })
  return {fit(height:number){inverseHeight.value=1/height},move(t:number){time.value=t},dispose(){sun.dispose()}}
}
