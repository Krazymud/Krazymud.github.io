import {
  Color, DynamicDrawUsage, Float32BufferAttribute, InstancedBufferAttribute, InstancedMesh, MeshBasicMaterial,
  MeshStandardMaterial, Object3D, PlaneGeometry, Vector2, type Scene,
} from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { backs, canvas, columns, resin, rows, texture, type FaceAtlas, type Back, type Finish } from './atlas'
import type { Pose } from './space'
import type { Detail } from './preferences'

const capacity=224
const faceColour={ivory:'#fffae6',porcelain:'#f4fbff',bold:'#ffffff'}
const tmp=new Object3D()
const flat=new Color()
const shade=new Color()
const light=new Color()

function occlusionMap() {
  const m=canvas(128,128)
  m.fillStyle='#fff'
  // A short contact umbra, then a tapered penumbra, including on mobile
  // canvases where filter: blur() is unavailable.
  for(let k=0;k<19;k++) {
    const edge=3+k*1.39
    m.globalAlpha=.012+k*.013
    m.beginPath()
    m.roundRect(edge,edge,128-edge*2,128-edge*2,17-k*.45)
    m.fill()
  }
  return texture(m.canvas)
}

// All tile bodies are one instanced batch. A per-instance atlas index selects
// the engraving; the coloured back is an actual band on the rounded sides.
export class Porcelain {
  private mesh:InstancedMesh
  private shadows:InstancedMesh
  private stamps=new InstancedBufferAttribute(new Float32Array(capacity*4),4).setUsage(DynamicDrawUsage)
  private band={value:new Color()}
  private ivory={value:new Color()}
  private weight={value:1}
  private tint=0
  private count=0
  private material:MeshStandardMaterial
  private soft:MeshBasicMaterial
  constructor(scene:Scene,atlas:FaceAtlas,detail:Detail) {
    const g=new RoundedBoxGeometry(1,1.34,.68,detail==='ultra'?3:detail==='balanced'?1:2,.092)
    const n=g.attributes.position.count
    // RoundedBoxGeometry lays out the six face patches in +/- X,Y,Z order.
    const surface=new Float32Array(n)
    for(let i=0;i<n;i++){
      const patch=Math.floor(i*6/n)
      surface[i]=patch===4?1:patch===5?-1:0
    }
    // Face ID is per vertex, not per instance.
    g.setAttribute('tilePlane',new Float32BufferAttribute(surface,1))
    g.setAttribute('imprint',this.stamps)
    this.material=new MeshStandardMaterial({map:texture(atlas.ink),normalMap:atlas.normals?texture(atlas.normals,true):null,
      roughness:.29,metalness:.018,normalScale:new Vector2(.72,.72)})
    this.material.onBeforeCompile=shader=>{
      shader.uniforms.resin=this.band
      shader.uniforms.ceramic=this.ivory
      shader.uniforms.typeWeight=this.weight
      shader.vertexShader='attribute vec4 imprint; attribute float tilePlane; uniform float typeWeight; varying vec4 porcelain; varying vec2 glaze;\n'+
        shader.vertexShader.replace('#include <uv_vertex>',`
          #include <uv_vertex>
          float symbolIndex = tilePlane > .5 ? imprint.x : tilePlane < -.5 ? imprint.y : 37.;
          vec2 cell = vec2(mod(symbolIndex,${columns}.),${rows-1}.-floor(symbolIndex/${columns}.));
          vec2 t = position.xy / vec2(1.,1.34);
          if (tilePlane < -.5) t.y *= -1.;
          if (tilePlane > .5) t *= typeWeight;
          vMapUv = (cell + clamp(t+.5,vec2(.014),vec2(.986))) / vec2(${columns}.,${rows}.);
          #ifdef USE_NORMALMAP
            vNormalMapUv=vMapUv;
          #endif
          porcelain=vec4(position.z,tilePlane,imprint.z,imprint.w);
          float elevation=(instanceMatrix*vec4(position,1.)).z/length(instanceMatrix[0].xyz);
          glaze=vec2(elevation, max(abs(t.x),abs(t.y)));
        `)
      shader.fragmentShader='uniform vec3 resin; uniform vec3 ceramic; varying vec4 porcelain; varying vec2 glaze;\n'+
        shader.fragmentShader.replace('#include <map_fragment>',`
          #include <map_fragment>
          float line = smoothstep(-.112,-.103,porcelain.x);
          float mini = smoothstep(.003,.013,fwidth(vMapUv.x)+fwidth(vMapUv.y));
          if (porcelain.y==0.) {
            diffuseColor.rgb=mix(resin,ceramic*.78,line);
            diffuseColor.rgb*=.82+.18*smoothstep(-.1,.31,porcelain.x);
            diffuseColor.rgb*=1.-.22*(1.-smoothstep(.002,.012,abs(porcelain.x+.109)));
          } else if (porcelain.y>0.) {
            // Preserve the engraved strokes as their footprint approaches a pixel.
            diffuseColor.rgb=pow(diffuseColor.rgb,vec3(1.+mini*1.17))*ceramic;
            float glow=porcelain.z;
            diffuseColor.rgb*=mix(vec3(1.),vec3(1.11,.80,.32),glow);
          }
          diffuseColor.rgb*=.68+.32*smoothstep(.01,.51,glaze.x);
          diffuseColor.rgb*=1.-.135*smoothstep(.401,.496,glaze.y);
          float wear = fract(sin(dot(floor(vMapUv*1024.),vec2(43.36,71.29)))*344.31);
          diffuseColor.rgb*=.99+.012*wear;
        `).replace('#include <roughnessmap_fragment>',`
          #include <roughnessmap_fragment>
          roughnessFactor += .11 * (1.-smoothstep(.08,.85,diffuseColor.g))+.026*wear;
        `).replace('#include <emissivemap_fragment>',`
          #include <emissivemap_fragment>
          totalEmissiveRadiance+=vec3(.26,.10,.008)*porcelain.z*max(.1,diffuseColor.r);
          // A narrow gold rim and warm reflection leave the ink legible.
          totalEmissiveRadiance+=vec3(1.,.46,.07)*porcelain.w*
            (.25*diffuseColor.r+.78*smoothstep(.39,.49,glaze.y));
        `)
    }
    g.clearGroups()
    this.mesh=new InstancedMesh(g,this.material,capacity)
    this.mesh.castShadow=detail==='ultra'
    this.mesh.receiveShadow=detail==='ultra'
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage)
    this.soft=new MeshBasicMaterial({map:occlusionMap(),transparent:true,depthWrite:false,color:0xffffff,opacity:.49})
    this.shadows=new InstancedMesh(new PlaneGeometry(1,1),this.soft,capacity)
    this.shadows.setColorAt(0,flat)
    this.shadows.instanceMatrix.setUsage(DynamicDrawUsage)
    this.shadows.renderOrder=1
    this.mesh.frustumCulled=this.shadows.frustumCulled=false
    scene.add(this.mesh,this.shadows)
  }
  begin(back:Back,surface:Finish) {
    this.count=0
    this.tint=backs[back]
    this.band.value.set(resin[back])
    this.ivory.value.set(faceColour[surface]).multiplyScalar(1.16)
    this.weight.value=surface==='bold'?.91:1
    this.material.roughness=surface==='porcelain'?.18:surface==='bold'?.53:.31
  }
  add(p:Pose,glint=0){
    if(p.size<.1 || this.count>=capacity)return
    const i=this.count++,s=p.size
    tmp.scale.setScalar(s)
    tmp.position.set(p.x,p.y,p.z)
    tmp.rotation.set(p.pitch+(p.back?Math.PI:0),p.roll,p.yaw,'ZXY')
    tmp.updateMatrix()
    this.mesh.setMatrixAt(i,tmp.matrix)
    this.stamps.setXYZW(i,p.face<0?37:p.face,this.tint,p.emphasis,p.face<0?0:glint)
    const high=Math.min(3,Math.max(0,p.z/s-.38))
    tmp.position.x+=s*(.038+high*.08)
    tmp.position.y-=s*(.055+high*.065)
    tmp.position.z=.035
    tmp.rotation.set(0,0,p.yaw)
    tmp.scale.set(s*(1.49+high*.13),s*(1.89+high*.13),1)
    tmp.updateMatrix()
    this.shadows.setMatrixAt(i,tmp.matrix)
    flat.setRGB(.003,.004,.007)
    shade.setRGB(.11,.09,.06)
    light.setRGB(.85,.39,.015)
    this.shadows.setColorAt(i,p.emphasis>0?light:high>1?shade:flat)
  }
  draw() {
    this.shadows.count=this.mesh.count=this.count
    this.mesh.instanceMatrix.needsUpdate=this.stamps.needsUpdate=this.shadows.instanceMatrix.needsUpdate=true
    if(this.shadows.instanceColor)this.shadows.instanceColor.needsUpdate=true
  }
  dispose(){
    this.mesh.dispose();this.shadows.dispose()
    this.mesh.geometry.dispose();this.shadows.geometry.dispose()
    this.material.map?.dispose();this.material.normalMap?.dispose()
    this.material.dispose()
    this.soft.map?.dispose();this.soft.dispose()
  }
}
