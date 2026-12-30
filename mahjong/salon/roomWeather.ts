import {AdditiveBlending,BufferGeometry,Color,Float32BufferAttribute,Group,Mesh,MeshStandardMaterial,Points,PointsMaterial} from 'three'
import {canvas,texture} from './atlas'
import type {RoomId} from './fittings'

// Paint indirect light in physical room coordinates. Shadows, highlights
// and window projections move with the furniture when the lens changes.
export function windowLight(root:Group,id:RoomId) {
  const night=id==='rain'||id==='club'
  const factor={value:1}
  const time={value:0}
  const colour={value:new Color(
    id==='rain'?'#699bff':id==='club'?'#ffb354':id==='loft'?'#cfedff':
      id==='bamboo'?'#e1ffac':id==='home'?'#ffb788':'#ffdb9f')}
  const mask=new Set<MeshStandardMaterial>()
  root.traverse(o=>{
    if(!(o instanceof Mesh)||!(o.material instanceof MeshStandardMaterial))return
    const m=o.material
    if(mask.has(m))return
    mask.add(m)
    const prior=m.onBeforeCompile
    const key=m.customProgramCacheKey()
    m.customProgramCacheKey=()=>key+'-bay-'+id
    m.onBeforeCompile=(shader,renderer)=>{
      prior.call(m,shader,renderer)
      shader.uniforms.roomScale=factor
      shader.uniforms.lightTime=time
      shader.uniforms.skyTint=colour
      shader.vertexShader='varying vec3 roomPoint;uniform float roomScale;\n'+shader.vertexShader.replace('#include <project_vertex>',`
        #include <project_vertex>
        vec4 qRoom=vec4(transformed,1.);
        #ifdef USE_INSTANCING
          qRoom=instanceMatrix*qRoom;
        #endif
        roomPoint=(modelMatrix*qRoom).xyz*roomScale;
      `)
      shader.fragmentShader='varying vec3 roomPoint;uniform float lightTime;uniform vec3 skyTint;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
        vec3 q=roomPoint;
        vec2 ray=q.xy+vec2(-.55,.69)*q.z;
        float roomRim=1.-smoothstep(1.12,2.38,abs(q.x));
        float ao=.45+.55*smoothstep(-.76,.26,q.z);
        float wall=smoothstep(1.39,1.75,q.y);
        float topLight=exp(-5.*abs(q.z-.96));
        float cove=wall*(topLight+.58*exp(-13.*abs(q.z+.1)));
        float spill=exp(-2.85*distance(q,vec3(-1.32,1.06,.48)))+
                    exp(-2.42*distance(q,vec3(1.35,1.04,.59)));
        vec3 wn=inverseTransformDirection(normal,viewMatrix);
        float reflected=max(0.,dot(wn,normalize(vec3(-.51,.87,.57))));
        float w=ray.x+.39*ray.y;
        float phase=sin(w*13.+ray.y*8.+lightTime*.56);
        float blinds=smoothstep(.02,.24,abs(sin(w*4.2+phase*.053)));
        float softPool=.64+.36*cos(q.x*5.+.1);
        float catching=(.13+.87*reflected)*(.24+.76*blinds);
        outgoingLight*=ao*(.69+.29*roomRim)*(1.-.23*wall);
        outgoingLight+=diffuseColor.rgb*(.98*vec3(1.,.62,.31)*spill+
          skyTint*(${night?'.63':'1.32'}*catching+(.13+1.22*cove)*softPool));
        outgoingLight+=vec3(.018,.011,.006)*cove;
        #include <opaque_fragment>
      `)
    }
  })
  return {fit(h:number){factor.value=1/h},move(t:number){time.value=t}}
}

// A single point cloud gives each balcony its own depth and motion.
// Fading is per particle, in front of the forest but behind the rail.
export function motes(host:Group,fireflies:boolean){
  const map=canvas(64,64)
  const gradient=map.createRadialGradient(32,32,0,32,32,32)
  gradient.addColorStop(0,'white');gradient.addColorStop(.14,'#fffffacc')
  gradient.addColorStop(.41,'#ffffff3f');gradient.addColorStop(1,'#ffffff00')
  map.fillStyle=gradient;map.fillRect(0,0,64,64)
  const tex=texture(map.canvas)
  const count=fireflies?36:22
  const geo=new BufferGeometry()
  const coords=new Float32BufferAttribute(new Float32Array(count*3),3)
  const colors=new Float32BufferAttribute(new Float32Array(count*3),3)
  geo.setAttribute('position',coords)
  geo.setAttribute('color',colors)
  const mat=new PointsMaterial({size:fireflies?.095:.026,map:tex,vertexColors:true,
    transparent:true,blending:AdditiveBlending,depthWrite:false,toneMapped:false})
  const points=new Points(geo,mat)
  points.frustumCulled=false
  points.renderOrder=2
  host.add(points)
  return {
    // PointsMaterial's size attenuation uses camera-space distance, not
    // the group's model scale. Convert the glow diameter to world units.
    fit(height:number){mat.size=height*(fireflies?.218:.058)},
    move(time:number,motion:boolean){
      points.visible=motion
      if(!motion || !host.visible)return
      const t=time*.001
      for(let i=0;i<count;i++){
        const u=i*2.39996
        const x=1.8*Math.sin(i*12.28)+.1*Math.cos(u+t*1.24)
        const y=(fireflies?1.97:1.25)+.34*Math.cos(i*17+t*.28)
        const z=.29+.66*Math.cos(u*4.46)+.132*Math.sin(t*1.86+u)
        coords.setXYZ(i,x,y,z)
        const a=Math.pow(.5+.5*Math.sin(u*3+t*(1.4+.46*Math.sin(u))),2)
        colors.setXYZ(i,a,a*.89,a*(fireflies?.12:.62))
      }
      coords.needsUpdate=colors.needsUpdate=true
    },
    dispose(){points.removeFromParent();geo.dispose();mat.dispose();tex.dispose()}
  }
}
