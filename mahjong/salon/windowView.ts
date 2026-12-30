import { Group, MeshBasicMaterial, PlaneGeometry, SRGBColorSpace, Texture } from 'three'
import type { RoomId } from './fittings'
import type { Kit } from './roomKit'
import { backY } from './teaLight'
import lane from '../art/rooms/lane.webp'
import forest from '../art/rooms/forest.webp'
import coast from '../art/rooms/coast.webp'
import harbour from '../art/rooms/harbour.webp'
import town from '../art/rooms/town.webp'
import city from '../art/rooms/city.webp'
import gilding from '../art/rooms/gilding.webp'
import hills from '../art/rooms/hills.webp'
import sun from '../art/rooms/sun.webp'

const sources:Record<RoomId,string[]>={
  alley:[lane],bamboo:[forest],sea:[coast],rain:[harbour],
  home:[town,sun],loft:[city,hills],club:[gilding],
}

// Keep at most one decoded room ready, including offline embedded images.
let last:{id:RoomId;promise:Promise<HTMLImageElement[]>}|undefined
export function prepareView(id:RoomId){
  if(last?.id===id)return last.promise
  const promise=Promise.all(sources[id].map(async url=>{
    const img=new Image()
    img.src=url
    await img.decode()
    return img
  })).catch(error=>{if(last?.promise===promise)last=undefined;throw error})
  last={id,promise}
  return promise
}

export function photo(k:Kit,image:HTMLImageElement) {
  const map=new Texture(image)
  map.colorSpace=SRGBColorSpace
  map.needsUpdate=true
  map.anisotropy=4
  return k.paint('#ffffff',map)
}

// The far view stays behind the real window. Water highlights are confined
// to the sea below the horizon. The drops instead live at the near glass.
export function exterior(host:Group,k:Kit,id:RoomId,img:HTMLImageElement) {
  const clock={value:0}
  const mat=photo(k,img)
  const waterfront=id==='sea'
  const city=id==='rain'
  if(waterfront || city){
    mat.customProgramCacheKey=()=>id+'-sky'
    mat.onBeforeCompile=s=>{
      s.uniforms.roomTime=clock
      s.fragmentShader='uniform float roomTime;\n'+s.fragmentShader.replace('#include <map_fragment>',`
        #include <map_fragment>
        vec2 uv=vMapUv;
        float phase=uv.x*23.+3.*sin(uv.y*120.+uv.x*9.+roomTime*.66);
        float gleam=sin(phase+uv.y*200.+roomTime*1.75);
        ${waterfront?`
          float tide=1.-smoothstep(.20,.55,uv.y);
          float path=exp(-15.*abs(uv.x-.18));
          float fleck=pow(max(0.,gleam),8.)*(.4+.6*sin(uv.y*442.+roomTime));
          diffuseColor.rgb+=tide*(.095*vec3(.24,.65,.78)*gleam+vec3(1.,.68,.4)*path*fleck);
        `:`
          float lamps=smoothstep(.16,.54,diffuseColor.r+diffuseColor.b);
          float twinkle=sin(floor(uv.x*108.)*7.1+floor(uv.y*100.)*.78+roomTime*2.);
          diffuseColor.rgb*=1.+.15*lamps*twinkle;
        `}
      `)
    }
    k.moving.push(t=>{clock.value=t})
  }
  // At the steepest pitch a ray grazing the threshold travels another
  // 1.25 m before hitting the view. Continue only the bottom strip down
  // into that blind area; keep the horizon and all landmarks in place.
  const vista=new PlaneGeometry(6.88,3.06,1,8)
  const vertices=vista.attributes.position
  for(let i=0;i<vertices.count;i++)if(vertices.getY(i)<-1.52)vertices.setY(i,-3.72)
  k.mesh(host,vista,mat,id==='alley'?-.59:0,3.03,waterfront?.16:id==='bamboo'?.29:-.08).rotation.x=Math.PI/2
  if(!city)return
  // Local glass coordinates keep refraction streaks registered as the
  // head rises past the jamb. No full-screen filter or render target.
  const rain=k.track(new MeshBasicMaterial({transparent:true,depthWrite:false,toneMapped:false}))
  rain.onBeforeCompile=s=>{
    s.uniforms.roomTime=clock
    s.vertexShader='varying vec2 pane;\n'+s.vertexShader.replace('#include <begin_vertex>',`
        #include <begin_vertex>
        pane=position.xy;
      `)
    s.fragmentShader=`varying vec2 pane;
      uniform float roomTime;
      float noiseAt(vec2 p){return fract(sin(dot(p,vec2(113.3,57.9)))*14973.73);}
      float drops(vec2 uv,float scale,float speed){
        vec2 grid=uv*vec2(14.,4.)*scale;
        float branch=noiseAt(vec2(floor(grid.x),1.));
        grid.y+=roomTime*speed*(.45+branch)+branch*28.;
        vec2 f=fract(grid)-.5;
        f.x-=(noiseAt(floor(grid))-.5)*.78;
        float line=(1.-smoothstep(.005,.032,abs(f.x)))*(1.-smoothstep(.01,.43,abs(f.y)));
        float drop=1.-smoothstep(.026,.089,length(f*vec2(1.,2.1)));
        return (drop+.3*line)*(.3+branch);
      }
      `+s.fragmentShader.replace('#include <opaque_fragment>',`
        vec2 uv=pane;
        uv.x-=.055*uv.y;
        float spray=drops(uv,1.,.58)+.65*drops(uv,1.72,2.8)+.8*drops(uv,.6,.16);
        diffuseColor.a=min(.67,.012+spray*.57);
        outgoingLight=vec3(.59,.79,1.);
        #include <opaque_fragment>
      `)
  }
  const glass=k.mesh(host,new PlaneGeometry(4.2,2.55),rain,0,backY+.065,.566)
  glass.rotation.x=Math.PI/2
  glass.renderOrder=1
}
