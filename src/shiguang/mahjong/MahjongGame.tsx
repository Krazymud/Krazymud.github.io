import { Component, useEffect, useRef, useState } from 'react'
import type { TableChannel } from '../../vault/tableChannel'
import { Felt, Hero, Icon } from './Art'
import { Brocade } from './Brocade'
import { Board, type BoardFeel } from './Board'
import { chaseInsight, record, type Match } from './engine'
import { useTableFeel } from './motion'
import { OPPONENTS, opponentById, readOpponent, saveOpponent, type OpponentId } from './opponents'
import { useTableAudio } from './tableAudio'
import { SoundPanel } from './SoundPanel'
import { Guide } from './Guide'
import { History, Popup, Records, Rivers, Settlement } from './Panels'
import { complete, type LocalMode } from './room'
import { other, type Pair, type Seat } from './rules'
import { TileSymbols } from './Tiles'
import { useTable, type TableModel } from './useTable'
import { LookPanel, Panorama, TableTrim } from './Scenery'
import { useTableStyle, type DramaMode, type Scene } from './tableStyle'
import { deriveMoveDrama, deriveOpeningDrama, hasCouplePortrait, type DramaEvent } from './tableDrama'
import { DramaStage } from './DramaStage'
import { CollectionPanel } from './CollectionPanel'
import {
  momentCardId,
  patternProgress,
  readCollection,
  recordRoundOutcome,
  removeMomentCard,
  saveCollection,
  toggleMomentPin,
  type MahjongCollection,
} from './collection'
import './mahjong.css'
import './guide.css'
import './scenery.css'

interface Props {
  io: TableChannel
  preferred: Seat
  network: boolean
  sharedOutfit?: string | null
  catLevel?: number
  back?: () => void
  lock?: () => void
}

type Panel='style'|'audio'|'learn'|'rules'|'collection'|'rivers'|'records'|'history'|'leave'|'close'|LocalMode
const titles:Record<Panel,string>={style:'牌桌外观',audio:'牌桌声音',learn:'正宗场指南',rules:'正宗场指南',collection:'名场面与图鉴',rivers:'牌河',records:'双视角复盘',history:'双人战报',
  leave:'暂时离桌',close:'收起牌桌',pass:'开始同机轮打',practice:'开始陪练'}
const pairNames:Pair<string>=['女生','男生']
function seatNames(practice:boolean,me:Seat,opponent?:OpponentId):Pair<string>{
  if(!practice)return pairNames
  const partner=opponentById(opponent).name
  return me===0?['我',partner]:[partner,'我']
}
function TableLobby({model,open,openCollection,offline,partner,pickPartner,collection}:{
  model:TableModel;open:(p:Panel)=>void;openCollection:(tab:'moments'|'patterns',cardId?:string|null)=>void;offline:boolean;partner:OpponentId;pickPartner:(id:OpponentId)=>void;collection:MahjongCollection
}){
  const {local,room,mySeat,status,preferred,send,busy}=model
  const progress=patternProgress(collection)
  const colBadge=collection.moments.length>0?`${collection.moments.length} CG`:progress.unlocked>0?`${progress.unlocked}/${progress.total}`:''
  const inProgress=room&&room.state!=='closed'&&!complete(room)
  const online=status==='online'
  const activePartner=opponentById(partner)
  const onLocal=(mode:LocalMode)=>{
    if(local&&local.game.round.phase!=='done')open(mode)
    else model.newLocal(mode,mode==='practice'?partner:undefined)
  }
  const resumeLabel=local
    ? (local.game.round.phase==='done'?'上桌战报':'继续本机牌局')+' · '+
      (local.mode==='pass'?'轮打':opponentById(local.opponent).name)+
      (local.game.round.suddenDeath?' 决胜局':' 第 '+(local.game.past.length+1)+' 局')
    : ''
  return <main className="mj-lobby" data-testid="mj-lobby">
    <div className="mj-lobby-stage">
      <Hero/>
      <div className="mj-invite">
        <div className="mj-brow"><i/>正 宗 场<i/></div>
        <h1>双人麻将</h1>
        <p className="mj-byline">一桌两席 · 四局轮庄 · 六巡追胡</p>
        <div className="mj-door">
          {!offline&&<>
            {inProgress?<>
              {mySeat!==null?<button className="mj-btn gold large" disabled={busy} onClick={model.resume}>
                {room.state==='invite'?'查看邀请':'回到牌桌'}<Icon name="next"/></button>
                :room.state==='invite'?<button className="mj-btn gold large" disabled={!online||busy} onClick={()=>void send({type:'join'})}>
                  {pairNames[room.host]}邀你入座<Icon name="next"/></button>:
                  <p>两席都有人，请在原设备上继续。</p>}
              <button className="mj-link" disabled={!online||busy} onClick={()=>open('close')}>
                {room.state==='invite'?'取消邀请':'结束这场对局'}</button>
            </>:<>
              <button className="mj-btn gold large" disabled={!online||busy} onClick={()=>void send({type:'open',host:preferred})}>
                {status==='loading'?'正在连接…':online?'开桌邀请对方':'联机暂不可用'} <Icon name="next"/></button>
              {room?.match&&mySeat!==null&&<button className="mj-link" onClick={model.resume}>查看上一场 · 双视角复盘</button>}
            </>}
          </>}
          <div className="mj-line-buttons">
            <button className="mj-btn jade" disabled={!model.restored} onClick={()=>onLocal('practice')}>与{activePartner.name}练习</button>
            <button className="mj-btn quiet" disabled={!model.restored} onClick={()=>onLocal('pass')}>同机轮打</button>
          </div>
          <div className="mj-opponents" role="group" aria-label="选择陪练对手" data-testid="mj-opponents">
            <div className="mj-opponent-row">
              {OPPONENTS.map(op=><button key={op.id} type="button" className="mj-op-chip"
                aria-pressed={op.id===partner}
                onClick={()=>pickPartner(op.id)}>
                <i style={{background:op.accent}} aria-hidden="true">{op.badge}</i>
                <span>{op.name}</span>
              </button>)}
            </div>
            <small className="mj-op-desc">{activePartner.tag} · {activePartner.summary}</small>
          </div>
          {local&&<button className="mj-resume" onClick={model.resumeLocal}>
            {resumeLabel} <Icon name="next"/></button>}
        </div>
        <p className="mj-lobby-note">{offline?'离线试玩 · 仅存本机':online?
          inProgress?'同一牌桌会自动同步，两人各用一台设备。':'由'+pairNames[preferred]+'席开桌，对方从另一台设备入座。':
          '本机可直接开局，联机需要连接主站。'}</p>
      </div>
    </div>
    <div className="mj-lobby-bottom">
      <button className="mj-link" onClick={()=>open('learn')}><Icon name="learn"/> 新手教程</button>
      <button className="mj-link" onClick={()=>open('rules')}><Icon name="book"/> 玩法与番型</button>
      <button className="mj-link" data-testid="mj-open-collection" onClick={()=>openCollection('moments')}><Icon name="album"/> 名场面与图鉴{colBadge&&<small className="mj-lobby-badge">{colBadge}</small>}</button>
      {!offline&&<button className="mj-link" onClick={()=>open('history')}><Icon name="records"/> 双人战报</button>}
    </div>
  </main>
}

function MatchView({m,g,names,tap,onProp,onDrama,open,openCollection,sharedOutfit,catLevel,feel,partner,scene,dramaMode,newPatterns,capturedMomentId,onSaveMoment}:{m:TableModel;g:Match;names:Pair<string>;tap:ReturnType<typeof useTableAudio>['tap'];onProp:ReturnType<typeof useTableAudio>['prop'];onDrama:ReturnType<typeof useTableAudio>['drama'];open:(p:Panel)=>void;openCollection:(tab:'moments'|'patterns',cardId?:string|null)=>void;sharedOutfit?:string|null;catLevel:number;feel:BoardFeel;partner:OpponentId;scene:Scene;dramaMode:DramaMode;newPatterns?:string[];capturedMomentId?:string|null;onSaveMoment?:()=>void}){
  const r=g.round
  const disabled=m.busy||m.page==='live'&&m.status!=='online'
  const [drama,setDrama]=useState<DramaEvent|null>(null)
  const dramaTimer=useRef<number|null>(null)
  const prevDramaMatch=useRef<Match|null>(null)
  const openedRoundKey=useRef<string|null>(null)
  const showDrama=(next:DramaEvent|null)=>{
    if(dramaTimer.current!==null){
      window.clearTimeout(dramaTimer.current)
      dramaTimer.current=null
    }
    setDrama(next)
    if(!next)return
    if(next.sound)onDrama(next.sound)
    const speed=feel.scale===0?0.72:Math.max(0.58,feel.scale)
    const ms=Math.round(next.durationMs*speed)
    dramaTimer.current=window.setTimeout(()=>{
      setDrama(cur=>cur?.id===next.id?null:cur)
      dramaTimer.current=null
    },ms)
  }
  useEffect(()=>()=>{
    if(dramaTimer.current!==null)window.clearTimeout(dramaTimer.current)
  },[])
  useEffect(()=>{
    if(dramaMode==='off')showDrama(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[dramaMode])
  useEffect(()=>{
    const roundKey=`${g.id}:${g.past.length}:${m.seat}`
    if(g.revision===0&&!m.cover&&openedRoundKey.current!==roundKey){
      openedRoundKey.current=roundKey
      prevDramaMatch.current=g
      const openEvt=deriveOpeningDrama(g,m.seat,names,scene,dramaMode)
      if(openEvt)showDrama(openEvt)
      return
    }
    const before=prevDramaMatch.current
    prevDramaMatch.current=g
    const evt=deriveMoveDrama(before,g,m.seat,names,dramaMode)
    if(evt)showDrama(evt)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[g.id,g.past.length,g.revision,m.seat,m.cover,dramaMode])
  return <>
    {r.phase==='result'||r.phase==='done'?
      <Settlement game={g} seat={m.seat} names={names} busy={disabled} ready={()=>m.act({type:'next'})}
        decider={()=>m.act({type:'decider'})}
        review={()=>open('records')} home={m.home} scale={feel.scale} dramaMode={dramaMode}
        newPatterns={newPatterns} capturedMomentId={capturedMomentId} onSaveMoment={onSaveMoment} onOpenCollection={openCollection}
        rematch={()=>m.mode==='live'?void m.send({type:'open',host:m.seat}):m.newLocal(m.mode==='pass'?'pass':'practice',m.mode==='practice'?(m.opponent??partner):undefined)}/>:
      m.cover?<div className="mj-cover" data-testid="mj-cover">
        <div className="mj-seal">席</div>
        <p className="mj-kicker">同 机 轮 打</p>
        <h2>请交给{names[m.seat]}</h2>
        <p>牌已盖好，请另一位暂时移开视线。</p>
        <button className="mj-btn gold" onClick={()=>m.shield(false)}>我是{names[m.seat]}，看牌</button>
      </div>:
      <Board g={g} seat={m.seat} names={names} act={m.act} disabled={disabled} tap={tap} onProp={onProp} onDrama={onDrama} onDramaEvent={showDrama} externalDrama dramaActive={drama!==null} details={()=>open('rivers')} sharedOutfit={sharedOutfit} catLevel={catLevel} feel={feel} scene={scene} dramaMode={dramaMode}/>}
    {drama&&(!m.cover||drama.style==='ace')&&<DramaStage event={drama} scene={scene} scale={feel.scale} onDismiss={()=>showDrama(null)} onSound={onDrama}/>}
  </>
}

function Game({io,network,preferred,sharedOutfit,catLevel,back,lock}:Props){
  const m=useTable(io,network,preferred)
  const look=useTableStyle()
  const feel=useTableFeel()
  const sfx=useTableAudio(m.game,look.scene.id,look.back)
  const effectiveCatLevel=catLevel??(network?1:2)
  const [partner,setPartner]=useState<OpponentId>(readOpponent)
  const pickPartner=(id:OpponentId)=>{setPartner(id);saveOpponent(id)}
  const [panel,setPanel]=useState<Panel|null>(null)
  const [collection,setCollection]=useState<MahjongCollection>(readCollection)
  const collectionRef=useRef(collection)
  collectionRef.current=collection
  const [collectionFocus,setCollectionFocus]=useState<{tab:'moments'|'patterns';cardId?:string|null}>({tab:'moments',cardId:null})
  const [roundUnlock,setRoundUnlock]=useState<{key:string;newPatterns:string[];momentId:string|null}|null>(null)
  const names=seatNames(m.mode==='practice',m.seat,m.opponent??partner)
  const close=()=>{setPanel(null);m.pause(false)}
  const open=(id:Panel)=>{setPanel(id);m.pause(true)}
  const openCollection=(tab:'moments'|'patterns'='moments',cardId:string|null=null)=>{
    setCollectionFocus({tab,cardId})
    open('collection')
  }
  const {game:g,room}=m
  const inLobby=m.page==='lobby'
  useEffect(()=>{
    if(!g)return
    if((g.round.phase!=='result'&&g.round.phase!=='done')||!g.round.wins.length)return
    const outcome=recordRoundOutcome(collectionRef.current,g,m.seat,names,look.scene.id)
    if(outcome.collection!==collectionRef.current){
      collectionRef.current=outcome.collection
      setCollection(outcome.collection)
      saveCollection(outcome.collection)
    }
    if(outcome.newPatterns.length||outcome.newMoments.length){
      const key=`${g.id}:r${g.past.length}`
      setRoundUnlock(prev=>({
        key,
        newPatterns:prev?.key===key?[...new Set([...prev.newPatterns,...outcome.newPatterns])]:outcome.newPatterns,
        momentId:outcome.newMoments[0]?.id??(prev?.key===key?prev.momentId:null),
      }))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[g?.id,g?.past.length,g?.round.phase,g?.round.wins.length,m.seat,look.scene.id])
  const handleSaveMoment=()=>{
    if(!g)return
    const outcome=recordRoundOutcome(collectionRef.current,g,m.seat,names,look.scene.id,{manual:true})
    if(outcome.collection!==collectionRef.current){
      collectionRef.current=outcome.collection
      setCollection(outcome.collection)
      saveCollection(outcome.collection)
    }
    const existingId=outcome.newMoments[0]?.id??collectionRef.current.moments.find(card=>card.matchId===g.id&&card.roundIndex===g.past.length)?.id??momentCardId(g.id,g.past.length,Math.max(0,g.round.wins.length-1))
    const key=`${g.id}:r${g.past.length}`
    setRoundUnlock(prev=>({
      key,
      newPatterns:prev?.key===key?prev.newPatterns:[],
      momentId:existingId,
    }))
  }
  const handleTogglePin=(id:string)=>{
    const next=toggleMomentPin(collectionRef.current,id)
    collectionRef.current=next
    setCollection(next)
    saveCollection(next)
  }
  const handleRemoveMoment=(id:string)=>{
    const next=removeMomentCard(collectionRef.current,id)
    collectionRef.current=next
    setCollection(next)
    saveCollection(next)
    setRoundUnlock(prev=>prev&&prev.momentId===id?{...prev,momentId:null}:prev)
  }
  const currentSettleKey=g?`${g.id}:r${g.past.length}`:null
  const currentCapturedId=g?collection.moments.find(card=>card.matchId===g.id&&card.roundIndex===g.past.length)?.id??null:null
  const currentNewPatterns=currentSettleKey&&roundUnlock?.key===currentSettleKey?roundUnlock.newPatterns:[]
  const canManualSave=Boolean(g&&(g.round.phase==='result'||g.round.phase==='done')&&g.round.wins.some(w=>hasCouplePortrait(w.seat,names,m.seat)))
  useEffect(()=>{
    const saved=document.body.style.overflow
    document.body.style.overflow='hidden'
    return ()=>{document.body.style.overflow=saved}
  },[])
  useEffect(()=>{setPanel(null);m.pause(false)},[m.page,g?.id,m.pause])
  const leave=()=>{
    if(inLobby){back?.();return}
    if(!g||g.round.phase==='done'||g.round.phase==='result'||m.cover)m.home()
    else open('leave')
  }
  const live=m.page==='live'||inLobby&&network
  const playing=g&&!m.cover&&g.round.phase!=='result'&&g.round.phase!=='done'
  const boardFeel:BoardFeel={pace:feel.feel.pace,haptics:feel.feel.haptics,scale:feel.scale}
  const chase=g&&playing?chaseInsight(g):null
  const chaseMood=chase?(g?.round.chaseTurns===null?'decide':chase.finalCycle?'final':'active'):undefined
  const suddenDeath=Boolean(g?.round.suddenDeath)
  return <div className={'mj-game'+(g?' in-play':'')+(playing?' at-table':'')+(inLobby?' in-lobby':'')} data-testid="mahjong-game"
    data-scene={look.scene.id} data-back={look.back} data-weather={look.preferences.motion?'on':'off'}
    data-pace={feel.scale===0?'instant':feel.feel.pace}
    data-chase={chaseMood}
    data-sudden-death={suddenDeath?'true':undefined}
    onPointerDownCapture={e=>{if(e.pointerType==='mouse')sfx.unlock()}}
    onPointerUpCapture={e=>{if(e.pointerType!=='mouse')sfx.unlock()}}
    onKeyDownCapture={()=>sfx.unlock()}>
    <TileSymbols back={look.back}/>
    <Panorama scene={look.scene.id} motion={look.preferences.motion}/>
    <div className="mj-furnishing" aria-hidden="true">
      <TableTrim/>
      <div className="mj-surface"><Felt/><Brocade scene={look.scene.id}/><div className="mj-wash"/></div>
    </div>
    <header className="mj-top">
      {(!inLobby||back)&&<button type="button" className="mj-ico" aria-label={inLobby?'返回拾光':'返回麻将大厅'} onClick={leave}>
        <Icon name="back"/></button>}
      <div className="mj-label"><strong>{inLobby?'拾光':'双人麻将'}</strong><small>{g?'正宗场':'雀  室'}</small></div>
      {g&&<span className={'mj-hand-no'+(suddenDeath?' is-decider':'')}>{suddenDeath?'决 胜 局':`第 ${g.past.length+1} / 4 局`}</span>}
      <span className="mj-space"/>
      {live&&<button className={'mj-status '+m.status} onClick={()=>void m.refresh()} disabled={m.busy} aria-label="刷新牌桌">
        <i/>{m.busy?'保存中':({online:'在线',offline:'重连',loading:'连接中',unavailable:'离线'})[m.status]}</button>}
      <button type="button" className="mj-ico mj-change-view" aria-label="牌桌外观"
        title={'牌桌外观 · '+look.scene.name} onClick={()=>open('style')}>
        <Icon name="view"/><span>{look.scene.name}</span>
      </button>
      <button type="button" className="mj-ico" aria-label="牌桌声音" title="配乐、报牌与音效" onClick={()=>open('audio')}><Icon name={Object.values(sfx.levels).some(Boolean)?'sound':'mute'}/></button>
      {!inLobby&&<button type="button" className="mj-ico" aria-label="玩法与番型" title="查规则、番型和计分" onClick={()=>open('rules')}><Icon name="book"/></button>}
      {lock&&<button type="button" className="mj-ico" aria-label="锁上" onClick={lock}><Icon name="lock"/></button>}
    </header>
    {m.alert&&<div role="alert" className="mj-alert">{m.alert}</div>}
    {m.page==='live'&&m.status!=='online'&&<button className="mj-alert retry" onClick={()=>void m.refresh()}>暂时离线，牌局已暂停 · 重试连接</button>}
    {inLobby?<TableLobby model={m} open={open} openCollection={openCollection} offline={!network} partner={partner} pickPartner={pickPartner} collection={collection}/>:
      g?<MatchView m={m} g={g} names={names} open={open} openCollection={openCollection} tap={sfx.tap} onProp={sfx.prop} onDrama={sfx.drama} sharedOutfit={sharedOutfit} catLevel={effectiveCatLevel} feel={boardFeel} partner={partner} scene={look.scene.id} dramaMode={look.drama} newPatterns={currentNewPatterns} capturedMomentId={currentCapturedId} onSaveMoment={canManualSave?handleSaveMoment:undefined}/>:
        <div className="mj-cover" data-testid="mj-invite">
          <div className="mj-seal">邀</div>
          <div className="mj-kicker">正 宗 场</div>
          <h2>等{pairNames[other(m.seat)]}入座</h2>
          <p>请对方在另一台设备上打开拾光，<br/>进入「双人麻将」，点邀请入座。</p>
          <button className="mj-btn quiet" onClick={()=>open('close')}>取消邀请</button>
        </div>}
    {panel&&<Popup title={titles[panel]} close={close}>
      {panel==='style'?<LookPanel look={look} feel={feel}/>:panel==='audio'?<SoundPanel mix={sfx}/>:panel==='rules'||panel==='learn'?<Guide start={panel==='learn'?'新手教程':'牌桌规则'}
        round={m.cover?undefined:g?.round} seat={m.seat}/>:panel==='collection'?<CollectionPanel key={`${collectionFocus.tab}:${collectionFocus.cardId??''}`} collection={collection} initialTab={collectionFocus.tab} initialCardId={collectionFocus.cardId} onTogglePin={handleTogglePin} onRemove={handleRemoveMoment}/>:panel==='history'?<History items={room?.history??[]} names={pairNames}/>:
        panel==='rivers'&&g?<Rivers r={g.round} names={names} seat={m.seat}/>:
        panel==='records'&&g?<Records hands={[...g.past,record(g)]} names={names}/>:
        panel==='leave'?<>
          <p>{m.page==='live'?'本场会留在牌桌上，搭档可以打完当前行动。回到这台设备即可继续。':'本机已记住当前的牌和得分，在大厅选择继续即可。'}</p>
          <div className="mj-line-buttons"><button className="mj-btn" onClick={close}>继续打牌</button>
            <button className="mj-btn gold" disabled={m.busy} onClick={()=>{close();m.home()}}>离桌保留进度</button></div>
        </>:panel==='close'?<>
          <p>{room?.state==='invite'?'取消后对方将无法加入这次邀请。':'将结束双方当前未完成的牌局，已完成的对战战报会保留。'}</p>
          <div className="mj-line-buttons"><button className="mj-btn" onClick={close}>再想想</button>
            <button className="mj-btn red" disabled={m.busy} onClick={()=>{close();void m.send({type:'close'})}}>确认收桌</button></div>
        </>:panel==='pass'||panel==='practice'?<>
          <p>本机还有未打完的对局。重新开局将替换这份进度，联机牌桌不受影响。</p>
          <div className="mj-line-buttons"><button className="mj-btn" onClick={close}>取消</button>
            <button className="mj-btn gold" onClick={()=>{close();m.newLocal(panel,panel==='practice'?partner:undefined)}}>重新开局</button></div>
        </>:null}
    </Popup>}
  </div>
}

export class MahjongGame extends Component<Props> {
  state={failed:false}
  static getDerivedStateFromError(){return {failed:true}}
  render(){
    return this.state.failed?<div className="mj-game"><div role="alert" className="mj-cover">
      <p>牌桌暂时无法显示，请重新读取已保存的牌局。</p>
      <button className="mj-btn gold" onClick={()=>this.setState({failed:false})}>重新加载</button>
      {this.props.back&&<button className="mj-link" onClick={this.props.back}>返回拾光</button>}
    </div></div>:<Game {...this.props}/>
  }
}
