import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import type { Match } from './engine'

// Short, damped ceramic resonances above a wood contact sound. No downloads
// or looping sources; unlocking audio always requires a gesture on this page.
export function useClack(){
  const [enabled,set]=useState(()=>{try{return localStorage.getItem('mj.sound')!=='off'}catch{return true}})
  const context=useRef<AudioContext|null>(null)
  const on=useRef(enabled)
  on.current=enabled
  useEffect(()=>{
    return ()=>{void context.current?.close().catch(()=>{});context.current=null}
  },[])
  function unlock(force=false){
    if(!on.current&&!force)return
    try{
      const ctx=context.current??=new AudioContext()
      if(ctx.state==='suspended')void ctx.resume().catch(()=>{})
    }catch{ /* Visual feedback remains available. */ }
  }
  function tap(weight=1,delay=0){
    const ctx=context.current
    if(!on.current||!ctx||ctx.state!=='running')return
    const at=ctx.currentTime+delay
    // A short, high-passed contact transient, followed by the tile resonances.
    const noise=ctx.createBuffer(1,Math.round(ctx.sampleRate*.016),ctx.sampleRate)
    const pcm=noise.getChannelData(0)
    let prev=0
    for(let i=0;i<pcm.length;i++){
      const v=Math.random()-.5
      pcm[i]=(v-prev)*weight*.17*Math.exp(-i*5/pcm.length)
      prev=v
    }
    const hit=ctx.createBufferSource()
    hit.buffer=noise
    hit.connect(ctx.destination)
    hit.start(at)
    for(const [freq,volume,duration] of [[286,.055,.052],[1120,.049,.023],[2190,.032,.036],[3316,.025,.029],[560,.017,.07]]){
      const o=ctx.createOscillator(),gain=ctx.createGain()
      o.frequency.value=freq*(.96+Math.random()*.08)
      o.type='sine'
      gain.gain.setValueAtTime(volume*weight,at)
      gain.gain.exponentialRampToValueAtTime(.0001,at+duration)
      o.connect(gain).connect(ctx.destination)
      o.start(at);o.stop(at+duration+.01)
    }
  }
  function toggle(){
    if(!enabled)unlock(true)
    on.current=!enabled;set(!enabled)
    try{localStorage.setItem('mj.sound',enabled?'off':'on')}catch{ /* optional */ }
    if(!enabled)tap()
  }
  function ending(){
    const ctx=context.current
    if(!on.current||!ctx||ctx.state!=='running')return
    tap(1.2,.04);tap(.6,.12)
    for(const [i,note] of [523.25,659.26,783.99,1046.5].entries()){
      const start=ctx.currentTime+.18+i*.103
      const sound=ctx.createOscillator(),gain=ctx.createGain()
      sound.frequency.value=note
      gain.gain.setValueAtTime(.0001,start)
      gain.gain.exponentialRampToValueAtTime(.038,start+.009)
      gain.gain.exponentialRampToValueAtTime(.0001,start+1.12)
      sound.connect(gain).connect(ctx.destination)
      sound.start(start);sound.stop(start+1.14)
    }
  }
  return {enabled,unlock,tap,toggle,ending}
}

type Spot={x:number;y:number;w:number;zone:string}
function location(el:HTMLElement):Spot{
  const box=el.getBoundingClientRect()
  return {x:box.left+box.width/2,y:box.top+box.height/2,w:box.width,zone:el.dataset.zone??''}
}

// Follow the same physical copy across racks, rivers and melds. Back-facing
// tiles have no identity in the DOM: a remote discard starts from the far rack.
export function useTableMotion(board:RefObject<HTMLElement|null>,g:Match,tap:ReturnType<typeof useClack>['tap']){
  const previous=useRef<{id:string;n:number;map:Map<string,Spot>}|null>(null)
  const round=g.past.length
  useLayoutEffect(()=>{
    const root=board.current
    if(!root){previous.current=null;return}
    const elements=Array.from(root.querySelectorAll<HTMLElement>('[data-place]'))
    const map=new Map(elements.map(el=>[el.dataset.place!,location(el)]))
    const saved=previous.current
    const fresh=!saved||saved.id!==g.id||saved.n!==round
    previous.current={id:g.id,n:round,map}
    if(typeof root.animate!=='function'||window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)return
    if(fresh&&g.round.phase!=='swap')return
    const area=root.getBoundingClientRect()
    // The replacement after a kong comes from the opposite end of the wall.
    const drawn=g.round.drawn
    const stack=drawn===null?0:Math.floor((g.deck.indexOf(drawn)-27)/2)
    const deck=root.querySelector<HTMLElement>('[data-stack="'+stack+'"]')?.getBoundingClientRect()
    const far=root.querySelector<HTMLElement>('.mj-rack.far')?.getBoundingClientRect()
    const flying:Animation[]=[]
    let deal=0,clack=0,drop=false
    for(const el of elements){
      const id=el.dataset.place!,b=map.get(id)!
      let a=fresh?null:saved.map.get(id)
      if(fresh&&(b.zone!=='hand'&&b.zone!=='back'))continue
      if(!a&&b.zone==='river'&&far)a={x:far.left+far.width*.62,y:far.top+far.height*.45,w:b.w*1.55,zone:'back'}
      if(!a&&b.zone==='hand'&&el.closest('.far')){
        // A first win turns the opponent's rack over in place.
        const index=elements.filter(t=>t.closest('.far')&&t.dataset.zone==='hand').indexOf(el)
        if(!fresh)a=saved.map.get('b'+index)
      }
      if(!a&&b.zone==='hand'&&el.classList.contains('received')&&far){
        a={x:far.left+far.width*.5,y:far.bottom,w:b.w*.72,zone:'back'}
      }
      if(!a&&b.zone==='group'&&far&&el.closest('.far'))a={x:far.left+far.width*.53,y:far.top+far.height*.45,w:b.w,zone:'back'}
      if(!a)a={
        x:deck?deck.left+deck.width/2:area.left+area.width*.87,
        y:!fresh&&deck?deck.top+deck.height/2:area.top+area.height*.45,
        w:!fresh&&deck?Math.max(deck.width,deck.height):b.w*.52,zone:'deck',
      }
      const dx=a.x-b.x,dy=a.y-b.y
      const slide=a.zone===b.zone
      const d=Math.hypot(dx,dy)
      if(slide&&d<2)continue
      const reveal=a.zone==='back'&&b.zone==='hand'
      const duration=slide?230:fresh?370:b.zone==='river'?340:420
      const delay=fresh?(deal++%14)*26:reveal?deal++*23:a.zone==='deck'?235:b.zone==='group'&&!slide?clack++*36:0
      const flip=(a.zone==='back'||a.zone==='deck')&&b.zone!=='back'
      if(b.zone==='river'&&!slide)drop=true
      const frames:Keyframe[]=[]
      const sign=dx>0?1:-1
      const height=slide?0:Math.min(80,d*.22+15)
      for(let i=0;i<=16;i++){
        const t=i/16
        // Ballistic lift, one small rebound and friction after first contact.
        const flight=Math.min(1,t/.805), bounce=Math.max(0,(t-.805)/.195)
        const lift=height*(4*flight*(1-flight)+.085*4*bounce*(1-bounce))
        const u=slide?1-(1-t)**3:t<.805?flight*(1.35-.38*flight):.97+.03*bounce
        const x=dx*(1-u)+sign*lift*.2,y=dy*(1-u)-lift*.61
        const yaw=flip?Math.max(0,1-t*1.5)*168:0
        const tilt=slide?0:Math.sin(t*Math.PI)*-19
        const roll=sign*(slide?1:8)*Math.sin(Math.PI*t)*(1-t)
        const scale=(a.w/b.w)*(1-u)+u+lift*.0021
        frames.push({offset:t,transform:'perspective(1100px) translate3d('+x+'px,'+y+'px,0) scale('+scale+') rotateZ('+roll+'deg) rotateX('+tilt+'deg) rotateY('+yaw+'deg)',
          opacity:fresh&&i<2?i/2:1})
      }
      flying.push(el.animate(frames,{duration,delay,fill:'backwards'}))
      if(!slide){
        el.style.zIndex='15'
        el.style.pointerEvents='none'
        const shade=el.querySelector('.mj-shadow')
        if(shade)flying.push(shade.animate([
          {opacity:.25,transform:'translate(0,4px)'},{opacity:.22,transform:'translate(7px,'+height*.68+'px) scale(.8)',offset:.41},
          {opacity:1,transform:'translate(0,0)',offset:.81},{opacity:.8,transform:'translate(1px,3px)',offset:.9},{opacity:1,transform:'none'},
        ],{duration,delay}))
        flying[flying.length-1].onfinish=()=>{el.style.zIndex='';el.style.pointerEvents=''}
      }
    }
    if(fresh)for(let i=0;i<7;i++)tap(.28,.29+i*.056)
    else if(g.steps.at(-1)?.move.type==='hu'){tap(.96,.13);tap(.55,.33);tap(.47,.48)}
    else if(drop){tap(.95,.27);tap(.27,.31)}
    else if(clack){tap(.9,.31);tap(.78,.36);tap(.4,.4)}
    else if(flying.length)tap(.65,.43)
    return ()=>{
      for(const a of flying)a.cancel()
      for(const el of elements){el.style.zIndex='';el.style.pointerEvents=''}
    }
  },[g.id,g.revision,round,board])
  return (el:HTMLElement)=>{
    previous.current?.map.set(el.dataset.place!,location(el))
  }
}

// A discard has to land on the felt. Merely sliding across another tile,
// cancelling a touch or losing pointer capture never commits a move.
export function usePushTile(board:RefObject<HTMLElement|null>,enabled:boolean,turn:string,
  markPosition:(el:HTMLElement)=>void,play:(tile:number)=>void){
  const latest=useRef({markPosition,play})
  latest.current={markPosition,play}
  const held=useRef<HTMLElement|null>(null)
  const swallow=useRef(0)
  useLayoutEffect(()=>{
    const root=board.current
    const field=root?.querySelector<HTMLElement>('.mj-field')
    if(!root||!field||!enabled)return
    const surface=root, dropZone=field
    let drag:{el:HTMLElement;id:number;x:number;y:number;active:boolean}|undefined
    function reset(el:HTMLElement){
      el.style.removeProperty('translate')
      el.style.removeProperty('rotate')
      el.classList.remove('mj-pushing')
      delete surface.dataset.push
    }
    if(held.current){reset(held.current);held.current=null}
    function down(e:PointerEvent){
      const el=(e.target as Element).closest<HTMLElement>('.near button[data-place]')
      if(!el||!e.isPrimary||e.button!==0||drag||held.current)return
      swallow.current=0
      drag={el,id:e.pointerId,x:e.clientX,y:e.clientY,active:false}
      el.setPointerCapture(e.pointerId)
    }
    function over(e:PointerEvent){
      const box=dropZone.getBoundingClientRect()
      return e.clientX>box.left&&e.clientX<box.right&&e.clientY>box.top&&e.clientY<box.bottom
    }
    function move(e:PointerEvent){
      if(!drag||drag.id!==e.pointerId)return
      const x=e.clientX-drag.x,y=e.clientY-drag.y
      if(!drag.active&&Math.hypot(x,y)<9)return
      drag.active=true
      drag.el.classList.add('mj-pushing')
      drag.el.style.translate=x+'px '+y+'px'
      drag.el.style.rotate=Math.max(-8,Math.min(8,x/13))+'deg'
      surface.dataset.push=over(e)?'release':'lift'
    }
    function finish(e:PointerEvent){
      if(!drag||drag.id!==e.pointerId)return
      const {el,active}=drag
      drag=undefined
      if(!active)return
      swallow.current=performance.now()+450
      delete surface.dataset.push
      if(e.type==='pointerup'&&over(e)){
        held.current=el
        latest.current.markPosition(el)
        latest.current.play(Number(el.dataset.place))
      }else{
        const {translate,rotate}=el.style
        reset(el)
        if(el.animate&&!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
          el.animate([{translate,rotate},{translate:'0px 0px',rotate:'0deg'}],{duration:200,easing:'cubic-bezier(.2,.75,.3,1.12)'})
      }
    }
    surface.addEventListener('pointerdown',down)
    surface.addEventListener('pointermove',move)
    surface.addEventListener('pointerup',finish)
    surface.addEventListener('pointercancel',finish)
    surface.addEventListener('lostpointercapture',finish)
    return ()=>{
      if(drag)reset(drag.el)
      surface.removeEventListener('pointerdown',down)
      surface.removeEventListener('pointermove',move)
      surface.removeEventListener('pointerup',finish)
      surface.removeEventListener('pointercancel',finish)
      surface.removeEventListener('lostpointercapture',finish)
    }
  },[enabled,turn,board])
  return (event:{stopPropagation():void;preventDefault():void;detail:number})=>{
    if(event.detail&&performance.now()<swallow.current){
      event.preventDefault()
      event.stopPropagation()
      swallow.current=0
    }
  }
}
