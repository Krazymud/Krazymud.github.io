import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import type { PartnerRole } from '../../vault/types'
import type { WhaleEvent, WhaleMove } from '../../vault/whaleLog'
import { Icon, type Mark } from './Art'
import { WhaleScene } from './WhaleScene'
import { Builder, Guests, Journal, Routes, Bill, WhaleCare } from './Panels'
import { Flight } from './Flight'
import { canChoose, delta, beds, eventIndex, expeditionReady, incident, maxHP, night, play, season, voyage, type Inn } from './engine'
import { ports, relics } from './world'
import './whale.css'

const panels={guests:'迎客',build:'营造',sail:'航线',whale:'云鲸',journal:'手账'} as const
type Panel=keyof typeof panels
type Modal='help'|'event'|'flight'|'depart'|'report'|'identity'

interface Props {
  log:WhaleEvent[]
  role:PartnerRole
  setRole:(role:PartnerRole)=>void
  commit:(role:PartnerRole,move:WhaleMove)=>Promise<{ok:boolean}>
  busy:boolean
  editable:boolean
  sync:string
  retry:()=>void
  home:()=>void
  lock?:()=>void
}
function Sheet({children,close,name}:{children:ReactNode;close:()=>void;name:string}){
  const ref=useRef<HTMLDialogElement>(null)
  useEffect(()=>{
    const node=ref.current!
    if(node.showModal) node.showModal()
    else node.open=true
    return ()=>node.close?.()
  },[])
  return <dialog className="wi-dialog" aria-label={name} ref={ref} onCancel={e=>{e.preventDefault();close()}}
    onClick={e=>{if(e.target===ref.current)close()}}>
    <div className="wi-dialog-inner">
      <div className="wi-row wi-heading"><h2>{name}</h2><button aria-label="关闭面板" className="wi-round" onClick={close}><Icon name="close"/></button></div>
      {children}
    </div>
  </dialog>
}

function Report({s}:{s:Inn}){
  const r=s.last!
  return <div data-testid="inn-report">
    <div className="wi-route-art" style={{background:'linear-gradient(120deg,'+ports[r.to].sky.join(',')+')'}}>
      <small>第 {r.day} 航日 · {ports[r.from].name} 出发</small>
      <h2>{ports[r.to].name} {r.first?'· 初次抵达':''}</h2>
      <span>{ports[r.to].subtitle}</span>
    </div>
    <p>{r.guests.length?r.guests.join('、')+' 已经下船。':'这趟是一次空船补给。'}{r.duet?'两位店主共同经营，获得额外收入与亲密。':''}</p>
    <div className="wi-ledger">
      {([['coin',r.income,'金币'],['food',r.food,'食材'],['wood',r.wood,'漂木'],['heart',r.hp,'体力'],['star',r.stars,'星光']] as const)
        .map(([name,n,label])=><div key={name}><Icon name={name}/><small>{label}</small><b>{delta(n)}</b></div>)}
    </div>
    {r.grade>=0 && <div className="wi-tip">航季结束 · 达成 {r.grade} / 3 项委托。{r.grade>=2?'已获得永久礼物，去手账领取。':'下个航季可以再试一次。'}建筑、领班和航印都会保留。</div>}
  </div>
}
function useChime(){
  const audio=useRef<AudioContext | null>(null)
  const [sound,setSound]=useState(false)
  useEffect(()=>()=>{void audio.current?.close()},[])
  function chime(hz:number,force=false){
    if((!sound&&!force)||typeof AudioContext==='undefined')return
    try {
      const ctx=audio.current??=new AudioContext()
      if(ctx.state==='suspended') void ctx.resume().catch(()=>{})
      const note=ctx.createOscillator(), level=ctx.createGain()
      note.frequency.value=hz
      level.gain.setValueAtTime(.05,ctx.currentTime)
      level.gain.exponentialRampToValueAtTime(.0001,ctx.currentTime+.42)
      note.connect(level).connect(ctx.destination); note.start();note.stop(ctx.currentTime+.45)
    } catch { /* music is optional */ }
  }
  return {chime,sound,toggle(){if(!sound)chime(740,true);setSound(!sound)}}
}

export function WhaleGame({log,role,setRole,commit,busy,editable,sync,retry,home,lock}:Props) {
  const s=useMemo(()=>play(log),[log])
  const port=ports[s.port]
  const [panel,setPanel]=useState<Panel>('guests')
  const [slot,setSlot]=useState(3)
  const [modal,setModal]=useState<Modal|null>(null)
  const [planned,setPlanned]=useState(-1)
  const [warning,setWarning]=useState('')
  const [saving,setSaving]=useState(false)
  const [flight,setFlight]=useState(false)
  const [flash,setFlash]=useState('')
  const stage=useRef<HTMLDivElement>(null)
  const pending=useRef(false)
  const previousDay=useRef(s.day)
  const {chime,sound,toggle}=useChime()
  const blocked=busy||!editable||saving
  const selected=s.route<0?null:voyage(s,s.route)
  const needsCare=!!selected?.reason
  const hasEvent=!s.taken.includes('choice')
  const gathered=s.taken.includes('collect/'+role)
  const last=s.log[0]
  useEffect(()=>{
    if(previousDay.current===s.day || !s.last)return
    previousDay.current=s.day
    setPanel('guests')
    setModal('report')
    setFlight(true)
    const id=window.setTimeout(()=>setFlight(false),1900)
    return ()=>window.clearTimeout(id)
  },[s.day])
  useEffect(()=>{
    const el=stage.current
    if(el) el.scrollTop=0
  },[panel,s.day])
  useEffect(()=>{
    if(!flash)return
    const id=window.setTimeout(()=>setFlash(''),2500)
    return ()=>window.clearTimeout(id)
  },[flash])
  function show(m:Modal|null){setWarning('');setModal(m)}
  function tab(next:Panel){setPanel(next); show(null);chime(380)}
  function edit(i:number){setSlot(i);tab('build')}
  function act(kind:string,target:string|number,value?:number|string){
    if(pending.current||blocked) return
    pending.current=true
    const move={day:s.day,kind,target:String(target),...(s.arrival ? {arrival:s.arrival} : {}),...(value===undefined?{}:{value:String(value)})}
    setSaving(true)
    setWarning('')
    void commit(role,move).then(res=>{
      if(!res.ok)throw Error()
      chime(kind==='sail'?880:590)
      if(kind==='choice'||kind==='collect')show(null)
    }).catch(()=>setWarning('这一步没有保存，请检查同步状态后再试。')).finally(()=>{
      pending.current=false
      setSaving(false)
    })
  }
  function go(){
    if(needsCare) tab('whale')
    else if(!selected || panel!=='sail') tab('sail')
    else {setPlanned(s.route);show('depart')}
  }
  const title={help:'旅店指南',flight:'迎风出发',identity:'今日店主',event:incident(s).title,
    depart:'确认启航',report:'抵达新港'}
  const accent=port.sky
  return <div className="wi-game" data-testid="whale-inn" data-port={s.port} style={{
    '--wi-sky':accent[0], '--wi-haze':accent[1], '--wi-sun':accent[2],
  } as CSSProperties}>
    <header className="wi-top">
      <button type="button" className="wi-round" onClick={home} aria-label="返回拾光" title="返回拾光"><Icon name="left" size={21}/></button>
      <div className="wi-brand"><b>云鲸旅店</b><small>WHALE INN</small></div>
      <div className="wi-wallet" aria-label="旅店资产">
        {([['coin','金币',s.gold],['food','食材',s.food],['wood','漂木',s.wood],['star','星光',s.stars]] as const)
          .map(([name,label,n])=><span key={name} aria-label={label+' '+n} title={label}>
            <Icon name={name}/><span>{label}</span><b>{n}</b></span>)}
      </div>
      <button className="wi-round wi-audio" aria-label={sound?'关闭音效':'开启音效'} onClick={toggle}><Icon name={sound?'music':'mute'}/></button>
      <button className="wi-round" aria-label="旅店指南" onClick={()=>show('help')}>?</button>
      {lock&&<button className="wi-round" aria-label="锁上" onClick={lock}><Icon name="lock"/></button>}
    </header>

    <main className="wi-mainland">
      <div className="wi-view">
        <div className="wi-port">
          <div><small>第 {season(s)} 航季 · 第 <b data-testid="inn-day">{night(s)}</b> / 7 日</small>
            <h1>{port.name}<span>{port.weather}</span></h1></div>
          <button onClick={()=>tab('whale')} className="wi-vital">
            <b>{s.name}</b>
            <span><Icon name="heart" size={15}/> {s.hp} / {maxHP(s)}</span>
            <i><i style={{ width:100*s.hp/maxHP(s)+'%' }}/></i>
          </button>
        </div>
        <WhaleScene s={s} building={panel==='build'} slot={slot} select={edit} flying={flight}
          pet={()=>{setFlash('啵！'+s.name+'朝你眨了眨眼。');tab('whale')}} />
        {flash&&<div className="wi-flash">{flash}</div>}
        <div className="wi-voyage-actions">
          <button onClick={()=>hasEvent?show('event'):tab('journal')} data-testid="inn-encounter"><Icon name="book"/>
            <span>{hasEvent?'港口奇遇':'探索当地'}<small>{hasEvent?incident(s).title:relics[s.port].name}</small></span>{hasEvent&&<i/>}
          </button>
          <button onClick={()=>show('flight')} disabled={gathered} data-testid="inn-flight"><Icon name="cloud"/>
            <span>{gathered?'已带回星屑':'云海采星'}<small>亲自驾驶 · 19 秒</small></span>
          </button>
        </div>
      </div>

      <section className="wi-desk" aria-label="经营手册">
        <nav aria-label="旅店操作">
          {(Object.keys(panels) as Panel[]).map(key=><button type="button" key={key} aria-pressed={key===panel}
            onClick={()=>tab(key)}><Icon name={key as Mark} size={22}/>{panels[key]}{key==='journal'&&(s.gifts>0 ||
              (!s.relics.includes(s.port) && s.gold>=relics[s.port].cost && expeditionReady(s)))?<i/>:null}</button>)}
        </nav>
        <div className="wi-scroll" ref={stage} key={panel}>
          <fieldset disabled={blocked} aria-busy={saving}>
            {panel==='guests' && <Guests s={s} act={act}/>}
            {panel==='build' && <Builder s={s} slot={slot} select={setSlot} act={act}/>}
            {panel==='sail' && <Routes s={s} act={act}/>}
            {panel==='whale' && <WhaleCare key={s.name} s={s} act={act} role={role}/>}
            {panel==='journal' && <Journal s={s} act={act}/>}
          </fieldset>
        </div>
        <div className="wi-checkout">
          <div className="wi-row">
            <button className="wi-owner" onClick={()=>show('identity')} aria-label="切换店主">
              <i/>{role==='girl'?'她':'他'}当班</button>
            <span className="wi-status wi-grow" role="status">{warning|| (saving?'正在记账…':last?
              (last.role===role?'我':last.role==='girl'?'她':'他')+' · '+last.text:'先选两位旅客，再去看航线')}</span>
            <button onClick={retry} className="wi-link" aria-label="旅店同步">{sync}</button>
          </div>
          <button className="wi-main wi-go" onClick={go} disabled={blocked} data-testid="inn-go">
            <span><Icon name={needsCare?'heart':'sail'}/>{needsCare?'先补给':panel==='sail'&&selected?'启航 · '+ports[s.route].name:'选择航线'}</span>
            <small>{selected?'预计 +'+selected.income+' 金币':s.booked.length+' / '+beds(s)+' 已入住'} <Icon name="right" size={17}/></small>
          </button>
        </div>
      </section>
    </main>
    {modal && <Sheet name={title[modal]} close={()=>show(null)}>
      {modal==='identity'&&<>
        <p>两位店主共用这家旅店。换班会同步切换拾光的身份。</p>
        <div className="wi-row">{(['girl','boy'] as const).map(r=><button key={r} className="wi-soft wi-grow"
          aria-pressed={role===r} onClick={()=>{setRole(r);show(null)}}>{r==='girl'?'我是女生':'我是男生'}</button>)}</div>
        <p>{s.helpers.length===2?'两人都帮过忙，这段航程有共同经营奖励。':'同一航日两人各完成一项准备，启航时会有额外奖励。'}</p>
      </>}
      {modal==='help'&&<>
        <p><b>01　开门迎客</b><br/>看旅客偏好的建筑和目的地，每张床住一人。初始有两张床，房费在抵达后到账。</p>
        <p><b>02　布置鲸背</b><br/>营造里点击空位盖房。客房和餐厅相邻可加收入，花园与温泉相邻可多恢复体力。也能互换位置。金币不足时可采星。</p>
        <p><b>03　提议航线</b><br/>一人定航线，另一人接客；也可以独自出发。确认启航才会过一天，离线不扣资源。同日只结算一次。</p>
        <p><b>04　收齐七岛珍宝</b><br/>每七天结算航季，达成两项委托可在手账领取永久礼物。在各岛完成当地委托，收齐七件珍宝。常客可以成为领班。离开前看一眼同步状态。</p>
        <button className="wi-soft" onClick={toggle}>{sound?'关闭音效':'开启音效'}</button>
      </>}
      {modal==='flight'&&<Flight day={s.day} disabled={blocked||gathered} submit={n=>act('collect',n)} chime={chime}/>}
      {modal==='event'&&<><p>{incident(s).story}</p>
        {hasEvent?incident(s).choices.map((choice,i)=><button key={choice.name} className="wi-event" disabled={blocked||!canChoose(s,i)}
          onClick={()=>act('choice',eventIndex(s),i)}><b>{choice.name}</b><small>{choice.text}</small></button>):<p>搭档已经处理了这件事，去手账看看吧。</p>}
      </>}
      {modal==='depart' && (planned!==s.route || !selected) && <p>航线已被搭档调整，请回到航线图重新确认。</p>}
      {modal==='depart'&&planned===s.route&&selected&&<>
        <Bill s={s}/>
        <p>{s.booked.length?'本次载客 '+s.booked.length+' 人。':'还没接待旅客，本趟不会收房费。'}{hasEvent?'未处理的港口奇遇将错过。':''}</p>
        <button className="wi-main" disabled={blocked||!!selected.reason} onClick={()=>act('sail',s.route,s.port)}>确认启航</button>
      </>}
      {modal==='report'&&s.last&&<><Report s={s}/>
        <button className="wi-main" onClick={()=>tab(s.last!.grade>=2?'journal':'guests')}>{s.last.grade>=2?'去领航季礼物':'迎接新旅客'}</button></>}
      {warning && <p role="alert" className="wi-warn">{warning}</p>}
    </Sheet>}
  </div>
}
