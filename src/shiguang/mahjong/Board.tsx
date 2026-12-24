import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { choices, isTurn, publicWaits, revealed, totals, type Match, type Move, type Round } from './engine'
import { face, nameOf, other, scoreHint, suit, tileName, type Pair, type Seat, type Tile } from './rules'
import { swapSuggestion } from './strategy'
import { Piece } from './Tiles'
import { usePushTile, useTableMotion } from './motion'
import { confirmedKongSeat } from './tablePresence'
import { FarTableStage, NearTableSitter } from './TableCompanions'

type Tap=(weight?:number,delay?:number)=>void
type Names=Pair<string>
type CssVars=CSSProperties&Record<string,string|number>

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

function Walls({deck,wall}:{deck:Tile[];wall:Tile[]}){
  const start=wall.length?deck.indexOf(wall[0])-27:109
  return <div className="mj-walls" aria-hidden="true">
    {['east','south','west','north'].map((position,i)=><div className={'mj-wall '+position+(Math.floor(start/28)===i?' live':'')} key={i}>
      {Array.from({length:14},(_,j)=>{
        const index=i*28+j*2
        const count=Math.max(0,Math.min(start+wall.length,index+2)-Math.max(start,index))
        return <i key={j} data-stack={index/2} className={count===0?'empty':count===1?'single':''}/>
      })}
    </div>)}
  </div>
}

function Medallion({r,seat}:{r:Round;seat:Seat}){
  const chasing=r.chaseTurns!==null
  const cycle=Math.min(6,Math.floor(Math.max(0,(r.chaseTurns??0)-(r.phase==='reply'?1:0))/2)+1)
  return <div className="mj-compass" data-testid="mj-counter">
    <span className="mj-compass-text">{chasing?'追胡':'余牌'}</span>
    <b>{chasing?cycle:r.wall.length}</b>
    <small>{chasing?'/ 六巡':'张'}</small>
    <i className={r.actor===seat?'south':'north'}/>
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
    <span className={'mj-token'+(g.used[who]?' used':'')} title={g.used[who]?'已用追胡签':'还有一枚追胡签'}>追</span>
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
    sub='选同一门三张。任一人不换，双方都不换'
  }else if(r.phase==='chase'){
    const win=r.wins[0]
    title=otherName+'已胡 · '+win.points+' 分'
    sub='收桌就结算，追胡最多各出 6 次'
  }else if(r.phase==='reply'||r.phase==='rob'){
    title=r.phase==='rob'?'对方补杠 · 可抢杠胡':otherName+'打出 '+tileName(offered!)
    sub=c?.hu?scoreHint(c.hu):c?.kongs.length?'碰后出牌，明杠后补摸':'碰后直接出牌，过就自己摸'
  }else{
    title=c?.hu?'可以自摸':r.drawn!==null?'摸到 '+tileName(r.drawn):'轮到你出牌'
    sub=tip||(c?.hu?scoreHint(c.hu):!r.players[seat].river.length?'点选或推到桌心出牌':r.prompt)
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

export function Board({g,seat,names,act,disabled,tap,details,sharedOutfit}:{
  g:Match;seat:Seat;names:Names;act:(m:Move)=>void;disabled:boolean;tap:Tap;details:()=>void;sharedOutfit?:string|null
}){
  const board=useRef<HTMLDivElement>(null)
  const [selected,set]=useState<Tile[]>([])
  const [tip,say]=useState('')
  const r=g.round,swap=r.phase==='swap'
  const myTurn=isTurn(r,seat)
  // Preserve the selection if the partner chose their exchange first.
  const key=[g.id,g.past.length,seat,swap?'swap':g.revision].join('/')
  useLayoutEffect(()=>{set([]);say('')},[key])
  const markPosition=useTableMotion(board,g)
  const onClickCapture=usePushTile(board,myTurn&&r.phase==='discard'&&!disabled,key,markPosition,
    tile=>act({type:'discard',tile}))
  const select=(t:Tile)=>{
    if(disabled)return
    say('')
    if(swap){
      if(selected.includes(t))set(selected.filter(x=>x!==t))
      else if(selected.length&&suit(face(selected[0]))!==suit(face(t)))say('换出的三张要同一门，先取消已选牌')
      else if(selected.length>=3)say('已选三张，点选中的牌可以取消')
      else set([...selected,t])
    }else if(selected[0]===t){act({type:'discard',tile:t});return}
    else set([t])
    tap(.49)
  }
  const enemy=other(seat)
  const arriving=!swap&&!r.players[0].river.length&&!r.players[1].river.length?r.swaps[enemy]??[]:[]
  return <div ref={board} className="mj-board" data-testid="mj-board" data-phase={r.phase} onClickCapture={onClickCapture}>
    <div className="mj-away mj-away-seated">
      <FarTableStage g={g} seat={seat} names={names} sharedOutfit={sharedOutfit}/>
      <Rack r={r} side={enemy} far inspect={false} selected={[]} arriving={[]}/>
      <PlayerLine g={g} who={enemy} names={names} local={false}/>
    </div>
    <div className="mj-field">
      <Walls wall={r.wall} deck={g.deck}/>
      <div className="mj-carpet" role="group" aria-label="牌河">
        <River r={r} s={enemy}/>
        <div className="mj-center">
          {swap?<span className="mj-latest">四局轮庄</span>:<button className="mj-river-open" onClick={details}>看牌河</button>}
          <Medallion r={r} seat={seat}/>
          <span className="mj-latest">{r.wins[0]?'首胡 '+tileName(r.wins[0].tile):swap?'换三张':r.prompt.startsWith('保留')?'原手开局':r.prompt.startsWith('换牌完成')?'换牌完成':r.prompt}</span>
        </div>
        {swap?<Exchange r={r} seat={seat} selected={selected}/>:<River r={r} s={seat}/>}
      </div>
      <Callout g={g}/>
      <div className="mj-drop-note" aria-hidden="true"/>
      {tip&&<button className="mj-tip" role="status" onClick={()=>say('')}>{tip}</button>}
    </div>
    <div className="mj-self">
      <div className="mj-near-seat">
        <NearTableSitter g={g} seat={seat} names={names} selectedCount={selected.length} sharedOutfit={sharedOutfit}/>
        <PlayerLine g={g} who={seat} names={names} local/>
      </div>
      <Turn g={g} seat={seat} names={names} selected={selected} choose={t=>{set(t);say(t.length?'':'这手适合保留，仍可自行选牌')}}
        disabled={disabled} act={act} details={details}/>
      <Rack r={r} side={seat} far={false} inspect={false} selected={selected} arriving={arriving}
        select={myTurn&&(swap||r.phase==='discard')?select:undefined}/>
    </div>
  </div>
}

export function HandView({round,side}:{round:Round;side:Seat}){
  const p=round.players[side]
  const win=round.chaseTurns===null?round.wins[0]:round.wins[1]
  return <div className="mj-mini-rack">
    {p.melds.map((m,i)=><span className="mj-mini-group" key={i}>{m.tiles.map(t=><Piece key={t} f={face(t)} small/>)}</span>)}
    {p.hand.map(t=><Piece key={t} f={face(t)} small/>)}
    {win?.seat===side&&<span className="mj-win-tile"><Piece f={face(win.tile)} small/></span>}
  </div>
}
