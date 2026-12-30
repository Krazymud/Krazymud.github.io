import { Color, PerspectiveCamera, Scene, SRGBColorSpace, Texture, WebGLRenderer } from 'three'
import { prepareFaces, type Back, type Finish, type FaceAtlas } from './atlas'
import { readLayout,stackTile,tableFrame } from './layout'
import { alignCamera, clamp, type View } from './space'
import { Porcelain } from './porcelain'
import { FrameBudget,pixelRatio } from './renderBudget'
import { lacquer, lighting } from './materials'
import { machine } from './machine'
import { assemble, choreography,machineTime,phaseAt,type Shot } from './intro'
import type { Intro } from './useIntro'
import type { RoomView } from '../protocol'
import type { TableSound } from '../tableSound'
import type { Detail, Preferences } from './preferences'
import { baize,flatRoom,furnish } from './room'
import { venues,type Background } from './venues'
import { hands } from './hands'
import { meldLight } from './meldLight'
import type { Flash } from '../useCues'
import { accent,openingCamera,teaCamera } from './camera'
import { planMove, poseAt, winGlint, withSelection, type Action, type Release } from './moves'
import bamboo from '../art/felt-bamboo.webp'
import lantern from '../art/felt-koi.webp'
import snow from '../art/felt-crane.webp'

const cloth={bamboo,lantern,snow}
const felt={bamboo:'#0a513c',lantern:'#811b1a',snow:'#173663'}
export type Style3D={venue:Background;back:Back;surface:Finish;scene:keyof typeof cloth}
export interface Feed {
  present:()=>Flash|null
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
async function prepareInterior(venue:Background,detail:Detail){
  if(venue==='illustrated')return
  if(venue==='tea'){
    const kit=await import('./teaRoom')
    const images=await kit.prepareTea()
    return ()=>kit.buildTea(detail,images)
  }
  const kit=await import('./pavilion')
  const images=await kit.prepareView(venue)
  return ()=>kit.buildPavilion(venue,detail,images)
}
// Share the in-flight decode between the waiting room and the table.
// A 3D room never waits on a second copy of the illustrated background.
let clothCache:{key:keyof typeof cloth;pending:Promise<HTMLImageElement>}|undefined
function clothFor(key:keyof typeof cloth) {
  if(clothCache?.key===key)return clothCache.pending
  const img=new Image()
  img.src=cloth[key]
  const pending=img.decode().then(()=>img).catch(e=>{
    if(clothCache?.pending===pending)clothCache=undefined
    throw e
  })
  clothCache={key,pending}
  return pending
}
function colourMap(img:HTMLImageElement){
  const map=new Texture(img)
  map.colorSpace=SRGBColorSpace
  map.needsUpdate=true
  return map
}
export async function preflight(detail:Detail,scene:Style3D['scene'],venue:Background) {
  await Promise.all([atlas(detail),clothFor(venue==='illustrated'?scene:venues[venue].scene),prepareInterior(venue,detail)])
}
export async function launch(root:HTMLElement,output:HTMLCanvasElement,detail:Detail,style:Style3D,invalid:()=>void,mode:'game'|'visit'='game'){
  const venue=style.venue==='illustrated'?null:style.venue
  const setting=venue?venues[venue]:undefined
  const [faces,print,build]=await Promise.all([atlas(detail),
    clothFor(setting?.scene??style.scene).catch(()=>undefined),
    prepareInterior(style.venue,detail).catch(()=>undefined)])
  let fallback:HTMLImageElement|undefined
  if(!output.isConnected)return null
  if(setting && !build){
    if(mode==='visit')throw Error('Room unavailable')
    fallback=new Image()
    fallback.src=setting.image
    await fallback.decode()
  }
  if(!output.isConnected)return null
  if(!venue && !print)throw Error('Surface unavailable')
  const gl=output.getContext('webgl2',{alpha:true,antialias:true,
    powerPreference:detail==='balanced'?'low-power':'high-performance',premultipliedAlpha:true})
  if(!gl)throw Error('WebGL 2 unavailable')
  const mat=venue?baize(venue,print,detail):colourMap(print!)
  const renderer=new WebGLRenderer({canvas:output,context:gl,alpha:true,antialias:true})
  renderer.setClearColor(0,0)
  renderer.debug.onShaderError=()=>{throw Error('Material unavailable')}
  const scene=new Scene()
  const camera=new PerspectiveCamera()
  const lights=lighting(renderer,scene,detail,setting)
  const table=lacquer(scene,mat,setting)
  const interior=venue?furnish(scene,venue,build?build():flatRoom(colourMap(fallback!)),detail):null
  output.dataset.environment=build?(venue==='tea'?'teahouse':style.venue):venue?'plate':'illustrated'
  const tiles=new Porcelain(scene,faces,detail)
  const motor=machine(scene,detail==='balanced')
  const actors=hands(scene,detail!=='ultra')
  const glints=meldLight(scene,detail)
  let layout:View|undefined,carry:View|undefined,feed:Feed,shot:Shot
  let plan:ReturnType<typeof choreography>=[]
  let stillWall:typeof plan|undefined
  let disposed=false,raf=0,lastBeat=-1,lastPack=-1
  let localStart=0,rendered=0,warmed=false
  // Some WebKit compositors lose the displayed layer if its backing store
  // is replaced after presentation, even while readPixels still succeeds.
  // Keep its allocations for this table. Camera and UI always use CSS pixels.
  const fixedSurface=navigator.vendor.startsWith('Apple')
  const budget=new FrameBudget()
  const reduced=matchMedia('(prefers-reduced-motion: reduce)')
  let lastFrame=0,pendingScale=false
  let animation:Action|null=null
  function resolution({width:w,height:h}:View) {
    if(fixedSurface && rendered)return
    const base=pixelRatio(detail,w,h,devicePixelRatio,mode==='visit')
    const ratio=Math.min(base,Math.max(.8,base*budget.scale))
    if(output.width!==Math.floor(w*ratio)||output.height!==Math.floor(h*ratio)||renderer.getPixelRatio()!==ratio)
      renderer.setDrawingBufferSize(w,h,ratio)
  }
  function resize(view:View){
    const {width:w,height:h}=view
    resolution(view)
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
    if(pendingScale){resolution(v);pendingScale=false}
    const introAge=start && warmed?Math.max(0,now-localStart):0
    // The opening can absorb shader linking time in solo play. A shared
    // round keeps its original deadline, even if the first frame came late.
    const duration=start && room.code?Math.max(0,start.began+start.duration-localStart):start?.duration
    const u=start && duration?clamp(introAge/duration):1
    const rolling=u<1
    let carrying=false
    // In the dice close-up the entire wall is stationary. The lens and
    // dice continue moving, but neither instance matrices nor ink change.
    const wall=rolling && u<.59 && machineTime(u).lift===1
    const reuse=wall && stillWall===plan
    stillWall=wall?plan:undefined
    if(!reuse)tiles.begin(style3d.back,style3d.surface)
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
      if(!reuse)assemble(v,plan,u,piece=>tiles.add(piece))
    }else{
      sound.endOpening()
      const age=animation?now-animation.time:0
      if(animation && age>=animation.length)animation=null
      for(const piece of v.pieces) {
        const path=animation?.paths.get(piece.key)
        if(path?.kind==='draw' && piece.seat===0 && age<path.delay+path.duration*.83)carrying=true
        tiles.add(path?poseAt(path,age):piece,path?winGlint(path,age):0)
      }
    }
    output.toggleAttribute('data-carrying',carrying)
    if(!reuse)tiles.draw()
    motor.animate(shot,room,u)
    const progress=rolling && config.camera && shot.duration>=3000?u:1
    if(build)teaCamera(camera,v,progress,duration)
    else openingCamera(camera,v,venue?1:progress,!!interior)
    interior?.breeze(now,feed.motion && !reduced.matches)
    const elapsed=animation?now-animation.time:0
    if(!rolling && config.camera && animation)accent(camera,v,animation,elapsed)
    interior?.focus?.(camera)
    glints.show(rolling?null:animation,elapsed)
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
    if((rolling||animation) && lastFrame && config.quality==='auto' && !fixedSurface){
      const sample=budget.sample(now-lastFrame)
      if(sample){
        output.dataset.frameMs=sample.average.toFixed(1)
        pendingScale=sample.changed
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
    // A display table has no participant state. Reuse the very same scene,
    // layout and camera instead of simulating a hand or joining a room.
    visit(now:number,motion:boolean,travel:boolean){
      if(disposed || document.hidden || !root.clientWidth || !root.clientHeight)return
      const width=root.clientWidth,height=root.clientHeight
      if(!layout || layout.width!==width || layout.height!==height){
        layout=tableFrame({width,height},0,height*.883)
        resize(layout)
        motor.layout(layout,new Color(setting?.felt??felt[style.scene]))
        motor.animate({id:'visit',duration:0,dice:[4,6],dealer:0,you:0},null,.6)
        tiles.begin(style.back,style.surface)
        for(let seat=0;seat<4;seat++)for(let pile=0;pile<17;pile++)for(let level=0;level<2;level++){
          tiles.add(stackTile(layout,seat,pile,level))
        }
        tiles.draw()
      }
      if(build)teaCamera(camera,layout,travel?.068+.027*Math.sin(now*.00076):.08)
      else openingCamera(camera,layout,1)
      interior?.focus?.(camera)
      interior?.breeze(now,motion)
      renderer.render(scene,camera)
      rendered++
      output.dataset.frames=String(rendered)
    },
    paint(next:Feed,resizeOnly=false) {
      if(disposed||document.hidden)return
      const winner=next.room.table?.result?.winner
      const view=readLayout(root,winner===null||winner===undefined?-1:(winner-next.room.you+4)%4,next.config.natural)
      if(!view.width||!view.height)return
      if(feed && next.config.quality!==feed.config.quality){
        budget.reset()
        pendingScale=true
      }
      if(layout?.width!==view.width||layout.height!==view.height)resize(view)
      const t=next.room.table!
      if(!layout || next.config.natural!==feed?.config.natural || !next.motion || next.intro.start || feed?.intro.start || next.room.paused ||
          layout.width!==view.width || layout.height!==view.height || reduced.matches){
        animation=null
      }else if(!resizeOnly) {
        const beat=feed.room!==next.room?next.present():null
        const prev=feed.room.table!
        const changed=prev.history.length!==t.history.length || prev.remaining!==t.remaining || !!prev.result!==!!t.result
        const action=changed && !beat ? null :
          planMove(layout,view,feed.room,next.room,beat?.time??performance.now(),next.release,beat?.score)
        if(changed || t.handId!==shot?.id)animation=action
        else if(action)animation=withSelection(animation,action)
        if(action){
          const paths=[...action.paths.values()].filter(p=>!['slide','pick'].includes(p.kind))
          output.dataset.flights=String(Number(output.dataset.flights||0)+paths.length)
        }
      }
      if(t.handId!==shot?.id)carry=feed?.room.table?.result?layout:undefined
      if(next.style3d.back!==feed?.style3d.back || next.style3d.surface!==feed?.style3d.surface)stillWall=undefined
      const previousScale=feed?.config.natural
      feed=next
      if(t.handId!==shot?.id){
        lastBeat=lastPack=-1
        localStart=performance.now()
        warmed=false
      }
      shot={id:t.handId,tea:!!build,dice:t.dice??[1,1],dealer:t.dealer,you:next.room.you,duration:next.intro.start?.duration??0,arrival:t.arrival}
      if(next.intro.start && (!layout || resizeOnly || next.config.natural!==previousScale || !plan.length || lastBeat<0))plan=choreography(view,shot,carry && carry.width===view.width && carry.height===view.height?carry:undefined)
      if(!next.intro.start){plan=[];carry=undefined}
      layout=view
      motor.layout(view,new Color(setting?.felt??felt[next.style3d.scene]))
      cancelAnimationFrame(raf)
      render(performance.now())
    },
    // A server clock tick changes only the centre display. Do not
    // measure 136 DOM tiles or rebuild move paths for every second.
    tick(room:RoomView){
      if(disposed||document.hidden||!feed||!layout||feed.room.seconds===room.seconds ||
          room.table?.handId!==shot.id)return
      feed={...feed,room}
      if(raf || feed.intro.start || room.paused)return
      motor.animate(shot,room,1)
      renderer.render(scene,camera)
      output.dataset.frames=String(++rendered)
    },
    suspend() {
      lastFrame=0
      cancelAnimationFrame(raf)
      animation=null
    },
    dispose() {
      if(disposed)return
      disposed=true
      cancelAnimationFrame(raf)
      glints.dispose();interior?.dispose();actors.destroy();motor.destroy();tiles.dispose();table.destroy();lights.destroy()
      renderer.dispose()
      if(!output.isConnected) renderer.forceContextLoss()
    }
  }
  try{
    // WebGL can link the table materials off the main thread. Set up
    // shadow and camera bounds first, without consuming any gameplay time.
    if(gl.getExtension('KHR_parallel_shader_compile') && root.clientWidth && root.clientHeight){
      const view=mode==='game'?readLayout(root):tableFrame({width:root.clientWidth,height:root.clientHeight},0,root.clientHeight*.883)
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
