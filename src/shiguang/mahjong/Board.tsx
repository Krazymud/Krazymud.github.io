import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { chaseInsight, choices, isTurn, publicWaits, revealed, totals, type ChaseInsight, type Match, type Move, type Round } from './engine'
import { face, nameOf, other, scoreHint, suit, tileName, type Pair, type Seat, type Tile } from './rules'
import { swapSuggestion } from './strategy'
import { Piece } from './Tiles'
import { haptic, useHandGestures, useTableMotion, type MotionPace } from './motion'
import { confirmedKongSeat } from './tablePresence'
import type { DramaSound, PropSound } from './tableAmbience'
import { deriveTableEasterEgg, propMeta, TABLE_PROPS, type TableEasterEgg, type TableProp } from './tableInteractions'
import { FarTableStage, NearTableSitter, type ActivePropBeat } from './TableCompanions'
import { deriveMoveDrama, deriveOpeningDrama, derivePropDrama, type DramaEvent } from './tableDrama'
import { DramaStage } from './DramaStage'
import type { DramaMode, Scene } from './tableStyle'

type Tap=(weight?:number,delay?:number)=>void
type Names=Pair<string>
type CssVars=CSSProperties&Record<string,string|number>
export type BoardFeel={pace:MotionPace;haptics:boolean;scale:number}
const defaultFeel:BoardFeel={pace:'standard',haptics:true,scale:1}
const suitLabels=['万子','筒子','条子','字牌'] as const

const SHUFFLE_SEEDS=Array.from({length:14},(_,i)=>{
  const angle=(i/14)*Math.PI*2
  const swirl=angle+1.15+(i%2===0?.32:-.28)
  const r1=18+(i%3)*12
  const r2=62+(i%4)*14
  const wallSide=i%4
  const wx=wallSide===1?126:wallSide===3?-126:((i-6.5)*14)
  const wy=wallSide===0?-86:wallSide===2?86:((i-6.5)*9)
  return {
    sx:Math.round(Math.cos(angle)*r2)+'px',
    sy:Math.round(Math.sin(angle)*r2*.62)+'px',
    sr:Math.round(((i*47)%70)-35)+'deg',
    mx:Math.round(Math.cos(swirl)*r1)+'px',
    my:Math.round(Math.sin(swirl)*r1*.64)+'px',
    mr:Math.round(((i*29)%54)-27)+'deg',
    tx:Math.round(wx)+'px',
    ty:Math.round(wy)+'px',
    tr:(wallSide%2===0?0:90)+'deg',
    delay:(i%7)*18,
  }
})

function OpeningRitual({scale}:{scale:number}){
  return <div className="mj-ritual" data-testid="mj-ritual" aria-hidden="true"
    style={{'--ritual-ms':Math.round(520*scale)+'ms'} as CssVars}>
    {SHUFFLE_SEEDS.map((s,i)=><span key={i} className="mj-shuffle-tile" style={{
      '--sx':s.sx,'--sy':s.sy,'--sr':s.sr,
      '--mx':s.mx,'--my':s.my,'--mr':s.mr,
      '--tx':s.tx,'--ty':s.ty,'--tr':s.tr,
      '--sd':Math.round(s.delay*scale)+'ms',
    } as CssVars}><Piece f={null} small/></span>)}
  </div>
}

function TileLoupe({r,seat,tile,swap,selected}:{r:Round;seat:Seat;tile:Tile;swap:boolean;selected:Tile[]}){
  const f=face(tile)
  const note=useMemo(()=>{
    if(swap)return suitLabels[suit(f)]+(selected.includes(tile)?' · 已加入换牌':' · 轻点加入换牌')
    if(!isTurn(r,seat)||r.phase!=='discard')return suitLabels[suit(f)]+' · 松手关闭放大'
    const waits=publicWaits(r,seat,tile)
    if(!waits.length)return '上推桌心出牌 · 滑向邻牌切换'
    const names=waits.map(w=>nameOf(w.face)).join('、')
    const left=waits.reduce((sum,w)=>sum+w.unseen,0)
    return left?'打出后听 '+names+' · 最多剩 '+left+' 张':'听 '+names+'（已全部现身）'
  },[r,seat,tile,swap,selected,f])
  return <div className="mj-loupe" data-testid="mj-loupe" aria-hidden="true">
    <span className="mj-loupe-tile"><Piece f={f} small/></span>
    <div className="mj-loupe-copy">
      <strong>{tileName(tile)}</strong>
      <span>{note}</span>
    </div>
  </div>
}

function Rack({r,side,far,inspect,select,selected,arriving}:{
  r:Round;side:Seat;far:boolean;inspect:boolean;select?:(t:Tile)=>void;selected:Tile[];arriving:Tile[]
}){
  const p=r.players[side]
  const mask=far&&!inspect&&!revealed(r,side)
  const hasDraw=r.drawn!==null&&r.actor===side
  const pairs=p.melds.map((m,j)=>
    <div className="mj-meld" key={j} aria-label={m.kind==='pong'?'碰牌':'杠牌'}>
      {m.tiles.map((tile,i)=>{
        const hidden=m.kind==='concealed'&&mask
        return <span key={hidden?'k'+j+'-'+i:tile} className={'mj-slot'+(i===3?' fourth':'')} data-zone="group"
          data-place={hidden?'k'+j+'-'+i:tile} title={hidden?'暗杠':tileName(tile)}>
          <span className="mj-shadow"/><Piece f={hidden?null:face(tile)}/>
        </span>
      })}
    </div>)
  const tile=(t:Tile,i:number)=>{
    const chosen=selected.includes(t)
    const draw=hasDraw&&i===p.hand.length-1
    const cls=['mj-slot',chosen?'selected':'',draw?'drawn':'',!mask&&arriving.includes(t)?'received':''].join(' ')
    const content=<><span className="mj-shadow"/><Piece f={mask?null:face(t)}/></>
    if(select)return <button type="button" key={t} data-place={t} data-zone="hand" className={cls}
      aria-pressed={chosen} onClick={()=>select(t)} aria-label={tileName(t)+(draw?'，刚摸到':'')}>{content}</button>
    return <span key={mask?i:t} className={cls} data-zone={mask?'back':'hand'} data-place={mask?'b'+i:t}
      aria-label={mask?'暗牌':tileName(t)}>{content}</span>
  }
  // Keep each open group together. In portrait the hand can wrap into two
  // rows, but the drawn tile always stays at the far right of its group.
  return <div className={'mj-rack '+(far?'far':'near')+(mask?' hidden-rack':'')} data-testid={far?'mj-opponent':'mj-hand'}
    style={{'--in-hand':p.hand.length,'--groups':p.melds.length} as CssVars}>
    {pairs.length>0&&<div className="mj-melds">{pairs}</div>}
    <div className="mj-row">{p.hand.map(tile)}</div>
  </div>
}

function River({r,s}:{r:Round;s:Seat}){
  const list=r.players[s].river
  const box=useRef<HTMLDivElement>(null)
  const [aspect,ratio]=useState(3)
  useLayoutEffect(()=>{
    const el=box.current
    if(!el||typeof ResizeObserver==='undefined')return
    const observer=new ResizeObserver(([{contentRect:{width,height}}])=>{
      if(height>0)ratio(width/height)
    })
    observer.observe(el)
    return ()=>observer.disconnect()
  },[])
  // A wide, shallow river needs extra columns as the wall runs down.
  // Choose the smallest grid that maximizes the readable face size.
  let columns=8, best=0
  for(let n=8;n<=Math.min(28,Math.max(8,list.length));n++){
    const w=Math.min(aspect/n,.746/Math.max(2,Math.ceil(list.length/n)))
    if(w>best){best=w;columns=n}
  }
  const rows=Math.max(2,Math.ceil(list.length/columns))
  return <div ref={box} className="mj-river" style={{'--columns':columns,'--rows':rows} as CssVars}>
    <div>{list.map(({tile,taken},i)=>{
      const active=!taken&&i===list.length-1&&r.actor!==s&&(r.phase==='reply'||r.phase==='discard'&&r.drawn!==null)
      return taken?<span key={tile} className="mj-taken" title={'已取走的'+tileName(tile)}/>:
        <span key={tile} data-place={tile} className={'mj-slot'+(active?' latest':'')} data-zone="river" aria-label={tileName(tile)}>
          <span className="mj-shadow"/><Piece f={face(tile)}/>
        </span>
    })}</div>
  </div>
}

export function Walls({deck,wall}:{deck:Tile[];wall:Tile[]}){
  const start=wall.length?deck.indexOf(wall[0])-27:109
  const end=start+wall.length
  return <div className="mj-walls" aria-hidden="true">
    {['east','south','west','north'].map((position,i)=><div className={'mj-wall '+position+(Math.floor(start/28)===i?' live':'')} key={i}>
      {Array.from({length:14},(_,j)=>{
        const index=i*28+j*2
        const count=Math.max(0,Math.min(end,index+2)-Math.max(start,index))
        return <i key={j} data-stack={index/2} data-height={count}
          data-head={count>0&&Math.floor(start/2)===index/2?'':undefined}
          data-tail={count>0&&Math.floor((end-1)/2)===index/2?'':undefined}
          className={count===0?'empty':count===1?'single':''}>{count>0&&<b/>}</i>
      })}
    </div>)}
  </div>
}

function Medallion({r,seat,finalCycle}:{r:Round;seat:Seat;finalCycle:boolean}){
  const chasing=r.chaseTurns!==null
  const cycle=Math.min(6,Math.floor(Math.max(0,(r.chaseTurns??0)-(r.phase==='reply'?1:0))/2)+1)
  return <div className={'mj-compass'+(finalCycle?' is-final':'')+(r.suddenDeath?' is-decider':'')} role="img" data-testid="mj-counter"
    aria-label={chasing?'追胡第'+cycle+'巡，余'+r.wall.length+'张':r.suddenDeath?'决胜局，余牌'+r.wall.length+'张':'余牌'+r.wall.length+'张'}>
    <span className="mj-compass-text">{chasing?(finalCycle?'末巡':'追胡'):r.suddenDeath?'决胜':'余牌'}</span>
    <b>{chasing?cycle:r.wall.length}</b>
    <small>{chasing?'/ 六巡':'张'}</small>
    <i className={r.actor===seat?'south':'north'}/>
  </div>
}
function ChaseLanterns({info}:{info:ChaseInsight}){
  return <div className={'mj-chase-lamps'+(info.finalCycle?' is-final':'')} data-testid="mj-chase-lamps" role="status"
    aria-label={`六巡追胡第 ${info.cycle} 巡，${info.summary}`}>
    <span className="mj-lamp-row" aria-hidden="true">
      {Array.from({length:6},(_,i)=>{
        const state=i<info.spent?'out':i===info.spent?(info.finalCycle?'current final':'current'):'lit'
        return <i key={i} className={'mj-lamp '+state} data-lamp={state}/>
      })}
    </span>
    <span className="mj-lamp-note">
      <strong>{info.finalCycle?'最后一巡':`第 ${info.cycle} / 6 巡`}</strong>
      <small>{info.shortHint}</small>
    </span>
  </div>
}
function Exchange({r,seat,selected}:{r:Round;seat:Seat;selected:Tile[]}){
  const choice=r.swaps[seat]??selected
  return <div className="mj-swap-slots" aria-hidden="true">
    {r.swaps[seat]?.length===0?<span>保留原手</span>:[0,1,2].map(i=>
      <div key={i}>{choice[i]!==undefined?<Piece f={face(choice[i])} small/>:<i/>}</div>)}
  </div>
}

function Callout({g}:{g:Match}){
  const move=g.steps.at(-1)?.move
  const title=move?.type==='pong'?'碰':confirmedKongSeat(g)!==null?'杠':
    move?.type==='hu'?'胡':move?.type==='chase'?'追':''
  return title?<div key={g.revision} className="mj-callout" aria-hidden="true">{title}</div>:null
}
function PlayerLine({g,who,local,names}:{g:Match;who:Seat;local:boolean;names:Names}){
  const r=g.round
  const guard=r.wins.find(w=>w.seat===who)
  const waiting=r.phase==='swap'&&r.swaps[who]!==null
  return <div className={'mj-player'+(isTurn(r,who)?' turn':'')}>
    <span className={'mj-seat s'+who} aria-hidden>{who===r.dealer?'庄':'闲'}</span>
    <strong>{names[who]}</strong>
    {local&&names[who]!=='我'&&<small>我</small>}
    <b>{totals(g)[who]}<small> 分</small></b>
    {r.suddenDeath?<span className="mj-token decider" title="决胜局不再追胡，先胡者胜">决</span>:
      <span className={'mj-token'+(g.used[who]?' used':'')} title={g.used[who]?'已用追胡签':'还有一枚追胡签'}>追</span>}
    {guard?<span className="mj-shout">守方 · {guard.source} {tileName(guard.tile)} +{guard.points}</span>:
      r.chaseTurns!==null?<span className="mj-shout">追方</span>:waiting?<span className="mj-shout">已选好</span>:null}
  </div>
}
function describe(r:Round,seat:Seat,tile:Tile|undefined){
  if(tile===undefined)return ''
  const found=publicWaits(r,seat,tile)
  if(!found.length)return '选中 '+tileName(tile)+'，再点一次可打出'
  const choices=found.map(w=>nameOf(w.face)).join('、')
  const left=found.reduce((a,w)=>a+w.unseen,0)
  return left?'打出后听 '+choices+' · 最多剩 '+left+' 张':'能胡的牌都已出现'
}

function Turn({g,seat,names,selected,choose,act,disabled,details}:{
  g:Match;seat:Seat;names:Names;selected:Tile[];choose:(t:Tile[])=>void;act:(m:Move)=>void;disabled:boolean;details:()=>void
}){
  const r=g.round, mine=isTurn(r,seat)
  const swap=r.phase==='swap'
  const c=mine?choices(r):null
  const otherName=names[other(seat)]
  const entry=selected[0]
  const tip=useMemo(()=>describe(r,seat,entry),[r,seat,entry])
  const waiting=useMemo(()=>!mine&&!swap?publicWaits(r,seat):[],[mine,swap,r,seat])
  const offered=r.offered
  let title='',sub=''
  if(!mine){
    title='等'+otherName+(r.phase==='swap'?'选牌':r.phase==='chase'?'决定是否追胡':r.phase==='rob'?'决定是否抢杠胡':'出牌')
    sub=r.phase==='swap'?'双方确认前，选择保密':r.prompt
    if(r.phase==='rob')sub='补杠待确认'
    else if(waiting.length)sub='听 '+waiting.map(w=>nameOf(w.face)).join('、')
  }else if(swap){
    title='换三张　'+selected.length+' / 3'
    sub='选同一门三张，一人不换则都不换'
  }else if(r.phase==='chase'){
    const win=r.wins[0]
    const info=chaseInsight(g)
    title=otherName+'已胡 · '+win.points+' 分'
    sub=info?info.summary:'收桌就结算，追胡最多各出 6 次'
  }else if(r.phase==='reply'||r.phase==='rob'){
    title=r.phase==='rob'?'对方补杠 · 可抢杠胡':otherName+'打出 '+tileName(offered!)
    sub=c?.hu?scoreHint(c.hu):c?.kongs.length?'碰后出牌，明杠后补摸':'碰后直接出牌，过就自己摸'
  }else{
    title=c?.hu?'可以自摸':r.drawn!==null?'摸到 '+tileName(r.drawn):'轮到你出牌'
    sub=tip||(c?.hu?scoreHint(c.hu):!r.players[seat].river.length?'点选、滑选或推到桌心出牌':r.prompt)
  }
  const btn=(text:string,move:Move,theme='',locked=false)=>
    <button type="button" key={text} className={'mj-btn '+theme} onClick={()=>act(move)} disabled={disabled||locked}>{text}</button>
  return <div className="mj-command" data-testid="mj-actions">
    <div className="mj-instruction" aria-live="polite">
      {mine&&offered!==null&&<span className="mj-offer"><Piece f={face(offered)} small/></span>}
      <div><strong>{title}</strong><span>{sub}</span></div>
    </div>
    <div className="mj-action-list">
      {!mine?<button className="mj-btn quiet" onClick={details}>{r.swaps[seat]?.length===3&&!swap?'回看换牌':'查看牌河'}</button>:
        swap?<>
          <button className="mj-btn quiet" onClick={()=>choose(swapSuggestion(r,seat))} disabled={disabled}>推荐</button>
          {btn('原手不换',{type:'swap',tiles:[]},'quiet')}
          {btn('确认换牌',{type:'swap',tiles:selected},'gold',selected.length!==3)}
        </>:r.phase==='chase'?<>
          {btn('收桌',{type:'settle'},'quiet')}
          {btn('用签追胡',{type:'chase'},'gold')}
        </>:<>
          {r.phase==='reply'||r.phase==='rob'?btn('过',{type:'pass'},'quiet'):
            btn(entry===undefined?'出牌':'打 '+tileName(entry),{type:'discard',tile:entry},c?.hu?'quiet':'gold',entry===undefined)}
          {c?.pong&&btn('碰',{type:'pong'},'jade')}
          {c?.kongs.map(k=>btn(({open:'明杠',added:'补杠',concealed:'暗杠'})[k.kind]+' '+nameOf(k.face),{type:'kong',face:k.face},'jade'))}
          {c?.hu&&btn((r.phase==='discard'?'自摸':r.phase==='rob'?'抢杠胡':'胡')+' +'+c.hu.points,{type:'hu'},'red')}
        </>}
    </div>
  </div>
}

function PropStage({prop,showCaption=true}:{prop:ActivePropBeat;showCaption?:boolean}){
  const meta=propMeta(prop.kind)
  return <div key={prop.key} className={'mj-prop-stage is-'+prop.kind} data-testid="mj-prop-stage" data-prop={prop.kind} aria-hidden="true">
    {prop.kind==='tea'&&<div className="mj-prop-tea">
      <span className="mj-tea-steam"><i/><i/><i/></span>
      <span className="mj-tea-cup"><i className="mj-tea-liquid"/></span>
      <span className="mj-tea-saucer"/>
    </div>}
    {prop.kind==='knock'&&<div className="mj-prop-knock">
      <i className="mj-knock-ring r1"/><i className="mj-knock-ring r2"/><i className="mj-knock-ring r3"/>
      <span className="mj-knock-tag">叩叩叩</span>
    </div>}
    {prop.kind==='peanut'&&<div className="mj-prop-peanut">
      <span className="mj-peanut-shell"/>
      <span className="mj-peanut-shadow"/>
    </div>}
    {prop.kind==='face'&&<div className="mj-prop-face">
      <span className="mj-face-badge">
        <i className="mj-face-wink"/>
        <i className="mj-face-tongue"/>
      </span>
      <span className="mj-face-sparkle"/>
    </div>}
    {showCaption&&<span className="mj-prop-caption">{meta.selfNote}</span>}
  </div>
}

function EasterEggStage({egg}:{egg:TableEasterEgg}){
  return <div key={egg.key} className={'mj-easter-stage is-'+egg.kind} data-testid="mj-easter-egg" data-egg={egg.kind} aria-hidden="true">
    {egg.kind==='firefly'&&<span className="mj-field-fireflies"><i/><i/><i/></span>}
    {egg.kind==='steam-heart'&&<span className="mj-steam-heart">♡</span>}
    <span className="mj-easter-pill">{egg.text}</span>
  </div>
}

export function Board({g,seat,names,act,disabled,tap,onProp,onDrama,onDramaEvent,externalDrama=false,dramaActive=false,details,sharedOutfit,catLevel=1,feel=defaultFeel,scene='river',dramaMode='full'}:{
  g:Match;seat:Seat;names:Names;act:(m:Move)=>void;disabled:boolean;tap:Tap;onProp?:(kind:PropSound)=>void;onDrama?:(kind:DramaSound)=>void;onDramaEvent?:(evt:DramaEvent|null)=>void;externalDrama?:boolean;dramaActive?:boolean;details:()=>void;sharedOutfit?:string|null;catLevel?:number;feel?:BoardFeel;scene?:Scene;dramaMode?:DramaMode
}){
  const board=useRef<HTMLDivElement>(null)
  const [selected,set]=useState<Tile[]>([])
  const [preview,setPreview]=useState<Tile|null>(null)
  const [tip,say]=useState('')
  const [trayOpen,setTrayOpen]=useState(false)
  const [activeProp,setActiveProp]=useState<ActivePropBeat|null>(null)
  const [easterEgg,setEasterEgg]=useState<TableEasterEgg|null>(null)
  const [drama,setDrama]=useState<DramaEvent|null>(null)
  const propSeq=useRef(0)
  const propCooldownUntil=useRef(0)
  const propTimer=useRef<number|null>(null)
  const eggTimer=useRef<number|null>(null)
  const dramaTimer=useRef<number|null>(null)
  const prevMatch=useRef<{id:string;round:number;rev:number;wins:number}|null>(null)
  const prevDramaMatch=useRef<Match|null>(null)
  const openedRoundKey=useRef<string|null>(null)
  const r=g.round,swap=r.phase==='swap'
  const myTurn=isTurn(r,seat)
  const showDrama=(next:DramaEvent|null)=>{
    if(externalDrama){
      onDramaEvent?.(next)
      return
    }
    if(dramaTimer.current!==null){
      window.clearTimeout(dramaTimer.current)
      dramaTimer.current=null
    }
    setDrama(next)
    if(!next)return
    if(next.sound)onDrama?.(next.sound)
    const speed=feel.scale===0?0.72:Math.max(0.58,feel.scale)
    const ms=Math.round(next.durationMs*speed)
    dramaTimer.current=window.setTimeout(()=>{
      setDrama(cur=>cur?.id===next.id?null:cur)
      dramaTimer.current=null
    },ms)
  }
  // Preserve the selection if the partner chose their exchange first.
  const key=[g.id,g.past.length,seat,swap?'swap':g.revision].join('/')
  useLayoutEffect(()=>{set([]);setPreview(null);say('')},[key])
  useEffect(()=>()=>{
    if(propTimer.current!==null)window.clearTimeout(propTimer.current)
    if(eggTimer.current!==null)window.clearTimeout(eggTimer.current)
    if(dramaTimer.current!==null)window.clearTimeout(dramaTimer.current)
  },[])
  useEffect(()=>{
    if(!externalDrama&&dramaMode==='off')showDrama(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[dramaMode,externalDrama])
  useEffect(()=>{
    if(externalDrama)return
    const roundKey=`${g.id}:${g.past.length}:${seat}`
    if(g.revision===0&&openedRoundKey.current!==roundKey){
      openedRoundKey.current=roundKey
      prevDramaMatch.current=g
      const openEvt=deriveOpeningDrama(g,seat,names,scene,dramaMode)
      if(openEvt)showDrama(openEvt)
      return
    }
    const before=prevDramaMatch.current
    prevDramaMatch.current=g
    const evt=deriveMoveDrama(before,g,seat,names,dramaMode)
    if(evt)showDrama(evt)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[g.id,g.past.length,g.revision,seat,dramaMode,externalDrama])
  useEffect(()=>{
    if(g.revision===0){
      setEasterEgg(null)
      return
    }
    const egg=deriveTableEasterEgg(g)
    if(!egg)return
    setEasterEgg(egg)
    if(eggTimer.current!==null)window.clearTimeout(eggTimer.current)
    eggTimer.current=window.setTimeout(()=>{
      setEasterEgg(cur=>cur?.key===egg.key?null:cur)
    },3400)
  },[g.id,g.revision])
  const fireProp=(kind:TableProp)=>{
    const now=Date.now()
    setTrayOpen(false)
    if(now<propCooldownUntil.current)return
    propCooldownUntil.current=now+1100
    propSeq.current+=1
    const beat:ActivePropBeat={kind,key:`${kind}-${propSeq.current}`}
    setActiveProp(beat)
    onProp?.(kind)
    haptic(kind==='knock'?'call':'tick',feel.haptics)
    const propEvt=derivePropDrama(kind,seat,names,dramaMode,propSeq.current)
    if(propEvt)showDrama(propEvt)
    if(propTimer.current!==null)window.clearTimeout(propTimer.current)
    propTimer.current=window.setTimeout(()=>{
      setActiveProp(cur=>cur?.key===beat.key?null:cur)
    },2200)
  }
  const petCat=()=>{
    propSeq.current+=1
    onProp?.('pet')
    haptic('tick',feel.haptics)
    const petEvt=derivePropDrama('pet',seat,names,dramaMode,propSeq.current)
    if(petEvt)showDrama(petEvt)
  }
  const motion=useTableMotion(board,g,feel.scale)
  const gestureMode=disabled?'idle':myTurn&&r.phase==='discard'?'discard':myTurn&&swap?'swap':'idle'
  const onClickCapture=useHandGestures({
    board,
    mode:gestureMode,
    turnKey:key,
    haptics:feel.haptics,
    scale:feel.scale,
    markPosition:motion.markPosition,
    onPreview:setPreview,
    onScrubSelect:tile=>{
      say('')
      set(tile===null?[]:[tile])
    },
    onDiscard:tile=>act({type:'discard',tile}),
    onInteract:motion.skip,
  })
  useEffect(()=>{
    const prev=prevMatch.current
    prevMatch.current={id:g.id,round:g.past.length,rev:g.revision,wins:r.wins.length}
    if(!prev||prev.id!==g.id||prev.round!==g.past.length||g.revision<=prev.rev)return
    if(r.wins.length>prev.wins){
      haptic('win',feel.haptics)
      return
    }
    const last=g.steps.at(-1)?.move
    if(confirmedKongSeat(g)!==null||last?.type==='pong'||last?.type==='chase'){
      haptic('call',feel.haptics)
    }
  },[g,r.wins.length,feel.haptics])
  const select=(t:Tile)=>{
    if(disabled)return
    motion.skip()
    say('')
    if(swap){
      if(selected.includes(t))set(selected.filter(x=>x!==t))
      else if(selected.length&&suit(face(selected[0]))!==suit(face(t)))say('换出的三张要同一门，先取消已选牌')
      else if(selected.length>=3)say('已选三张，点选中的牌可以取消')
      else set([...selected,t])
      haptic('tick',feel.haptics)
    }else if(selected[0]===t){
      haptic('drop',feel.haptics)
      act({type:'discard',tile:t})
      return
    }else{
      set([t])
      haptic('tick',feel.haptics)
    }
    tap(.49)
  }
  const enemy=other(seat)
  const arriving=!swap&&!r.players[0].river.length&&!r.players[1].river.length?r.swaps[enemy]??[]:[]
  const actClean=(m:Move)=>{motion.skip();act(m)}
  const chase=chaseInsight(g)
  const chaseMode=chase?(r.chaseTurns===null?'decide':chase.finalCycle?'final':'active'):undefined
  return <div ref={board} className="mj-board" data-testid="mj-board" data-phase={r.phase}
    data-pace={feel.scale===0?'instant':feel.pace}
    data-chase={chaseMode}
    data-sudden-death={r.suddenDeath?'true':undefined}
    style={{'--motion-scale':feel.scale} as CssVars}
    onClickCapture={onClickCapture}>
    <div className="mj-away mj-away-seated">
      <FarTableStage g={g} seat={seat} names={names} sharedOutfit={sharedOutfit} catLevel={catLevel}
        activeProp={activeProp} easterEgg={easterEgg} onPetCat={petCat}/>
      <Rack r={r} side={enemy} far inspect={false} selected={[]} arriving={[]}/>
      <PlayerLine g={g} who={enemy} names={names} local={false}/>
    </div>
    <div className="mj-field">
      <Walls wall={r.wall} deck={g.deck}/>
      {motion.ritualKey&&<OpeningRitual key={motion.ritualKey} scale={feel.scale}/>}
      {chase&&r.chaseTurns!==null&&<ChaseLanterns info={chase}/>}
      <div className="mj-carpet" role="group" aria-label="牌河">
        <River r={r} s={enemy}/>
        <div className="mj-center">
          {swap?<span className="mj-latest">{r.suddenDeath?'先胡者胜':'四局轮庄'}</span>:<button className="mj-river-open" onClick={details}>看牌河</button>}
          <Medallion r={r} seat={seat} finalCycle={Boolean(chase?.finalCycle)}/>
          <span className="mj-latest">{r.wins[0]?'首胡 '+tileName(r.wins[0].tile):r.suddenDeath?'决胜 · 先胡胜':swap?'换三张':r.prompt.startsWith('保留')?'原手开局':r.prompt.startsWith('换牌完成')?'换牌完成':r.prompt}{r.chaseTurns!==null&&<small className="mj-chase-wall">余 {r.wall.length} 张</small>}</span>
        </div>
        {swap?<Exchange r={r} seat={seat} selected={selected}/>:<River r={r} s={seat}/>}
      </div>
      {feel.scale>0&&<Callout g={g}/>}
      {activeProp&&<PropStage prop={activeProp} showCaption={!drama&&!dramaActive}/>}
      {easterEgg&&<EasterEggStage egg={easterEgg}/>}
      {!externalDrama&&drama&&<DramaStage event={drama} scene={scene} scale={feel.scale} onDismiss={()=>showDrama(null)} onSound={onDrama}/>}
      <div className="mj-drop-note" aria-hidden="true"/>
      {preview!==null&&<TileLoupe r={r} seat={seat} tile={preview} swap={swap} selected={selected}/>}
      {motion.animating&&<button type="button" className="mj-skip-anim" onClick={motion.skip}>跳过动画</button>}
      {tip&&<button className="mj-tip" role="status" onClick={()=>say('')}>{tip}</button>}
    </div>
    <div className="mj-self">
      <div className="mj-near-seat">
        <NearTableSitter g={g} seat={seat} names={names} selectedCount={selected.length} sharedOutfit={sharedOutfit} activeProp={activeProp}/>
        <PlayerLine g={g} who={seat} names={names} local/>
        <div className="mj-prop-dock">
          <button type="button" className="mj-prop-trigger" aria-expanded={trayOpen} aria-label="牌桌互动"
            title="倒茶、敲桌、扔花生、做鬼脸" onClick={()=>setTrayOpen(v=>!v)}>
            <i aria-hidden="true">茶</i><span>互动</span>
          </button>
          {trayOpen&&<div className="mj-prop-tray" role="group" aria-label="牌桌互动道具" data-testid="mj-prop-tray">
            {TABLE_PROPS.map(item=><button key={item.id} type="button" className="mj-prop-btn"
              onClick={()=>fireProp(item.id)}>
              <i aria-hidden="true">{item.icon}</i><span>{item.label}</span>
            </button>)}
          </div>}
        </div>
      </div>
      <Turn g={g} seat={seat} names={names} selected={selected} choose={t=>{motion.skip();set(t);say(t.length?'':'这手适合保留，仍可自行选牌')}}
        disabled={disabled} act={actClean} details={details}/>
      <Rack r={r} side={seat} far={false} inspect={false} selected={selected} arriving={arriving}
        select={myTurn&&(swap||r.phase==='discard')?select:undefined}/>
    </div>
  </div>
}

export function HandView({round,side,reveal='static',scale=1}:{round:Round;side:Seat;reveal?:'win'|'draw'|'static';scale?:number}){
  const p=round.players[side]
  const win=round.chaseTurns===null?round.wins[0]:round.wins[1]
  const animated=reveal!=='static'&&scale>0
  const base=p.melds.reduce((sum,m)=>sum+m.tiles.length,0)
  return <div className={'mj-mini-rack'+(animated?' mj-reveal-'+reveal:'')}>
    {p.melds.map((m,i)=><span className="mj-mini-group" key={i}>{m.tiles.map((t,j)=>
      <Piece key={t} f={face(t)} small style={animated?{'--reveal-i':i*3+j} as CssVars:undefined}/>)}</span>)}
    {p.hand.map((t,i)=><Piece key={t} f={face(t)} small style={animated?{'--reveal-i':base+i} as CssVars:undefined}/>)}
    {win?.seat===side&&<span className={'mj-win-tile'+(animated?' mj-win-drop':'')}
      style={animated?{'--reveal-i':base+p.hand.length+2} as CssVars:undefined}><Piece f={face(win.tile)} small/></span>}
  </div>
}
