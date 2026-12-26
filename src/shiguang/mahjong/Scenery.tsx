import { memo, type CSSProperties } from 'react'
import { BackArt } from './Tiles'
import { backs, scenes, type DramaMode, type Scene, type TableStyle } from './tableStyle'
import type { MotionPace, TableFeelControl } from './motion'

const paces:{id:MotionPace;label:string}[]=[
  {id:'slow',label:'舒缓'},
  {id:'standard',label:'标准'},
  {id:'fast',label:'快速'},
  {id:'instant',label:'跳过'},
]

const dramas:{id:DramaMode;label:string}[]=[
  {id:'full',label:'剧场'},
  {id:'highlight',label:'仅大招'},
  {id:'off',label:'静谧'},
]

const Weather=memo(function Weather({scene}:{scene:Scene}){
  const count=scene==='river'?74:scene==='snow'?42:scene==='roof'?12:19
  return <div className="mj-weather">
    {Array.from({length:count},(_,i)=>{
      const speed=scene==='river'?.91:scene==='snow'?8:scene==='roof'?5.7:13
      return <i key={i} style={{
        left:((i*67.7+8)%100)+'%',top:scene==='roof'?((i*11.9+15)%59)+'%':undefined,
        opacity:.21+.47*((i*13%23)/23),
        animationDuration:speed*(.67+(i%11)/16)+'s',
        animationDelay:-(i*2.137%15)+'s',
        '--size':(.65+(i*5%9)*.11)+'',
      } as CSSProperties}/>
    })}
  </div>
})


export function Panorama({scene,motion=false}:{scene:Scene;motion?:boolean}){
  return <div className="mj-panorama" data-place-view={scene} aria-hidden="true">
    <div className="mj-view"/>
    {motion&&<Weather key={scene} scene={scene}/>}
  </div>
}

export function LookPanel({look,feel}:{look:TableStyle;feel?:TableFeelControl}){
  const {preferences,scene,back,update}=look
  return <div className="mj-style-panel">
    <div className="mj-style-heading">
      <h3>窗外风景</h3>
      <button type="button" role="switch" aria-label="跟随本机时间" aria-checked={preferences.scene==='auto'}
        onClick={()=>update({scene:preferences.scene==='auto'?scene.id:'auto'})}>跟随时间<i/></button>
    </div>
    <div className="mj-scenarios" role="group" aria-label="选择场景">
      {scenes.map(s=><button key={s.id} type="button" aria-label={s.name} aria-pressed={s.id===scene.id}
        onClick={()=>update({scene:s.id})}>
        <Panorama scene={s.id}/>
        <span>{s.name}<small>{s.hours}</small></span>
        {s.id===scene.id&&<i aria-hidden="true">✓</i>}
      </button>)}
    </div>
    <div className="mj-style-heading">
      <h3>牌背纹样</h3>
      <button type="button" role="switch" aria-label="牌背随场景" aria-checked={preferences.back==='match'}
        onClick={()=>update({back:preferences.back==='match'?back:'match'})}>随场景<i/></button>
    </div>
    <div className="mj-back-picker" role="group" aria-label="选择牌背">
      {backs.map(b=><button type="button" key={b.id} aria-pressed={b.id===back} data-back={b.id}
        aria-label={b.name} onClick={()=>update({back:b.id})}>
        <span className="mj-back-sample"><svg viewBox="0 0 72 98" aria-hidden="true"><BackArt back={b.id}/></svg></span>
        {b.name}<small>{b.motif}</small>
      </button>)}
    </div>
    <div className="mj-style-heading">
      <h3>环境动态</h3>
      <button type="button" role="switch" aria-label="环境动态" aria-checked={preferences.motion}
        onClick={()=>update({motion:!preferences.motion})}>{preferences.motion?'开启':'关闭'}<i/></button>
    </div>
    <div className="mj-style-heading">
      <h3>立绘演出</h3>
      <div className="mj-pace-group" role="group" aria-label="人物立绘演出">
        {dramas.map(d=><button key={d.id} type="button" aria-pressed={look.drama===d.id}
          onClick={()=>look.setDrama(d.id)}>{d.label}</button>)}
      </div>
    </div>
    {look.drama!=='off'&&<div className="mj-style-heading">
      <h3>立绘停留</h3>
      <div className="mj-pace-group" role="group" aria-label="立绘停留时间">
        {([['normal','适中'],['long','慢读'],['manual','点按继续']] as const).map(([id,label])=>
          <button key={id} type="button" aria-pressed={look.readingTime===id}
            onClick={()=>look.setReadingTime(id)}>{label}</button>)}
      </div>
    </div>}
    {feel&&<div className="mj-feel-box">
      <div className="mj-style-heading">
        <h3>牌局动画</h3>
        <div className="mj-pace-group" role="group" aria-label="牌局动画速度">
          {paces.map(p=><button key={p.id} type="button" aria-pressed={feel.feel.pace===p.id}
            onClick={()=>feel.update({pace:p.id})}>{p.label}</button>)}
        </div>
      </div>
      <div className="mj-style-heading">
        <h3>触觉轻震</h3>
        <button type="button" role="switch" aria-label="触觉轻震" aria-checked={feel.feel.haptics}
          onClick={()=>feel.update({haptics:!feel.feel.haptics})}>{feel.feel.haptics?'开启':'关闭'}<i/></button>
      </div>
    </div>}
    <p>选中场景或牌背即可固定。外观与手感只保存在这台设备上。<span className="mj-reduced-note">系统已开启减少动态效果，风景与牌局动画自动跳过。</span></p>
  </div>
}

export function TableTrim(){
  return <div className="mj-rail" aria-hidden="true">
    {Array.from({length:4},(_,i)=><svg key={i} viewBox="0 0 108 108">
      <path fill="url(#mj-bronze)" d="M0 108V23Q0 0 23 0H108V16H62Q51 16 47 25L44 32L32 44L25 47Q16 51 16 62V108Z"/>
      <g stroke="#653815" fill="none" strokeWidth="1.4">
        <path d="M5 103V25Q5 5 25 5H103M12 103V64Q12 45 23 44L31 41L41 31L44 23Q45 12 64 12H103"/>
        <path d="M24 12L36 24L24 36L12 24ZM24 18L30 24L24 30L18 24Z"/>
        <path d="M72 2v13m4-13v13M2 72h13M2 76h13"/>
      </g>
      <circle cx="24" cy="24" r="3" fill="#fff1c1"/>
    </svg>)}
  </div>
}
