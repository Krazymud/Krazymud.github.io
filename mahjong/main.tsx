import { lazy, StrictMode, useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { roomLink } from '../shared/mahjong-links'
import { Avatar, Hero, Icon, Scenery } from './Art'
import { CastEnabled, useCastEnabled } from './cast'
import { Innkeeper } from './Innkeeper'
import { Piece, TileLibrary } from './Tiles'
import { additions, extra, patterns, values, type Pattern } from './patterns'
import { modes, titles, tileName, type Mode } from './rules'
import { useRoom } from './useRoom'
import { layouts, useDisplay } from './useDisplay'
import { Modal } from './Modal'
import { venues } from './salon/venues'
import { groups, switches, useTableOptions } from './useTableOptions'
import { themes, type Scene } from './soundtrack'
import { sourceOf } from './events'
import { Board } from './Board'
import { DealerScene, DealerReceipt } from './DealerDraw'
import { lastHand, roundName } from './game'
import { VictoryPreview } from './Ceremony'
import type { TableSound } from './tableSound'
import type { Appearance } from './Appearance'
import { Gallery, PortraitPicker, scenes, useAppearance } from './Appearance'
import { PortraitShelf } from './PortraitShelf'
import { useArchive } from './archive'
import { Social } from './Social'
import { RoomDetails, Spectator } from './RoomExtras'
import { useVoice, VoicePanel } from './VoicePanel'
import type { Replay } from './replay'
import type { RoomView } from './protocol'
import bamboo from './bamboo.svg'
import './style.css'
import './landscape.css'
import './wideTable.css'
import './play.css'
import './studio.css'
import './social.css'
import './room.css'
import './ceremony.css'
import './voice.css'
import './portraits.css'
import './teahouse.css'
import './playing-field.css'
import './moments.css'
import './innkeeper.css'
import { useStudio, detailFor, is3D, type Studio } from './salon/preferences'
import { NaturalScale } from './salon/StudioControls'
import { leadTime } from './salon/useIntro'
import './salon/studio.css'
import './salon/perspective.css'

type Client = ReturnType<typeof useRoom>
const descriptions = {
  classic: '鸡胡限自摸，大牌可接炮',
  big: '只胡大牌，碰碰胡起胡',
  red: '红中当百搭，鸡胡限自摸',
}
const faces = { classic: 18, big: 32, red: 31 }
const practiceOnly=import.meta.env.VITE_MAHJONG_PRACTICE==='1'

// All three screens share one lazy boundary, so switching from a report
// to its replay never suspends a second time.
const HistoryPanel=lazy(()=>import('./Review').then(m=>({default:m.HistoryPanel}))
  .catch(()=>({default:()=><p role="status">战绩页面加载失败。本局结束后可刷新重试。</p>})))

function Lobby({ client, display, avatar, pick, sound, finish, keeper, paused, onMissing }: {
  keeper:boolean;paused:boolean;onMissing:()=>void
  sound:TableSound; finish:Appearance['style']['finish']
  client: Client; display: ReturnType<typeof useDisplay>; avatar?: number; pick: () => void
}) {
  const [code, setCode] = useState(() => new URLSearchParams(location.search).get('room')?.match(/^\d{6}$/)?.[0] ?? '')
  const [join, setJoin] = useState(!practiceOnly && !!code)
  const [mode, setMode] = useState<Mode>('classic')
  const [name, setName] = useState('')
  const [showcase,present]=useState(false)
  return <main className="lobby">
    {keeper ? <Innkeeper paused={paused || showcase} onMissing={onMissing}><Hero/></Innkeeper> : <Hero/>}
    <form className="panel" onSubmit={e => {
      e.preventDefault()
      if (client.busy) return
      void display.enter()
      if(practiceOnly) { client.solo(mode);return }
      void client.send(join ? { op: 'join', code, name, avatar, allowWatch:true } : { op: 'create', name, mode, avatar })
    }}>
      <div className="tabs">
        {practiceOnly ? <h2>单人练习</h2> : [false, true].map(value => <button key={String(value)} type="button" aria-pressed={join === value}
          onClick={() => { setJoin(value); client.setNotice('') }}>{value ? '加入房间' : '创建房间'}</button>)}
      </div>
      <div className="field">
        <button type="button" className="pick-avatar" aria-label="选择头像" title="选择头像" onClick={pick}>
          <Avatar seat={avatar ?? 0}/><Icon name="plus"/>
        </button>
        <input placeholder="昵称（选填）" aria-label="昵称" value={name} maxLength={8} autoComplete="off" enterKeyHint="done"
          onKeyDown={e => {
            if (display.phone && e.key === 'Enter' && !e.nativeEvent.isComposing) {
              e.preventDefault()
              e.currentTarget.blur()
            }
          }} onChange={e => setName(e.target.value)}/>
        <button type="button" className="more-portraits" onClick={pick}>换头像<Icon name="arrow"/></button>
      </div>
      {join ? <label className="join-code">
        <strong>输入好友的房间号</strong>
        <input inputMode="numeric" aria-label="六位房间号" maxLength={6} value={code} placeholder="000000" autoComplete="off"
          onChange={e => setCode(e.target.value.replace(/\D/g, ''))}/>
        <span>已开局或满座时可先观战，再申请入座</span>
      </label> : <fieldset>
        <legend>选择玩法</legend>
        {modes.map(m => <label key={m} className={'variant' + (m === mode ? ' chosen' : '')}>
          <span className="mode-emblem"><Piece f={-1}/><Piece f={faces[m]}/></span>
          <span><b>{titles[m]}</b><small>{descriptions[m]}</small></span>
          <input type="radio" name="mode" value={m} checked={m === mode} onChange={() => setMode(m)}/>
          <i>{mode === m && <Icon name="check"/>}</i>
        </label>)}
      </fieldset>}
      <button className="keyboard-done secondary" type="button"
        onPointerDown={e => e.preventDefault()}
        onClick={() => { if (document.activeElement instanceof HTMLInputElement) document.activeElement.blur() }}>完成输入</button>
      <button type="submit" className="primary full" disabled={client.busy || (join && code.length !== 6)}>
        {practiceOnly?'开始练习':client.busy ? '连接中…' : join ? '加入房间' : '创建房间'}<Icon name="arrow"/>
      </button>
      {practiceOnly ? <button type="button" className="text-btn solo" onClick={()=>{present(true);sound.play({effect:4})}}><Icon name="play"/>演出试播</button>
        : !join && <button type="button" className="text-btn solo" disabled={client.busy} onClick={() => { void display.enter(); client.solo(mode) }}>
        <Icon name="play"/>单人练习
      </button>}
    </form>
    {practiceOnly && showcase && <VictoryPreview finish={finish} sound={sound} leave={()=>present(false)}/>}
  </main>
}

function EditProfile({ room, client, done }: {room: RoomView;client:Client;done:(avatar:number)=>void}) {
  const mine=room.members[room.you]
  const [name,rename]=useState(mine.name)
  const [avatar,pick]=useState(mine.avatar)
  return <form className="edit-profile" onSubmit={async e=>{
    e.preventDefault()
    if (await client.send({op:'profile',name,avatar})) done(avatar)
  }}>
    <input aria-label="我的昵称" value={name} onChange={e=>rename(e.target.value)} maxLength={8} placeholder="昵称" autoComplete="off"/>
    <PortraitShelf current={avatar} pick={pick}/>
    {client.notice && <p role="status">{client.notice}</p>}
    <button type="submit" className="primary" disabled={client.busy || client.retrying}>保存名片</button>
  </form>
}

function Waiting({ room, client, edit, details, leadIn }: { leadIn:number;room: RoomView; client: Client; edit:()=>void; details:()=>void }) {
  const [copied, setCopied] = useState(false)
  const url = roomLink(room.code, location.origin)
  const host = room.owner === room.you
  const guests = room.members.filter((v,i) => i !== room.owner && v.status !== 'open')
  const pending = guests.filter(m => !m.ready || m.status === 'away').length
  const bots = 3 - guests.length
  const ready = room.members[room.you].ready
  async function copy() {
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      setTimeout(() => setCopied(false), 2500)
    } catch { client.setNotice('请直接把六位房间号告诉好友。') }
  }
  async function share() {
    try {
      await navigator.share({title:'竹间雀馆', text:titles[room.mode] + ' · 房间号 ' + room.code, url})
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError')) client.setNotice('请点「复制邀请」分享房间链接。')
    }
  }
  return <main className="waiting">
    <section className="panel">
      <p className="eyebrow">{titles[room.mode]} · 四家摇骰定首庄</p>
      <h1>{pending ? '等待好友准备' : bots === 3 ? '邀请好友入座' : '好友已准备'}</h1>
      <div className="invite">
        <span>房间号</span><strong>{room.code}</strong>
        <button className="text-btn room-qr" onClick={details} aria-label="房间与邀请">
          {room.limit===0?'自由局':(room.limit ?? 4)+' 把'} · 二维码</button>
        <button className="text-btn" onClick={copy}><Icon name={copied ? 'check' : 'copy'}/>{copied ? '已复制' : '复制邀请'}</button>
        {!!navigator.share && <button className="text-btn" aria-label="分享邀请" onClick={share}><Icon name="share"/></button>}
      </div>
      <div className="seating">
        {room.members.map((member, i) => <div key={i} className={'seat ' + member.status}>
          <div className="portrait">{member.status === 'open' ? <Icon name="person"/> : <Avatar seat={member.avatar ?? i}/>}<b>{i+1}</b></div>
          {i===room.you ? <button className="edit-name" aria-label="编辑名片" onClick={edit}>
            <strong>{member.name}</strong><span aria-hidden="true">✎</span>
          </button> : <strong>{member.status === 'open' ? '空位' : member.name}</strong>}
          <small className={member.ready ? 'is-ready' : ''}>{member.status === 'open' ? '等待入座' : member.status === 'away' ? '暂离 · 保留座位' :
            (i === room.you ? '你 · ' : '') + (i === room.owner ? '房主' : member.ready ? '已准备' : '未准备')}</small>
        </div>)}
      </div>
      <div className="ready-controls">
        <p role="status">{pending ? '待 ' + pending + ' 人准备' : '已就绪 ' + (4-bots) + ' 人'} · {bots ? '电脑补位 ' + bots + ' 人' : '四人满座'}</p>
        {host
          ? <button className="primary full" disabled={client.busy || client.retrying || pending>0}
              onClick={() => client.send({ op: 'start', version: room.version,leadIn })}>开始对局<Icon name="arrow"/></button>
          : <button className={(ready ? 'secondary' : 'primary') + ' full'} disabled={client.busy || client.retrying}
              onClick={() => client.send({op:'ready',ready:!ready})}>{ready ? '取消准备' : '准备'}<Icon name="check"/></button>}
      </div>
    </section>
  </main>
}

function Settings({prefs,scene,studio}:{prefs:ReturnType<typeof useTableOptions>;scene:Scene;studio:Studio}) {
  const { options, toggle, sound,labels:soundGroups } = prefs
  const [warning, setWarning] = useState(false)
  return <div className="table-settings">
    <div className="sound-group">
    <div className="mix-title"><strong>声音</strong><small>场景曲 · {themes[scene].name}</small></div>
    <div className="mix-tracks">{groups.map(name=><div key={name} className="mix-track">
      <button type="button" role="switch" className="setting" aria-label={soundGroups[name]}
        aria-checked={options[name]} onClick={()=>toggle(name)}><strong>{soundGroups[name]}</strong><i aria-hidden="true"/></button>
      <label><input type="range" min="0" max="100" aria-label={soundGroups[name]+'音量'} value={options[name]?options.levels[name]:0}
        onChange={e=>prefs.setLevel(name,e.target.valueAsNumber)}/>
        <span>{options[name]?options.levels[name]:0}%</span></label>
    </div>)}</div>
    <div className="sound-controls">
      <button type="button" className="secondary" onClick={prefs.toggleSound}>{prefs.muted?'开启声音':'全部静音'}</button>
      <button type="button" className="primary" disabled={prefs.muted}
        onClick={async () => setWarning(!await sound.preview(options))}><Icon name="speaker"/>试听</button>
    </div>
    </div>
    <div className="play-group">
    <div className="mix-title"><strong>牌桌与操作</strong><small>好友通话可单独静音</small></div>
    {is3D(studio.status) && <NaturalScale studio={studio}/>}
    {(Object.keys(switches) as (keyof typeof switches)[]).map(key =>
      <button type="button" role="switch" className="setting" key={key} aria-label={switches[key][0]}
        aria-checked={options[key]} onClick={() => toggle(key)}>
        <span><strong>{switches[key][0]}</strong>
          <small>{key === 'confirm' && !options.confirm ? '已选手牌再点一次即可打出' : switches[key][1]}</small></span>
        <i aria-hidden="true"/>
      </button>)}
    </div>
    {warning && <p role="status">声音暂未就绪，请检查浏览器声音权限或网络。</p>}
  </div>
}

function Guide() {
  return <div className="guide">
    <h3>赢家接庄，流局连庄</h3>
    <p>开新桌时每家手动摇两颗骰子，点数和最高者坐首庄。最高点并列时，只有并列玩家重摇，直到分出首庄。电脑自动摇，好友房等待 15 秒后可代摇。发牌前的另一次掷骰只决定开门位置。</p>
    <p>每把由胡牌的人接庄，自摸、接炮胡和抢杠胡都算。庄家自己胡牌，或牌墙摸完无人胡牌，下一把由原庄家继续坐庄。连庄不额外加分。</p>
    <p>单人练习和好友房默认一桌 4 把。房主可另选 8 把、16 把或自由局。固定把数打满结算，流局也计一把，连庄不加把数。再开一桌重新摇骰定庄，累计分清零。</p>
    <p>共 136 张牌，庄家先打。按东、南、西、北顺序摸打。点选手牌，按「出牌」打出。默认再点同张会取消选择，关闭防误触可连点出牌。四组顺子或刻子加一对将，七对、十三幺也能胡。</p>
    <p>打出带「听」的牌可进入听牌。选牌后点听牌条看详情。「未见」扣除了你的手牌、牌河和看得见的副露，包含其他人手中未公开的牌。仅自摸的牌不能接炮。实战辅助和音效可在对局设置里关闭。</p>
    {modes.map(m => <p key={m}><strong>{titles[m]}</strong>　{descriptions[m]}。</p>)}
    <p>红中变保留风牌和发白。红中在胡牌时可替任意牌，碰杠用原牌。按可成立的最高分结算。</p>
    <h3>碰杠与胜负</h3>
    <p>三种玩法均不允许吃牌，手里的牌仍可组成顺子。只有大牌（碰碰胡 2.5 分起）能接炮或抢杠胡。胡优先于碰、杠。同级按出牌者的下家起顺序取最近一人。杠后补摸，可抢补杠。最后一张只可胡，无人胡则流局。</p>
    <p>自摸由另外三家各付一份，接炮或抢杠由出牌者付一份。流局不计分。自由局持续累计。</p>
    <h3>番型与分数</h3>
    <p>以主番型所在行列出的项目叠加，取最高总分。鸡胡指无其他番型。七对中一、二、三组四张分别计龙七对、双龙七、三龙七，四张可兼算三元或四喜。</p>
    <p>蓝一色只用东南西北、白板、八饼。绿一色只用二三四六八条和发财。四暗刻计入暗杠，接炮须单骑胡将。红字为特殊加分。</p>
    <table><thead><tr><th>番型</th><th>分</th><th>可叠加</th></tr></thead>
      <tbody>{patterns.map(p => <tr key={p}><th>{p}</th><td>{values[p]}</td><td>
        {additions[p].map(b => <span key={b} className={extra(b, [p]) !== values[b] ? 'bonus' : ''}>{b} +{extra(b, [p])}</span>)}
        {!additions[p].length && '—'}
      </td></tr>)}</tbody>
    </table>
    <h3>装扮与声音</h3>
    <p>大厅点头像可选 71 款形象。等待室可更换名片。点「装扮」更换场景、牌背、牌面或试播和牌演出。装扮只影响本机，头像会同步给同桌好友。</p>
    <p>首次进入默认使用「极致」画质。可在「装扮」里选「自动」让设备按性能分档，或选「均衡」降低三维渲染开销。「流畅」使用平面牌桌。三维牌桌的手牌默认放大，在「装扮」或「对局设置」打开「等比手牌」可让四家牌张一样大。开场可随时跳过。</p>
    <p>对局设置可分别调整报牌、音效、配乐和溪水声。报牌和通话时背景声自动减弱。关闭对局动效可跳过演出。</p>
    <h3>手势与理牌</h3>
    <p>长按手牌放大，按住左右移动可以调整牌序。新摸的牌单独放在最右。可在对局设置开启上滑出牌，快速向桌面上滑松手即可打出，滑回原位可取消。</p>
    <h3>好友联机</h3>
    <p>房主可点等待室房间号旁的把数，选择 4 把、8 把、16 把或自由局。局间在线好友准备后房主续局。已开局或满座时，凭房号观战，可申请在下一局接替电脑。各座积分继续累计。房主可在对局设置暂停两分钟。</p>
    <p>凭房号或链接入座，所有好友点「准备」后由房主开局。空位由电脑补齐。离开页面 20 秒后座位暂离，房主暂离时由在线好友接任。开局前暂离会取消准备，90 秒未返回会释放座位。</p>
    <p>出牌限时 45 秒，回应限时 15 秒。超时或暂离时由电脑代打。回到原标签页自动同步。也可在对局设置里主动托管，点「接管」恢复手动，下一局自动解除。主动离桌会让出座位。</p>
    <h3>复盘与互动</h3>
    <p>结算页可查看本桌战报和保存匿名分享图。战绩中的「整桌」可回看走势和各局得分，「成就」记录点亮的番型、徽章和称号。首次解锁日期一直保留到清空记录为止。</p>
    <p>点击麦克风加入语音后默认只听，再点开启麦克风才会申请权限。可单独静音好友，离桌或退到后台自动退出语音。快捷语音用设备朗读，受互动和报牌开关控制。</p>
    <p>结算后点「本局复盘」回看摸打，点番型查看组成和分值。大厅「战绩」保留本浏览器最近 40 局，可按练习或联机筛选和清空。本机记录不会同步到主站。</p>
    <p>等待室点自己的昵称修改名片。开局后点笑脸发全桌表情，点在线好友头像可定向敬茶、击掌或送花。互动不进入牌谱，可在对局设置关闭。</p>
  </div>
}

function App() {
  const appearance = useAppearance()
  const studio=useStudio()
  const {scene,back,avatar,venue}=appearance.style
  const setting=venue==='illustrated'?null:venues[venue]
  const shelf = useArchive()
  const client = useRoom(avatar,shelf.update)
  const display = useDisplay()
  const { room, busy, notice, setNotice } = client
  const [modal, setModal] = useState<'好友语音' | '本桌战报' | '房间与邀请' | '玩法与番表' | '对局记录' | '离开牌桌' | '屏幕设置' | '对局设置' | '牌桌装扮' | '选择头像' | '编辑名片' | '本机战绩' | '牌局复盘' | null>(null)
  const canTalk=!!room?.code && !room.watching
  const voice=useVoice(client.voice,canTalk,(room?.members.filter(m=>m.voice).length ?? 0)>=3)
  const prefs=useTableOptions(scene,voice.joined,setting?.air)
  const seated=!!room
  const animateCast=useCastEnabled(prefs.options.motion && !!detailFor(studio.config.quality))
  const [missingHost,hostFailed]=useState(false)
  const keeper=animateCast && !missingHost && !room && !client.connecting
  useEffect(()=>{ prefs.sound.setAtTable(seated) },[prefs.sound,seated])
  useEffect(()=>{ if(!room) setModal(m=>m==='好友语音' || m==='本桌战报' || m==='房间与邀请'?null:m) },[room])
  const [review, inspect] = useState<{ record:Replay; pattern?:Pattern } | null>(null)
  const [target, setTarget] = useState<number | null | undefined>()
  const close = () => setModal(null)
  useEffect(() => {
    if (!notice) return
    const id = setTimeout(() => setNotice(''), 4200)
    return () => clearTimeout(id)
  }, [notice, setNotice])
  const table = room?.table
  const waitingForDeal=!!room && !room.watching && !room.table
  useEffect(()=>{
    if(!waitingForDeal || document.hidden)return
    const detail=detailFor(studio.config.quality)
    if(!detail)return
    void import('./salon/stage').then(({preflight})=>preflight(detail,scene,venue)).catch(()=>{})
  },[waitingForDeal,studio.config.quality,scene,venue])
  const current = table?.result && room ? shelf.records.find(r=>r.id===table.handId+'.'+room.you) : undefined
  const social = room?.code && table && prefs.options.social && room.members.some((m,i)=>i!==room.you && m.status==='online')
  function openRecord(record:Replay,pattern?:Pattern) {
    inspect({record,pattern})
    setModal('牌局复盘')
  }
  useEffect(()=>{
    setTarget(undefined)
    if (room?.draw || table && !table.result) {
      setModal(m => m==='牌局复盘' || m==='本桌战报' || m==='编辑名片' || m==='本机战绩' || m==='房间与邀请' ? null : m)
    }
  },[table?.handId,table?.result?.method,room?.draw?.id])
  useEffect(()=>{
    if (modal || !social) setTarget(undefined)
  },[modal,social])
  const readyCount=room && !room.watching && !room.draw && !table?room.members.filter(m=>m.status==='online'&&m.ready).length:0
  const priorReady=useRef(0)
  useEffect(()=>{
    if(priorReady.current>0 && readyCount>priorReady.current)prefs.sound.feedback('token')
    priorReady.current=readyCount
  },[readyCount,prefs.sound])
  const decision = table?.choices.length ? table.history.length : null
  useEffect(()=>{
    // A new timed decision takes priority over the interaction palette.
    if (decision !== null) setTarget(undefined)
  },[decision])
  const auto = !!room?.members[room.you]?.auto
  function pause(paused:boolean) {
    close()
    if (room) void client.send({op:'pause',paused,version:room.version})
  }
  function toggleAuto() {
    close()
    void client.send({op:'auto',enabled:!auto})
  }
  // Text entry alone should not start the soundtrack or download the audio reels.
  function enableSound(target:EventTarget,enter=false) {
    if (!room && !enter && target instanceof HTMLInputElement && target.type==='text') return
    prefs.unlock()
  }
  return <CastEnabled.Provider value={animateCast}>
  <div className="device" ref={display.frame} data-layout={display.phone ? display.layout : undefined}
    data-motion={prefs.options.motion ? 'auto' : 'off'} onPointerDownCapture={e=>enableSound(e.target)}
    onKeyDownCapture={e=>enableSound(e.target,e.key==='Enter')}
    onClickCapture={event=>{
      enableSound(event.target)
      if (!(event.target instanceof Element)) return
      if (event.target.closest('.portrait-option,.scenes button,.backs button,.finish-choice button,.variant')) {
        prefs.sound.feedback('tap')
      } else if (event.target.closest('.tabs button,.pick-avatar,.decor-btn,.history-btn,.gallery-title button')) {
        prefs.sound.feedback('fan')
      }
    }}>
    <div className={'app' + (table ? ' playing' : room || client.connecting ? ' gathering' : ' home')} data-scene={scene} data-back={back}
      data-venue={venue} data-surface={appearance.style.surface}>
    <TileLibrary back={back}/>
    <Scenery src={room || client.connecting ? setting?.image??scenes[scene].image
      : keeper ? scenes[scene].image : scenes[scene].home} motion={prefs.options.motion && !table}/>
    <header className="top">
      {room ? <div className="room-heading">
        <button className="text-btn" aria-label="离开牌桌" onClick={() => setModal('离开牌桌')}><Icon name="exit"/></button>
        <b>{titles[room.mode]}</b><span>{room.code ? '房号 ' + room.code : '单人练习'}</span>
      </div> : <div className="brand"><img src={bamboo} alt=""/>四人麻将</div>}
      <nav>
        {!room && <button className="text-btn speaker-btn" aria-label={prefs.muted?'开启游戏声音':'静音游戏声音'}
          title={prefs.muted?'开启游戏声音':'静音游戏声音'} data-silent={prefs.muted} onClick={prefs.toggleSound}>
          <Icon name="speaker"/></button>}
        {!room && <button className="text-btn history-btn" aria-label="本机战绩" onClick={()=>setModal('本机战绩')}><Icon name="review"/>战绩</button>}
        {canTalk && <button className="text-btn voice-btn" aria-label="好友语音" title="好友语音"
          data-state={voice.mic?'mic':voice.joined?'listen':'off'} data-speaking={!!voice.speaking.length}
          onClick={()=>setModal('好友语音')}><Icon name="mic"/></button>}
        {social && <button className="text-btn social-toggle" aria-label="好友互动" aria-expanded={target!==undefined}
          onClick={()=>setTarget(target===undefined?null:undefined)}><Icon name="smile"/></button>}
        {table && <button className="text-btn" onClick={() => setModal('对局记录')}><Icon name="list"/>记录</button>}
        <button className="text-btn" onClick={() => setModal('玩法与番表')}><Icon name="book"/>玩法<span>与番表</span></button>
        {!table && <button className="text-btn decor-btn" aria-label="牌桌装扮" onClick={()=>setModal('牌桌装扮')}><Icon name="scene"/>装扮</button>}
        {display.phone && <button className="text-btn display-button" aria-label="屏幕设置" onClick={() => setModal('屏幕设置')}><Icon name="screen"/>屏幕</button>}
        <button className="text-btn settings-btn" aria-label="对局设置" title="对局设置" onClick={() => setModal('对局设置')}><Icon name="settings"/></button>
      </nav>
    </header>
    {room && <DealerScene room={room} client={client} motion={prefs.options.motion} sound={prefs.sound}
      transition={venue!=='illustrated' && studio.config.pace!=='fast' && studio.config.camera}
      physical={!!detailFor(studio.config.quality)} vibrate={prefs.options.vibrate}/>}
    {room ? room.draw ? null : room.watching ? <Spectator room={room} client={client}/> : table ? <Board present={client.present} room={room} studio={studio} style3d={appearance.style} busy={busy || client.retrying} act={client.act} options={prefs.options} sound={prefs.sound}
      finish={appearance.style.finish} review={current ? pattern => openRecord(current,pattern) : undefined}
      report={current ? ()=>setModal('本桌战报'):undefined}
      interact={social ? setTarget : undefined}
      takeBack={toggleAuto}
      ready={()=>client.send({op:'ready',ready:!room.members[room.you].ready})}
      resume={()=>pause(false)}
      next={() => client.send({ op: 'next', version: room.version,leadIn:leadTime(studio.config,prefs.options.motion,lastHand(table)) })} leave={() => client.send({ op: 'leave' })}/>
      : <Waiting leadIn={leadTime(studio.config,prefs.options.motion,true)} client={client} room={room} details={()=>setModal('房间与邀请')} edit={()=>setModal('编辑名片')}/> : client.connecting
        ? <main className="waiting"><section className="panel"><h2>正在返回牌桌…</h2>
          <button className="text-btn" onClick={client.reset}>返回大厅</button></section></main>
        : <Lobby client={client} display={display} avatar={avatar}
          keeper={keeper} paused={!!modal} onMissing={()=>hostFailed(true)}
          sound={prefs.sound} finish={appearance.style.finish} pick={()=>setModal('选择头像')}/>}
    {room?.code && table && <Social key={table.handId} sound={prefs.sound} room={room} target={target} setTarget={setTarget}
      enabled={prefs.options.social} readAloud={prefs.options.voice} muted={voice.muted} send={client.react}/>}
    {modal && <Modal title={modal} close={close}>
      {modal === '好友语音' && room ? <VoicePanel room={room} voice={voice} send={client.react} enabled={prefs.options.social} close={close}/>
      : modal === '房间与邀请' && room ? <RoomDetails room={room} client={client}/>
      : modal === '本机战绩' || modal === '本桌战报' || modal === '牌局复盘'
        ? <HistoryPanel shelf={shelf} open={openRecord} current={modal==='本桌战报'?current:undefined}
            review={modal==='牌局复盘'?review:null} back={!room?()=>setModal('本机战绩'):undefined}/>
      : modal === '编辑名片' && room ? <EditProfile room={room} client={client}
          done={avatar=>{appearance.update({avatar});close()}}/>
      : modal === '选择头像' ? <PortraitPicker appearance={appearance} close={close}/>
      : modal === '牌桌装扮' ? <Gallery studio={studio} appearance={appearance} sound={prefs.sound}/>
      : modal === '对局设置' ? <>
        <div className="room-tools">
          {room?.code && <button className="secondary" onClick={()=>setModal('房间与邀请')}>房间与邀请</button>}
          {room?.code && room.you===room.owner && table && !table.result && <button className="secondary"
            disabled={busy || client.retrying} onClick={()=>pause(!room.paused)}>{room.paused?'继续对局':'暂停对局'}</button>}
          <button className="secondary" onClick={()=>setModal('牌桌装扮')}><Icon name="scene"/>牌桌装扮</button>
          {room?.code && table && !table.result && <button className="secondary" disabled={busy || client.retrying}
            onClick={toggleAuto}>{auto ? '接管牌局' : '交给电脑托管'}</button>}
        </div>
        <Settings studio={studio} prefs={prefs} scene={scene}/>
      </> : modal === '屏幕设置' ? <div className="display-settings">
        <div className="directions">
          {(Object.keys(layouts) as Array<keyof typeof layouts>).map(key => <button key={key}
            className={display.layout === key ? 'primary' : 'secondary'} aria-pressed={display.layout === key}
            onClick={() => { close(); display.choose(key) }}>{layouts[key]}</button>)}
        </div>
        <p>手机锁定竖屏时也能横着玩。画面倒过来时，选择「反向横屏」。想竖着玩，选择「跟随系统」。</p>
        {display.canFullscreen && <button className="secondary" onClick={async () => {
          close()
          if (!await display.toggleFullscreen()) setNotice('浏览器未允许切换全屏，可继续使用当前布局。')
        }}>
          {display.fullscreen ? '退出全屏' : '进入全屏'}
        </button>}
      </div> : modal === '玩法与番表' ? <Guide/> : modal === '对局记录' ? <div className="log">
        {room?.code && <p>房主　{room.members[room.owner].name}{room.owner === room.you ? '（你）' : ''}</p>}
        {table && <p>{roundName(table)} · {table.series?.limit===0?'自由局':'本桌 '+(table.series?.limit??4)+' 把'} · {room!.members[table.dealer].name} 坐庄</p>}
        {table?.series?.firstDraw && <DealerReceipt result={table.series.firstDraw}/>}
        {!!room?.automatic?.count && <details className="auto-log"><summary>我的托管记录 · 共 {room.automatic.count} 次</summary>
          <small>本桌最近六次代操作</small>
          {room.automatic.recent.slice().reverse().map(step=><p key={step.id}>电脑代选　{step.kind} {step.tile!==undefined && tileName(step.tile)}</p>)}
        </details>}
        {table?.history.slice().reverse().map(({ kind, seat, tile }, i) => {
          const source = kind === '胡' ? table.active : sourceOf(table.history, table.history.length - 1 - i)
          return <p key={i}>
            <span>{room!.members[seat].name}</span><b>{kind === '胡' && table.result?.method === '自摸' ? '自摸' : kind}</b>
            {tile >= 0 && tileName(tile)}
            {source !== undefined && source !== seat && <small>来自 {room!.members[source].name}</small>}
          </p>
        })}
        {!table?.history.length && <p>本局刚开始，还没有出牌记录。</p>}
      </div> : <>
        <p>{!room?.code ? '离开后本次练习将结束。' : room.watching ? '离开观战席会取消候补。' : table || room.draw ? '离开后，你的座位会由电脑接手。' : '退出后可凭房间号重新加入尚未开局的牌桌。'}</p>
        <div className="actions"><button className="secondary" onClick={close}>留下</button>
          <button className="primary" disabled={busy} onClick={() => { close(); void client.send({ op: 'leave' }) }}>确认离开</button></div>
      </>}
    </Modal>}
    {client.recap && table && !notice && !client.retrying && <div className="return-note" role="status">{client.recap}</div>}
    {(notice || client.retrying) && <div className="toast" role="status" onClick={() => setNotice('')}>{notice || '连接中断，正在重连…'}</div>}
    </div>
  </div>
  </CastEnabled.Provider>
}

createRoot(document.getElementById('root')!).render(<StrictMode><App/></StrictMode>)
