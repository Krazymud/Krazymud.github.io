import { Component, useEffect, useState } from 'react'
import type { TableChannel } from '../../vault/tableChannel'
import { Felt, Hero, Icon, Landscape } from './Art'
import { Board } from './Board'
import { record, type Match } from './engine'
import { useTableAudio } from './tableAudio'
import { SoundPanel } from './SoundPanel'
import { Guide } from './Guide'
import { History, Popup, Records, Rivers, Settlement } from './Panels'
import { complete, type LocalMode } from './room'
import { other, type Pair, type Seat } from './rules'
import { TileSymbols } from './Tiles'
import { useTable, type TableModel } from './useTable'
import './mahjong.css'
import './guide.css'

interface Props {
  io: TableChannel
  preferred: Seat
  network: boolean
  sharedOutfit?: string | null
  back?: () => void
  lock?: () => void
}

type Panel='audio'|'learn'|'rules'|'rivers'|'records'|'history'|'leave'|'close'|LocalMode
const titles:Record<Panel,string>={audio:'牌桌声音',learn:'正宗场指南',rules:'正宗场指南',rivers:'牌河',records:'双视角复盘',history:'双人战报',
  leave:'暂时离桌',close:'收起牌桌',pass:'开始同机轮打',practice:'开始陪练'}
const pairNames:Pair<string>=['女生','男生']
function seatNames(practice:boolean,me:Seat):Pair<string>{
  if(!practice)return pairNames
  return me===0?['我','阿竹']:['阿竹','我']
}
function TableLobby({model,open,offline}:{model:TableModel;open:(p:Panel)=>void;offline:boolean}){
  const {local,room,mySeat,status,preferred,send,busy}=model
  const inProgress=room&&room.state!=='closed'&&!complete(room)
  const online=status==='online'
  const onLocal=(mode:LocalMode)=>{
    if(local&&local.game.round.phase!=='done')open(mode)
    else model.newLocal(mode)
  }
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
              {model.legacy?<button className="mj-btn gold large" onClick={model.switchTable}>返回实时牌桌 <Icon name="next"/></button>:
                <button className="mj-btn gold large" disabled={!online||busy} onClick={()=>void send({type:'open',host:preferred})}>
                  {status==='loading'?'正在连接…':online?'开桌邀请对方':'联机暂不可用'} <Icon name="next"/></button>}
              {room?.match&&mySeat!==null&&<button className="mj-link" onClick={model.resume}>查看上一场 · 双视角复盘</button>}
            </>}
          </>}
          <div className="mj-line-buttons">
            <button className="mj-btn jade" disabled={!model.restored} onClick={()=>onLocal('practice')}>与阿竹练习</button>
            <button className="mj-btn quiet" disabled={!model.restored} onClick={()=>onLocal('pass')}>同机轮打</button>
          </div>
          {local&&<button className="mj-resume" onClick={model.resumeLocal}>
            {local.game.round.phase==='done'?'上桌战报':'继续本机牌局'} · {local.mode==='pass'?'轮打':'陪练'}第 {local.game.past.length+1} 局 <Icon name="next"/></button>}
        </div>
        <p className="mj-lobby-note">{offline?'离线试玩 · 仅存本机':model.legacy?'原牌桌 · 可续打旧局或查看原战报':online?
          inProgress?'同一牌桌会自动同步，两人各用一台设备。':'由'+pairNames[preferred]+'席开桌，对方从另一台设备入座。':
          model.realtime?'实时连接暂未就绪，可先在本机开局。':'本机可直接开局，联机需要连接主站。'}
          {model.switchTable&&(!model.legacy||inProgress)&&<button className="mj-old-table" disabled={busy} onClick={model.switchTable}>{model.legacy?'返回实时牌桌':'查看原牌桌'}</button>}
        </p>
      </div>
    </div>
    <div className="mj-lobby-bottom">
      <button className="mj-link" onClick={()=>open('learn')}><Icon name="learn"/> 新手教程</button>
      <button className="mj-link" onClick={()=>open('rules')}><Icon name="book"/> 玩法与番型</button>
      {!offline&&<button className="mj-link" onClick={()=>open('history')}><Icon name="records"/> 双人战报</button>}
    </div>
  </main>
}

function MatchView({m,g,names,tap,open,sharedOutfit}:{m:TableModel;g:Match;names:Pair<string>;tap:ReturnType<typeof useTableAudio>['tap'];open:(p:Panel)=>void;sharedOutfit?:string|null}){
  const r=g.round
  const disabled=m.busy||m.page==='live'&&m.status!=='online'
  return r.phase==='result'||r.phase==='done'?
    <Settlement game={g} seat={m.seat} names={names} busy={disabled} ready={()=>m.act({type:'next'})}
      review={()=>open('records')} home={m.home}
      rematch={m.mode==='live'&&m.legacy?undefined:()=>m.mode==='live'?void m.send({type:'open',host:m.seat}):m.newLocal(m.mode==='pass'?'pass':'practice')}/>:
    m.cover?<div className="mj-cover" data-testid="mj-cover">
      <div className="mj-seal">席</div>
      <p className="mj-kicker">同 机 轮 打</p>
      <h2>请交给{names[m.seat]}</h2>
      <p>牌已盖好，请另一位暂时移开视线。</p>
      <button className="mj-btn gold" onClick={()=>m.shield(false)}>我是{names[m.seat]}，看牌</button>
    </div>:
    <Board g={g} seat={m.seat} names={names} act={m.act} disabled={disabled} tap={tap} details={()=>open('rivers')} sharedOutfit={sharedOutfit}/>
}

function Game({io,network,preferred,sharedOutfit,back,lock}:Props){
  const m=useTable(io,network,preferred)
  const sfx=useTableAudio(m.game)
  const [panel,setPanel]=useState<Panel|null>(null)
  const names=seatNames(m.mode==='practice',m.seat)
  const close=()=>{setPanel(null);m.pause(false)}
  const open=(id:Panel)=>{setPanel(id);m.pause(true)}
  const {game:g,room}=m
  const inLobby=m.page==='lobby'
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
  return <div className={'mj-game'+(g?' in-play':'')} data-testid="mahjong-game"
    onPointerDownCapture={e=>{if(e.pointerType==='mouse')sfx.unlock()}}
    onPointerUpCapture={e=>{if(e.pointerType!=='mouse')sfx.unlock()}}
    onKeyDownCapture={()=>sfx.unlock()}>
    <TileSymbols/>
    <div className="mj-rail" aria-hidden="true"><i/><i/><i/><i/></div>
    <div className="mj-surface"><Felt/><Landscape/></div>
    <header className="mj-top">
      {(!inLobby||back)&&<button type="button" className="mj-ico" aria-label={inLobby?'返回拾光':'返回麻将大厅'} onClick={leave}>
        <Icon name="back"/></button>}
      <div className="mj-label"><strong>{inLobby?'拾光':'双人麻将'}</strong><small>{g?'正宗场':'雀  室'}</small></div>
      {g&&<span className="mj-hand-no">第 {g.past.length+1} / 4 局</span>}
      <span className="mj-space"/>
      {live&&<button className={'mj-status '+m.status} onClick={()=>void m.refresh()} disabled={m.busy} aria-label="刷新牌桌">
        <i/>{m.busy?'保存中':({online:m.realtime?'实时':m.legacy?'原桌':'在线',offline:'重连',loading:'连接中',unavailable:'离线'})[m.status]}</button>}
      <button type="button" className="mj-ico" aria-label="牌桌声音" title="配乐、报牌与音效" onClick={()=>open('audio')}><Icon name={Object.values(sfx.levels).some(Boolean)?'sound':'mute'}/></button>
      {!inLobby&&<button type="button" className="mj-ico" aria-label="玩法与番型" title="查规则、番型和计分" onClick={()=>open('rules')}><Icon name="book"/></button>}
      {lock&&<button type="button" className="mj-ico" aria-label="锁上" onClick={lock}><Icon name="lock"/></button>}
    </header>
    {m.alert&&<div role="alert" className="mj-alert">{m.alert}</div>}
    {m.page==='live'&&m.status!=='online'&&<button className="mj-alert retry" onClick={()=>void m.refresh()}>暂时离线，牌局已暂停 · 重试连接</button>}
    {inLobby?<TableLobby model={m} open={open} offline={!network}/>:
      g?<MatchView m={m} g={g} names={names} open={open} tap={sfx.tap} sharedOutfit={sharedOutfit}/>:
        <div className="mj-cover" data-testid="mj-invite">
          <div className="mj-seal">邀</div>
          <div className="mj-kicker">正 宗 场</div>
          <h2>等{pairNames[other(m.seat)]}入座</h2>
          <p>请对方在另一台设备上打开拾光，<br/>进入「双人麻将」，点邀请入座。</p>
          <button className="mj-btn quiet" onClick={()=>open('close')}>取消邀请</button>
        </div>}
    {panel&&<Popup title={titles[panel]} close={close}>
      {panel==='audio'?<SoundPanel mix={sfx}/>:panel==='rules'||panel==='learn'?<Guide start={panel==='learn'?'新手教程':'牌桌规则'}
        round={m.cover?undefined:g?.round} seat={m.seat}/>:panel==='history'?<History items={room?.history??[]} names={pairNames}/>:
        panel==='rivers'&&g?<Rivers r={g.round} names={names} seat={m.seat}/>:
        panel==='records'&&g?<Records hands={[...g.past,record(g)]} names={names}/>:
        panel==='leave'?<>
          <p>{m.page==='live'?'本场会留在原桌，搭档可以打完当前行动。回到这台设备即可继续。':'本机已记住当前的牌和得分，在大厅选择继续即可。'}</p>
          <div className="mj-line-buttons"><button className="mj-btn" onClick={close}>继续打牌</button>
            <button className="mj-btn gold" disabled={m.busy} onClick={()=>{close();m.home()}}>离桌保留进度</button></div>
        </>:panel==='close'?<>
          <p>{room?.state==='invite'?'取消后对方将无法加入这次邀请。':'将结束双方当前未完成的牌局，已完成的对战战报会保留。'}</p>
          <div className="mj-line-buttons"><button className="mj-btn" onClick={close}>再想想</button>
            <button className="mj-btn red" disabled={m.busy} onClick={()=>{close();void m.send({type:'close'})}}>确认收桌</button></div>
        </>:panel==='pass'||panel==='practice'?<>
          <p>本机还有未打完的对局。重新开局将替换这份进度，联机牌桌不受影响。</p>
          <div className="mj-line-buttons"><button className="mj-btn" onClick={close}>取消</button>
            <button className="mj-btn gold" onClick={()=>{close();m.newLocal(panel)}}>重新开局</button></div>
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
