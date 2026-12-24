import { useRef, useState } from 'react'
import { calls, type AudioIssue, type Bus, type Cue, type useTableAudio } from './tableAudio'
import type { Seat } from './rules'

const rows:[Bus,string,string][]=[
  ['music','牌桌配乐',''],
  ['ambience','场景环境音',''],
  ['voice','中文报牌','随座位切换，大牌有专属语气'],
  ['effects','牌桌音效','摸打材质、碰杠、互动和猫叫'],
]
const extras=[
  {label:'补杠',call:'杠',added:true},
  {label:'大牌接炮',call:'胡了',big:true},
  {label:'大牌自摸',call:'自摸',big:true},
] as const

function issueMessage(issue:AudioIssue,inline:boolean){
  if(issue==='blocked')return '浏览器拦截了声音。请允许本站播放音频，再点「重试声音」。'
  if(inline)return '当前浏览器未能播放离线版声音。可以静音继续，或用 Chrome、Edge 打开试玩文件。'
  if(issue==='unsupported')return '当前浏览器无法播放这段声音。可以静音继续，或换个浏览器试试。'
  if(issue==='timeout')return '声音没有按时播出。可以重试，也可以静音继续打牌。'
  return '部分声音没有加载成功，请联网后重试。'
}

export function SoundPanel({mix}:{mix:ReturnType<typeof useTableAudio>}){
  const [seat,pick]=useState<Seat>(0)
  const preview=useRef<Cue|null>(null)
  const sample=(cue:Cue)=>{preview.current=cue;mix.preview(cue)}
  return <div className="mj-audio-panel">
    <section aria-label="音量">
    {rows.map(([bus,label,note])=><div className="mj-mix-row" key={bus}>
      <div><strong>{label}</strong>
        {bus==='music'?<div className="mj-now-playing">
          <span aria-live="polite">《{mix.track.title}》</span>
          <button type="button" aria-label="下一首配乐" disabled={!mix.levels.music} onClick={mix.nextTrack}>下一首</button>
        </div>:bus==='ambience'?<small>{mix.ambienceLabel}</small>:<small>{note}</small>}
      </div>
      <button role="switch" aria-checked={!!mix.levels[bus]} aria-label={label}
        onClick={()=>mix.toggle(bus)}>{mix.levels[bus]?'开':'关'}</button>
      <input type="range" aria-label={label+'音量'} min="0" max="100" value={mix.levels[bus]}
        onChange={e=>mix.change(bus,Number(e.target.value))}/>
      <output>{mix.levels[bus]}%</output>
      {bus==='music'&&<small className="mj-track-order">双曲循环　月下闲局 ↔ 竹影摇灯</small>}
    </div>)}
    </section>
    <section aria-label="报牌试听">
    <h3>试听报牌</h3>
    <div className="mj-tabs">
      {(['女生','男生'] as const).map((name,i)=>
        <button key={i} aria-pressed={seat===i} onClick={()=>pick(i as Seat)}>{name}</button>)}
    </div>
    <div className="mj-samples">
      {calls.map(call=><button key={call} disabled={!mix.levels.voice&&!mix.levels.effects}
        onClick={()=>sample({seat,call})}>{call}</button>)}
    </div>
    <div className="mj-samples more">
      {extras.map(({label,...cue})=><button key={label} disabled={!mix.levels.voice&&!mix.levels.effects}
        onClick={()=>sample({seat,...cue})}>{label}</button>)}
    </div>
    </section>
    {mix.error&&<div className="mj-audio-notice" role="status" data-audio-issue={mix.issue??'load'}>
      <p>{issueMessage(mix.issue??'load',mix.inline)}</p>
      <button type="button" onClick={()=>preview.current?mix.preview(preview.current):mix.retry()}>重试声音</button>
    </div>}
    {!mix.error&&mix.inline&&!mix.webAudio&&<p className="mj-audio-hint" role="note">
      如果听不到声音，可以用 Chrome 或 Edge 打开这份离线试玩。
    </p>}
  </div>
}
