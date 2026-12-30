import { DoubleSide, Group, PlaneGeometry, type Material } from 'three'
import { canvas,texture } from './atlas'
import type { Venue } from './venues'
import type { Kit,Parts } from './roomKit'
import { floorZ } from './teaLight'

export type RoomId=Exclude<Venue,'tea'>
const pi=Math.PI
export const palette={
  alley:['#d29560','#722914','#f2d9a7','#72553a','#38402d'],
  bamboo:['#ebc277','#735235','#e4d099','#a69265','#6b7142'],
  sea:['#ffdda6','#a17655','#fff1dd','#d8b983','#1b8883'],
  home:['#e1ac77','#714130','#f7dec8','#e2aa72','#9d633c'],
  loft:['#ac8a70','#443331','#e0d7cd','#9b897c','#474443'],
  rain:['#945234','#271526','#633c31','#2b1f31','#204254'],
  club:['#ac5737','#32171d','#5d2930','#a57845','#8c1529'],
} as const

export function fittings(k:Kit,id:RoomId) {
  const [oak,stain,cream,trim,cloth]=palette[id]
  const natural=id==='sea'||id==='bamboo'||id==='alley'
  const royal=id==='club'||id==='rain'
  const weave=canvas(256,256)
  weave.fillStyle='#efe5da';weave.fillRect(0,0,256,256)
  for(let i=0;i<256;i+=4){
    weave.fillStyle='#694f3542';weave.fillRect(i,0,1,256)
    weave.fillStyle='#78564044';weave.fillRect(0,i,256,1)
    for(let j=0;j<256;j+=8){
      weave.fillStyle='#ffffff73';weave.fillRect(i,j+i%8,4,3)
    }
  }
  const walnut=k.surface(oak,.46,.025,k.wood)
  const dark=k.surface(stain,.49,.02)
  const plaster=k.surface(cream,.88)
  const silk=k.surface(cloth,.72,0,texture(weave.canvas))
  const cane=k.surface(trim,.51,0,k.wood)
  const ceramic=k.surface(royal?'#1b3d41':'#f0d9ad',.22,.035)
  const metal=k.brass
  const ink=k.black
  function chair() {
    const group=new Group()
    const {box,add,bar,finish}=k.batch(group)
    for(const i of [-1,1]){
      for(const j of [-1,1]){
        bar(dark,i*.226,j*.219,0,i*.20,j*.182,.438,.036)
        bar(metal,i*.226,j*.219,.006,i*.223,j*.215,.052,.038)
      }
      if(natural){
        bar(cane,i*.218,-.15,.41,i*.218,-.16,.675,.027)
        bar(cane,i*.218,-.19,.66,i*.218,.20,.69,.046)
        bar(walnut,i*.206,.175,.375,i*.2,.237,1.04,.042)
      }
    }
    add('round',walnut,0,0,.403,.49,.46,.061)
    add('round',silk,0,-.012,.459,.469,.445,.095)
    if(natural){
      // Arched back rail with turned rungs, wrapped in split rattan.
      for(let i=0;i<18;i++){
        const a=-1+i/9,b=a+1/9
        bar(cane,a*.222,.251-.023*a*a,1.085-.061*a*a,b*.222,.251-.023*b*b,1.085-.061*b*b,.044)
      }
      for(let i=-6;i<=6;i++){
        const x=i*.028
        bar(walnut,x,.187,.446,x,.24,1.069-.9*x*x,id==='alley'?.021:.012)
      }
      for(let i=0;i<3;i++)bar(cane,-.197,.219,.76+i*.035,.2,.219,.76+i*.035,.017)
      add('round',id==='sea'?plaster:silk,0,.133,.645,.409,.111,.287,0,-.19)
    }else{
      const h=royal?.623:.553
      add('round',dark,0,.212,.466+h*.5,.522,.106,h+.048,0,-.105)
      const n=royal?7:1
      for(let i=0;i<n;i++){
        const f=(i+.5)/n-.5
        add('round',silk,f*.48,.153-.052*f*f,.462+h*.5,.475/n,.1,h-.1*f*f,0,-.105,-.1*f)
      }
      for(const s of [-1,1]){
        add('round',dark,s*.231,-.016,.56,.068,.397,.245)
        add('round',silk,s*.231,-.016,.678,.074,.407,.047)
        box(metal,s*.234,.147,.46+h*.5,.007,.012,h-.04)
      }
      if(royal)for(const s of [-1,1])add('orb',metal,s*.159,.078,.852,.019,.016,.019)
    }
    finish()
    return group
  }
  function cabinet(p:Parts,x:number,y:number,w:number,top:number){
    const h=top-floorZ-.116
    p.add('round',walnut,x,y,top-h*.5,w,.37,h)
    for(const i of [-1,1])for(const j of [-1,1])p.box(dark,x+i*(w/2-.095),y+.125*j,floorZ+.086,.054,.054,.176)
    const n=Math.max(2,Math.round(w/.38))
    for(let i=0;i<n;i++){
      const xx=x+w*((i+.5)/n-.5)
      p.box(dark,xx,y-.18,top-h*.5,w/n-.01,.036,h-.045)
      p.frame(royal?metal:cane,xx,y-.2,top-h*.5,w/n-.06,h-.117,.009,.013)
      p.add('rod',metal,xx,y-.216,top-.154,.02,.02,.097,0,0,pi/2)
    }
    p.box(metal,x,y,top-.013,w+.024,.401,.012)
    p.box(walnut,x,y,top+.012,w+.048,.414,.036)
  }
  function vase(p:Parts,x:number,y:number,z:number,r:number,material:Material=ceramic) {
    p.add('orb',material,x,y,z+r*.9,r*1.72,r*1.72,2*r)
    p.add('rod',material,x,y,z+r*1.99,r*.62,r*.62,r*.8)
    p.add('rod',metal,x,y,z+r*2.4,r*.71,r*.71,.013)
    p.add('rod',metal,x,y,z+.011,r*.99,r*.99,.022)
  }
  function shade(host:Group,p:Parts,x:number,y:number,z:number,r:number,red=false){
    const c=canvas(256,192)
    const grad=c.createLinearGradient(0,0,0,192)
    grad.addColorStop(0,'#7c3d16');grad.addColorStop(.13,'#e8a35a')
    grad.addColorStop(.54,'#fffad3');grad.addColorStop(.88,'#ffd990')
    grad.addColorStop(1,'#c87932')
    c.fillStyle=grad;c.fillRect(0,0,256,192)
    c.fillStyle='#54321735'
    for(let i=0;i<256;i+=5)c.fillRect(i,0,1,192)
    c.fillStyle='#86502b31'
    for(let i=0;i<192;i+=3)c.fillRect(0,i,256,1)
    const mat=k.paint(red?'#ff622c':'#ffffff',texture(c.canvas))
    const orb=id==='alley'||id==='bamboo'||id==='club'
    p.add(orb?'orb':'cone',mat,x,y,z,2*r,2*r,orb?r*2.29:1.46*r)
    for(const s of [-1,1])p.add('rod',metal,x,y,z+s*r*(orb?1:.72),r*(orb?.98:s>0?1.54:2.01),r*(orb?.98:s>0?1.54:2.01),.021)
    if(orb)for(let j=-6;j<=6;j++){
      const h=j/7
      const d=r*2.01*Math.sqrt(1-h*h)
      p.add('rod',red?dark:cane,x,y,z+h*r*1.145,d,d,.0035)
    }
    k.haze(host,x,y-r*1.05,z,r*5.8,red?'#ff4e20':'#ffc064',.46)
    return mat
  }
  function drapes(host:Group,x:number,y:number,width:number,colour:string,wind:number){
    const m=k.surface(colour,.89)
    m.side=DoubleSide
    const time={value:0}
    m.onBeforeCompile=s=>{
      s.uniforms.windClock=time
      s.vertexShader='uniform float windClock;\n'+s.vertexShader.replace('#include <begin_vertex>',`
        #include <begin_vertex>
        float drop=1.-uv.y;
        float pleat=uv.x*38.;
        transformed.x+=.025*sin(drop*3.2+windClock)*drop;
        transformed.z+=.012*cos(pleat*2.)+drop*drop*.074*sin(5.*uv.x+windClock);
        transformed.y+=.013*drop*sin(pleat+windClock);
        `)
    }
    const geo=new PlaneGeometry(width,2.55,72,18)
    const attr=geo.attributes.position
    for(let i=0;i<attr.count;i++)attr.setZ(i,.035*Math.sin(geo.attributes.uv.getX(i)*38))
    geo.computeVertexNormals()
    const curtain=k.mesh(host,geo,m,x,y,.56)
    curtain.rotation.x=pi/2
    k.moving.push(t=>{time.value=t*wind+x})
  }
  return {walnut,dark,plaster,ceramic,metal,ink,silk,cane,chair,cabinet,vase,shade,drapes}
}
export type Fittings=ReturnType<typeof fittings>
