import { detailFor, handNames,is3D,paceNames, qualityNames, type Hand,type Pace, type Studio } from './preferences'
export function NaturalScale({studio}:{studio:Studio}){
  const {config,update,status}=studio
  const flat=!detailFor(config.quality) || status==='unavailable'
  return <button type="button" className="studio-camera setting" role="switch"
    aria-label="等比手牌" aria-checked={config.natural} disabled={flat}
    onClick={()=>update({natural:!config.natural})}>
    <span><strong>等比手牌</strong><small>{flat?'3D 画质下可用':
      config.natural?'四家麻将大小一致，关闭可放大自己的手牌':'开启后与桌上牌同尺寸，适合大屏'}</small></span><i aria-hidden="true"/>
  </button>
}
export function StudioControls({studio}:{studio:Studio}) {
  const {config,update,status}=studio
  const selected=detailFor(config.quality)??'smooth'
  const hint={smooth:'平面牌桌',balanced:'轻量 3D',hd:'高清 3D',ultra:'3D · 动态阴影'}
  return <section className="studio-control" aria-label="拟真牌桌">
    <div className="studio-heading">
      <h3>画质</h3>
      <small>{status==='unavailable'?'当前设备未能启动 3D，已切换流畅画面':
        status==='loading'?'正在准备 3D':config.quality==='auto'?
          '自动 · '+qualityNames[is3D(status)?status:selected]+' · '+hint[selected]:hint[selected]}</small>
    </div>
    <div className="studio-choices quality-choices">
      {(Object.keys(qualityNames) as Array<keyof typeof qualityNames>).map(q=>
        <button type="button" key={q} onClick={()=>update({quality:q})} aria-pressed={config.quality===q}>{qualityNames[q]}</button>)}
    </div>
    <div className="studio-heading"><h3>开局节奏</h3><small>可随时跳过</small></div>
    <div className="studio-choices">
      {(Object.keys(paceNames) as Pace[]).map(k=><button key={k} type="button" aria-pressed={config.pace===k}
        onClick={()=>update({pace:k})}>{paceNames[k]}</button>)}
    </div>
    <div className="studio-heading"><h3>手型</h3><small>为自己选择，对手随头像搭配</small></div>
    <div className="studio-choices hand-models">
      {(Object.keys(handNames) as Hand[]).map(k=><button key={k} type="button" aria-pressed={config.hand===k}
        onClick={()=>update({hand:k})}>{handNames[k]}</button>)}
    </div>
    <button type="button" className="studio-camera setting" role="switch" aria-label="动态镜头"
      aria-checked={config.camera} onClick={()=>update({camera:!config.camera})}>
      <span>动态镜头<small>开场推进、骰盅特写、杠牌震动与和牌聚焦</small></span><i/>
    </button>
    <NaturalScale studio={studio}/>
  </section>
}
