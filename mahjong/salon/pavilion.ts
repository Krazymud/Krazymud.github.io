import {
  Box3, Frustum, Group, Matrix4, PlaneGeometry, Vector3,
  type Camera, type Material,
} from 'three'
import { fittings, type RoomId } from './fittings'
import { roomKit } from './roomKit'
import { motes,windowLight } from './roomWeather'
import { exterior,photo } from './windowView'
import { backY as y,field,floorZ as f,sideX,teaFloor,type Footprint } from './teaLight'
import type { Detail } from './preferences'
import type { View } from './space'
export {prepareView} from './windowView'

const pi=Math.PI
export function buildPavilion(id:RoomId,detail:Detail,images:HTMLImageElement[]){
  const high=detail==='ultra'
  const root=new Group(),shell=new Group()
  root.add(shell)
  const k=roomKit(high),kit=fittings(k,id)
  const {walnut,dark,metal,ink,cane,plaster,silk,ceramic}=kit
  const {lamp,light}=k
  const p=k.batch(shell)
  const {box,add,bar,frame}=p
  const terrace=id==='bamboo'||id==='sea'
  const night=id==='rain'||id==='club'
  const trim=night?metal:cane
  const ceiling=1.98
  const floorItems:Footprint[]=[]
  function footprint(x:number,b:number,width:number,depth:number){
    floorItems.push({x,y:b,width,depth,angle:0})
  }

  // Full side returns, ceiling and sill enclose the camera path. There is
  // no wall behind the opening; the view beyond it is a separate plane.
  if(id!=='club')exterior(shell,k,id,images[0])
  box(dark,0,-1.13,ceiling,4.62,6.18,.12)
  box(walnut,0,y,.5*(1.32+ceiling),4.52,.13,ceiling-1.28)
  box(dark,0,y,f+.025,4.6,.18,.116)
  box(trim,0,y-.099,f+.082,4.52,.024,.019)
  for(const sign of [-1,1]){
    const x=sign*sideX
    box(plaster,x,-1.16,.62,.12,6.14,2.86)
    box(walnut,x-sign*.056,-1.18,f+.22,.08,6.1,.44)
    for(const z of [f+.04,f+.47,1.3])box(trim,x-sign*.078,-1.18,z,.079,6.13,.033)
    for(let j=0;j<8;j++){
      const at=y-j*.71
      box(walnut,x-sign*.069,at,.63,.088,.089,2.84)
      box(trim,x-sign*.117,at,.51,.014,.01,2.46)
      if(night)box(dark,x-sign*.076,at-.35,.484,.03,.58,1.46)
    }
    box(walnut,x-sign*.126,y-.11,.62,.15,.22,2.84)
  }

  function wall(a:number,b:number,m:Material=plaster){
    box(m,(a+b)/2,y+.01,.3,b-a,.104,2.14)
  }
  function slats(x:number,w:number,n:number){
    wall(x-w/2,x+w/2,dark)
    for(let i=0;i<n;i++)box(walnut,x+((i+.5)/n-.5)*w,y-.062,.32,w/n*.64,.057,2.16)
  }
  function windowFrame(x:number,w:number,n:number,m:Material,sill:number){
    const top=1.34
    if(sill>f)box(walnut,x,y,(sill+f)/2,w,.15,sill-f)
    frame(m,x,y-.044,(sill+top)/2,w,top-sill,.071,.145)
    for(let i=1;i<n;i++){
      const left=x+(i/n-.5)*w
      box(m,left,y-.022,(sill+top)/2,.043,.095,top-sill)
      box(trim,left-.013,y-.076,(sill+top)/2,.006,.012,top-sill)
    }
    box(trim,x,y-.081,sill,w,.21,.032)
  }
  function picture(index:number,x:number,z:number,w:number,h:number,metallic=false){
    const m=photo(k,images[index])
    k.panel(shell,m,x,y-.091,z,w,h)
    frame(walnut,x,y-.081,z,w+.062,h+.062,.072,.11)
    frame(metal,x,y-.108,z,w,h,.012,.043)
    if(metallic){
      const time={value:0}
      m.onBeforeCompile=s=>{
        s.uniforms.giltTime=time
        s.fragmentShader='uniform float giltTime;\n'+s.fragmentShader.replace('#include <map_fragment>',`
          #include <map_fragment>
          float line=vMapUv.x+.18*vMapUv.y-.5-.77*sin(.57*giltTime);
          diffuseColor.rgb*=.79+.9*exp(-76.*line*line)*smoothstep(.1,.67,diffuseColor.r);
        `)
      }
      k.moving.push(t=>{time.value=t})
    }
  }
  function lampPost(x:number,b:number,z:number,r:number){
    add('rod',metal,x,b,f+.024,r*1.59,r*1.59,.048)
    add('rod',metal,x,b,(f+z)/2,.023,.023,z-f)
    add('orb',metal,x,b,z-r*.76,.09,.09,.13)
    kit.shade(shell,p,x,b,z,r)
    footprint(x,b,r*2,r*2)
  }
  function pendant(x:number,b:number,z:number,r:number,red=false){
    const host=new Group()
    host.position.set(x,b,ceiling)
    shell.add(host)
    const q=k.batch(host)
    const h=z-ceiling
    q.box(ink,0,0,h/2,.008,.008,-h)
    const m=kit.shade(host,q,0,0,h,r,red)
    if(red){
      q.add('rod',metal,0,0,h-r*1.31,.02,.02,.099)
      q.add('cone',dark,0,0,h-r*1.99,.042,.042,.172)
    }
    q.finish()
    k.moving.push(t=>{
      host.rotation.y=.018*Math.sin(1.95*t+x*3)
      m.color.set(red?'#ff693b':'#fff9de').multiplyScalar(.95+.049*Math.cos(t*2.1+x))
    })
  }
  function green(x:number,b:number,r:number,h:number,palm=false){
    add('cone',ceramic,x,b,f+r,r*1.97,r*1.97,2*r)
    add('rod',trim,x,b,f+2*r,r*1.61,r*1.61,.026)
    add('rod',dark,x,b,f+2*r+.013,r*1.44,r*1.44,.01)
    k.plant(shell,x,b,f+2*r,h,palm)
    footprint(x,b,2*r,2*r)
  }
  function shelf(x:number,b:number,w:number,n:number){
    box(dark,x,b+.132,.27,w,.052,2.02)
    for(const l of [-1,1])box(walnut,x+l*w/2,b,.27,.05,.32,2.06)
    const sp=1.96/n
    const books=['#8f4925','#ccad78','#114449','#863e32','#325467','#bf8048'].map(hex=>k.surface(hex))
    for(let j=0;j<n;j++){
      const z=f+j*sp+.08
      box(walnut,x,b,z,w,.32,.04)
      box(light,x,b+.06,z+sp-.039,w-.08,.02,.012)
      if(j%3===1 || (night && j%2===0)){
        kit.vase(p,x-.1,b,z+.021,.104,silk)
        kit.vase(p,x+.105,b,z+.021,.071)
      }else for(let i=0;i<7;i++){
        const u=x-w*.41+i*.052
        const h=.175+.112*Math.abs(Math.sin(i*14+j))
        box(books[(i+j)%books.length],u,b,z+.021+h/2,.048,.194,h)
        box(trim,u,b-.098,z+.039+h*.74,.042,.004,.009)
        box(plaster,u,b-.098,z+.044,.039,.004,.008)
      }
    }
    footprint(x,b,w,.31)
  }

  if(id==='alley'){
    // Recessed shop entrance, transom and folding lattice panels.
    wall(-2.25,-1.01);wall(1.01,2.25)
    windowFrame(0,2.06,1,walnut,f)
    box(walnut,0,y-.09,.825,2.24,.12,.105)
    for(let j=-8;j<=8;j++)box(dark,j*.119,y,.995,.018,.05,.31)
    for(const s of [-1,1]){
      const x=s*1.196
      box(walnut,x,y-.16,.25,.355,.044,1.935)
      frame(dark,x,y-.189,.23,.331,1.72,.028,.03)
      for(let j=0;j<6;j++)frame(cane,x,y-.193,-.04+j*.157,.249,.131,.013,.02)
      box(metal,x-s*.13,y-.2,.024,.014,.029,.195)
      pendant(s*.797,1.03,.666,.153,true)
    }
    kit.cabinet(p,-1.632,1.31,.79,-.064)
    kit.vase(p,-1.75,1.29,-.031,.112)
    k.plant(shell,-1.76,1.29,.19,.427)
    // Enameled vacuum flask with a side loop.
    add('rod',k.surface('#bd3423',.31),-1.43,1.32,.172,.146,.146,.398)
    add('rod',metal,-1.43,1.32,.404,.113,.113,.061)
    frame(ink,-1.34,1.32,.224,.071,.149,.014,.017)
    footprint(-1.632,1.31,.79,.39)
    green(1.632,1.16,.194,1.09,true)
    for(let i=0;i<7;i++)box(walnut,0,1.712-i*.423,1.83,4.47,.094,.196)
  }else if(id==='bamboo'){
    windowFrame(0,4.07,1,dark,f)
    // Open balcony and nearby canes, with a second plane of depth beyond the rail.
    for(const z of [-.57,.059,.13])box(walnut,0,y-.082,z,4.35,.113,.072)
    for(let j=-8;j<=8;j++){
      const x=j*.259
      box(dark,x,y-.074,-.225,j%3===0?.069:.035,.055,.663)
      if(j%3===0)add('orb',cane,x,y-.074,.186,.085,.085,.11)
    }
    const bamboo=k.surface('#3c551c')
    for(const s of [-1,1]){
      for(let i=0;i<6;i++){
        const x=s*(1.48+.14*i),b=1.94+.24*(i%4)
        const lean=.132*Math.sin(i*4+s)
        for(let j=0;j<7;j++){
          const z=f+j*.365
          bar(bamboo,x+z*lean,b,z,x+(z+.365)*lean,b,z+.365,.078)
          bar(cane,x+z*lean,b,z,x+(z+.016)*lean,b,z+.016,.085)
        }
        if(i%2===0)k.plant(shell,x,b,.051*i,.84,true)
      }
    }
    pendant(-.96,.88,.597,.21)
    green(1.786,1.118,.21,.83)
    kit.cabinet(p,-1.54,1.203,.742,-.203)
    kit.vase(p,-1.515,1.238,-.17,.135)
  }else if(id==='loft'){
    windowFrame(-1.624,1.233,3,ink,-.638)
    slats(-.858,.347,7)
    wall(-.688,2.28)
    slats(1.83,.71,14)
    picture(1,.366,.475,1.646,.582)
    box(ink,.39,y-.126,-.071,2.094,.355,.092)
    box(light,.39,y-.29,-.104,2.078,.008,.014)
    for(const [x,r] of [[-.34,.076],[.995,.104],[1.16,.062]])kit.vase(p,x,1.635,-.022,r,ink)
    green(-1.143,1.074,.175,.96,true)
    kit.drapes(shell,-1.86,1.53,.54,'#d5c9b8',.74)
    for(const [x,z] of [[1.364,.64],[1.17,.81],[1.578,.827]])pendant(x,1.038,z,.083)
  }else if(id==='sea'){
    windowFrame(0,4.12,1,walnut,f)
    for(const s of [-1,1]){
      kit.drapes(shell,s*1.837,1.5,.69,'#ffefd7',1.74)
      box(dark,s*1.604,1.63,.601,.04,.06,2.61)
    }
    // Glass railing, slender stainless stanchions and sunlit timber handrail.
    for(let i=-3;i<=3;i++)bar(metal,i*.694,1.895,f,i*.694,1.895,-.064,.026)
    box(cane,0,1.895,-.049,4.56,.049,.047)
    green(-1.646,1.145,.182,1.22,true)
    green(1.67,1.19,.168,.644,true)
    pendant(1.314,.945,.668,.196)
  }else if(id==='club'){
    wall(-2.27,2.27,dark)
    picture(0,0,.393,2.526,.88,true)
    for(const s of [-1,1]){
      const x=s*1.633
      frame(metal,x,y-.088,.32,.527,1.94,.022,.034)
      for(const offset of [-.353,.353])box(trim,x+offset,y-.146,.243,.042,.097,2.13)
      lampPost(x,1.28,.429,.201)
      kit.drapes(shell,s*2,1.01,.309,'#731936',.4)
    }
    kit.cabinet(p,0,1.525,2.49,-.17)
    footprint(0,1.525,2.49,.398)
    for(const s of [-1,1])kit.vase(p,s*1.059,1.566,-.137,.109)
    // Faceted hanging crystal tiers with polished rings.
    for(const s of [-1,1]){
      const x=s*.953,b=.787
      box(metal,x,b,1.38,.019,.019,1.27)
      for(let j=0;j<3;j++){
        const diam=.156+j*.088,z=.542+j*.098
        add('rod',metal,x,b,z+.134,diam+.044,diam+.044,.025)
        add('rod',light,x,b,z+.074,diam,diam,.118)
        for(let n=0;n<16;n++){
          const a=n*pi/8
          add('orb',n%3===1?light:lamp,x+diam*.52*Math.sin(a),b+diam*.52*Math.cos(a),z+.058,.028,.026,.141)
        }
      }
      k.haze(shell,x,b-.204,.669,.854,'#ffbc5d',.49)
    }
  }else if(id==='rain'){
    windowFrame(0,3.63,5,ink,-.642)
    for(const s of [-1,1]){
      slats(s*1.99,.365,6)
      kit.drapes(shell,s*1.666,1.455,.611,'#213141',.38)
    }
    lampPost(-1.303,1.025,.454,.212)
    green(-1.755,.819,.155,.681,true)
    kit.cabinet(p,1.442,1.201,1.014,-.102)
    footprint(1.442,1.201,1.014,.37)
    kit.vase(p,1.422,1.197,-.071,.126)
    k.plant(shell,1.422,1.197,.2,.518)
    for(const s of [-1,1]){
      const led=k.paint(s<0?'#35a8dc':'#c77083')
      box(led,.81*s,1.408,-.651,1.45,.015,.026)
      k.haze(shell,s*1.53,1.307,-.335,1.284,s<0?'#5e9bff':'#f06599',.32)
    }
  }else{
    wall(-2.29,-.483)
    windowFrame(.414,1.802,3,walnut,-.48)
    kit.drapes(shell,-.489,1.546,.299,'#cba18b',.81)
    kit.drapes(shell,1.309,1.536,.325,'#e2b797',.81)
    wall(1.295,2.24)
    shelf(1.797,1.47,.606,5)
    // A changing landscape on the television, independent from the window.
    const screen=photo(k,images[1])
    k.panel(shell,screen,-1.22,1.54,.331,1.014,.572)
    const flock=new Group()
    shell.add(flock)
    const birds=k.batch(flock)
    for(let i=0;i<5;i++)for(const sign of [-1,1]){
      birds.bar(ink,i*.033,0,.034*Math.sin(i*2),i*.033+sign*.012,0,.034*Math.sin(i*2)+.007,.0035)
    }
    birds.finish()
    frame(ink,-1.22,1.543,.331,1.047,.609,.042,.046)
    for(const s of [-1,1])bar(ink,-1.22+s*.32,1.56,.067,-1.22+s*.36,1.45,-.054,.025)
    kit.cabinet(p,-1.264,1.5,1.353,-.089)
    footprint(-1.264,1.5,1.353,.38)
    const wash=k.haze(shell,-1.2,1.596,.34,1.61,'#f89163',.24)
    k.moving.push(t=>{
      flock.position.set(-1.3+.35*Math.sin(t*.49),1.531,.46+.041*Math.sin(t*.83))
      flock.scale.z=.88+.22*Math.sin(t*8.5)
      screen.color.setRGB(1,.88+.1*Math.sin(t*1.81),.82+.14*Math.cos(t*2.17))
      wash.material.opacity=.23+.09*Math.sin(t*2.52)
    })
    lampPost(-1.92,.978,.521,.169)
    green(1.315,1.026,.145,.835,true)
  }
  if(terrace||id==='alley'){
    for(let i=0;i<(terrace?4:2);i++)box(terrace?walnut:plaster,0,y+.078+i*.15,f-.029,4.92,.148,.05)
    for(let i=0;i<3;i++)box(walnut,0,y-.08,.992+i*.09,4.42,.18,.072)
  }
  p.finish()

  const chairs=Array.from({length:4},()=>kit.chair())
  chairs[0].visible=false
  const boards=teaFloor(k.wood,detail,id)
  const floor=k.mesh(root,new PlaneGeometry(field,field),
    k.surface('#ffffff',night?.38:.63,.04,boards.map),0,0,f)
  floor.receiveShadow=true
  // Keep the floor inside the window reveal.
  const {position,uv}=floor.geometry.attributes
  for(let i=0;i<position.count;i++)if(position.getY(i)>y){
    position.setY(i,y)
    uv.setY(i,.5+y/field)
  }
  root.add(...chairs)
  const indirect=windowLight(root,id)
  const particles=(id==='bamboo'||id==='alley'||id==='club')?motes(shell,id==='bamboo'):null
  const frustum=new Frustum(),matrix=new Matrix4()
  const rear=new Box3(new Vector3(-2.36,.54,f-.01),new Vector3(2.36,3.1,2.08))
  const wings=[-1,1].map(s=>new Box3(new Vector3(2.09*s-.15,-4.27,f),new Vector3(2.09*s+.15,y,2.11)))
  const boxes=[rear,...wings].map(()=>new Box3())
  return {
    root,
    fit(v:View){
      const h=v.height,half=v.half/h,mid=(v.far+v.near)/2/h
      const scale=Math.max(1,(half+.64)/sideX)
      root.scale.setScalar(h)
      indirect.fit(h)
      particles?.fit(h)
      shell.scale.x=scale
      shell.updateMatrix()
      ;[rear,...wings].forEach((b,i)=>boxes[i].copy(b).applyMatrix4(shell.matrix))
      const s=Math.min(1,half/.54)
      const positions:Footprint[]=floorItems.map(item=>({...item,x:item.x*scale,width:item.width*scale}))
      const place=(i:number,x:number,b:number,angle:number)=>{
        chairs[i].position.set(x,b,f)
        chairs[i].scale.setScalar(s)
        chairs[i].rotation.z=angle
        positions.push({x,y:b,width:.52*s,depth:.484*s,angle})
      }
      place(0,0,v.near/h-.395,pi)
      place(1,half+.321,mid-.042,-pi/2-.079)
      place(2,0,v.far/h+.315,.039)
      place(3,-half-.335,mid+.064,pi/2+.106)
      boards.shade({x:0,y:mid,angle:0,width:2*half,depth:(v.far-v.near)/h},positions)
    },
    focus(camera:Camera){
      root.updateMatrix()
      matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse).multiply(root.matrix)
      frustum.setFromProjectionMatrix(matrix)
      shell.visible=boxes.some(box=>frustum.intersectsBox(box))
    },
    breeze(time:number,motion:boolean){
      const t=motion?time/1000:0
      indirect.move(t)
      particles?.move(time,motion)
      if(shell.visible)for(const step of k.moving)step(t)
    },
    dispose(){particles?.dispose();k.dispose(root)}
  }
}
