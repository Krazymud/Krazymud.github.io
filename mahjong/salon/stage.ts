import { Color, PerspectiveCamera, Scene, SRGBColorSpace, TextureLoader, WebGLRenderer } from 'three'
import { prepareFaces, type Back, type Finish, type FaceAtlas } from './atlas'
import { readLayout } from './layout'
import { alignCamera, clamp, type View } from './space'
import { Porcelain } from './porcelain'
import { lacquer, lighting } from './materials'
import { machine } from './machine'
import { assemble, choreography,phaseAt,type Shot } from './intro'
import type { Intro } from './useIntro'
import type { RoomView } from '../protocol'
import type { TableSound } from '../tableSound'
import type { Detail, Preferences } from './preferences'
import { baize,furnish } from './room'
import { venues,type Background } from './venues'
import { hands } from './hands'
import { accent,openingCamera } from './camera'
import { planMove, poseAt, type Action, type Release } from './moves'
import bamboo from '../art/felt-bamboo.webp'
import lantern from '../art/felt-koi.webp'
import snow from '../art/felt-crane.webp'

const cloth={bamboo,lantern,snow}
const felt={bamboo:'#0a513c',lantern:'#811b1a',snow:'#173663'}
export type Style3D={venue:Background;back:Back;surface:Finish;scene:keyof typeof cloth}
export interface Feed {
  release?:Release;room:RoomView;style3d:Style3D;intro:Intro;sound:TableSound;config:Preferences;motion:boolean
}
let artwork:Promise<FaceAtlas>|undefined
let level:Detail|undefined
function atlas(quality:Detail) {
  if(!artwork || level!==quality){
    level=quality
    artwork=prepareFaces(quality).catch(e=>{artwork=undefined;throw e})
  }
  return artwork
}
// Sitting in a waiting room is the first unambiguous intent to play.
// Decode only this room's selected surface. WebGL waits for an actual hand.
export async function preflight(detail:Detail,scene:Style3D['scene']) {
  const print=new Image()
  print.src=cloth[scene]
  await Promise.all([atlas(detail),print.decode()])
}
export async function launch(root:HTMLElement,output:HTMLCanvasElement,detail:Detail,style:Style3D,invalid:()=>void){
  const venue=style.venue==='illustrated'?null:style.venue
  const setting=venue?venues[venue]:undefined
  const loader=new TextureLoader()
  const [faces,plate,print]=await Promise.all([atlas(detail),loader.loadAsync(setting?.image??cloth[style.scene]),
    setting?loader.loadAsync(cloth[setting.scene]).catch(()=>null):null])
  if(!output.isConnected){plate.dispose();print?.dispose();return null}
  plate.colorSpace=SRGBColorSpace
  const mat=venue?baize(venue,print?.image):plate
  print?.dispose()
  const gl=output.getContext('webgl2',{alpha:true,antialias:true,powerPreference:'high-performance',premultipliedAlpha:true})
  if(!gl)throw Error('WebGL 2 unavailable')
  const renderer=new WebGLRenderer({canvas:output,context:gl,alpha:true,antialias:true})
  renderer.setClearColor(0,0)
  renderer.debug.onShaderError=()=>{throw Error('Material unavailable')}
  const scene=new Scene()
  const camera=new PerspectiveCamera()
  const lights=lighting(renderer,scene,detail,setting)
  const table=lacquer(scene,mat,setting)
  const interior=venue?furnish(scene,venue,plate,detail):null
  const tiles=new Porcelain(scene,faces,detail)
  const motor=machine(scene)
  const actors=hands(scene,detail==='hd')
  let layout:View|undefined,carry:View|undefined,feed:Feed,shot:Shot
  let plan:ReturnType<typeof choreography>=[]
  let disposed=false,raf=0,lastBeat=-1,lastPack=-1
  let localStart=0,rendered=0,warmed=false
  // Some WebKit compositors lose the displayed layer if its backing store
  // is replaced after presentation, even while readPixels still succeeds.
  // Keep its allocations for this table. Camera and UI always use CSS pixels.
  const fixedSurface=navigator.vendor.startsWith('Apple')
  let lastFrame=0,cost=0,observations=0,pixelLimit=Infinity,pendingScale=false
  let animation:Action|null=null
  function resize(view:View){
    const {width:w,height:h}=view
    const ratio=Math.min(pixelLimit,detail==='ultra'?2:1.5,Math.max(devicePixelRatio,1.25),
      Math.sqrt((detail==='ultra'?3600000:1750000)/Math.max(1,w*h)))
    if(!fixedSurface || !rendered)renderer.setDrawingBufferSize(w,h,ratio)
    alignCamera(camera,w,h)
    lights.align(view)
    table.align(view)
    interior?.fit(view)
  }
  function render(now:number){
    if(disposed||!layout||document.hidden)return
    const v=layout
    const {room,intro,sound,config,style3d}=feed
    const start=intro.start
    if(pendingScale){resize(v);pendingScale=false}
    const introAge=start && warmed?Math.max(0,now-localStart):0
    // The opening can absorb shader linking time in solo play. A shared
    // round keeps its original deadline, even if the first frame came late.
    const duration=start && room.code?Math.max(0,start.began+start.duration-localStart):start?.duration
    const u=start && duration?clamp(introAge/duration):1
    const rolling=u<1
    let carrying=false
    tiles.begin(style3d.back,style3d.surface)
    if(rolling){
      const beat=phaseAt(u)
      if(beat!==lastBeat){
        lastBeat=beat
        intro.setBeat(beat)
        sound.dealBeat(beat,shot.duration)
        output.dataset.beat=String(beat)
      }
      const pack=Math.floor((u-.644)/.017)
      if(pack>=0 && pack<=16 && lastPack!==pack && shot.duration>=5000) {
        lastPack=pack
        sound.packet(pack,(shot.dealer-shot.you+pack+4)%4)
      }
      assemble(v,plan,u,piece=>tiles.add(piece))
    }else{
      sound.endOpening()
      const age=animation?now-animation.time:0
      if(animation && age>=animation.length)animation=null
      for(const piece of v.pieces) {
        const path=animation?.paths.get(piece.key)
        if(path?.kind==='draw' && piece.seat===0 && age<path.delay+path.duration*.83)carrying=true
        tiles.add(path?poseAt(path,age):piece)
      }
    }
    output.toggleAttribute('data-carrying',carrying)
    tiles.draw()
    motor.animate(shot,room,u)
    openingCamera(camera,v,rolling && config.camera && shot.duration>=3000?u:1,!!interior)
    interior?.breeze(now,feed.motion)
    const elapsed=animation?now-animation.time:0
    if(!rolling && config.camera && animation)accent(camera,v,animation,elapsed)
    actors.show(config.hand,animation,elapsed,v,room)
    renderer.render(scene,camera)
    if(!warmed && rolling){
      // Shader linking on a cold GPU can cost the first few hundred ms.
      // Measure from submission so a cold start cannot skip collection.
      localStart=performance.now()
      warmed=true
    }
    output.dataset.tiles=String(v.pieces.length)
    output.dataset.frames=String(++rendered)
    if((rolling||animation) && lastFrame && now>lastFrame && now-lastFrame<230) {
      cost+=now-lastFrame;observations++
      if(observations>=30){
        const ms=cost/observations
        output.dataset.frameMs=ms.toFixed(1)
        if(!fixedSurface && config.quality==='auto' && ms>35 && renderer.getPixelRatio()>.83) {
          pixelLimit=Math.max(.8,renderer.getPixelRatio()*.80)
          pendingScale=true
        }
        cost=observations=0
      }
    }
    lastFrame=rolling||animation?now:0
    output.dataset.calls=String(renderer.info.render.calls)
    output.dataset.moving=animation?String(animation.paths.size):'0'
    if(rolling||animation)raf=requestAnimationFrame(step)
    else if(start)intro.skip()
  }
  function step(now:number){
    raf=0
    try{render(now)}catch{invalid()}
  }
  const engine={
    paint(next:Feed,resizeOnly=false) {
      if(disposed||document.hidden)return
      const winner=next.room.table?.result?.winner
      const view=readLayout(root,winner===null||winner===undefined?-1:(winner-next.room.you+4)%4,next.config.natural)
      if(!view.width||!view.height)return
      if(layout?.width!==view.width||layout.height!==view.height)resize(view)
      const t=next.room.table!
      if(!layout || next.config.natural!==feed?.config.natural || !next.motion || next.intro.start || feed?.intro.start || next.room.paused ||
          layout.width!==view.width || layout.height!==view.height || matchMedia('(prefers-reduced-motion: reduce)').matches){
        animation=null
      }else if(!resizeOnly) {
        const action=planMove(layout,view,feed.room,next.room,performance.now(),next.release)
        if(action || t.handId!==shot?.id)animation=action
        if(action){
          const paths=[...action.paths.values()].filter(p=>!['slide','pick'].includes(p.kind))
          output.dataset.flights=String(Number(output.dataset.flights||0)+paths.length)
        }
      }
      if(t.handId!==shot?.id)carry=feed?.room.table?.result?layout:undefined
      const previousScale=feed?.config.natural
      feed=next
      if(t.handId!==shot?.id){
        lastBeat=lastPack=-1
        localStart=performance.now()
        warmed=false
      }
      shot={id:t.handId,dice:t.dice??[1,1],dealer:t.dealer,you:next.room.you,duration:next.intro.start?.duration??0,arrival:t.arrival}
      if(next.intro.start && (!layout || resizeOnly || next.config.natural!==previousScale || !plan.length || lastBeat<0))plan=choreography(view,shot,carry && carry.width===view.width && carry.height===view.height?carry:undefined)
      if(!next.intro.start){plan=[];carry=undefined}
      layout=view
      motor.layout(view,new Color(setting?.felt??felt[next.style3d.scene]))
      cancelAnimationFrame(raf)
      render(performance.now())
    },
    dispose() {
      if(disposed)return
      disposed=true
      cancelAnimationFrame(raf)
      interior?.dispose();actors.destroy();motor.destroy();tiles.dispose();table.destroy();lights.destroy()
      renderer.dispose()
      if(!output.isConnected) renderer.forceContextLoss()
    }
  }
  try{
    // WebGL can link the table materials off the main thread. Set up
    // shadow and camera bounds first, without consuming any gameplay time.
    if(gl.getExtension('KHR_parallel_shader_compile') && root.clientWidth && root.clientHeight){
      const view=readLayout(root)
      resize(view)
      await renderer.compileAsync(scene,camera)
    }
    if(!output.isConnected){engine.dispose();return null}
    return engine
  }catch(error){
    engine.dispose()
    throw error
  }
}
export type Stage=NonNullable<Awaited<ReturnType<typeof launch>>>
